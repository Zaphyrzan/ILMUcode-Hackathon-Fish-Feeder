"""Farm integration tests for the AskKina backend.

Covers Route A (local farm queries — deterministic, zero provider calls),
the farm-context validation, the report_issue workflow, and offline FAQ
retrieval. All provider responses are mocked; no ILMU credits are consumed.
"""
import os
import sys

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from askkina import config, farm, orchestrator, sessions, usage, workflows  # noqa: E402
from askkina.api import app  # noqa: E402

# Mirror of the demo simulator inventory (mobile/demoHub.js): three feeders
# across two ponds, Feeder C unreachable.
FEEDERS = [
    {"node": "demo-node", "name": "Feeder A", "pond": "Pond 1", "reachable": True,
     "lastSeen": 1733300000000, "unit": "g"},
    {"node": "demo-b", "name": "Feeder B", "pond": "Pond 1", "reachable": True,
     "lastSeen": 1733300000000, "unit": "g"},
    {"node": "demo-c", "name": "Feeder C", "pond": "Pond 2", "reachable": False,
     "lastSeen": 1733200000000, "unit": "g"},
]


def _context(query, **overrides):
    base = {"query": query, "lang": "en", "simulated": True, "feeders": FEEDERS}
    base.update(overrides)
    return base


@pytest.fixture(autouse=True)
def isolated_state(monkeypatch):
    usage.reset_for_tests()
    sessions._sessions.clear()
    monkeypatch.setattr(config, "ILMU_API_KEY", "test-key")
    monkeypatch.setattr(config, "STATE_DB", ":memory:")
    monkeypatch.setattr(config, "AI_MAX_RETRIES", 0)
    monkeypatch.setattr(config, "AI_RETRY_BACKOFF", 0)
    usage._windows.clear()
    yield
    usage.reset_for_tests()
    sessions._sessions.clear()
    usage._windows.clear()


client = TestClient(app)


# --- Route A: farm queries never call the provider ----------------------------

def test_english_farm_summary():
    reply, widget, citations, meta = farm.answer(_context(
        "summary",
        today={"date": "today", "perFeeder": [
            {"node": "demo-node", "cycles": 2, "amount": 40, "unit": "g"}],
            "totalCycles": 2, "totalAmount": 40, "unit": "g"},
        unresolved=[{"node": "demo-b", "amount": 20, "unit": "g",
                     "requested": 1733300100000, "state": "unknown"}],
        schedules=[{"node": "demo-node", "name": "Feeder A", "pond": "Pond 1",
                    "days": 127, "minute": 480, "amount": 30, "unit": "g",
                    "enabled": True, "state": "confirmed"}],
    ))
    assert meta["route"] == "local_farm" and meta["provider_calls"] == 0
    assert "3" in reply and "2 online" in reply and "1 offline" in reply
    assert "40 g" in reply  # requested total, not invented
    assert "Unresolved feeding attempts: 1" in reply
    assert "Verify at the pond" in reply  # never advises feeding again
    assert widget["type"] == "summary_card"
    assert "Simulator data" in reply  # simulator clearly identified


def test_bahasa_melayu_farm_query():
    reply, _w, _c, meta = farm.answer(_context(
        "offlineFeeders", lang="ms"))
    assert meta["route"] == "local_farm"
    assert "Feeder C" in reply and "Pond 2" in reply
    assert "luar talian" in reply or "tidak dapat dihubungi" in reply
    assert "Data simulator" in reply  # BM simulator notice


def test_fed_today_partial():
    reply, _w, _c, _m = farm.answer(_context(
        "fedToday",
        today={"perFeeder": [{"node": "demo-node", "cycles": 1, "amount": 20, "unit": "g"}],
               "totalCycles": 1, "totalAmount": 20, "unit": "g"}))
    assert "Feeder A" in reply and "Feeder B" in reply
    assert "have not" in reply  # B and C explicitly listed as not fed


def test_fed_today_none():
    reply, _w, _c, _m = farm.answer(_context("fedToday", today={}))
    assert "No feeding recorded" in reply


def test_cycles_today():
    reply, _w, _c, _m = farm.answer(_context(
        "cyclesToday",
        today={"totalCycles": 4, "totalAmount": 75, "unit": "g"}))
    assert "4" in reply and "75 g" in reply


def test_last_feed_unknown_state():
    reply, _w, _c, _m = farm.answer(_context(
        "lastFeed",
        lastFeed={"node": "demo-node", "amount": 20, "unit": "g",
                  "requested": 1733300000000, "state": "unknown"}))
    assert "result unknown" in reply
    assert "20 g" in reply
    # Phone-time annotation keeps timestamps honest.
    assert "phone time" in reply


def test_last_feed_missing():
    reply, _w, _c, _m = farm.answer(_context("lastFeed", lastFeed=None))
    assert "No feeding requests recorded" in reply


def test_last_feed_and_unresolved_render_single_pond_no_empty_parens():
    """Regression: mobile/farmAnswer.js mirrors these templates so an offline
    (phone) farm answer reads exactly like a backend answer. The backend
    previously rendered feeder_name() — which already appends " (pond)" —
    into templates that also substituted a {pond} field, producing
    "Feeder A (Pond 1) (Pond 1)" for lastFeed and "Feeder B (Pond 1) ()" for
    unresolved items whenever the context carries the phone-built pond
    (mobile/farmContext.js always includes lastFeed.pond and feeds pond data
    for unresolved nodes)."""
    ctx = _context(
        "lastFeed",
        lastFeed={"node": "demo-node", "name": "Feeder A", "pond": "Pond 1",
                  "amount": 20, "unit": "g", "requested": 1733300000000,
                  "state": "unknown"})
    reply, _w, _c, _m = farm.answer(ctx)
    assert "Feeder A (Pond 1), 20 g" in reply
    assert "(Pond 1) (Pond 1)" not in reply

    ctx = _context("lastFeed", lang="ms",
                   lastFeed={"node": "demo-node", "name": "Feeder A", "pond": "Pond 1",
                             "amount": 20, "unit": "g", "requested": 1733300000000,
                             "state": "unknown"})
    reply, _w, _c, _m = farm.answer(ctx)
    assert "Feeder A (Pond 1), 20 g" in reply
    assert "(Pond 1) (Pond 1)" not in reply

    ctx = _context(
        "unresolved",
        unresolved=[{"node": "demo-b", "amount": 25, "unit": "g",
                     "requested": 1733300200000, "state": "unknown"}])
    reply, _w, _c, _m = farm.answer(ctx)
    assert "• Feeder B (Pond 1): 25 g" in reply
    assert "()" not in reply


def test_unresolved_feeding_attempts():
    reply, _w, _c, _m = farm.answer(_context(
        "unresolved",
        unresolved=[{"node": "demo-b", "amount": 25, "unit": "g",
                     "requested": 1733300200000, "state": "unknown"}]))
    assert "Unresolved feeding attempts: 1" in reply
    assert "Feeder B" in reply
    assert "Verify at the pond" in reply  # never advise feeding again


def test_unresolved_none():
    reply, _w, _c, _m = farm.answer(_context("unresolved", unresolved=[]))
    assert "No unresolved" in reply


def test_next_schedule_confirmed_only():
    reply, _w, _c, _m = farm.answer(_context(
        "nextSchedule",
        schedules=[
            {"node": "demo-node", "name": "Feeder A", "pond": "Pond 1", "days": 96,
             "minute": 420, "enabled": True, "state": "confirmed"},
            {"node": "demo-b", "name": "Feeder B", "pond": "Pond 1", "days": 127,
             "minute": 480, "enabled": True, "state": "unconfirmed"},
        ]))
    assert "Feeder A" in reply
    assert "07:00" in reply
    assert "unconfirmed" not in reply  # only confirmed schedules reported


def test_offline_feeders():
    reply, _w, _c, _m = farm.answer(_context("offlineFeeders"))
    assert "Feeder C (Pond 2)" in reply
    assert "All recorded feeders" not in reply


def test_readings_missing():
    reply, _w, _c, _m = farm.answer(_context("readings", readings=[]))
    assert "No sensor readings" in reply  # never fabricated


def test_unknown_query_rejected_cleanly():
    reply, _w, _c, meta = farm.answer(_context("weather"))
    assert meta["route"] == "unknown_query"
    assert "don't recognise" in reply


# --- API-level: context validation and routing ---------------------------------

def test_api_farm_context_routes_to_local():
    r = client.post("/api/chat", json={
        "session_id": "farm-1", "message": "",
        "farm_context": _context("offlineFeeders"),
    })
    body = r.json()
    assert r.status_code == 200
    assert body["metadata"]["route"] == "local_farm"
    assert body["metadata"]["provider_calls"] == 0


def test_api_rejects_oversized_farm_context():
    oversized = [dict(feeder, node=f"n{i}") for i, feeder in enumerate(FEEDERS * 40)]
    r = client.post("/api/chat", json={
        "session_id": "farm-2", "message": "",
        "farm_context": {**_context("summary"), "feeders": oversized},
    })
    assert r.status_code == 422


def test_farm_queries_consume_zero_quota():
    before = usage.daily_provider_calls()
    for _ in range(3):
        farm.answer(_context("summary", today={"totalCycles": 1, "totalAmount": 20, "unit": "g"}))
    assert usage.daily_provider_calls() == before


# --- Farm workflow: report a feeder issue ---------------------------------------

def test_report_issue_workflow_form():
    widget = workflows.start_workflow("report_issue")
    assert widget["type"] == "form"
    categories = next(f["options"] for f in widget["fields"] if f["name"] == "category")
    assert "Offline / unreachable" in categories


def test_report_issue_confirmation():
    widget, reply, meta = workflows.submit_workflow("report_issue", {
        "pond": "Pond 1", "feeder": "Feeder A",
        "category": "Not dispensing", "description": "No feed came out this morning.",
    })
    assert widget["type"] == "issue_record"
    assert widget["report_id"].startswith("FR-")
    assert "Pond 1" in reply and "Feeder A" in reply
    # The confirmation must not claim delivery to a technician.
    assert "saved on this phone" in reply.lower()
    assert "technician received" not in reply.lower()


def test_report_issue_validation():
    widget, reply, meta = workflows.submit_workflow("report_issue", {})
    assert widget["errors"]
    assert any("required" in e.lower() for e in widget["errors"])


# --- Offline FAQ retrieval (Route B) ----------------------------------------------

def test_offline_faq_finds_farm_content():
    from askkina import rag

    hits = rag.index.search("feeder offline broken")
    assert hits, "expected FAQ hits for offline troubleshooting"
    assert any("offline" in h["id"] or "feeder" in h["id"] for h in hits)


def test_faq_bilingual_coverage():
    import json

    topics = json.load(open(
        os.path.join(os.path.dirname(__file__), "..", "data", "faqs.json"), encoding="utf-8"))
    assert len(topics) >= 12
    for t in topics:
        assert t.get("en", {}).get("q") and t.get("ms", {}).get("q"), f"{t['id']} not bilingual"


# --- Provider fallback still applies to free text (Route C/D) ---------------------

def test_provider_failure_falls_back_to_farm_faq(monkeypatch):
    import httpx

    class _FailingClient:
        def post(self, *_a, **_kw):
            raise httpx.ConnectError("simulated outage")

    session = sessions.get("fail-farm")
    reply, _w, _c, meta = orchestrator.handle_message(
        session, "fail-farm", "why is my feeder offline", client=_FailingClient())
    assert meta["route"] == "llm_error"
    assert meta["fallback"] is True
    # Fallback still surfaces the farm FAQ content.
    assert "offline" in reply.lower()


# --- Tool-loop termination (release-readiness regression) -----------------------

def test_tool_loop_terminates_with_text_answer(monkeypatch):
    """Regression: ProviderCall.chat treated tools=None as 'unset', so the
    final hop still declared tools and a tool-looping model never produced a
    text answer (every turn ended 'tangled'). The sentinel now sends NO
    tools on the final hop, forcing a reply."""
    monkeypatch.setattr(config, "ILMU_API_KEY", "test-key")

    class _FakeResp:
        def __init__(self, body):
            self._body = body

        def raise_for_status(self):
            return None

        def json(self):
            return self._body

    class _LoopingClient:
        """Model that requests faq_search on every tool-capable call."""
        def post(self, _url, **kw):
            if "tools" in kw["json"]:
                return _FakeResp({"choices": [{"message": {
                    "content": None,
                    "tool_calls": [{"id": "c1", "function": {
                        "name": "faq_search", "arguments": '{"query": "vpn"}'}}]}}]})
            return _FakeResp({"choices": [{"message": {
                "content": "grounded answer", "tool_calls": None}}]})

    usage.reset_for_tests()
    sessions._sessions.clear()
    session = sessions.get("loop-regression")
    reply, _w, _c, meta = orchestrator.handle_message(
        session, "loop-regression", "vpn problem", client=_LoopingClient())
    assert reply == "grounded answer"
    assert meta["route"] == "llm"
    assert 1 <= meta["provider_calls"] <= config.MAX_MODEL_CALLS_PER_TURN


def test_typed_question_reaches_model_with_current_phone_records(monkeypatch):
    monkeypatch.setattr(config, "ILMU_API_KEY", "test-key")
    usage.reset_for_tests()
    captured = []

    def fake_chat(self, messages, model, **kwargs):
        captured.extend(messages)
        return {"content": "Check the latest record.", "tool_calls": []}

    monkeypatch.setattr(orchestrator.ProviderCall, "chat", fake_chat)
    question = "Why is it offline?"
    response = client.post("/api/chat", json={
        "session_id": "kina-context-test", "message": question,
        "farm_context": {"snapshot": {"scope": "Pond 2", "simulated": True}},
    })
    assert response.status_code == 200
    assert "Your name is Kina." in captured[0]["content"]
    assert captured[-1]["role"] == "user"
    assert "Pond 2" in captured[-1]["content"]
    assert question in captured[-1]["content"]
