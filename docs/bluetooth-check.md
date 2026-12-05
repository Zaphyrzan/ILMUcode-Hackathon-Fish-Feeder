# Test a Bluetooth connection

Use the ARM64 APK on a physical Android phone. The check works offline and sends no feeder commands. The dashboard continues to show simulator data.

## Practise at home

1. On a second Android phone that supports BLE advertising, open [Nordic nRF Connect](https://github.com/nordicsemi/Android-nRF-Connect). In **Advertiser**, create a connectable advertisement, include the device name and start it. Keep the app open.
2. On the test phone, open **IKAN → More → Bluetooth check → Scan nearby devices**. Allow Nearby devices. Android 11 and earlier also need Location permission and Location turned on.
3. Select the second phone. Look for **BLE connected** and **Services discovered**. Open **Share JSON report** and check that the file contains service and characteristic UUIDs.
4. Disconnect, reopen the screen and confirm the report is still available. Repeat with mobile data and Wi-Fi off. Stop advertising afterwards.

## At the pond

Ask the owner to power the hub, enable BLE advertising and disconnect any other controller. Repeat steps 2–3. Share the report privately before testing another device. If discovery fails, share the incomplete report or a screenshot of the error.

If nothing appears, confirm whether the hub uses BLE, Bluetooth Classic or Wi-Fi. Ask for the firmware or sample commands, replies and pairing instructions. A successful scan cannot establish the feeder command format.
