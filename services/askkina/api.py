"""AskKina FastAPI service — two-lane orchestrator for the IKAN workplace assistant.

Lane 1 (deterministic): form submissions are validated and executed without
any LLM call. Lane 2 (conversational): free text goes through the ILMU
tool-calling loop with local FAQ RAG, quota checks and rate limits.

Run:  uvicorn askkina.api:app --reload   (from services/)
"""
import logging
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from . import config, orchestrator, rag, sessions, usage, workflows

# --- structured logging --------------------------------------------------------
# Format: timestamp, level, logger, message plus a JSON-ish extras block
# (request_id, session, endpoint, status, duration_ms, model, fallback,
# error category). Secrets (API keys, auth headers), form payloads and
# full conversations are deliberately never logged.
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s | %(extras)s",
)
logger = logging.getLogger("askkina")


class _ExtraLogRecord(logging.LogRecord):
    """Render record.extras dict; absent keys print as '-'."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        extras = getattr(self, "__dict__", {}).get("extra", {})
        self.extras = " ".join(f"{k}={v}" for k, v in extras.items()) or "-"


logging.setLogRecordFactory(_ExtraLogRecord)


@asynccontextmanager
async def lifespan(_app):
    # A lightweight sweeper thread drops expired sessions. Daemon so it
    # never blocks shutdown; errors are contained per-iteration.
    import threading

    stop = threading.Event()

    def sweep_loop():
        while not stop.wait(300):
            try:
                sessions.sweep()
            except Exception:  # noqa: BLE001 - sweeper must never die
                logger.warning("session sweep failed", extra={"category": "internal"})

    thread = threading.Thread(target=sweep_loop, daemon=True, name="session-sweeper")
    thread.start()
    yield
    stop.set()
    orchestrator.close_client()


app = FastAPI(title="AskKina", version="2.0.0", lifespan=lifespan)


# --- request / response models -------------------------------------------------

SessionId = Field(
    min_length=1,
    max_length=config.MAX_SESSION_ID_LENGTH,
    description="Opaque client-generated conversation id.",
)


class ChatRequest(BaseModel):
    session_id: str = SessionId
    message: str = Field(default="", max_length=config.MAX_MESSAGE_LENGTH)
    form_submission: dict | None = Field(default=None)

    @field_validator("session_id")
    @classmethod
    def _session_id_shape(cls, value):
        # Printable ASCII/word chars only: blocks path tricks and weird keys.
        import re

        if not re.fullmatch(r"[A-Za-z0-9_-]+", value):
            raise ValueError("session_id may only contain letters, digits, - and _")
        return value

    @field_validator("form_submission")
    @classmethod
    def _form_submission_shape(cls, value):
        if value is None:
            return value
        if len(value) > config.MAX_PAYLOAD_FIELDS:
            raise ValueError("form_submission has too many fields")
        if "values" in value and isinstance(value["values"], dict) and len(value["values"]) > config.MAX_PAYLOAD_FIELDS:
            raise ValueError("form values have too many fields")
        return value


class ChatResponse(BaseModel):
    reply: str
    widget: dict | None = None
    citations: list[dict] = []
    metadata: dict = {}


# --- error responses ------------------------------------------------------------
# Every failure mode returns the same shape: {error: {code, message}}.
# Internal details (tracebacks, provider bodies) stay in logs, not responses.


def _error(status, code, message):
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message}})


@app.exception_handler(RequestValidationError)
async def validation_handler(_request, exc):
    # Collapse pydantic's verbose errors into one consistent public shape.
    return _error(422, "invalid_request", "Request failed validation. Check field lengths and formats.")


@app.exception_handler(Exception)
async def unhandled_handler(request, exc):
    logger.error(
        "unhandled server error",
        extra={
            "category": "internal",
            "endpoint": request.url.path,
            "error_type": type(exc).__name__,
        },
    )
    return _error(500, "internal_error", "Something went wrong on our side. Please try again.")


# --- endpoints --------------------------------------------------------------------


@app.get("/api/health")
def health():
    """Readiness probe — never consumes AI credits.

    `status` stays "ok" when the core service is usable; component flags
    report FAQ/database/AI-configuration state for the UI and deploy checks.
    """
    try:
        rag.index.search("health")
        faq_ok = True
    except Exception:
        faq_ok = False
    db_ok = usage.db_available()
    ai_configured = bool(config.ILMU_API_KEY)
    status = "ok" if (faq_ok and db_ok) else "degraded"
    return {
        "status": status,
        "components": {
            "faq": faq_ok,
            "database": db_ok,
            "ai_configured": ai_configured,
        },
        "daily_ai_remaining": usage.allowance_remaining(),
        "workflows": list(workflows.WORKFLOWS.keys()),
    }


@app.post("/api/chat", response_model=ChatResponse)
def chat(request: Request, body: ChatRequest):
    started = time.perf_counter()
    request_id = uuid.uuid4().hex[:12]

    # --- rate limiting (per-client then global) -------------------------------
    if not usage.rate_allow(f"client:{body.session_id}", config.PER_CLIENT_LIMIT):
        return _log_and_error(
            429, "rate_limited", "Too many requests from this session. Wait a minute and retry.",
            request_id, request, started,
        )
    if not usage.rate_allow("global", config.GLOBAL_LIMIT):
        return _log_and_error(
            503, "rate_limited", "The service is busy right now. Please try again shortly.",
            request_id, request, started,
        )

    session = sessions.get(body.session_id)

    # ---- Lane 1: deterministic form submission ($0 AI cost) ------------------
    if body.form_submission:
        workflow_name = body.form_submission.get("workflow") or session.get("workflow")
        if workflow_name not in workflows.WORKFLOWS:
            return _log_and_error(
                422, "invalid_workflow",
                "Unknown workflow. Supported: " + ", ".join(workflows.WORKFLOWS),
                request_id, request, started, body.session_id,
            )
        widget, reply, meta = workflows.submit_workflow(
            workflow_name, body.form_submission.get("values", {})
        )
        if widget and widget["type"] == "confirmation_card":
            # Form completed: clear the active workflow state.
            session["workflow"] = None
            session["form_values"] = {}
        sessions.remember(body.session_id, "user", "[submitted form]")
        sessions.remember(body.session_id, "assistant", reply)
        usage.record_request(body.session_id, meta.get("route", "workflow"), 0)
        _log_turn(request_id, request, started, 200, body.session_id,
                  route="workflow", model=None, provider_calls=0, fallback=False)
        return ChatResponse(reply=reply, widget=widget, metadata=meta)

    # ---- Lane 2: free text through the ILMU orchestrator ----------------------
    if not body.message.strip():
        return _log_and_error(
            422, "invalid_request", "Message is empty. Type a question or submit a form.",
            request_id, request, started, body.session_id,
        )

    reply, widget, citations, meta = orchestrator.handle_message(
        session, body.session_id, body.message
    )
    sessions.remember(body.session_id, "user", body.message)
    sessions.remember(body.session_id, "assistant", reply or "")
    usage.record_request(body.session_id, meta.get("route", "llm"), meta.get("provider_calls", 0))
    _log_turn(request_id, request, started, 200, body.session_id,
              route=meta.get("route"), model=meta.get("model"),
              provider_calls=meta.get("provider_calls", 0),
              fallback=meta.get("fallback", False))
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


# --- logging helpers --------------------------------------------------------------


def _log_and_error(status, code, message, request_id, request, started, session_id=None):
    _log_turn(request_id, request, started, status, session_id, route=None,
              model=None, provider_calls=0, fallback=False, category=code)
    return _error(status, code, message)


def _log_turn(request_id, request, started, status, session_id, route, model,
              provider_calls, fallback, category=None):
    duration_ms = int((time.perf_counter() - started) * 1000)
    extras = {
        "request_id": request_id,
        "endpoint": request.url.path,
        "status": status,
        "duration_ms": duration_ms,
        "route": route or "-",
        "model": model or "-",
        "provider_calls": provider_calls,
        "fallback": fallback,
    }
    if session_id:
        extras["session"] = session_id[:8]  # prefix only: minimal identifier
    if category:
        extras["category"] = category
    logger.info("chat turn", extra=extras)
