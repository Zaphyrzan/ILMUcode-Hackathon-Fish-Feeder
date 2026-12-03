# IKAN Feeder

IKAN Feeder is an offline-first mobile app for fish farmers. Choose a pond feeder, request a portion, and check what happened before sending more feed. Feeding history stays on the phone and can be opened at the pond without internet access.

**Version 1.2.0** uses a local feeder simulator. You can try the full operator workflow on an Android arm64 phone such as the Poco F3. Physical feeder control over Bluetooth is planned.

## Install on Android

1. Copy the project’s `IKAN-Feeder-1.2.0-arm64-simulator.apk` to your phone. If you cloned the source, you can build the APK with the commands below.
2. Open the APK from **Files** or **Downloads** and tap **Install**. If Android prompts for permission, allow that file manager to install the APK.
3. Open **IKAN Feeder** from the app drawer. The simulator and the English and Bahasa Melayu help guides work offline.

## Try a feed

Open **Feeders → Feeder A → Manual feed**. Set the portion with the minus and plus buttons or enter grams directly. Tap **Feed now** and confirm. The **Activity** tab shows the requested portion and cycle result.

To try connection recovery, turn on **More → Drop next reply** before confirming another feed. Activity shows **Result unknown** because the feeder may already have run. Reconnect to the demo hub and watch the same entry update to **Cycle completed**.

You can rename a feeder, move it to a pond, and save or pause daily schedules from **Feeder details**. The simulator stores rules for review. Timed dispensing requires the real hardware.

## How it works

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

The app saves each feed request before dispatch and reconciles its outcome with device events on reconnect. AskKina can match a typed question to a bundled guide when the optional help service is configured. [Help service setup](mobile/README.md)

## Build the Android APK from source

On Windows, use Node.js 24.3 or later in the 24.x line, a JDK, and the Android SDK configured for local builds. From the repository root, run these commands in PowerShell:

```powershell
cd mobile
npm ci
npx expo prebuild --platform android --no-install
cd android
.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Copy `mobile/android/app/build/outputs/apk/release/app-release.apk` to your phone and follow the installation steps above. This produces a standalone internal build that runs without a development server.