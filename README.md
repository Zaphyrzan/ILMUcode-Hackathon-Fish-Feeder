# IKAN Feeder

[![CI](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/ci.yml/badge.svg)](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/ci.yml) [![Android Build](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/android-build.yml/badge.svg)](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/android-build.yml)

IKAN helps pond operators answer a simple question after a connection drops: **did the last feed go through?** The app saves each request on the phone and checks the hub’s records when it reconnects.

**Android 1.2.0 · Internal preview.** The app simulates three feeders across two ponds. You can try feeding, schedules, connection recovery and the AskKina farm assistant offline. The ESP32 Bluetooth transport is integrated and awaits the hub firmware protocol — physical dispensing stays disabled until that contract is captured (see [hardware integration](docs/hardware-integration.md)).

## Download and install the APK

**[Open Android builds](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/android-build.yml)**

1. Sign in to GitHub with an account that can access this repository. Open the latest successful **Android Build** for your branch. Check the commit if you need a specific change.
2. Under **Artifacts**, download the ZIP ending in **arm64-v8a** for an ARM64 phone or **x86_64** for an x86 Android emulator.
3. Extract the ZIP and install its APK. Allow installation from your file manager if prompted.
4. Launch **IKAN Feeder**. The standalone app runs without a laptop or Expo Go.

**Already have a successful run?** Download its artifact directly. Everyone on the team can reuse the same build for 30 days.

**Missing or expired artifact?** Once the workflow is on the default branch, a teammate with write access can select **Android Build → Run workflow**, choose the branch and start a build. Wait for the green check, then download from that run. The **CI** workflow only produces checks.

### Wiring AskKina into APK builds

1. Use an existing HTTPS deployment or select **New → Blueprint** in Render, connect this repository and use [render.yaml](render.yaml). Enter a fresh `ILMU_API_KEY` in Render. The free prototype can sleep and lose local quota history on restart. Set a provider spending limit before sharing.
2. Open the assigned service URL with `/api/health`. Check for `status: ok` and `ai_configured: true`.
3. In [GitHub Actions variables](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/settings/variables/actions), set `EXPO_PUBLIC_HELP_URL` to that service URL ending in `/api/chat`.
4. Start a **new** Android Build and reinstall. Subsequent pushes reuse this variable. Each build checks backend health and verifies the URL and native library inside each APK. Try a free-text question to verify actual AI responses.

Without a URL, both APKs remain downloadable as `-offline` builds. Automatic email is withheld. Select **Run workflow → offline** to deliberately distribute an offline build. A configured but unhealthy endpoint stops the online build.

The `ILMU_API_KEY` is only ever a backend environment variable. It is never a GitHub variable used by builds and never enters the APK.

### Emailing APK builds to the team

After a successful build, the workflow emails the APK to the contributor list. Configure once under **Settings → Secrets and variables → Actions → Secrets** (values are never printed in logs):

| Secret | Value |
| --- | --- |
| `SMTP_HOST` / `SMTP_PORT` | e.g. `smtp.gmail.com` / `587` |
| `SMTP_USER` / `SMTP_PASS` | a Gmail account and an **App Password** (Google account → Security → 2-Step Verification → App passwords) |
| `SMTP_FROM` | e.g. `ikan-builds@gmail.com` |
| `APK_RECIPIENTS` | comma-separated emails (kept as a secret because GitHub contributor emails may be private) |

Gmail's free SMTP is the delivery solution — no paid service. With no secrets configured, the build still succeeds and the run summary notes the email was skipped; an SMTP failure likewise never fails a build. APKs under 25 MB arrive as attachments; larger ones come with a GitHub Actions download link. Each email carries the app version, build name, branch, commit SHA and build date (Malaysia time). Dependabot builds are skipped to avoid duplicate notifications.

<details>
<summary>Download from PowerShell with GitHub CLI</summary>

From the repository root, sign in with `gh auth login` if needed. Pick the run ID that matches your commit, then replace `RUN_ID` below. The CLI extracts the APK automatically.

```powershell
gh run list --workflow android-build.yml --branch main --status success --limit 5
gh run download RUN_ID --pattern "IKAN-Feeder-*-apks" --dir "$env:USERPROFILE\Downloads\IKAN-RUN_ID"
```

</details>

## Try it on your phone

| Task | What to do |
| --- | --- |
| Feed a pond | Open **Feeders → Feeder A → Manual feed**, choose a portion and confirm **Feed now**. Check **Activity** for the result. |
| Recover a lost reply | Enable **More → Drop next reply**, feed again, then reconnect after **Result unknown**. The original entry updates without sending a second feed. |
| Plan a feeding time | Open **Feeder details → Feeding schedule**. The simulator saves daily rules for review. Timed dispensing requires hardware. |
| Farm status by chat | Tap the floating **AskKina** button. Quick prompts answer from the phone's own records — today's summary, offline feeders, last feed, schedules — even with the backend offline. Free-text questions use the LLM when online, or fall back to the bundled guides. |
| Report a feeder issue | In AskKina, tap **Report a feeder issue** → fill pond, feeder, problem and description. The record is saved on the phone for handover to the technician. |

## How the app works

```mermaid
flowchart LR
    App[React Native and Expo] --> Feed[Feeder service]
    Feed <--> DB[(SQLite on phone)]
    Feed <--> Sim[Local hub simulator]
    Feed -. Planned BLE .-> Hub[ESP32 hub]
    Hub <-->|LoRa| Nodes[Pond feeders]
    App -->|Minimal farm context| Chat[AskKina · FastAPI]
    Chat --> RouteA[Local farm answers · 0 credits]
    Chat --> FAQ[FAQ RAG]
    Chat --> ILMU[ILMU model]
```

AskKina routing: farm-status questions are answered from structured context the phone computes locally (Route A — offline, free); process questions come from the bilingual farm FAQ (Route B — offline); free-text interpretation and explanations use ILMU (Route C — online, quota-limited); anything missing is stated as missing (Route D). The app never uploads the whole database — only the minimal blocks a question needs.

## CI and Android delivery

```mermaid
flowchart TD
    PR[Pull request] --> CI[CI]
    Main[Push to main] --> CI
    CI --> JS[ESLint and Prettier]
    CI --> DB[SQLite backend tests]
    CI --> Py[Ruff and pytest]
    CI --> Android[Expo Android bundle]
    CI --> iOS[Expo iOS bundle]
    Main --> Build[Android Build]
    Manual[Manual run] --> Build
    Build --> Gradle[Expo prebuild and Gradle]
    Gradle --> APK[ARM64 and x86_64 APKs]
    APK --> Download[Actions artifact · 30 days]
```

CI jobs run in parallel. A push to `main` starts CI and Android Build independently. Check both results before sharing an APK. Merge requirements depend on the repository’s [branch rules](docs/github-rulesets.md).

## Run locally

Use Node.js 24.3+ in the 24.x line and Python 3.12 for AskKina. Commands below start at the repository root.

**Mobile**

```powershell
cd mobile
npm ci
npm start
```

Run `npm run lint`, `npm run format:check` and `npm run test:backend` from `mobile/` for the JavaScript checks.

**Optional AskKina service**

Copy `.env.example` to `.env` (git-ignored) and set `ILMU_API_KEY`. In a separate terminal:

```powershell
cd services
python -m pip install -r askkina/requirements.txt
python -m uvicorn askkina.api:app --host 0.0.0.0 --port 8787
```

Point the app at the backend before starting Expo: set `EXPO_PUBLIC_HELP_URL` to the `/api/chat` URL reachable **from the phone** — `http://<lan-ip>:8787/api/chat` on the same Wi-Fi, or a public HTTPS URL for release builds (never `localhost`). Verify AskKina is connected by opening the chat: the header shows **online** (real health check against the backend), and the debug drawer (⌘) reports model, route and latency per reply. If it shows **offline**, the chat still answers from the bundled FAQ.

For a public endpoint, host the backend per [services/README.md](services/README.md), then set `EXPO_PUBLIC_HELP_URL` as a GitHub repository variable so APK builds embed it. Changing the URL requires a fresh standalone build.

<details>
<summary>Build an internal APK locally on Windows</summary>

Install JDK 21 and the Android SDK. Use a short project path to avoid Windows native build path limits.

```powershell
cd mobile
npm ci
npx expo prebuild --platform android --no-install
cd android
.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The installer is at `mobile/android/app/build/outputs/apk/release/app-release.apk`. The generated project uses a development signing key for internal distribution.

</details>