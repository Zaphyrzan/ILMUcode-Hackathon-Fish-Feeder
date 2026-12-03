# IKAN Feeder — AskKina Workplace Assistant

IKAN Feeder is an offline-first mobile app for fish farmers. Choose a pond feeder, request a portion, and check what happened before sending more feed. Feeding history stays on the phone and can be opened at the pond without internet access.

**AskKina** is the internal productivity assistant inside the app: a chat UI backed by a two-lane orchestrator that answers grounded questions from the FAQ knowledge base and runs interactive workflows (IT tickets, leave requests, room bookings).

**Version 1.2.0** uses a local feeder simulator. You can try the full operator workflow on an Android arm64 phone such as the Poco F3. Physical feeder control over Bluetooth is planned.

## Repository structure

```text
.
├── mobile/                  React Native (Expo) operator app
│   ├── FeederHelp.js        AskKina chat UI: bubbles, widgets, debug drawer
│   ├── assets/askkina.jpeg  AskKina profile picture
│   ├── backend/             SQLite persistence + hub adapter (feeder logic)
│   └── faq.json             Offline FAQ bundled in the app
├── services/askkina/        AskKina backend (Python + FastAPI)
│   ├── api.py               POST /api/chat, GET /api/health
│   ├── orchestrator.py      Lane 2 — ILMU tool-calling loop
│   ├── workflows.py         Lane 1 — deterministic form engine
│   ├── rag.py               Local FAQ retrieval (token-overlap scoring)
│   ├── sessions.py          In-memory session store
│   ├── data/faqs.json       Knowledge base (8 articles)
│   └── tests/               Offline pytest suite
├── firmware/                Future ESP32 firmware
├── docs/                    Documentation
└── .github/workflows/       CI (Node backend tests + AskKina pytest)
```

## Technology stack

| Layer | Technology |
| --- | --- |
| Mobile app | React Native 0.88, Expo SDK 58, expo-sqlite |
| Chatbot backend | Python 3.12+, FastAPI, uvicorn, httpx |
| LLM | ILMU `ilmu-glm-5.3-flash` (primary) → `ilmu-glm-5.3` (escalation) |
| Retrieval | Local RAG over `faqs.json` (BM25-style token overlap, no embeddings) |
| Tooling | GitHub Actions CI, pytest |

## System architecture

```mermaid
flowchart TB
    subgraph Frontend["📱 React Native chat UI"]
        UI[FeederHelp.js<br/>bubbles · widgets · debug drawer]
    end

    subgraph Backend["🐍 FastAPI orchestrator (services/askkina)"]
        API[POST /api/chat]
        SESS[(Session store<br/>history + active form)]
        RAG[FAQ RAG<br/>data/faqs.json]
        WF[Lane 1<br/>Deterministic workflow engine]
        ORCH[Lane 2<br/>ILMU tool-calling loop]
    end

    ILMU[["ILMU API<br/>ilmu-glm-5.3-flash<br/>↳ escalate: ilmu-glm-5.3"]]

    UI -->|message / form_submission| API
    API -->|form submitted| WF
    WF -->|validate + mock action<br/>confirmation card · $0 AI cost| UI
    API -->|free text| ORCH
    ORCH <-->|history + tools| SESS
    ORCH -->|faq_search query| RAG
    RAG -->|top-3 snippets + scores| ORCH
    ORCH <-->|system + history + tool calls| ILMU
    ORCH -->|reply + citations + metadata| UI
```

**Two-lane orchestration** is the core pattern:

- **Lane 1 — deterministic workflows.** Form submissions are validated and executed (mock IT ticket, leave request, room booking) with zero LLM calls: `metadata: {route: "workflow", model: null}`.
- **Lane 2 — conversational.** Free text goes to ILMU with two tools declared: `faq_search` (local retrieval; top-3 snippets are fed back so the answer is grounded and cited) and `start_workflow` (returns the form widget and stores the active workflow). If the primary model fails, the turn retries once on the escalation model.

The session store keeps history and the active form per `session_id`, so a side question mid-form doesn't lose the form. The `ILMU_API_KEY` lives only server-side; without it the backend degrades to FAQ-fallback answers so demos still work offline.

## Run it

**1. Backend** (Python 3.12+):

```powershell
cd services
pip install -r askkina/requirements.txt
copy ..\.env.example ..\.env      # then set ILMU_API_KEY
python -m uvicorn askkina.api:app --port 8787
```

Health check: `curl http://127.0.0.1:8787/api/health`

**2. Mobile app** (Node 24.3+):

```powershell
cd mobile
npm install
# point the app at the backend (LAN IP reachable from the phone)
set EXPO_PUBLIC_HELP_URL=http://192.168.x.x:8787/api/chat
npx expo start
```

Open in Expo Go on Android and open the **AskKina** help screen. Run `python -m pytest askkina/tests -q` (from `services/`) for the backend test suite.

## Demo scenarios

### 1. FAQ question with citation

> **You:** My VPN isn't working
>
> **AskKina:** First check that you are on a network with internet access, then reconnect from the VPN client. If it still fails, switch server region… Persistent failures usually mean your account certificate expired. 📎 *[VPN won't connect or drops repeatedly]*

The orchestrator calls `faq_search("vpn not working")`, feeds the top-3 snippets to ILMU, and the grounded answer comes back with citation badges and `metadata: {model: "ilmu-glm-5.3-flash", route: "llm"}`. The debug drawer (⌘ button) shows the retrieved snippets with scores.

### 2. End-to-end form workflow (Lane 1, $0 AI cost)

> **You:** Submit an IT ticket
>
> **AskKina:** *(form card: Issue type, Short summary, What happened?, Urgency)*
>
> **You:** *fills the form → Submit*
>
> **AskKina:** ✓ **Ticket created** — Ticket ID `IT-1043`, Issue type Network/VPN, Urgency Normal, Summary "VPN drops". You'll receive email updates.

The LLM's only involvement is recognising the intent and calling `start_workflow("it_ticket")`. The submission itself is pure Lane 1: server-side validation, a mock ticket id, and a confirmation card — `metadata: {route: "workflow", model: null, ticket_id: "IT-1043"}`.

### 3. Mid-form side question without losing the form

> **You:** Apply for leave *(leave-request form appears)*
>
> **You:** Wait — how many leave days carry over?
>
> **AskKina:** Up to 5 unused days carry over to March. 📎 *[Applying for annual leave]* — Your leave form is still open below.
>
> **You:** *(fills the still-open form → Submit)*
>
> **AskKina:** ✓ **Leave request submitted**

The session keeps `workflow: "leave_request"` while the side question runs through Lane 2; the system prompt reminds ILMU a form is open, and the form stays in the chat until submitted.

## Try a feed

Tap **Connect to demo hub → Demo feeder**. Enter **20 g**, tap **Review feed**, and confirm. Open **History** to see the requested portion and cycle result.

To try connection recovery, select **Drop next reply** before confirming another feed. History shows **Result unknown** because the feeder may already have run. Reconnect to the demo hub and watch the same entry update to **Cycle completed**.

## Build the Android APK from source

On Windows, use Node.js 24.3 or later in the 24.x line, a JDK, and the Android SDK configured for local builds. From the repository root, run these commands in PowerShell:

```powershell
cd mobile
npm ci
npx expo prebuild --platform android --no-install
cd android
.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Copy `mobile/android/app/build/outputs/apk/release/app-release.apk` to your phone and follow the installation steps below. This produces a standalone internal build that runs without a development server.

## Install on Android

1. Copy the project's APK to your phone. If you cloned the source, you can build it with the commands above.
2. Open the APK from **Files** or **Downloads** and tap **Install**. If Android prompts for permission, allow that file manager to install the APK.
3. Open **IKAN Feeder** from the app drawer. The simulator and the English and Bahasa Melayu help guides work offline; AskKina chat needs the backend URL.

## Security notes

- `ILMU_API_KEY` is server-side only; the app receives just `EXPO_PUBLIC_HELP_URL`.
- Ask users not to include names or passwords in questions (in-app notice).
- For production: put the backend behind HTTPS, move the session store to Redis/SQLite, and add per-user rate limits.
