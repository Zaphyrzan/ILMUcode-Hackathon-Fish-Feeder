"""AskKina FastAPI service — two-lane orchestrator for the IKAN workplace assistant.

Lane 1 (deterministic): form submissions are validated and executed without
any LLM call. Lane 2 (conversational): free text goes through the ILMU
tool-calling loop with local FAQ RAG.

Run:  uvicorn askkina.api:app --reload   (from services/)
"""
import uuid

from fastapi import FastAPI
from pydantic import BaseModel

from . import orchestrator, sessions, workflows

app = FastAPI(title="AskKina", version="2.0.0")


# --- request / response models --------------------------------------------

class ChatRequest(BaseModel):
    session_id: str
    message: str = ""
    form_submission: dict | None = None


class ChatResponse(BaseModel):
    reply: str
    widget: dict | None = None
    citations: list[dict] = []
    metadata: dict = {}


# --- endpoints --------------------------------------------------------------

@app.get("/api/health")
def health():
    return {"status": "ok", "workflows": list(workflows.WORKFLOWS.keys())}


@app.post("/api/chat", response_model=ChatResponse)
def chat(request: ChatRequest):
    session = sessions.get(request.session_id)

    # ---- Lane 1: deterministic form submission ($0 AI cost) --------------
    if request.form_submission:
        workflow_name = request.form_submission.get("workflow") or session.get("workflow")
        widget, reply, meta = workflows.submit_workflow(
            workflow_name, request.form_submission.get("values", {})
        )
        if widget and widget["type"] == "confirmation_card":
            # Form completed: clear the active workflow state.
            session["workflow"] = None
            session["form_values"] = {}
        sessions.remember(session, "user", "[submitted form]")
        sessions.remember(session, "assistant", reply)
        return ChatResponse(reply=reply, widget=widget, metadata=meta)

    # ---- Lane 2: free text through the ILMU orchestrator -----------------
    reply, widget, citations, meta = orchestrator.handle_message(session, request.message)
    sessions.remember(session, "user", request.message)
    sessions.remember(session, "assistant", reply or "")
    return ChatResponse(reply=reply, widget=widget, citations=citations, metadata=meta)


@app.get("/api/profile")
def profile():
    """Serves the AskKina profile picture used in the chat UI."""
    import os
    from fastapi.responses import FileResponse
    path = os.environ.get("ASKKINA_PROFILE")  # set by .env / README instructions
    if path and os.path.exists(path):
        return FileResponse(path, media_type="image/jpeg")
    return {"error": "no profile image configured"}
