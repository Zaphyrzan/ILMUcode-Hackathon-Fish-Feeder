"""Persistent usage accounting and rate limiting.

Two SQLite tables back this module (single-instance deployment, no extra
services):

- usage:  per-UTC-day counters. The daily row counts provider requests
  (including retries and escalation attempts) against the configured
  allowance and survives restarts.
- request_log: one row per processed request with timestamps, route and
  provider-call counts — enough to audit spend without storing any user
  content (see api.py's structured logging for request-level detail).

All access goes through a single connection guarded by a lock; writes are
tiny and infrequent, so blocking is negligible.
"""
import sqlite3
import threading
import time
from datetime import datetime, timezone

from . import config

_connection = None
_lock = threading.Lock()


def _conn():
    """Lazily open (and migrate) the state database."""
    global _connection
    if _connection is None:
        _connection = sqlite3.connect(config.STATE_DB, check_same_thread=False)
        _connection.execute(
            """CREATE TABLE IF NOT EXISTS usage (
                   day TEXT PRIMARY KEY,
                   provider_calls INTEGER NOT NULL DEFAULT 0
               )"""
        )
        _connection.execute(
            """CREATE TABLE IF NOT EXISTS request_log (
                   id INTEGER PRIMARY KEY AUTOINCREMENT,
                   ts TEXT NOT NULL,
                   session_id TEXT NOT NULL,
                   route TEXT NOT NULL,
                   provider_calls INTEGER NOT NULL DEFAULT 0
               )"""
        )
        _connection.commit()
    return _connection


def reset_for_tests():
    """Point the store at a fresh in-memory database (test isolation)."""
    global _connection
    with _lock:
        if _connection is not None:
            _connection.close()
        _connection = sqlite3.connect(":memory:", check_same_thread=False)
        _connection.execute(
            "CREATE TABLE IF NOT EXISTS usage ("
            "day TEXT PRIMARY KEY, provider_calls INTEGER NOT NULL DEFAULT 0)"
        )
        _connection.execute(
            "CREATE TABLE IF NOT EXISTS request_log ("
            "id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, "
            "session_id TEXT NOT NULL, route TEXT NOT NULL, "
            "provider_calls INTEGER NOT NULL DEFAULT 0)"
        )
        _connection.commit()


def _today():
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def daily_provider_calls():
    """Provider calls consumed today (UTC)."""
    with _lock:
        row = _conn().execute(
            "SELECT provider_calls FROM usage WHERE day = ?", (_today(),)
        ).fetchone()
    return row[0] if row else 0


def allowance_remaining():
    return max(0, config.DAILY_AI_ALLOWANCE - daily_provider_calls())


def reserve_provider_calls(count):
    """Atomically add `count` provider calls to today's usage.

    Returns False when the daily allowance would be exceeded — the caller
    should then fall back to local FAQ retrieval instead of calling ILMU.
    """
    with _lock:
        conn = _conn()
        row = conn.execute(
            "SELECT provider_calls FROM usage WHERE day = ?", (_today(),)
        ).fetchone()
        used = row[0] if row else 0
        if used + count > config.DAILY_AI_ALLOWANCE:
            return False
        conn.execute(
            """INSERT INTO usage (day, provider_calls) VALUES (?, ?)
               ON CONFLICT(day) DO UPDATE SET provider_calls = provider_calls + ?""",
            (_today(), count, count),
        )
        conn.commit()
    return True


def record_request(session_id, route, provider_calls):
    """Append one request-level row for auditing (no user content)."""
    with _lock:
        conn = _conn()
        conn.execute(
            "INSERT INTO request_log (ts, session_id, route, provider_calls) VALUES (?, ?, ?, ?)",
            (datetime.now(timezone.utc).isoformat(), session_id, route, provider_calls),
        )
        conn.commit()


def db_available():
    """Health probe: can we read/write the state database?"""
    try:
        with _lock:
            _conn().execute("SELECT 1 FROM usage LIMIT 1").fetchone()
        return True
    except sqlite3.Error:
        return False


# --- sliding-window rate limiting -------------------------------------------
# Bounded per-key deque of timestamps; small memory, no external service.
from collections import defaultdict, deque  # noqa: E402

_windows = defaultdict(deque)


def _prune(key, now, window):
    queue = _windows.get(key)
    if queue is None:
        return
    while queue and queue[0] <= now - window:
        queue.popleft()


def rate_allow(key, limit):
    """Sliding 60s window limiter. Returns True when the request is allowed.

    A fixed `limit` of 0 disables limiting for that key.
    """
    if limit <= 0:
        return True
    now = time.monotonic()
    with _lock:
        _prune(key, now, 60)
        queue = _windows.get(key)
        if queue is None:
            queue = _windows[key] = deque()
        if len(queue) >= limit:
            return False
        queue.append(now)
        # Bound the number of tracked keys so a flood of unique sessions
        # can't grow memory without limit.
        if len(_windows) > 1000:
            stale = [k for k, q in _windows.items() if not q or q[-1] <= now - 60]
            for k in stale:
                del _windows[k]
    return True
