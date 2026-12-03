"""AskKina backend configuration.

Reads from environment variables with safe defaults for local development.
The ILMU API key is server-side only; the mobile app never sees it.
"""
import os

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

# --- Server ---------------------------------------------------------------
HOST = os.environ.get("HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", "8787"))
