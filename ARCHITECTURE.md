# IKAN fish feeder · build-week architecture

Design baseline, 1 December 2026. The team has confirmed FYP use and identified Dr Aishah as an advisor. The primary test handset is the Poco F3, with Akina's Android handset as an alternative. The submission link format is open. Device behaviour below is proposed until exercised on the supplied prototype.

## Product and scope

A farm worker standing within range of the hub should be able to switch off mobile data and Wi-Fi, identify the right feeder, request one approved portion, and see the strongest available evidence of what happened. The phone only needs to reach the hub. The hub reaches the pond over LoRa.

The FYP deck (slides 8 and 13–17) covers 28 use cases across user profiles, connection, feeder management, feeding, monitoring and technician tools. It proposes local storage and single-user operation. Its wider design includes pond grouping, schedules, notifications, hub configuration, diagnostics, logs and backup/restore. Cloud control, cameras, AI prediction and multi-user login are outside its scope.

For build week, prioritize discovery and connection, selecting one real node, reading status with its timestamp, one bounded manual feed, and durable history. The second milestone is one recurring schedule that runs while the phone is away. Move schedule support up if the operator identifies it as the primary task and the prototype supports it. Defer the remaining management screens until the field workflow passes.

## Component diagram

```mermaid
flowchart LR
    subgraph Phone["React Native phone app · Android and iOS"]
        UI["Connect · feeders · control · history"] --> App["Feeder controller"]
        App --> DB[("SQLite")]
        App --> Port["Hub interface"]
        Port --> BLE["BLE adapter"]
        Port --> Sim["Simulator for tests"]
    end
    BLE <-->|"Local BLE"| Hub["ESP32 hub"]
    Setup["Advanced setup client"] -. "Local Wi-Fi AP" .-> Hub
    Hub <--> Flash[("NVS or LittleFS")]
    Hub <-->|"LoRa"| Node["Addressed feeder node"]
    Node --> Motor["Dispenser"]
    Sensor["Available sensors"] --> Node
```

The release site distributes the Android build. It has no runtime role at the pond. Screen navigation follows Connect → Pond / feeders → Feeder detail → Feed or Schedule → History. Returning operators can open cached history before connecting.

## Runtime and ownership

| Component | Responsibility |
| --- | --- |
| React Native UI | Connect, pond/feeder list, feeder detail, feed confirmation, schedule and history. Keep the selected node and portion visible before sending. Distinguish phone–hub connectivity from hub–node reachability. |
| App logic | Validate the operator's request against confirmed units and limits. Record a command before transmission, track its outcome and reconcile after reconnect. All screens use the same feeder and event records. |
| SQLite on phone | Cache hubs, ponds, feeders, timestamped readings, schedule drafts and confirmed revisions. Keep command attempts and device events with their source and IDs. History survives process death. |
| Hub connection | Use a small adapter for discover/connect, read inventory/status, submit command, observe result, read events and, where supported, read/write schedule. Map these operations to the actual firmware. A deterministic simulator implements the same operations for development with clearly identified sample data. |
| ESP32 hub | Pair using the owner's supported access procedure. Translate commands to LoRa and return whatever the firmware can verify. Confirm available NVS/LittleFS persistence, clock, schedule ownership and event retention on handoff. |
| Feeder node | Address the intended actuator, execute the supported portion or motor cycle, report available feedback. Calibration, sensor availability and LoRa firmware belong with the prototype owner. |
| Distribution | Proposed public release page with Android install link, version, two-minute demo and access to a clearly labelled demonstration for judges without hardware. The farm control path operates locally. Confirm the organizer accepts this live-link format. |

BLE is the proposed primary transport. Slide 17 describes local Wi-Fi web configuration as advanced setup. If the supplied firmware already exposes its usable control interface on the local access point, verify those endpoints first and agree any BLE scope change with the stakeholder. Keep internet hosting outside the control path.

## Proposed logical ERD

Slide 16 supplies User, Pond, FeederHub, Feeder, FeedingSchedule, FeedingHistory, SensorReading, Notification, TechnicianLog and SystemConfiguration. The diagram below focuses the pilot schema on the control path. User/profile, notifications, technician logs and configuration management can be added with their FYP modules. Each feeder has one radio route via its hub and one operator-facing pond assignment. This permits a hub serving several ponds if the deployment needs it.

```mermaid
erDiagram
    HUB ||--o{ FEEDER : addresses
    POND ||--o{ FEEDER : groups
    FEEDER ||--o{ READING : reports
    FEEDER ||--o{ SCHEDULE : follows
    FEEDER ||--o{ FEED_ATTEMPT : targets
    SCHEDULE o|--o{ FEED_ATTEMPT : triggers
    FEED_ATTEMPT o|--o{ DEVICE_EVENT : correlates
    HUB ||--o{ DEVICE_EVENT : emits
    HUB {
        string hub_id PK
        string firmware_version
        string event_cursor
    }
    POND {
        string pond_id PK
        string name
    }
    FEEDER {
        string feeder_id PK
        string hub_id FK
        string pond_id FK
        string node_address
        string display_name
    }
    READING {
        integer reading_id PK
        string feeder_id FK
        string metric
        real value
        string unit
        datetime observed_at
        datetime received_at
    }
    SCHEDULE {
        string schedule_id PK
        string feeder_id FK
        int weekday_mask
        int local_minute
        string timezone
        int quantity
        string unit
        string sync_state
        string confirmed_revision
    }
    FEED_ATTEMPT {
        string attempt_id PK
        string feeder_id FK
        string schedule_id FK
        string occurrence_key
        int requested_quantity
        string unit
        string outcome
        datetime requested_at
    }
    DEVICE_EVENT {
        integer event_row_id PK
        string hub_id FK
        string attempt_id FK
        string source_event_id
        string source_node
        string type
        datetime device_time
        datetime received_at
    }
```

Use a unique (hub_id, node_address) for routing. Store quantities in explicit integral units such as grams or cycles, chosen from the device contract. Keep a schedule ID nullable for manual feeds and an attempt ID nullable for uncorrelated events. Keep device timestamps nullable when the source clock is unknown. One history view combines attempts with their evidence. Phone receipt time never substitutes silently for device execution time.

## Manual-feed flowchart

```mermaid
flowchart TD
    A["Select pond, feeder and portion"] --> B{"Live route, valid quantity and operator confirmation?"}
    B -->|No| C["Show what needs attention"]
    B -->|Yes| D["Atomically record attempt and reserve feeder"]
    D --> E["Send one addressed command"]
    E --> F{"Strongest evidence received?"}
    F -->|Hub accepted| G["Record acceptance and wait for node"]
    G --> F
    F -->|Node completed| H["Record reported completion"]
    F -->|Explicit failure| I["Record failure and reason"]
    F -->|Timeout or disconnect| J["Mark outcome unknown"]
    J --> K["Reconnect and read device history"]
    K --> L{"Matching terminal event?"}
    L -->|Yes| M["Update original attempt"]
    L -->|No| N["Keep uncertainty visible for operator review"]
```

Use a bounded wait starting at dispatch. Repeated intermediate acknowledgements do not extend it. Recover any interrupted in-flight attempt as uncertain after app restart. An operator reviewing an uncertain attempt must explicitly authorize a new dispense.

## Data structures and algorithms

| Operation | Structure and algorithm | Cost and rationale |
| --- | --- | --- |
| Find a feeder and update its status | Key the in-memory inventory by (hub ID, node address). Merge incoming status by key. Retain the newest comparable observation per metric. | Expected O(1) lookup/update. Cached SQLite inventory supports app restart. |
| Prevent concurrent manual sends | In one SQLite transaction acquire a per-feeder pending slot and insert a new attempt with a stable ID. Only its creator dispatches. Reuse the ID for reconciliation. | Indexed lookup O(log A) for A attempts. A phone-side guard covers that phone. Cross-client duplicate protection requires firmware support. |
| Reconcile after reconnect | Read a batch after the saved hub cursor if supported. In one transaction insert each new device event, update the matching attempt and advance the cursor. Deduplicate on a stable source identifier scoped to the device and its event-ID epoch. | O(B log E) for batch size B and E indexed events. Rollback permits re-reading a failed batch. Without stable IDs, keep ambiguous observations separate and avoid inferring a completed feed. |
| Render recent history | Use an index on (feeder_id, requested_at, attempt_id) and paginate from the last timestamp/ID pair. | O(log A + K) for a page of K attempts. Equal timestamps have a stable order. |
| Compute the next scheduled time | Represent repeat days with seven bits and the local time as minutes since midnight. Inspect today through the same weekday next week, skipping times already passed, and choose the earliest enabled future occurrence. | At most eight date checks per rule. For the pilot, scan S rules in O(S). The phone uses this for display. The confirmed device-side scheduler owns execution. |

Proposed schedule sequence: edit locally → validate portion and clock → write revision to device → read back effective rule → show active → disconnect phone → observe a scheduled run → reconnect and reconcile history. If we own the scheduler, persist a unique (schedule ID, local occurrence date/time) claim before actuation. A power loss between claim and completion produces an uncertain occurrence for review. Avoid firing missed occurrences on reboot unless the operator and firmware owner agree on an explicit policy. Where the stakeholder firmware owns execution, verify these behaviours on the bench.

## Device contract and failure behaviour

At handoff, capture the exact hub model and firmware version, discovery identifiers, pairing procedure, BLE service and characteristic UUIDs with read/write/notify properties, or AP endpoint details. Request one redacted real exchange each for inventory, status, feed, acknowledgement, history and schedule. Document addressing, payload encoding, message limits, units, time base, error codes, correlation IDs and which component emitted each reply. These are questions for the firmware owner, not assumed endpoints.

- **Manual feed.** Require a live connection, selected node, supported amount and operator confirmation. Use the firmware's native units. Slide 16 models kilograms while slide 17 shows grams. Verify the conversion against the physical dispenser or expose the calibrated preset/cycle supported by the device.
- **Evidence.** Persist requested, hub accepted, node executed, failed or unknown as distinct outcomes where observable. A successful BLE write establishes only transmission at that layer. A motor completion can establish a cycle. Reporting measured feed mass requires corresponding feedback.
- **Duplicate requests.** Disable repeat taps while pending. Use a stable command ID and device-side deduplication if supported. A lost acknowledgement leaves the result unknown. Reconnect and query history before another operator decision. Never automatically replay an uncertain physical feed.
- **Monitoring.** Store observation time separately from retrieval time. After a disconnect show the last observation and its age. Display absent or unsupported readings as unavailable. A connected hub can still have an unreachable node.
- **Schedules.** The phone edits a draft. Mark it active only after the executing device confirms persistence or returns the matching schedule on readback. Confirm clock source, local time zone, power-loss behaviour and missed-run policy. Test after the phone leaves. Disable scheduling if the hub clock or execution ownership cannot be established.
- **Recovery.** On reconnect, identify the hub, refresh its node list, reconcile uncertain commands and fetch events since the last supported cursor. Use device event IDs for deduplication when available. Where firmware lacks history or correlation, retain that uncertainty in the local record.

## Acceptance and delivery

| Date (Malaysia) | Demonstrable outcome |
| --- | --- |
| Tue 1–Wed 2 Dec | Arrange hardware handoff and check live-link format. Obtain a device trace. On the Poco F3 or Akina's Android phone, discover the hub and read one real value with internet off. Agree the test portion and where it may be dispensed. |
| Thu 3–Fri 4 Dec | Ship an installable build through the whole manual-feed path. Bench-test the owner-approved portion into a container, capture the device reply, restart the app and verify history. Test a double tap, permission denial, unreachable node and disconnect just after send. |
| Sat 5–Sun 6 Dec | Have the intended operator install and use the release. Ask them to identify the feeder and determine whether feeding succeeded without coaching. Observe one real task, record friction, collect permitted evidence, then retest the fix. Verify schedules with the phone disconnected if supported. |
| Mon 7 Dec | Freeze tested scope, verify clean install and live link on a second phone, finalize build-week GitHub commits, record the two-minute demo and one-line user description. |
| Tue 8 Dec | Submit the working-product URL, repo, video and permitted user evidence before noon MYT. |

If hardware arrives on Friday, use the preceding days for the offline app, simulator, installation and operator walkthrough. Reserve the first hardware session for one read and one observed dispense. If actuation is unavailable, ask whether real status or feeding records alone solve an operator task. Validate that smaller product with the operator before presenting it as a pilot. Distinguish simulator results from hardware use in the submission.

## Hardware handoff

Slide 13 identifies the ESP32 hub, BLE and local Wi-Fi AP, onboard NVS/LittleFS, LoRa transmitter/receiver and actuator nodes with a status return path. Slide 17 illustrates advanced web configuration at 192.168.10.1. Treat that address as a design example until observed on the unit. The slides give the architecture. Board variant, installed firmware, actual commands, acknowledgement semantics, sensor population and dose calibration remain bench checks. These details can be resolved from firmware documentation or one working session with the supplied prototype.

## Mobile platforms and operator help

Use shared React Native screens and SQLite for Android and iOS. Validate the control prototype on the Poco F3 first. Isolate Bluetooth permissions and connection handling in the device adapter. Verify discovery, reconnection and stable hub identity on an iPhone before claiming iOS hardware support. The mobile folder contains a bilingual offline FAQ and an optional server-side ILMU topic matcher. Only a submitted question reaches the help service. Feeder commands and device data stay on the local path.
