"""In-memory session store.

Each session keeps: recent chat history, the active workflow (so a side
question mid-form doesn't lose the form) and the fields collected so far.
A dict is enough for a prototype; swap for Redis/SQLite for production.
"""
from . import config

_sessions = {}


def get(session_id):
    """Return the session, creating it on first use."""
    if session_id not in _sessions:
        _sessions[session_id] = {
            "history": [],        # [{"role": "user"|"assistant", "content": str}]
            "workflow": None,     # active workflow name, e.g. "it_ticket"
            "form_values": {},    # fields collected before submission
        }
    return _sessions[session_id]


def remember(session, role, content):
    session["history"].append({"role": role, "content": content})
    # Keep only the most recent turns to bound prompt size.
    session["history"] = session["history"][-config.HISTORY_TURNS * 2:]


def recent_history(session):
    """History trimmed to the configured number of turns."""
    return session["history"][-config.HISTORY_TURNS * 2:]
