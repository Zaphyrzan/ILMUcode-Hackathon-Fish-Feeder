# Run report: Discovery — product feature map and test coverage

- Run ID: 2026-12-06-DISC-feature-test-map
- Run type: discovery
- Started / stopped: 2026-12-06 12:40 / 12:47
- Time limit: 30 minutes
- Starting branch and commit: `the-rith-loop` @ 142de40ab23159ee1e98e8faa328e76a7d06f98f
- Scope: Read-only map of product features, existing automated tests, CI checks, and up to three safe candidate test-fix targets. No files edited, no app-changing commands run.
- Status: PASS

## Work performed

Read the orchestrator discovery instructions, then delegated a thorough read-only exploration of the repository (README, docs, mobile/ and services/ source, all test files, and `.github/workflows/*`).

## Product: IKAN Feeder (v1.3.0)

A React Native / Expo Android app for fish farmers to track feeding across pond feeders, resilient to lost connections, with a bilingual (English / Bahasa Melayu) assistant "AskKina" and a FastAPI service that proxies the ILMU AI.

## Feature → implementation → test map

| Feature | Key implementation | Automated test |
|---|---|---|
| Feeder backend: feed lifecycle, idempotent commands, lost-reply sync/reconciliation, schedules, labels, sensors (SQLite) | `mobile/backend/service.mjs`, `schema.mjs`, `simulator.mjs` | `mobile/backend/backend.test.mjs` (5 tests) |
| Hub simulator ("Drop next reply" recovery demo, 3 feeders / 2 ponds) | `mobile/backend/simulator.mjs`, `mobile/demoHub.js` | via backend tests |
| Operator UI (dashboard, feeders, manual feed, history, schedules, labels) | `mobile/OperatorApp.js`, `mobile/operator-ui.js` | none (manual: `apps/mobile/MANUAL-TEST.md`, `docs/release-checklist.md`) |
| BLE layer (scan/connect/reconnect; all capabilities gated until firmware confirmed) | `mobile/esp32ble.js`, `esp32Protocol.js`, `connectionManager.js` | `mobile/ble.test.mjs` (15 tests, RN stubs) |
| Bluetooth check screen (read-only scan, shareable JSON report) | `mobile/BluetoothCheck.js`, `mobile/bleReport.mjs` | `mobile/bleReport.test.mjs` (3 tests) |
| AskKina offline answers (local farm records, schedules, small talk, bilingual) | `mobile/askKina.mjs`, `scheduleTime.mjs`, `farmAnswer.js`, `farmContext.js` | `mobile/askKina.test.mjs` (7 tests) |
| AskKina help UI (offline FAQ fallback, online AI chat, issue report) | `mobile/FeederHelp.js` | partial: `mobile/release.test.mjs` (source-level) |
| AskKina FastAPI service (chat routing, FAQ RAG, workflows, sessions, quota, rate limits) | `services/askkina/api.py` and modules | `services/askkina/tests/test_backend.py`, `test_farm.py`, `test_hardening.py` |
| Release/CI APK packaging checks | `.github/check_apk.py` | `.github/test_check_apk.py` |
| Legacy Node help server (topic matcher, daily quota) | `mobile/help-server.mjs` | `mobile/help-server.test.mjs` |

## Current test coverage

CI (`.github/workflows/ci.yml`) runs:
- mobile-quality: ESLint + Prettier check over `mobile/`
- backend-tests: `node --test backend/backend.test.mjs askKina.test.mjs ble.test.mjs bleReport.test.mjs`
- python-quality: `ruff check askkina`, `pytest askkina/tests -q`, `pytest ../.github/test_check_apk.py -q`
- bundle-android / bundle-ios Expo export; `android-build.yml` does per-ABI Gradle builds with APK validation.

Coverage is strongest on the backend sync/reconciliation semantics, BLE protocol gating and reconnect behavior, and the Python AskKina service (farm queries, hardening, rate limits). Weak spots: the operator UI layer, the mobile-side local farm answer pack, and two test files not wired into CI (see below).

## Candidate test-fix targets (safe, offline, no hardware)

1. **CI omits `help-server.test.mjs` and `release.test.mjs`** — `.github/workflows/ci.yml` backend-tests lists only 4 test files, and `mobile/package.json` has no aggregate `npm test`. Both omitted tests guard real regressions (BM FAQ haystack; help-server quota/405). Fix: add both files to the CI `node --test` line. Fully offline, near-zero risk, no new test code needed.
2. **`scheduleTime.mjs` `nextSlot` edge cases** — pure function (day-bit matching, 7-day lookahead, Malaysia timezone math) with only two narrow cases in `mobile/askKina.test.mjs:74-89`. Add table-driven tests for minute 0 / 1439, all day combinations, disabled rule. Fully offline, deterministic.
3. **`farmAnswer.js` local bilingual answer pack has zero tests** — `localFarmAnswer()` (`mobile/farmAnswer.js`) builds offline replies and widgets but is imported by no test. Testable offline; may need a React Native stub (like `testStubs.mjs`) since it imports RN modules. Note `farmContext.js` also imports `demoHub.js` (expo-sqlite), which needs stubbing.

Honorable mention: `OperatorApp.js` feed flow (`feed()`, schedule save) is only covered by manual checklists — higher risk/effort, not a good first target.

## Tests and commands

| Command | Result / exit code |
|---|---|
| `git status --short` | ok; pre-existing untracked `.ilmucode/`, `package.json`, `package-lock.json` preserved untouched |
| `git log -1` | `142de40ab…` on `the-rith-loop` |

## Changes

None (discovery run; read-only).

## Artifacts

- This report: `.ilmucode/runs/2026-12-06-DISC-feature-test-map/run-report.md`

## Remaining issues and limits

- Coverage assessment is based on reading, not on executing tests (discovery run does not run application-changing commands; existing test commands were not run here).
- The operator UI cannot be unit-tested without significant stubbing; noted but excluded as a target.

## Suggested next run

A `test-fix` run on target 1: extend the CI backend-tests `node --test` line to include `help-server.test.mjs` and `release.test.mjs`, run both locally from `mobile/` to confirm they pass, and verify the workflow YAML. Small, offline, and immediately verifiable.
