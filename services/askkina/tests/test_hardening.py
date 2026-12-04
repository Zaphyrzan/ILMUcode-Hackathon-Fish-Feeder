"""Regression tests for backend hardening.

Covers: input validation, rate limiting, daily quota accounting and
persistence, session expiration, provider failure fallback, concurrency
accounting, and the detailed health endpoint. All provider responses are
mocked — the suite never consumes ILMU credits.
"""
import os
import sys
import threading
import time

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from askkina import config, orchestrator, sessions, usage  # noqa: E402
from askkina.api import app  # noqa: E402


@pytest.fixture(autouse=True)
def isolated_state(monkeypatch):
    """Fresh in-memory state DB, deterministic config and a MOCKED provider
    for every test — the suite never performs real network calls and never
    consumes ILMU credits."""
    usage.reset_for_tests()
    sessions._sessions.clear()
    monkeypatch.setattr(config, "ILMU_API_KEY", "test-key")
    monkeypatch.setattr(config, "STATE_DB", ":memory:")
    monkeypatch.setattr(config, "AI_MAX_RETRIES", 0)
    monkeypatch.setattr(config, "AI_RETRY_BACKOFF", 0)
    usage._windows.clear()

    # Mock the shared provider client: any orchestrator turn through the API
    # gets an instant plain-text answer instead of a network round trip.
    class _MockProviderClient:
        def post(self, _url, **_kwargs):
            return _FakeProviderResponse()

    class _FakeProviderResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "mock reply", "tool_calls": None}}]}

    monkeypatch.setattr(orchestrator, "get_client", lambda: _MockProviderClient())
    yield
    usage.reset_for_tests()
    sessions._sessions.clear()
    usage._windows.clear()


client = TestClient(app)


# --- input validation --------------------------------------------------------

def test_rejects_missing_session_id():
    r = client.post("/api/chat", json={"message": "hi"})
    assert r.status_code == 422
    body = r.json()
    assert body["error"]["code"] == "invalid_request"
    # No pydantic internals leak into the response.
    assert "ctx" not in str(body) and "loc" not in str(body)


def test_rejects_hostile_session_id():
    r = client.post("/api/chat", json={"session_id": "../etc/passwd", "message": "hi"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


def test_rejects_oversized_message():
    r = client.post("/api/chat", json={
        "session_id": "s", "message": "x" * (config.MAX_MESSAGE_LENGTH + 1),
    })
    assert r.status_code == 422


def test_rejects_oversized_form_values():
    values = {f"f{i}": "x" for i in range(config.MAX_PAYLOAD_FIELDS + 1)}
    r = client.post("/api/chat", json={
        "session_id": "s", "message": "",
        "form_submission": {"workflow": "it_ticket", "values": values},
    })
    assert r.status_code == 422


def test_rejects_unknown_workflow():
    r = client.post("/api/chat", json={
        "session_id": "s", "message": "",
        "form_submission": {"workflow": "delete_everything", "values": {}},
    })
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_workflow"


def test_rejects_empty_message_without_form():
    r = client.post("/api/chat", json={"session_id": "s", "message": "   "})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_request"


# --- rate limiting -----------------------------------------------------------

def test_per_client_rate_limit():
    sid = "rate-test"
    for _ in range(config.PER_CLIENT_LIMIT):
        client.post("/api/chat", json={"session_id": sid, "message": "hi"})
    r = client.post("/api/chat", json={"session_id": sid, "message": "hi"})
    assert r.status_code == 429
    assert r.json()["error"]["code"] == "rate_limited"


def test_global_rate_limit(monkeypatch):
    monkeypatch.setattr(config, "GLOBAL_LIMIT", 2)
    usage._windows.clear()
    for i in range(2):
        client.post("/api/chat", json={"session_id": f"g{i}", "message": "hi"})
    r = client.post("/api/chat", json={"session_id": "g9", "message": "hi"})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "rate_limited"


# --- quota accounting and fallback --------------------------------------------

class _FailingClient:
    """Provider client whose calls always fail (connection error)."""

    def post(self, *_args, **_kwargs):
        raise httpx.ConnectError("simulated provider outage")


class _OkClient:
    """Provider client answering a plain-text reply."""

    call_count = 0

    def post(self, _url, **_kwargs):
        _OkClient.call_count += 1
        return _FakeResponse()


class _FakeResponse:
    def raise_for_status(self):
        return None

    def json(self):
        return {"choices": [{"message": {"content": "mock reply", "tool_calls": None}}]}


def test_quota_exhaustion_falls_back_to_faq(monkeypatch):
    # Fill the daily allowance, then verify a fresh turn degrades gracefully.
    usage.reserve_provider_calls(config.DAILY_AI_ALLOWANCE)
    session = sessions.get("quota-user")
    reply, _w, citations, meta = orchestrator.handle_message(
        session, "quota-user", "how do I connect the bluetooth?")
    assert meta["route"] == "quota_exhausted"
    assert meta["fallback"] is True
    assert citations  # still answers from the local knowledge base
    assert "bluetooth" in reply.lower()


def test_quota_persists_across_restart(monkeypatch, tmp_path):
    # Simulate a restart: consume quota, then reset the module's connection
    # while keeping the same on-disk database.
    db = str(tmp_path / "state.sqlite")
    monkeypatch.setattr(config, "STATE_DB", db)
    usage._connection = None
    assert usage.reserve_provider_calls(10)
    # "Restart": drop the in-memory connection handle.
    usage._connection = None
    assert usage.daily_provider_calls() == 10
    assert usage.allowance_remaining() == config.DAILY_AI_ALLOWANCE - 10


def test_provider_calls_counted_including_escalation(monkeypatch):
    monkeypatch.setattr(config, "AI_MAX_RETRIES", 0)  # no soft retries
    monkeypatch.setattr(config, "AI_RETRY_BACKOFF", 0)
    session = sessions.get("escalate-user")
    _OkClient.call_count = 0
    before = usage.daily_provider_calls()
    reply, _w, _c, meta = orchestrator.handle_message(
        session, "escalate-user", "hi", client=_OkClient())
    assert meta["route"] == "llm"
    # Allowance decreased by at most the per-turn cap.
    spent = usage.daily_provider_calls() - before
    assert 0 < spent <= config.MAX_MODEL_CALLS_PER_TURN


def test_provider_unreachable_falls_back(monkeypatch):
    monkeypatch.setattr(config, "AI_MAX_RETRIES", 0)
    monkeypatch.setattr(config, "AI_RETRY_BACKOFF", 0)
    session = sessions.get("fail-user")
    reply, _w, _c, meta = orchestrator.handle_message(
        session, "fail-user", "vpn problem", client=_FailingClient())
    assert meta["route"] == "llm_error"
    assert meta["fallback"] is True
    assert meta["model"] is None
    # No internal exception text leaks into the user-facing reply.
    assert "ConnectError" not in reply and "Traceback" not in reply


def test_timeout_counts_as_provider_error(monkeypatch):
    monkeypatch.setattr(config, "AI_MAX_RETRIES", 0)
    monkeypatch.setattr(config, "AI_RETRY_BACKOFF", 0)

    class _TimeoutClient:
        def post(self, *_a, **_kw):
            raise httpx.ReadTimeout("simulated timeout")

    session = sessions.get("timeout-user")
    reply, _w, _c, meta = orchestrator.handle_message(
        session, "timeout-user", "vpn", client=_TimeoutClient())
    assert meta["route"] == "llm_error"
    assert meta["provider_calls"] >= 1


# --- sessions ------------------------------------------------------------------

def test_session_expiry():
    sid = "ttl-user"
    session = sessions.get(sid)
    sessions.remember(sid, "user", "hello")
    assert sessions.recent_history(session)
    # Simulate idling past the TTL.
    session["last_active"] = time.monotonic() - config.SESSION_TTL - 1
    fresh = sessions.get(sid)
    assert not sessions.recent_history(fresh)


def test_session_sweep_drops_expired():
    sid = "sweep-user"
    sessions.get(sid)["last_active"] = time.monotonic() - config.SESSION_TTL - 1
    dropped = sessions.sweep()
    assert dropped >= 1
    assert sid not in sessions._sessions


def test_session_bound_evicts_oldest(monkeypatch):
    monkeypatch.setattr(config, "MAX_SESSIONS", 3)
    sessions._sessions.clear()
    for i in range(5):
        sessions.get(f"bound-{i}")
    assert len(sessions._sessions) <= 3


def test_history_isolated_between_sessions():
    sessions.remember("user-a", "user", "private question A")
    sessions.remember("user-b", "user", "private question B")
    a = sessions.recent_history(sessions.get("user-a"))
    b = sessions.recent_history(sessions.get("user-b"))
    assert "A" in a[-1]["content"] and "B" not in str(a)
    assert "B" in b[-1]["content"] and "A" not in str(b)


# --- health --------------------------------------------------------------------

def test_health_reports_components():
    body = client.get("/api/health").json()
    assert body["status"] in ("ok", "degraded")
    comps = body["components"]
    assert comps["faq"] is True
    assert comps["database"] is True
    assert "ai_configured" in comps
    assert "daily_ai_remaining" in body
    # Health endpoint performs no provider calls.
    assert body["daily_ai_remaining"] == config.DAILY_AI_ALLOWANCE


# --- concurrent usage accounting --------------------------------------------------

def test_concurrent_quota_is_atomic(monkeypatch):
    monkeypatch.setattr(config, "AI_MAX_RETRIES", 0)
    monkeypatch.setattr(config, "AI_RETRY_BACKOFF", 0)
    # Allowance only fits two turns; three concurrent attempts must not
    # oversell the budget.
    monkeypatch.setattr(config, "DAILY_AI_ALLOWANCE", 2 * config.MAX_MODEL_CALLS_PER_TURN)
    usage.reset_for_tests()
    results = []

    def attempt(i):
        session = sessions.get(f"conc-{i}")
        _reply, _w, _c, meta = orchestrator.handle_message(
            session, f"conc-{i}", "hi", client=_OkClient())
        results.append(meta["route"])

    threads = [threading.Thread(target=attempt, args=(i,)) for i in range(3)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    # Two turns went through; the third hit the quota and fell back.
    assert results.count("llm") + results.count("llm_escalated") <= 2
    assert "quota_exhausted" in results
    # The database never exceeded the allowance.
    assert usage.daily_provider_calls() <= 2 * config.MAX_MODEL_CALLS_PER_TURN
