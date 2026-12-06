# Run report: QA test-fix — `nextSlot` schedule-time edge cases

- Run ID: 2026-12-06-1315-QA-RUN-1 (requested slug: QA-RUN-1)
- Run type: test-fix
- Started / stopped: 2026-12-06 13:15 / 2026-12-06 13:19
- Time limit: 20 minutes (used ~4 minutes)
- Starting branch and commit: `the-rith-loop` @ 142de40ab23159ee1e98e8faa328e76a7d06f98f
- Scope: One focused test-fix behavior chosen from the discovery run's shortlist: `nextSlot()` in `mobile/scheduleTime.mjs`. Fully offline and deterministic; no packages installed, no network, no hardware, no production access, no deploy.
- Status: PASS (the chosen behavior now has a passing focused regression test; no defect existed to fix)

## Work performed

1. Read the orchestrator, QA-tester, and QA-fixer agent instructions and the discovery run report (`.ilmucode/runs/2026-12-06-DISC-feature-test-map/run-report.md`).
2. Checked `git status --short`; pre-existing untracked `.ilmucode/`, `package.json`, `package-lock.json` were preserved untouched throughout.
3. Delegated the QA/test-author role to a subagent with the run constraints. QA confirmed the feature/test map, chose one behavior, added a focused regression test, and ran it.
4. Per run rules, since the test passed on the first run (exit 0, 3/3 pass), no failure was passed to the fixer and no fix attempt was made. The orchestrator independently re-ran the commands to confirm the reported results.

### QA inspection summary (features and existing coverage)

IKAN Feeder (v1.3.0) is a React Native/Expo Android app for fish farmers: a SQLite-backed feeder hub (feed lifecycle, idempotent commands, lost-reply reconciliation, schedules — `mobile/backend/service.mjs`, covered by `backend/backend.test.mjs`), a BLE layer with firmware capability gating (`mobile/esp32ble.js` and related, 15 tests in `ble.test.mjs`), an offline-first bilingual assistant AskKina (`mobile/askKina.mjs` + `farmAnswer.js`, 8 tests in `askKina.test.mjs`), and a FastAPI proxy service (`services/askkina/`, pytest suite). CI runs ESLint/Prettier, four `node --test` files, and ruff/pytest — but omits `help-server.test.mjs` and `release.test.mjs`. Coverage is strong on backend sync, BLE gating, and the Python service; weak on the operator UI, the local farm answer pack, and `nextSlot` edge cases.

### Selected behavior and rationale

**Behavior: `nextSlot(rule, now)` in `mobile/scheduleTime.mjs` — minute-boundary math in Malaysian wall time, strict `at > now` slot exclusion, 7-day lookahead, and invalid/disabled-rule rejection.**

Documented expected results (evidence):

- `mobile/scheduleTime.mjs:2-4` — schedules use Malaysian wall time, Monday is day bit zero, and disabled rules, non-integer minutes, or missing `days` return `Infinity` (no slot).
- `mobile/backend/service.mjs:129-130` — schedule rules are validated as `days` 1..127, `minute` 0..1439, `enabled` boolean.
- `mobile/scheduleTime.mjs:11` — a slot counts only when `at > now` (strict) and the day bit matches.

Rationale: this pure function feeds both the operator dashboard (`mobile/OperatorApp.js:74`) and AskKina's "next schedule" answer (`mobile/askKina.mjs:227`), yet prior coverage was only 3 assertions inside one test (`mobile/askKina.test.mjs:63-76`) with a single `now` and one `days` value. Boundary minutes 0/1439, the `at === now` exclusion, same-weekday 7-day lookahead, `days:0`, and invalid-rule rejection were untested. It is small, offline, deterministic, and needs no stubs.

### Fixer involvement

None. The focused test passed on the first run, so per the run rules ("do not invent a bug if the tests pass") there was no valid reproducible failure to hand to the fixer. Zero fix-and-rerun attempts were used; the three-attempt budget was untouched.

## Tests and commands

All commands run from `mobile/`. Exit code shown after the summary.

| Command | Result / exit code |
|---|---|
| `node --test scheduleTime.test.mjs` | 3 tests, 3 pass, 0 fail — exit 0 (initial QA run; re-confirmed by orchestrator) |
| `node --test askKina.test.mjs` (existing regression suite for the touched area) | 8 tests, 8 pass, 0 fail — exit 0 |
| `node --test scheduleTime.test.mjs askKina.test.mjs` (combined verification) | 11 tests, 11 pass, 0 fail — exit 0 |

## Changes

- Added `mobile/scheduleTime.test.mjs` (new file, untracked): 3 `node:test` regression tests — (1) minute-0 and minute-1439 map to the correct Malaysian-time day boundary, e.g. `2026-12-07T01:00:00Z` + `{minute: 0, days: 127}` → `2026-12-07T16:00:00Z`; (2) a slot exactly at `now` is skipped (rolls to the next matching day) and a Wednesday-evening Monday-only rule rolls exactly 5 days ahead; `days: 0` → `Infinity`; (3) invalid rules (minute −1, 1440, 780.5; missing `days`) return `Infinity` instead of throwing.
- No application source, workflow, or existing test files were modified. Pre-existing untracked `.ilmucode/`, `package.json`, `package-lock.json` preserved.

## Artifacts

- This report: `.ilmucode/runs/2026-12-06-1315-QA-RUN-1/run-report.md`
- New test: `mobile/scheduleTime.test.mjs`
- Input: `.ilmucode/runs/2026-12-06-DISC-feature-test-map/run-report.md`

## Remaining issues and limits

- The expected values were hand-verified against the implementation's documented semantics, so the tests document the code's declared behavior rather than an independently written external spec.
- The new `scheduleTime.test.mjs` is not wired into CI: `.github/workflows/ci.yml` backend-tests runs only `backend/backend.test.mjs askKina.test.mjs ble.test.mjs bleReport.test.mjs`. Same for the previously identified CI omissions (`help-server.test.mjs`, `release.test.mjs`). Adding these is a small config change left for a future run (changing CI was outside this run's chosen behavior and would have required a fixer decision after a failure, which never occurred).
- Lint/format checks (`npm run lint`, `npm run format:check`) were not run; the new file follows the existing test style but was not lint-verified.

## Suggested next run

A `test-fix` or small chore run to wire the omitted test files into CI: add `scheduleTime.test.mjs`, `help-server.test.mjs`, and `release.test.mjs` to the backend-tests `node --test` line in `.github/workflows/ci.yml` and run all of them locally from `mobile/` to confirm they pass (the discovery report notes the two older files guard real regressions: BM FAQ haystack and help-server quota/405).
