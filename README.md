# IKAN · offline fish feeder

**Backend v0.1.0** · SQLite schema **1** · hub adapter contract **v1**
Android prototype first. The same React Native service and database run on iOS. Physical integration awaits the supplied hub's firmware protocol.

**Mobile 1.1.0 · Sprint 2 manual build.** Follow the [Poco F3 walkthrough](mobile/MANUAL-TEST.md) for the dashboard, simulated feeding, offline history and lost-reply recovery.

## System design

```mermaid
flowchart LR
    UI[Phone screens] --> API[Local feeder service]
    API <--> DB[(SQLite on phone)]
    API --> Port[Hub adapter v1]
    Port --> Sim[Development simulator]
    Port -. BLE integration pending .-> Hub[ESP32 hub]
    Hub <-->|LoRa| Node[Feeder node]
    Help[AskKina FAQ] -. Optional HTTPS .-> Proxy[ILMU help service]
```

| Operation | Behaviour |
| --- | --- |
| Discover farm state | Sync a bounded event page and inventory. Cache last-seen status, sensor values and pond labels. |
| Manual feed | Save the action ID before dispatch. One open request per feeder. Store hub acceptance separately from node completion. |
| Lost reply | Show an unknown outcome. Reconnect and match device events to the original action. Require explicit operator review to release an unresolved reservation. |
| Schedule | Validate days, local time and portion. Confirm only after device readback. The hub or feeder owns execution. |
| History | Indexed pages of local requests plus device-reported events, including feeds started on another phone if the hub retains them. |

## Run backend checks

Use Node 24.3+ in the 24.x line.

```sh
cd mobile
npm ci
npm run test:backend
```

## Sprint 1 handoff

Backend foundation complete. Start from `codex/feeder-backend-v0.1`.

| Owner | Next integration step |
| --- | --- |
| Frontend engineer | Pass one [simulator](mobile/backend/simulator.mjs) instance to the backend, sync `demo-hub`, and build the feed flow against its returned inventory. |
| Device engineer | Implement the [hub adapter](mobile/backend/hub.d.ts) using the prototype's pairing procedure, BLE characteristics, portion units and sample replies. |
| Manager | Arrange a Poco F3 session with the prototype owner. Record what the device confirms after one physical feed. |

## Frontend handoff

Import `getFeederBackend(adapter)` from `mobile/backend/index.js` once per app. Call `sync(hub)`, then `listFeeders(hub)`. For a confirmed action, call `feed({hub,node,id,amount,unit})` with a fresh UUID. Keep the ID across retries. Show `seen` with cached status. A terminal result describes device evidence; measured mass requires a sensor.

| Location | Purpose |
| --- | --- |
| [Backend](mobile/backend/service.mjs) | Feed commands, schedules, monitoring and reconciliation |
| [Adapter contract](mobile/backend/hub.d.ts) | Firmware handoff and timestamp, identity and unit conventions |
| [Simulator tests](mobile/backend/backend.test.mjs) | Real SQLite, simulated device, disconnect and recovery |
| [System architecture](ARCHITECTURE.md) | ERD, command flow and field acceptance tests |
| [Help service](mobile/README.md) | Existing bilingual guide and optional server-side ILMU integration |

**Release convention.** Backend uses semantic versions. Increment the SQLite schema for storage migrations and the adapter major for breaking device-interface changes. The prototype's actual firmware version is independent.

**Field gate.** Verify device identity, portion units and acknowledgements on the Poco F3. Disconnect after dispatch and confirm exactly one physical cycle. Verify autonomous schedules with the phone away. Check the same radio flow on iPhone before releasing iOS control.
