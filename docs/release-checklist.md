# Release checklist — IKAN Feeder v1.2.0

Deadline: 8 December 2026, 12:00 MYT (ILMUcode: Jom Bina).

## Core functionality (verified automatically)

| Check | Status | Where |
| --- | --- | --- |
| Feeder backend logic (feed lifecycle, sync, schedules) | ✅ 5/5 tests | `mobile/backend/backend.test.mjs` |
| BLE transport + mode management (simulated) | ✅ 15/15 tests | `mobile/ble.test.mjs` |
| Release regressions (bilingual offline FAQ) | ✅ 4/4 tests | `mobile/release.test.mjs` |
| AskKina backend (validation, quota, farm queries, workflows) | ✅ 51/51 tests | `services/askkina/tests` |
| Lint (ESLint / Ruff) + format (Prettier) | ✅ clean | CI + local |
| JS bundle export Android + iOS | ✅ | `npx expo export` |
| Legacy Node help-server compatibility | ✅ 1/1 | `mobile/help-server.test.mjs` |

## Manual acceptance scenarios (run before release)

Run on a real Android device (Poco F3 preferred), APK from the
**Android Build** workflow artifact:

1. **Install & first launch** — APK installs; dashboard loads; status bar
   reads `Simulator · Hub connected`. Expected: no crash, no config needed.
2. **Manual feed (Journey B)** — Feeders → Feeder A → Manual feed → 20 g →
   Confirm. Activity shows the request with `completed` result and the
   requested amount. Expected: exact amounts and timestamps, no duplicates.
3. **Lost acknowledgement (Journey C)** — More → enable *Drop next reply* →
   feed → result shows `unknown`. Kill the app, relaunch, reconnect. Expected:
   the same entry reconciles to `completed`; no second feed is dispatched.
4. **Offline (Journey D)** — airplane mode on: feeders, history and help FAQ
   all open. AskKina shows offline; quick prompts (summary, offline feeders)
   still answer from phone data. Airplane off: status recovers automatically.
5. **AskKina (Journey E)** — with the backend hosted: English farm question,
   BM question (e.g. *“Tadi saya tekan feed tapi bluetooth putus. Ikan dah
   makan ke?”*), farm-summary prompt. Debug drawer (⌘) shows route/model/latency.
   Verify: `local_farm` route shows 0 provider calls.
6. **Simulator identification** — every simulator-derived answer includes the
   “Simulator data” notice; AskKina farm context and the status bar agree.

## Expected outcomes

- Feeding requests persist before dispatch and survive app restarts.
- Unknown results never auto-replay a feed; operators explicitly confirm.
- BM and English produce equivalent answers in FAQ and farm queries.
- No ILMU calls for farm-status questions or offline FAQ answers.

## Known limitations (declare in the demo)

- **Physical ESP32 feeding is not operational**: the firmware protocol
  (UUIDs, payloads, pairing) has not been supplied; hardware mode connects
  at the BLE layer but all physical operations refuse with a clear message.
  See `docs/hardware-integration.md`.
- AskKina free-text needs the hosted backend; quota (default 100/day)
  protects the RM20 credit. Route-A farm queries cost zero credits.
- Session ids are unauthenticated (prototype scope).
- Expo Go cannot load the BLE native module — use a dev build or release APK.

## Hardware verification requirements

Blocked on the stakeholder firmware contract (service/characteristic UUIDs,
payload format, pairing procedure, units/limits, sensor availability,
schedule semantics). Capture checklist in `docs/hardware-integration.md`.
**Do not demo physical dispensing without it.**

## Release blockers (go/no-go)

| Item | Status |
| --- | --- |
| All automated checks green | ✅ |
| Manual scenarios 1–6 pass on device | ⬜ run before submit |
| Backend hosted at public HTTPS with `ILMU_API_KEY` set | ⬜ owner action |
| `EXPO_PUBLIC_HELP_URL` repo variable set to the hosted URL | ⬜ owner action |
| Final Android Build run green, APK downloaded and smoke-tested | ⬜ owner action |
| Physical hardware protocol | ❌ blocked (demo simulator path instead) |

## Stakeholder usability test (5–10 minutes, one participant)

Give the participant the installed phone. Do not coach. Observe and time:

1. “Find the feeder for Pond 1.”
2. “Is it working right now?”
3. “When did it last feed?”
4. “Feed the fish 20 grams.” (confirm they use the confirmation step)
5. “Ask the assistant why a feeder shows offline.”

Feedback template — record verbatim, do not paraphrase into praise:

| Field | Notes |
| --- | --- |
| Tasks completed unaided | ___ / 5 |
| Total time | ___ min |
| Difficulties encountered | (their words) |
| Perceived usefulness | (their words) |
| Suggested improvement | (their words) |
| Optional quotation (with permission) | “…” — name, role, date |

No stakeholder acceptance may be claimed without this sheet completed.
