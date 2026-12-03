"""Lane 2 — ILMUCode Conversational Orchestrator.

Free-text turns go through the tool-calling loop:
  1. Send system instruction + recent history + tool declarations to ILMU.
  2. If the model returns a function call, execute it locally
     (faq_search or start_workflow) and feed the result back.
  3. Repeat until the model answers in plain text (max 3 tool hops).

Uses the OpenAI-compatible chat-completions shape over httpx so the
prototype has no SDK dependency.
"""
import time

import httpx

from . import config, rag, sessions, workflows

SYSTEM_INSTRUCTION = """You are AskKina, the internal workplace productivity assistant for the IKAN Feeder app.

Rules:
- Ground every policy/process answer in the faq_search results. Never invent company policies. If the FAQ results do not cover the question, say so and suggest raising an IT ticket.
- When the user wants to perform an action (IT ticket, leave request, room booking), call start_workflow(workflow_name) instead of explaining the form yourself.
- Keep replies short and scannable: at most 4 bullet points, no headers.
- When an answer comes from the knowledge base, cite the FAQ title in square brackets, e.g. [VPN won't connect or drops repeatedly].
- Be warm but efficient. You are chatting on a phone in the field."""

TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "faq_search",
            "description": "Search the internal FAQ knowledge base. Use for any policy, process or troubleshooting question before answering.",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Search keywords from the user's question"}
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "start_workflow",
            "description": "Start an interactive workflow form. Call when the user wants to submit an IT ticket, request leave, or book a meeting room.",
            "parameters": {
                "type": "object",
                "properties": {
                    "workflow_name": {"type": "string",
                                      "enum": ["it_ticket", "leave_request", "room_booking"]}
                },
                "required": ["workflow_name"],
            },
        },
    },
]


class EscalatedError(Exception):
    """Raised internally when we should retry with the escalation model."""


def _chat(messages, model, client):
    """One chat-completions call. Returns the assistant message dict."""
    response = client.post(
        f"{config.ILMU_BASE_URL}/chat/completions",
        timeout=30,
        json={
            "model": model,
            "messages": messages,
            "max_tokens": 400,
            "tools": TOOLS,
        },
    )
    response.raise_for_status()
    return response.json()["choices"][0]["message"]


def _run_tool(name, arguments, session):
    """Execute a model-requested tool locally. Returns (result_text, widget)."""
    if name == "faq_search":
        hits = rag.index.search(arguments.get("query", ""))
        if not hits:
            return "No FAQ articles matched. Tell the user you have no guide for this and suggest an IT ticket.", None
        snippets = "\n\n".join(
            f"[{h['title']}] (category: {h['category']})\n{h['snippet']}" for h in hits
        )
        return snippets, hits  # hits doubles as the citations payload
    if name == "start_workflow":
        workflow_name = arguments.get("workflow_name")
        widget = workflows.start_workflow(workflow_name)
        if widget:
            session["workflow"] = workflow_name  # remember the active form
            return f"Form for {workflow_name} started. Show the form widget to the user and wait for their submission.", widget
        return "Unknown workflow name.", None
    return f"Unknown tool {name}.", None


def handle_message(session, message, client=None):
    """Run the tool-calling loop for one user turn.

    Returns (reply, widget, citations, metadata).
    """
    client = client or httpx.Client(headers={"Authorization": f"Bearer {config.ILMU_API_KEY}"})
    started = time.perf_counter()
    model = config.PRIMARY_MODEL
    route = "llm"
    citations = []

    # System instruction + a reminder of any active workflow so a side
    # question mid-form keeps the form alive in the conversation.
    messages = [{"role": "system", "content": SYSTEM_INSTRUCTION}]
    if session.get("workflow"):
        messages.append({
            "role": "system",
            "content": f"A {session['workflow']} form is currently open and unfilled. Answer side questions briefly, then remind the user the form is still waiting.",
        })
    messages += sessions.recent_history(session)
    messages.append({"role": "user", "content": message})

    if not config.ILMU_API_KEY:
        # No key configured: fail soft with FAQ-only behaviour so the
        # prototype still demos offline.
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        hits = rag.index.search(message)
        if hits:
            top = hits[0]
            reply = (f"[{top['title']}]\n{top['snippet']}\n\nSet ILMU_API_KEY to enable "
                     f"the conversational orchestrator.")
            return reply, None, hits, {"model": None, "route": "faq_fallback", "latency_ms": elapsed_ms}
        return (
            "I'm offline right now. Set ILMU_API_KEY on the server to enable "
            "conversations, or raise an IT ticket for urgent issues.",
            None,
            [],
            {"model": None, "route": "faq_fallback", "latency_ms": elapsed_ms},
        )

    widget = None
    try:
        for _ in range(3):  # max tool hops per turn
            try:
                assistant = _chat(messages, model, client)
            except (httpx.HTTPError, KeyError, IndexError):
                if model == config.PRIMARY_MODEL and config.ESCALATION_MODEL:
                    # Primary failed: escalate and retry once.
                    model = config.ESCALATION_MODEL
                    route = "llm_escalated"
                    assistant = _chat(messages, model, client)
                else:
                    raise

            tool_calls = assistant.get("tool_calls") or []
            if not tool_calls:
                return assistant.get("content", ""), widget, citations, _meta(model, route, started)

            # Feed every tool call back as a tool role message.
            messages.append(assistant)
            for call in tool_calls:
                import json as _json
                arguments = _json.loads(call["function"]["arguments"] or "{}")
                result, payload = _run_tool(call["function"]["name"], arguments, session)
                if call["function"]["name"] == "faq_search":
                    citations = payload or []
                if isinstance(payload, dict) or payload is None:
                    widget = widget or payload
                messages.append({
                    "role": "tool",
                    "tool_call_id": call["id"],
                    "content": result if isinstance(result, str) else str(result),
                })
    except (httpx.HTTPError, KeyError, IndexError):
        return (
            "Sorry, the assistant service is unreachable right now. "
            "Try again shortly, or phone the IT hotline for urgent issues.",
            None,
            [],
            _meta(model, "llm_error", started),
        )

    return ("I got tangled in tool calls — please rephrase."), None, citations, _meta(model, route, started)


def _meta(model, route, started):
    return {"model": model, "route": route,
            "latency_ms": int((time.perf_counter() - started) * 1000)}


def escalate_for_complexity(message, session, client):
    """Optional: rerun a turn on the escalation model when the primary
    answer looks thin. Kept simple: the orchestrator escalates on model
    failure; complexity-based escalation is a one-line switch here.
    """
    raise NotImplementedError  # not wired by default; documented in README
