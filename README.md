# IKAN Feeder

[![CI](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/ci.yml/badge.svg)](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/ci.yml) [![Android Build](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/android-build.yml/badge.svg)](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/android-build.yml)

IKAN Feeder helps fish farmers track feeding across ponds, even when the connection drops. If a feeder stops responding after a feeding request, the app keeps the original request and checks its outcome when the connection returns. Farmers can see what happened before deciding whether to feed again.

**Android v1.3.0 · Testing preview** · Includes three simulated feeders across two ponds. You can try the full recovery flow without hardware. Physical dispensing remains disabled until the team verifies the [ESP32 firmware protocol](docs/hardware-integration.md).

[Install the app](#install-the-app) · [Try the simulator](#try-the-simulator) · [Development](#development) · [Builds and distribution](#builds-and-distribution)

## Install the app

1. Sign in to GitHub and open [Android builds](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/actions/workflows/android-build.yml).
2. Select a successful run on `main`. Under **Artifacts**, download the ZIP for your device.

   | Device | Download ending |
   | --- | --- |
   | ARM64 Android phone | `arm64-v8a` |
   | x86 Android emulator running in 64-bit mode | `x86_64` |

3. Extract the ZIP. On a phone, open the APK and follow the installation prompts. On an emulator, drag the APK onto the running device.
4. Open **IKAN Feeder**. The dashboard should show **Simulator · Hub connected**.

The APK runs independently of Expo Go. If the filename includes `offline`, AskKina’s local guides and farm summaries still work, but online AI is unavailable. Download a build without that label to use online chat.

## Check a physical Bluetooth hub

Open **More → Bluetooth check** to scan, connect and share a JSON report from your phone. This is read-only. See the [home test and field checklist](docs/bluetooth-check.md).

## Try the simulator

**What happens if the hub loses its connection during feeding?**

1. Open **More** and enable **Drop next reply**.
2. Go to **Feeders → Feeder A → Manual feed**, choose a portion and confirm.
3. Check **Activity**. The result is unknown because the phone missed the confirmation.
4. Reconnect and check the same entry. The app retrieves the outcome without sending another feeding request.

You can also review daily schedules, check feeder status and ask questions in English or Bahasa Melayu.

| AskKina feature | Internet required? |
| --- | --- |
| Check the last feed or today’s totals using the farm prompts | No |
| Search the built-in feeding and troubleshooting guides | No |
| Save an issue report on the phone for a technician | No |
| Ask for an AI explanation through ILMU | Yes |

## Architecture

The phone stores feeding records in SQLite. AskKina can answer common questions locally. Online requests send the relevant farm context to the FastAPI service, which keeps the ILMU API key on the server.

```mermaid
flowchart TD
    App[React Native and Expo] <--> DB[(SQLite on the phone)]
    App <--> Sim[Hub simulator]
    App --> Local[Local farm answers and bilingual FAQ]
    App -->|HTTPS| API[AskKina API]
    API -->|When needed| AI[ILMU]
    App -. BLE integration pending verification .-> Hub[ESP32 hub]
    Hub -. LoRa .-> Nodes[Pond feeders]
```

## Development

For Android development, install Node.js 24.3+ on the 24.x line, JDK 21 and the Android SDK. Start an emulator or connect an Android device with USB debugging enabled. Run these PowerShell commands from the repository root.

```powershell
cd mobile
npm ci
# Omit the next line to develop offline.
$env:EXPO_PUBLIC_HELP_URL = "https://ikan-askkina.onrender.com/api/chat"
npm run android
```

Use `npm start` to restart Metro after the native app is installed. Bluetooth requires a native build. On Windows, a short checkout path helps avoid native build path limits.

<details>
<summary>Run AskKina locally with Python 3.12</summary>

For AI responses, copy `.env.example` to `.env` if needed and set `ILMU_API_KEY` there. Keep the key out of Git and the mobile bundle.

```powershell
cd services
python -m venv .venv
.\.venv\Scripts\python -m pip install -r askkina/requirements.txt
.\.venv\Scripts\python -m uvicorn askkina.api:app --host 0.0.0.0 --port 8787
```

Use a trusted development network. Point the mobile development build at `http://10.0.2.2:8787/api/chat` on the Android Studio emulator or your computer’s LAN address on a phone. Restart Metro after changing the URL. Release builds require HTTPS.

See the [backend guide](services/README.md) for configuration and hosting.

</details>

## Builds and distribution

| Workflow | Trigger | What it does |
| --- | --- | --- |
| [CI](.github/workflows/ci.yml) | Pull requests and pushes to `main` | Runs lint, formatting and automated tests. Checks Android and iOS JavaScript bundles. |
| [Android Build](.github/workflows/android-build.yml) | Pushes to `main` or manual runs | Builds each architecture separately, verifies the packaged libraries and chat configuration, then uploads two internal test APKs. |

The workflows run independently. Check both before sharing a build. Downloads expire after 30 days. To replace an expired build, select **Android Build → Run workflow**. The iOS bundle check does not produce an installable iOS app.

<details>
<summary>Configure online chat and optional build emails</summary>

1. Deploy the [AskKina service](render.yaml) with `ILMU_API_KEY` set on the server. Check the [health endpoint](https://ikan-askkina.onrender.com/api/health) for `status: ok` and `ai_configured: true`.
2. Set the [GitHub Actions repository variable](https://github.com/Zaphyrzan/ILMUcode-Hackathon-Fish-Feeder/settings/variables/actions) `EXPO_PUBLIC_HELP_URL` to `https://ikan-askkina.onrender.com/api/chat`. Include the full path.
3. Start a fresh build and reinstall the APK. The endpoint is embedded during compilation. Test a free-text question to confirm that the AI provider responds.

If the variable is missing, both APKs are labelled offline and automatic email is skipped. If a configured backend fails its health check, the online build stops. Select **offline** when manually starting a workflow to distribute an offline build deliberately.

For email delivery, configure these GitHub Actions secrets.

| Secrets | Purpose |
| --- | --- |
| `SMTP_HOST`, `SMTP_PORT` | SMTP server supporting STARTTLS |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Sender credentials and address |
| `APK_RECIPIENTS` | Comma-separated recipient addresses |

The email links to the build and includes attachments when they fit. Both APKs remain available in GitHub Actions if email delivery fails.

</details>

Before sharing a release, follow the [device and stakeholder checklist](docs/release-checklist.md).
