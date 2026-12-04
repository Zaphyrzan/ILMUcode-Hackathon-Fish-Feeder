# AskKina backend

FastAPI service powering the AskKina farm assistant. Routing: farm-status questions are answered from the minimal structured context the phone computes (Route A — zero provider calls); process questions use bilingual FAQ RAG (Route B / tools for Route C); free-text interpretation goes to ILMU with quota controls. See the root README for the architecture.

**Supported farm questions** (Route A, offline): today's farm summary, have-I-fed-today, offline feeders, completed cycles, last feeding time, unresolved feeding attempts, next confirmed schedule, sensor readings — all answered from phone-recorded data, clearly labelled as simulator data in demo builds. **Known limitation:** the LLM lane (Route C) needs internet and consumes quota; the phone's free-text handling falls back to the bundled FAQ when the backend is unreachable. Issue reports are saved locally only — no delivery to a technician exists.

## Run locally

Requires Python 3.12+. From `services/`:

```powershell
python -m pip install -r askkina/requirements.txt
copy ..\.env.example ..\.env      # set ILMU_API_KEY
python -m uvicorn askkina.api:app --host 0.0.0.0 --port 8787
```

`--host 0.0.0.0` lets a phone on the same Wi-Fi reach the service at
`http://<lan-ip>:8787`. Health check: `curl http://127.0.0.1:8787/api/health`.

Configuration comes from environment variables (the `.env` file at the repo
root is loaded automatically in local development — see `..\.env.example`):

| Variable | Purpose |
| --- | --- |
| `ILMU_API_KEY` | LLM credentials — **server-side only**, never in the APK |
| `ILMU_BASE_URL` | LLM endpoint (default `https://api.ilmu.ai/v1`) |
| `ASKKINA_PRIMARY_MODEL` / `ASKKINA_ESCALATION_MODEL` | model routing |
| `HOST` / `PORT` | bind address (default `127.0.0.1:8787`) |

Without `ILMU_API_KEY` the service still runs and answers from the FAQ
knowledge base (route `faq_fallback`) — useful for offline demos.

## Hosting recommendation (hackathon budget)

**Simplest suitable option: a free-tier platform-as-a-service** that runs a
container or a Python app and terminates HTTPS for you — e.g. Render (free
web service tier), Railway, or Fly.io's small free allowance. The service is
a single stateless FastAPI process, so any of these works:

- **Procfile/start command:** `uvicorn askkina.api:app --host 0.0.0.0 --port $PORT`
  (host must be `0.0.0.0`; the platform injects `PORT`).
- **Environment variables:** `ILMU_API_KEY` (as a platform secret), plus the
  model settings if you want non-defaults.
- **The platform provides HTTPS** at `https://<app>.<platform>.com` — set the
  GitHub repository variable `EXPO_PUBLIC_HELP_URL` to
  `https://<app>.<platform>.com/api/chat` and rebuild the APK.
- The session store is in-memory: restarts clear conversations, which is
  acceptable for a prototype. Rate limiting is not configured — keep the
  endpoint unlisted during the pilot.

**Notes:** the free tiers sleep when idle (first request after a nap takes
~30s; the app's health check will show offline then recover). For the
university demo that trade-off is fine. Avoid deploying raw `localhost`
tunnels (ngrok free URLs change on restart and would force APK rebuilds).

## Reliability and cost controls

The backend hardens the prototype for real use. All knobs live in
`../.env.example` with hackathon-budget defaults:

| Control | Default | Effect |
| --- | --- | --- |
| `ASKKINA_DAILY_AI_ALLOWANCE` | 100 | Provider calls per UTC day (retries + escalations counted); persisted in SQLite, survives restarts. Exhaustion falls back to local FAQ answers — the service never hard-fails on quota. |
| `ASKKINA_PER_CLIENT_LIMIT` / `ASKKINA_GLOBAL_LIMIT` | 20 / 60 per min | Sliding-window rate limits per session and globally |
| `ASKKINA_MAX_CONCURRENT_AI` | 3 | Cap on simultaneous AI-lane turns |
| `ASKKINA_MAX_MODEL_CALLS_PER_TURN` | 4 | Bounded tool hops + escalation per request |
| `ASKKINA_AI_CALL_TIMEOUT` / `ASKKINA_MAX_RETRIES` | 30 s / 1 | Provider deadline and bounded backoff retries |
| `ASKKINA_SESSION_TTL` / `ASKKINA_MAX_SESSIONS` | 1 h / 500 | Idle sessions dropped by a background sweeper; store bounded |
| `ASKKINA_STATE_DB` | `askkina-state.sqlite` | Usage accounting + trimmed session history persist across restarts |

Performance: one shared `httpx` client (connection reuse), FAQ retrieval runs
locally **before** any provider call and its snippets enter the system prompt
(most turns finish in a single provider call with no tool hops).

Observability: every request logs a structured line with request id, endpoint,
status, duration, model, provider-call count and fallback flag. Keys, headers
and conversation content are never logged. `/api/health` reports FAQ,
database and AI-configuration state plus remaining daily allowance — it never
consumes credits.

**Identity limitations (by design for the prototype):** sessions are opaque
client-generated ids with no authentication; anyone who obtains an id can
continue that conversation. History stores only role/content strings for the
trimmed window. For a public launch, put the endpoint behind authenticated
user ids and per-user quotas.

## Tests

```powershell
cd services
python -m pytest askkina/tests -q     # offline, no ILMU credits used
python -m ruff check askkina
```
