"""Session store with TTL, bounding and optional SQLite persistence.

Each session keeps: recent chat history, the active workflow (so a side
question mid-form doesn't lose the form) and last-activity time. Sessions
idle longer than SESSION_TTL are dropped on access and by the periodic
sweep; the store is bounded to MAX_SESSIONS with oldest-first eviction.

History is optionally persisted to the state database so conversation
context survives a backend restart. Only role and content strings are
stored — no identifiers beyond the opaque session id, and content is
trimmed to the same bound the orchestrator already enforces.

Identity model limitations (documented for reviewers):
- session_id is a client-generated opaque string with no authentication;
  anyone who can guess or observe an id can continue that conversation.
- This is acceptable for a prototype where the endpoint is restricted to
  the team; real deployments need authenticated user ids.
"""
import sqlite3
import threading
import time

from . import config, usage

_sessions = {}
_lock = threading.Lock()


def _schema(conn):
    conn.execute(
        """CREATE TABLE IF NOT EXISTS session_history (
               session_id TEXT NOT NULL,
               seq INTEGER NOT NULL,
               role TEXT NOT NULL,
               content TEXT NOT NULL,
               PRIMARY KEY (session_id, seq)
           )"""
    )
    conn.commit()


def _load_history(session_id):
    """Restore trimmed history for a session after a restart (best effort)."""
    try:
        conn = usage._conn()
        _schema(conn)
        rows = conn.execute(
            "SELECT role, content FROM session_history WHERE session_id = ? ORDER BY seq",
            (session_id,),
        ).fetchall()
        return [{"role": r, "content": c} for r, c in rows][-config.HISTORY_TURNS * 2:]
    except sqlite3.Error:
        return []


def _persist(session_id, role, content):
    """Append one history entry to SQLite (best effort; failures are ignored
    — persistence is a nicety, not a correctness requirement)."""
    try:
        conn = usage._conn()
        _schema(conn)
        seq = conn.execute(
            "SELECT COALESCE(MAX(seq), -1) + 1 FROM session_history WHERE session_id = ?",
            (session_id,),
        ).fetchone()[0]
        conn.execute(
            "INSERT INTO session_history (session_id, seq, role, content) VALUES (?, ?, ?, ?)",
            (session_id, seq, role, content),
        )
        conn.commit()
    except sqlite3.Error:
        pass


def _purge_history(session_id):
    """Delete persisted history (used on TTL expiry so expired sessions
    genuinely start over rather than rehydrating from SQLite)."""
    try:
        conn = usage._conn()
        _schema(conn)
        conn.execute("DELETE FROM session_history WHERE session_id = ?", (session_id,))
        conn.commit()
    except sqlite3.Error:
        pass


def get(session_id):
    """Return the session, creating it (and restoring history) on first use.

    Expired sessions are transparently replaced with fresh ones — the TTL
    also clears their persisted history, since expiry is the privacy bound.
    """
    now = time.monotonic()
    with _lock:
        session = _sessions.get(session_id)
        if session and now - session["last_active"] > config.SESSION_TTL:
            del _sessions[session_id]
            _purge_history(session_id)
            session = None
        if session is None:
            session = {
                "history": _load_history(session_id),
                "workflow": None,      # active workflow name, e.g. "it_ticket"
                "form_values": {},     # fields collected before submission
                "last_active": now,
            }
            _sessions[session_id] = session
            _evict_over_limit()
        session["last_active"] = now
        return session


def _evict_over_limit():
    """Keep at most MAX_SESSIONS entries; evict the least recently active."""
    if len(_sessions) <= config.MAX_SESSIONS:
        return
    overflow = len(_sessions) - config.MAX_SESSIONS
    for key, _ in sorted(_sessions.items(), key=lambda kv: kv[1]["last_active"])[:overflow]:
        del _sessions[key]


def remember(session_id, role, content):
    """Append a turn to the session history (both memory and SQLite).

    Creates the session when it does not exist yet, so ordering with get()
    never silently drops a turn.
    """
    with _lock:
        session = _sessions.get(session_id)
        if session is None:
            session = _sessions[session_id] = {
                "history": [],
                "workflow": None,
                "form_values": {},
                "last_active": time.monotonic(),
            }
        session["history"].append({"role": role, "content": content})
        # Keep only the most recent turns to bound prompt size.
        session["history"] = session["history"][-config.HISTORY_TURNS * 2:]
        _persist(session_id, role, content)


def recent_history(session):
    """History trimmed to the configured number of turns."""
    return session["history"][-config.HISTORY_TURNS * 2:]


def sweep():
    """Drop sessions idle beyond TTL (and clear their persisted history).
    Called periodically from the API layer."""
    now = time.monotonic()
    with _lock:
        expired = [k for k, v in _sessions.items() if now - v["last_active"] > config.SESSION_TTL]
        for k in expired:
            del _sessions[k]
    for k in expired:
        _purge_history(k)
    return len(expired)


def stats():
    """Small health/observability snapshot."""
    with _lock:
        return {"active_sessions": len(_sessions)}
