"""Offline tests for the AskKina backend (farm edition).

Covers: RAG relevance over the bilingual farm knowledge base, the
deterministic workflow lane (validation, confirmation, zero LLM calls),
session persistence across a mid-form side question, and the
orchestrator's no-key FAQ fallback.

See test_farm.py for farm-specific integration coverage and
test_hardening.py for reliability/cost controls.
"""
import os
import sys

from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from askkina import rag, sessions, workflows  # noqa: E402
from askkina.api import app  # noqa: E402

client = TestClient(app)


# --- RAG --------------------------------------------------------------------

def test_faq_search_finds_bluetooth_article():
    hits = rag.index.search("why can't I find the hub")
    assert hits, "expected at least one hit"
    assert hits[0]["id"] == "hub"
    assert len(hits[0]["title"]) > 0 and "score" in hits[0]


def test_faq_search_matches_across_languages():
    # A distinctive Bahasa Melayu query matches the schedules article whose
    # BM phrasing is closest — retrieval indexes both languages.
    hits = rag.index.search("jadual berfungsi selepas saya beredar")
    assert hits
    assert hits[0]["id"] == "schedules"


def test_faq_search_top_k_and_shape():
    hits = rag.index.search("feeder offline broken schedule")
    assert len(hits) <= 3
    for hit in hits:
        assert set(hit) >= {"id", "title", "category", "snippet", "score"}


# --- Lane 1: deterministic workflows ---------------------------------------

def test_start_workflow_widget():
    widget = workflows.start_workflow("report_issue")
    assert widget["type"] == "form"
    assert any(f["type"] == "dropdown" for f in widget["fields"])


def test_form_validation_rejects_empty_required_fields():
    widget, reply, meta = workflows.submit_workflow("report_issue", {})
    assert widget["type"] == "form"
    assert widget["errors"]
    assert "required" in widget["errors"][0]
    assert meta["model"] is None  # no LLM involved


def test_issue_record_confirmation():
    widget, reply, meta = workflows.submit_workflow("report_issue", {
        "pond": "Pond 1", "feeder": "Feeder B",
        "category": "Not dispensing", "description": "Nothing came out this morning.",
    })
    assert widget["type"] == "issue_record"
    assert widget["report_id"].startswith("FR-")
    assert meta["route"] == "workflow" and meta["model"] is None


# --- API end-to-end ---------------------------------------------------------

def test_health():
    assert client.get("/api/health").json()["status"] in ("ok", "degraded")


def test_form_submit_via_api_clears_workflow_state():
    sid = "test-form"
    session = sessions.get(sid)
    session["workflow"] = "report_issue"
    r2 = client.post("/api/chat", json={
        "session_id": sid, "message": "",
        "form_submission": {"workflow": "report_issue", "values": {
            "pond": "Pond 2", "feeder": "Feeder C",
            "category": "Offline / unreachable", "description": "Shows offline for two days."}},
    })
    body = r2.json()
    assert body["widget"]["type"] == "issue_record"
    assert body["metadata"]["model"] is None
    assert sessions.get(sid)["workflow"] is None  # cleared after completion


def test_mid_form_side_question_keeps_workflow(monkeypatch):
    # Force the offline fallback so the suite never touches the live API,
    # even when a developer's .env has a real key configured.
    monkeypatch.setattr("askkina.config.ILMU_API_KEY", "")
    sid = "test-side-offline"
    session = sessions.get(sid)
    session["workflow"] = "report_issue"
    r = client.post("/api/chat", json={
        "session_id": sid, "message": "apa maksud offline pada penabur?",
    })
    body = r.json()
    # Fallback route when no API key: still answers from the farm FAQ…
    assert body["metadata"]["route"] == "faq_fallback"
    # …and the active form survives the side question.
    assert sessions.get(sid)["workflow"] == "report_issue"
    hits = body["citations"]
    assert hits and hits[0]["id"] == "feeder-offline"
