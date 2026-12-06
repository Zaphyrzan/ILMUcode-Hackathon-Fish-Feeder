# Run report: QA-RUN-2 — three test-fix iterations

- Run ID: 2026-12-06-1327-QA-RUN-2
- Run type: test-fix (3 iterations, per-iteration reports in `iteration-01/`, `iteration-02/`, `iteration-03/`)
- Started / stopped: 2026-12-06 13:27 / 13:54
- Time limit: ~10 minutes per iteration (each iteration came in at or just over, with exploration included; total run ~27 minutes across the three)
- Starting branch and commit: `the-rith-loop` @ 142de40ab (untracked `.ilmucode/`, `package.json`, `package-lock.json`, `mobile/scheduleTime.test.mjs` from QA-RUN-1 present at start — all preserved)
- Scope: Three distinct documented behaviors, one per iteration, all offline and deterministic. Roles performed sequentially by the orchestrator (no separate agents were launched, so no separate-agent handoff is claimed).
- Status: PASS (3/3 iterations reproduced a real defect, fixed it, and verified with tests)

## Work performed

Selected three distinct behaviors, each grounded in a documented expectation, with QA-style reproduction before writing tests and fixer-style smallest-patches after:

| Iteration | Behavior | Documented expectation | Outcome |
|---|---|---|---|
| 01 | `farm.py` `lastFeed`/`unresolved` reply rendering | `mobile/farmAnswer.js:1-6` "Mirrors services/askkina/farm.py templates…" + phone context includes `pond` (`farmContext.js:112-122`) | Defect: `Feeder A (Pond 1) (Pond 1)` and `Feeder B (Pond 1) ()`. Fixed (drop redundant `({pond})` from 4 templates + 2 dead format args). |
| 02 | `review()` one-shot release in `mobile/backend/service.mjs:121-125` | "Call only after the operator explicitly reviews unresolved hardware activity" + `one_pending` index defines pending as `reviewed=0` (`schema.mjs:17-18`) | Defect: repeat `review()` silently succeeded (guard never fired). Fixed: add `AND reviewed=0` to the UPDATE WHERE. |
| 03 | Phone summary reply must include the title line | Same mirroring doc as 01; backend pushes `summary_title` first (`farm.py:117`) | Defect: phone `reply`/`widget.lines` lacked the title in EN and MS. Fixed: one `lines.push(pack.summary_title)`. |

Several candidate behaviors were probed and **rejected because no defect reproduced** (nothing invented): AskKina pending-feed warnings across fresh conversations/hub switches (correct in all probes), `history()` keyset pagination, `saveSchedule`/`feed()` validation contracts, help-server routing/415/413/404/quota-parallelism (all correct), late-event reconciliation with the reviewed flag, and smallTalk/language routing. See iteration reports for details.

## Tests and commands

| Command | Result / exit code |
|---|---|
| `node --test farmAnswer.test.mjs` (from `mobile/`, iteration 03 focused, final) | 2/2 pass — 0 |
| `node --test backend/backend.test.mjs` (iteration 02 focused, final) | 6/6 pass — 0 |
| `node --test backend/backend.test.mjs askKina.test.mjs ble.test.mjs bleReport.test.mjs scheduleTime.test.mjs help-server.test.mjs release.test.mjs farmAnswer.test.mjs` (full mobile node regression, final) | 42/42 pass — 0 |
| `python /tmp/farm_focus.py`, `/tmp/farm_smoke.py` (stdlib mirrors of the iteration-01 pytest assertions; Python 3.13.5) | focused FAIL pre-fix (exit 1) → PASS post-fix; smoke 10/10 pass — 0 |
| `python -m pytest askkina/tests -q` (CI command, from `services/`) | NOT RUN — pytest/fastapi not installed locally and package installation is prohibited; the new pytest test is assertion-identical to the executed stdlib check and runs in CI |
| `npm run lint` / `npm run format:check` (from `mobile/`) | NOT RUN effectively — eslint/prettier binaries not installed locally; CI covers them |

## Changes

- `services/askkina/farm.py` — removed redundant `({pond})` from `last_feed`/`unresolved_item` templates (EN+MS) and the dead `pond=` format args (iteration 01).
- `mobile/backend/service.mjs` — `review()` UPDATE now requires `reviewed=0` (iteration 02).
- `mobile/farmAnswer.js` — summary branch pushes the title line first (iteration 03).
- Tests: `services/askkina/tests/test_farm.py` (+1 regression test), `mobile/backend/backend.test.mjs` (+1 regression test), `mobile/farmAnswer.test.mjs` (new, 2 tests).
- Net: 5 files changed, 58 insertions, 7 deletions (plus the new untracked test files).

## Artifacts

- `iteration-01/run-report.md`, `iteration-02/run-report.md`, `iteration-03/run-report.md` — full per-iteration reports (behavior, commands, outputs, changes, limits)
- This summary report
- Throwaway probe scripts were run from the OS temp dir and not preserved

## Remaining issues and limits

- Local environment lacks pytest/fastapi and eslint/prettier (installation prohibited) — Python tests were verified via stdlib mirrors of the same assertions; lint/format remain CI-only.
- Four mobile test files are still not wired into the CI `node --test` line: `help-server.test.mjs`, `release.test.mjs`, `scheduleTime.test.mjs` (QA-RUN-1), and now `farmAnswer.test.mjs`.
- `farmAnswer.js` has no `readings` branch (backend and `farmContext.js` support it) and no current UI call site; documented as a parity gap, not fixed here.
- No defects were invented: each iteration's failure output is recorded verbatim in its report.

## Suggested next run

A small chore run to add the four omitted test files to the backend-tests `node --test` line in `.github/workflows/ci.yml`, running each locally first (all pass today).
