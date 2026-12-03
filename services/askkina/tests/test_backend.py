"""Offline tests for the AskKina backend.

Covers: RAG relevance, the deterministic workflow lane (validation,
confirmation, zero LLM calls), session persistence across a mid-form
side question, and the orchestrator's no-key FAQ fallback.
"""
import os
import sys

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from askkina import rag, sessions, workflows  # noqa: E402
from askkina.api import app  # noqa: E402

client = TestClient(app)


# --- RAG --------------------------------------------------------------------

def test_faq_search_finds_bluetooth_article():
    hits = rag.index.search("how do I connect the bluetooth hub")
    assert hits, "expected at least one hit"
    assert hits[0]["id"] == "bluetooth-pairing"
    assert len(hits[0]["title"]) > 0 and "score" in hits[0]


def test_faq_search_top_k_and_shape():
    hits = rag.index.search("password account reset vpn certificate")
    assert len(hits) <= 3
    for hit in hits:
        assert set(hit) >= {"id", "title", "category", "snippet", "score"}


# --- Lane 1: deterministic workflows ---------------------------------------

def test_start_workflow_widget():
    widget = workflows.start_workflow("it_ticket")
    assert widget["type"] == "form"
    assert any(f["type"] == "dropdown" for f in widget["fields"])


def test_form_validation_rejects_empty_required_fields():
    widget, reply, meta = workflows.submit_workflow("it_ticket", {})
    assert widget["type"] == "form"
    assert widget["errors"]
    assert "required" in widget["errors"][0]
    assert meta["model"] is None  # no LLM involved


def test_it_ticket_confirmation_card():
    widget, reply, meta = workflows.submit_workflow("it_ticket", {
        "category": "Network/VPN", "title": "VPN drops",
        "description": "VPN drops every few minutes", "urgency": "Normal",
    })
    assert widget["type"] == "confirmation_card"
    assert widget["items"][0][1].startswith("IT-")
    assert meta["route"] == "workflow" and meta["model"] is None


# --- API end-to-end ---------------------------------------------------------

def test_health():
    assert client.get("/api/health").json()["status"] == "ok"


def test_form_submit_via_api_clears_workflow_state():
    sid = "test-form"
    r1 = client.post("/api/chat", json={
        "session_id": sid, "message": "submit an IT ticket",
    })
    # Lane 2 may fall back to FAQ when no key is set; the widget only comes
    # from a real LLM tool call, so drive the workflow lane directly.
    session = sessions.get(sid)
    session["workflow"] = "it_ticket"
    r2 = client.post("/api/chat", json={
        "session_id": sid, "message": "",
        "form_submission": {"workflow": "it_ticket", "values": {
            "category": "Hardware", "title": "Laptop fan",
            "description": "Fan is loud", "urgency": "Low"}},
    })
    body = r2.json()
    assert body["widget"]["type"] == "confirmation_card"
    assert body["metadata"]["model"] is None
    assert sessions.get(sid)["workflow"] is None  # cleared after completion


def test_mid_form_side_question_keeps_workflow(monkeypatch):
    # Force the offline fallback so the suite never touches the live API,
    # even when a developer's .env has a real key configured.
    monkeypatch.setattr("askkina.config.ILMU_API_KEY", "")
    sid = "test-side-offline"
    session = sessions.get(sid)
    session["workflow"] = "leave_request"
    r = client.post("/api/chat", json={
        "session_id": sid, "message": "how many leave days carry over?",
    })
    body = r.json()
    # Fallback route when no API key: still answers from FAQ…
    assert body["metadata"]["route"] == "faq_fallback"
    # …and the active form survives the side question.
    assert sessions.get(sid)["workflow"] == "leave_request"
    hits = body["citations"]
    assert hits and hits[0]["id"] == "leave-request"


def test_missing_session_id_rejected():
    r = client.post("/api/chat", json={"message": "hi"})
    assert r.status_code == 422
