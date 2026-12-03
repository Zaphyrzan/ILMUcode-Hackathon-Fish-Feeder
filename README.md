# IKAN Feeder

IKAN Feeder is an offline-first mobile app for fish farmers. Choose a pond feeder, request a portion, and check what happened before sending more feed. Feeding history stays on the phone and can be opened at the pond without internet access.

**Version 1.2.0** uses a local feeder simulator. You can try the full operator workflow on an Android arm64 phone such as the Poco F3. Physical feeder control over Bluetooth is planned.

## Repository structure

```text
.
├── apps/
│   └── mobile/          React Native (Expo) operator app
├── packages/
│   ├── backend/         SQLite persistence, business logic, hub adapter
│   └── shared/          Resources shared across apps and services (FAQ data)
├── services/
│   └── askkina/         Optional Node.js help service (ILMU-powered chatbot)
├── firmware/            Future ESP32 firmware
├── docs/                Documentation
└── .github/workflows/   CI
```

## Technology stack

| Layer | Technology |
| --- | --- |
| Mobile app | React Native 0.88, Expo SDK 58, expo-sqlite |
| Backend package | Node.js, SQLite (expo-sqlite on device, node:sqlite in tests) |
| Help service | Node.js HTTP service, ILMU chat completions API |
| Tooling | npm workspaces monorepo, GitHub Actions |

## Requirements

- **Node.js 24.3+ (24.x line) or 22.13+** — Expo SDK 58 declares `^22.13.0 || ^24.3.0 || ^26.0.0 || >=27.0.0`, and the backend and help service use the built-in `node:sqlite` module (Node 22.5+). Node 20 is not supported.
- npm 10+ (bundled with these Node versions).
- For Android APK builds: a JDK and the Android SDK.

## Install

From the repository root (PowerShell):

```powershell
npm install
```

npm workspaces links `@ikan/mobile`, `@ikan/backend`, `@ikan/shared` and `@ikan/askkina` using a single root `package-lock.json`. There is exactly one lockfile and one `node_modules` at the root; do not run `npm install` inside subfolders.

## Everyday commands (from the repository root)

| Command | Purpose |
| --- | --- |
| `npm run mobile` | Start the Expo dev server for the operator app |
| `npm run android` | Build and run the app on a connected Android device |
| `npm run ios` | Build and run on iOS (future) |
| `npm run askkina` | Start the optional AskKina help service |
| `npm run test:backend` | Run the SQLite backend tests |
| `npm run test:askkina` | Run the help service tests |
| `npm test` | Run all tests |

## Try a feed

Open **Feeders → Feeder A → Manual feed**. Set the portion with the minus and plus buttons or enter grams directly. Tap **Feed now** and confirm. The **Activity** tab shows the requested portion and cycle result.

To try connection recovery, turn on **More → Drop next reply** before confirming another feed. Activity shows **Result unknown** because the feeder may already have run. Reconnect to the demo hub and watch the same entry update to **Cycle completed**.

You can rename a feeder, move it to a pond, and save or pause daily schedules from **Feeder details**. The simulator stores rules for review. Timed dispensing requires the real hardware.

## System architecture

```mermaid
flowchart LR
    App[React Native app] --> Service[Feeder service]
    Service <--> DB[(SQLite on phone)]
    Service --> Adapter[Hub adapter]
    Adapter --> Sim[Local feeder simulator]
    Adapter -. Planned BLE connection .-> Hub[ESP32 hub]
    Hub <-->|LoRa| Feeder[Pond feeder]
    App --> FAQ[Offline FAQ]
    FAQ -. Optional online search .-> ILMU[AskKina / ILMU]
```

The app saves each feed request before dispatch and reconciles its outcome with device events on reconnect. AskKina can match a typed question to a bundled guide when the optional help service is configured. [Help service setup](apps/mobile/README.md)

## Build the Android APK from source

On Windows, use Node.js 24.3 or later in the 24.x line, a JDK, and the Android SDK configured for local builds. From the repository root, run these commands in PowerShell:

```powershell
npm ci
npm run mobile --workspace @ikan/mobile
npx expo prebuild --platform android --no-install
cd apps\mobile\android
.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Copy `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` to your phone and follow the installation steps below. This produces a standalone internal build that runs without a development server.

## Install on Android

1. Copy the project’s `IKAN-Feeder-1.2.0-arm64-simulator.apk` to your phone. If you cloned the source, you can build the APK with the commands above.
2. Open the APK from **Files** or **Downloads** and tap **Install**. If Android prompts for permission, allow that file manager to install the APK.
3. Open **IKAN Feeder** from the app drawer. The simulator and the English and Bahasa Melayu help guides work offline.

## Help service (AskKina)

The help service keeps the `ILMU_API_KEY` server-side; the app only ever holds the public `EXPO_PUBLIC_HELP_URL`. See [apps/mobile/README.md](apps/mobile/README.md) for setup, quota limits and deployment notes, or run `npm run askkina` from the root after setting the key.
