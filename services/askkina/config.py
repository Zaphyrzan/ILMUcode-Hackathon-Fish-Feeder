"""AskKina backend configuration.

Reads from environment variables with safe defaults for a small hackathon
deployment (three users, RM20 AI credit). The .env file at the repo root is
loaded automatically in local development and overrides inherited env vars.
The ILMU API key is server-side only; the mobile app never sees it.
"""
import os


# --- load the repo-root .env file (KEY=VALUE lines) if present -------------
def _load_dotenv():
    path = os.path.join(os.path.dirname(__file__), "..", "..", ".env")
    try:
        with open(path, encoding="utf-8") as fh:
            for line in fh:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    key, _, value = line.partition("=")
                    # .env wins over inherited environment variables so a
                    # stale shell/machine variable can't break the service.
                    os.environ[key.strip()] = value.strip()
    except FileNotFoundError:
        pass


_load_dotenv()


def _int(name, default):
    try:
        return int(os.environ.get(name, "") or default)
    except ValueError:
        return default


# --- LLM provider ---------------------------------------------------------
ILMU_API_KEY = os.environ.get("ILMU_API_KEY", "")
ILMU_BASE_URL = os.environ.get("ILMU_BASE_URL", "https://api.ilmu.ai/v1")
PRIMARY_MODEL = os.environ.get("ASKKINA_PRIMARY_MODEL", "ilmu-glm-5.3-flash")
# Escalation model for complex questions or primary-model failure.
ESCALATION_MODEL = os.environ.get("ASKKINA_ESCALATION_MODEL", "ilmu-glm-5.3")

# --- RAG ------------------------------------------------------------------
FAQ_PATH = os.path.join(os.path.dirname(__file__), "data", "faqs.json")
FAQ_TOP_K = 3          # snippets fed back to the model / shown in the UI
HISTORY_TURNS = 8      # chat messages sent as context (keeps prompts small)

# --- Usage and cost controls (hackathon budget: RM20) ----------------------
# Daily allowance of provider (ILMU) requests, counting retries and
# escalation attempts. Persists across restarts via SQLite.
DAILY_AI_ALLOWANCE = _int("ASKKINA_DAILY_AI_ALLOWANCE", 100)
# Provider calls per single user turn (initial + tool hops + escalation).
MAX_MODEL_CALLS_PER_TURN = _int("ASKKINA_MAX_MODEL_CALLS_PER_TURN", 4)
# Provider-side timeout per call (seconds) — also a cancellation deadline.
AI_CALL_TIMEOUT = float(os.environ.get("ASKKINA_AI_CALL_TIMEOUT", "30"))
# Hard cap on completion tokens requested from the provider.
MAX_OUTPUT_TOKENS = _int("ASKKINA_MAX_OUTPUT_TOKENS", 400)
# Monotonic backoff for bounded retries on transient provider errors (s).
AI_RETRY_BACKOFF = float(os.environ.get("ASKKINA_AI_RETRY_BACKOFF", "0.5"))
AI_MAX_RETRIES = _int("ASKKINA_AI_MAX_RETRIES", 1)

# --- Rate limiting ----------------------------------------------------------
# Per-client (session) and global request limits per minute.
PER_CLIENT_LIMIT = _int("ASKKINA_PER_CLIENT_LIMIT", 20)
GLOBAL_LIMIT = _int("ASKKINA_GLOBAL_LIMIT", 60)
# Maximum chat requests being processed by the AI lane at the same time.
MAX_CONCURRENT_AI = _int("ASKKINA_MAX_CONCURRENT_AI", 3)

# --- Input validation -------------------------------------------------------
MAX_MESSAGE_LENGTH = _int("ASKKINA_MAX_MESSAGE_LENGTH", 2000)
MAX_SESSION_ID_LENGTH = _int("ASKKINA_MAX_SESSION_ID_LENGTH", 64)
MAX_PAYLOAD_FIELDS = _int("ASKKINA_MAX_PAYLOAD_FIELDS", 20)

# --- Sessions ---------------------------------------------------------------
# Sessions idle longer than this many seconds are dropped; the store is also
# bounded to MAX_SESSIONS (oldest evicted first). History persists in SQLite.
SESSION_TTL = _int("ASKKINA_SESSION_TTL", 3600)
MAX_SESSIONS = _int("ASKKINA_MAX_SESSIONS", 500)

# --- Storage -----------------------------------------------------------------
# SQLite file for usage accounting and session history. ":memory:" keeps
# everything in RAM (tests); a path persists across restarts (production).
STATE_DB = os.environ.get("ASKKINA_STATE_DB", "askkina-state.sqlite")

# --- Server ---------------------------------------------------------------
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = _int("PORT", 8787)
