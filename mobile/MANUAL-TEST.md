# Sprint 2 phone walkthrough

**IKAN Feeder 1.1.0 · Android arm64 · simulator build**

Copy the internal APK to the Poco F3, open it and install IKAN Feeder. If Android prompts for install permission, allow the app you used to open the file. Launch from the app drawer. The standalone APK includes the JS bundle and FAQ; Metro, an ILMU key and a powered hub are unnecessary for this walkthrough.

| Step | Expected result |
| --- | --- |
| Turn off Wi-Fi and mobile data. Open IKAN Feeder. | Pond overview opens with **Feeder simulator** in the header. |
| Tap **Connect to demo hub**, then **Demo feeder**. | The selected pond and feeder appear with a last-sync time. |
| Enter 0 or 101 g. Then enter 20 g. | Review is disabled outside the simulator's 1–100 g range. With 20 g, review opens a confirmation naming the feeder and amount. |
| Cancel once, then review and confirm once. | Cancel sends nothing. Confirm opens History with one new 20 g request marked **Cycle completed**. |
| Return to Feeders → Demo feeder. Tap **Drop next reply**, review and confirm a second feed. | History shows **Result unknown** and a disconnected hub. |
| Close and reopen the app. Go to History before connecting. | Both requests remain in SQLite. The second is still unknown. |
| Tap **Connect to demo hub**. | The original second row changes to **Cycle completed**. The row count stays the same. |
| Open **Help**, expand a question and switch to Bahasa Melayu. | The bundled guide is readable offline. Online AskKina search requires a configured service. |

Record the handset, Android version, step, expected result, observed result and a screenshot for any issue. The simulator ledger lives on this handset and survives app restarts. Clearing the app's data clears this test history.

## Hardware acceptance

The adapter contract is in [backend/hub.d.ts](backend/hub.d.ts). Obtain the ESP32 firmware or its BLE service and characteristic identifiers, pairing flow, command encoding, portion units, and example status and completion replies. With the real adapter installed, repeat the workflow using an owner-approved portion and observe the dispenser. Record the physical outcome separately from the phone's acknowledgements.

## Run from source

Use Node 24.3+ in the 24.x line. From the mobile folder run `npm ci` and `npm start` for a compatible Expo Go client. That development path needs Metro; use the standalone APK for the offline cold-start steps. To produce an internal APK locally with the Android SDK and JDK configured, run:

```powershell
npx expo prebuild --platform android --no-install
cd android
.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a
```

The generated template signs this internal build with its development key. The APK is under `android/app/build/outputs/apk/release/`.
