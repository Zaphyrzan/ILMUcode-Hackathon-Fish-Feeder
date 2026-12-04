# ESP32 hardware integration

Status of connecting the IKAN Feeder app to physical ESP32 hub hardware, and
what remains blocked on the stakeholder firmware. Implementation branch:
`FEATURE/esp32-ble-integration`.

## Communication diagram

```mermaid
flowchart LR
    subgraph Phone["React Native app (Android, iOS later)"]
        UI[Screens] --> CM[Connection manager<br/>simulator | hardware mode]
        CM --> Sim[Simulator adapter<br/>existing demo hub]
        CM --> HW[ESP32 protocol adapter<br/>capability-gated]
        HW --> BLE[BLE transport<br/>react-native-ble-plx]
    end
    HW --> App[Feeder service + SQLite]
    BLE <-->|BLE GATT| Hub[ESP32 hub<br/>service + characteristics: UNCONFIRMED]
    Hub <-->|LoRa| Nodes[Feeder nodes]
```

## Confirmed hardware specifications

| Item | Status |
| --- | --- |
| Architecture (ESP32 hub, BLE to phone, LoRa to nodes) | Confirmed by the design baseline (ARCHITECTURE.md / FYP slides) |
| Hub adapter contract (snapshot, feed, schedule, events) | Confirmed — `mobile/backend/hub.d.ts` |
| Manual-feed lifecycle (requested → accepted → completed/failed/unknown, reconcile on reconnect) | Confirmed — implemented in the simulator path |
| BLE library | `react-native-ble-plx@3.5.1` (actively maintained; Android+iOS) |
| Farm timezone for schedules | `Asia/Kuala_Lumpur` (existing) |

## Missing firmware information (blocks physical operation)

Nothing below has been provided by the firmware owner; **none of it is
invented in the code.** Until captured, hardware mode is connectable but
every physical operation is refused with `protocol_unconfirmed`:

- ESP32 board variant and firmware version.
- BLE service UUID and read/write/notify characteristic UUIDs.
- Pairing / authorization procedure.
- Command payload format (encoding, message framing, limits) and feeder addressing.
- Acknowledgement and event formats; error codes.
- Supported units, portions and limits as verified by the device.
- Sensor population (battery / feed level / RSSI availability).
- Device clock, schedule persistence, readback and enable/disable behaviour.
- Event-history paging and deduplication semantics.

Filling these in is a documentation task in `mobile/esp32Protocol.js`
(`PROTOCOL` constants + `CAPABILITIES` flags + encoders/decoders); no UI or
business-logic changes are required when the contract arrives.

## BLE configuration requirements

- Android 12+ runtime permissions `BLUETOOTH_SCAN` (neverForLocation) and
  `BLUETOOTH_CONNECT` are requested by the transport at scan time; the
  manifest entries are declared via `mobile/app.json` (`android.permissions`).
  No location permission is requested — we scan only for the hub.
- Android ≤11 uses the legacy `BLUETOOTH`/`BLUETOOTH_ADMIN` pair (handled by
  the library's manifest merge).
- **Expo Go no longer runs the full app**: `react-native-ble-plx` is a native
  module. Development with Bluetooth requires a development build
  (`npx expo run:android` or an EAS development build); the simulator mode
  itself still works in Expo Go.
- iOS (future): add `NSBluetoothAlwaysUsageDescription` to `app.json`
  `ios.infoPlist` when the iOS build is prepared.
- Connection parameters: 10 s connect timeout, 8 s scan window, at most 3
  reconnection attempts with 1.5 s backoff — all bounded (no infinite retry).

## Simulator versus hardware behaviour

| Behaviour | Simulator | Hardware |
| --- | --- | --- |
| Discovery | not needed (pre-connected) | BLE scan filtered by the firmware's advertised identity |
| Feeding, schedules, inventory | full workflow | refused with `protocol_unconfirmed` until the contract is captured |
| Failure injection ("Drop next reply") | available, simulator screen only | hidden in hardware mode |
| Records | tagged `simulated` in farm context / AskKina | `simulated: false` |
| Status bar | `Simulator · …` | `Hardware · …` |
| Mode switching | both directions close the previous connection first; hardware errors NEVER silently fall back to the simulator |

## Manual hardware acceptance checklist (stakeholder prototype, Poco F3)

Complete after the firmware contract is captured and filled into
`esp32Protocol.js`:

1. With Wi-Fi and mobile data off, scan and find the hub; permission prompt
   appears exactly once per install.
2. Connect; status bar shows `Hardware · Hub connected`; reconnect works
   after walking out of range and back (≤3 automatic attempts).
3. Read the inventory: real feeder names, ponds and reachability match the
   physical setup.
4. One operator-confirmed feed of the agreed test portion into a container:
   request shows feeder + portion before dispatch; result states recorded
   (accepted/completed/failed).
5. Double-tap protection: a second tap while pending cannot create a second
   request.
6. Disconnect mid-dispatch: result becomes `unknown`; reconnect reconciles
   it from device evidence; the app never auto-replays the feed.
7. Restart the app while connected: history intact, hub identity stable.
8. Simulator mode still selectable in More and fully functional.

**Physical integration is NOT complete until this checklist is executed on
real hardware.**
