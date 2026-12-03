# IKAN Feeder

[![CI](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/ci.yml/badge.svg)](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/ci.yml) [![Android Build](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/android-build.yml/badge.svg)](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/android-build.yml)

IKAN helps pond operators answer a simple question after a connection drops: **did the last feed go through?** The app saves each request on the phone and checks the hub’s records when it reconnects.

**Android 1.2.0 · Internal preview.** The app simulates three feeders across two ponds. You can try feeding, schedules and connection recovery offline. Physical dispensing over Bluetooth and LoRa is planned.

## Download and install the APK

**[Open Android builds](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/android-build.yml)**

1. Sign in to GitHub with an account that can access this repository. Open the latest successful **Android Build** for your branch. Check the commit if you need a specific change.
2. On the run’s **Summary** page, scroll to **Artifacts** and select `IKAN-Feeder-v<version>-<commit>-arm64`. GitHub downloads a ZIP.
3. Extract the ZIP. Open the **.apk** on your Android arm64 phone and tap **Install**. If prompted, allow your file manager to install the app.
4. Launch **IKAN Feeder**. The standalone app runs without a laptop or Expo Go.

**Already have a successful run?** Download its artifact directly. Everyone on the team can reuse the same build for 30 days.

**Missing or expired artifact?** Once the workflow is on the default branch, a teammate with write access can select **Android Build → Run workflow**, choose the branch and start a build. Wait for the green check, then download from that run. The **CI** workflow only produces checks.

<details>
<summary>Download from PowerShell with GitHub CLI</summary>

From the repository root, sign in with `gh auth login` if needed. Pick the run ID that matches your commit, then replace `RUN_ID` below. The CLI extracts the APK automatically.

```powershell
gh run list --workflow android-build.yml --branch main --status success --limit 5
gh run download RUN_ID --pattern "IKAN-Feeder-*-arm64" --dir "$env:USERPROFILE\Downloads\IKAN-RUN_ID"
```

</details>

## Try it on your phone

| Task | What to do |
| --- | --- |
| Feed a pond | Open **Feeders → Feeder A → Manual feed**, choose a portion and confirm **Feed now**. Check **Activity** for the result. |
| Recover a lost reply | Enable **More → Drop next reply**, then feed again. Reconnect after **Result unknown**. The original entry updates without sending a second feed. |
| Plan a feeding time | Open **Feeder details → Feeding schedule**. The simulator saves daily rules for review. Timed dispensing requires hardware. |
| AskKina | Tap the floating assistant. With a configured backend, try a cited FAQ answer or a sample IT ticket, leave request or room booking. Form submissions are simulated. |

## How the app works

```mermaid
flowchart LR
    App[React Native and Expo] --> Feed[Feeder service]
    Feed <--> DB[(SQLite on phone)]
    Feed <--> Sim[Local hub simulator]
    Feed -. Planned BLE .-> Hub[ESP32 hub]
    Hub <-->|LoRa| Nodes[Pond feeders]
    App -->|Optional HTTPS| Chat[AskKina · FastAPI]
    Chat --> FAQ[FAQ and forms]
    Chat --> ILMU[ILMU model]
```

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
    Gradle --> APK[Internal ARM64 APK]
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

Set `ILMU_API_KEY` in the server environment only. In a separate terminal:

```powershell
cd services
python -m pip install -r askkina/requirements.txt
python -m uvicorn askkina.api:app --port 8787
```

For phone access, expose the service through a reachable HTTPS endpoint. Set `EXPO_PUBLIC_HELP_URL` to its full `/api/chat` URL before starting Expo or building the APK. The default Android workflow needs this variable wired into its build environment to enable online chat. Changing the URL requires a fresh standalone build.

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