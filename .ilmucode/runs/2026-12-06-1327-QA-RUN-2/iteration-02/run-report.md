# Run report: Iteration 02 — review() one-shot release guard in backend service

- Run ID: 2026-12-06-1327-QA-RUN-2 / iteration-02
- Run type: test-fix (iteration)
- Started / stopped: 2026-12-06 13:39 / 13:50 (~11 min including exploration of several candidate behaviors)
- Starting branch and commit: `the-rith-loop` @ 142de40ab (working tree as left by iteration-01)
- Scope: One behavior: `review()` in `mobile/backend/service.mjs` — the operator's one-time confirmation of an unresolved feeding result.
- Status: PASS (defect reproduced, fixed, and verified)

## Behavior selected

`openBackend().review(id)` in `mobile/backend/service.mjs:121-125`:

- Documented contract (source comment, line 121): "Call only after the operator explicitly reviews unresolved hardware activity." — i.e. one explicit review per unresolved result.
- The guard `check(result.changes === 1, 'No unresolved result to review')` already rejects reviewing a completed command, a missing id, or an already-terminal state — the existing test (`backend.test.mjs:91-101`) covers only the happy path (review once, then feed again).
- The `one_pending` unique index in `backend/schema.mjs:17-18` treats `reviewed=0` as the definition of "pending release", which the UPDATE's WHERE clause did not include.

Defect: after a first review set `reviewed=1`, the command's `state` stays `'unknown'`, so the UPDATE `WHERE state IN ('unknown','accepted')` matched again and returned `changes=1` — a second (or nth) `review()` call silently succeeded. The "No unresolved result to review" guard never fired for repeats, so any caller could re-confirm the same hardware activity indefinitely.

Two candidate behaviors were explored and rejected before this one (no defect found, nothing invented): the AskKina pending-feed warning across fresh conversations/hub switches (warning correctly shown in all cases — verified by execution), and `history()` keyset pagination plus `saveSchedule`/`feed()` validation contracts (all behave as documented).

## Tests added or reused

Added one regression test to the existing suite `mobile/backend/backend.test.mjs`: `reviewing an unresolved result is a one-shot release` — drops the simulator reply to create an `unknown` command, reviews it, asserts a **second** review rejects with `/No unresolved result/`, then verifies a new feed for that node completes and the simulator dispensed exactly twice (the dropped-reply feed dispensed once before its reply was lost, the new feed once).

## Exact commands and results

All from `mobile/`.

| Command | Result / exit code |
|---|---|
| `node --test backend/backend.test.mjs` (focused, pre-fix) | 6 tests, 5 pass, 1 fail — `not ok 6 - reviewing an unresolved result is a one-shot release`, `AssertionError: Missing expected rejection.` at backend.test.mjs:112 (second `review()` resolved instead of rejecting) |
| `node --test backend/backend.test.mjs` (focused, post-fix, first rerun) | still 1 fail, but moved: `2 !== 1` at backend.test.mjs:114 — the one-shot guard now works; the test's own dispense-count expectation was wrong (see below) |
| `node --test backend/backend.test.mjs` (focused, post-fix, after test correction) | 6 tests, 6 pass, 0 fail — exit 0 |
| `node --test backend/backend.test.mjs askKina.test.mjs ble.test.mjs bleReport.test.mjs scheduleTime.test.mjs help-server.test.mjs release.test.mjs` (full mobile node regression) | 40 tests, 40 pass, 0 fail — exit 0 |
| `node --test askKina.test.mjs` (mid-verification) | 8 tests, 8 pass, 0 fail |
| `npm run lint` / `npm run format:check` | NOT RUN effectively — eslint/prettier binaries not installed locally (no `node_modules/` in `mobile/`); installing packages is prohibited, so these remain CI checks. The edits match the surrounding style. |

## Changes made

- `mobile/backend/service.mjs` (fixer patch, 1 line): added `AND reviewed=0` to the `review()` UPDATE's WHERE clause, aligning it with the guard's one-shot intent and the `one_pending` index definition (`schema.mjs:17-18`).
- `mobile/backend/backend.test.mjs` (QA): added the regression test above; one expectation corrected during verification (`sim.dispenses` is 2, not 1 — the simulator deliberately records the dispense before dropping the reply, mirroring real hardware where the feed may have actually happened; that is exactly why the command stays `unknown`).

No other files touched. Pre-existing untracked items (`.ilmucode/`, `package.json`, `package-lock.json`, `mobile/scheduleTime.test.mjs`) and iteration-01 changes preserved.

## Defect reproduced and fixed?

**Yes.** Reproduced (second `review()` resolved, exit failure "Missing expected rejection"), root cause identified (WHERE clause missing `reviewed=0`), one-line fix applied, focused test green, and the full 40-test mobile node regression suite green. Two fix-and-rerun cycles: the first rerun exposed an error in my new test's dispense-count expectation (QA assumption, not a product defect), which I corrected — the assertion guarding the defect itself was never weakened.

## Remaining issues and limits

- ESLint/Prettier could not run locally (binaries not installed; package installation prohibited). The `service.mjs` edit is a single WHERE-clause change in the existing style; CI should confirm.
- `review()` currently has no UI call site (the UI uses the manual feed flow); the guard is still the documented API contract, exercised by tests.
- The initial exploration scripts (AskKina probes, pagination probes) were throwaway and not preserved.

## Suggested next iteration

A different documented behavior, e.g. the `unresolved` list contract after `review()` (`service.mjs:39` filters `reviewed=0`), or the `farmAnswer.js`/`farm.py` readings-query parity noted in iteration-01's report.
