# AskKina backend

FastAPI service powering the AskKina chat: two-lane orchestration (deterministic workflows + ILMU LLM turns with local FAQ RAG). See the root README for the architecture.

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

## Tests

```powershell
cd services
python -m pytest askkina/tests -q     # offline, no ILMU credits used
python -m ruff check askkina
```
