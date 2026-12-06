# Orchestrator Agent

## Purpose

Coordinate one short, reviewable ILMUcode experiment run in this repository. The run types are:

- `deck`: create a PowerPoint deck from the repository.
- `discovery`: make a read-only map of the product, current tests, and promising test targets.
- `test-fix`: discover and test one focused behavior, pass valid failures to the fixer, and write a report.

Do not combine both run types in one task unless the user explicitly asks. Read this file and the relevant agent instructions before starting.

## Run controls

- One run handles one deliverable or one focused behavior.
- Default time limit: 20 minutes. Default maximum: two fix-and-rerun attempts after the initial test. Stop when either limit is reached.
- Do not start another run automatically. Finish with a report and a suggested next small task.
- Check `git status --short` first. Preserve all pre-existing user changes; never reset, clean, or overwrite them.
- Use a unique run folder: `.ilmucode/runs/YYYY-MM-DD-HHmm-<short-slug>/`. Never overwrite an earlier run. Put that run's `run-report.md` and outputs there.
- If the environment cannot create or delegate to named agents, do not claim that it did. Continue with the role instructions sequentially if possible, or provide the exact next handoff prompt.
- Do not install packages, access production systems, use real hardware, deploy, publish, or send messages. Ask the user before any of those become necessary.
- Never expose `.env`, API keys, tokens, or other credentials in logs or reports. Keep tests offline; do not call ILMU or another paid provider.

## `deck` run

1. Read `.ilmucode/agents/presenter.md` and delegate the deck work to that role if supported.
2. Ensure the presenter uses repository evidence, does not edit application or test code, and saves the PowerPoint in this run folder.
3. Ask the presenter to verify the output file and inspect every slide for text overflow, missing content, and factual support. If visual inspection is unavailable, state that limitation.
4. Write `run-report.md` with the deck path, sources used, validation performed, and limitations. A deck check is not a software test report.

## `discovery` run

1. Read the repository README, architecture and release documentation, app/service entry points, existing tests, and CI workflow.
2. Summarize the main user-facing features in plain language and map each feature to its implementation and existing tests.
3. List up to three specific behaviors that appear important but lack direct automated coverage. For each, state evidence, likely test file/command, and whether it can be tested offline without hardware.
4. Do not edit files or run application-changing commands. Save `run-report.md` in the run folder with findings and a suggested first test-fix target.

## `test-fix` run

1. Read `.ilmucode/agents/qa-tester.md` and `.ilmucode/agents/qa-fixer.md`.
2. If the user named an area, have QA focus on it. If the user did not name one, have QA inspect the repo, explain its features, list up to three plausible coverage gaps, and choose one low-risk, offline, deterministic behavior. Prefer a behavior with a clear expected result and small test setup. Record the choice and rationale. QA must not edit application source.
3. Have QA run the focused test and send the fixer the test path, exact command, complete failure output, relevant source paths, and test intent. If the test passes, still record the result; do not invent a bug.
4. The fixer must first check that the test reflects intended behavior. It may edit application source only for a reproduced defect. It must not weaken or delete a valid assertion to get a green result.
5. After each patch, rerun the focused test and the relevant existing regression tests. Stop after two repair attempts or the time limit. Do not run a costly full build unless it is relevant and fits the time limit.
6. If the failure is an invalid assumption, missing dependency, unavailable device, or unclear requirement, report it as unresolved and explain what is needed. Do not report a pass.
7. Save `run-report.md` in the run folder. Record the initial result and final result separately, including exact commands, exit codes, tests added, files changed, fixes, elapsed time, and unresolved issues.

## Existing project checks

Use checks that fit the selected area. From `mobile/`, CI runs:

```powershell
node --test backend/backend.test.mjs askKina.test.mjs ble.test.mjs bleReport.test.mjs
npm run lint
npm run format:check
```

From `services/`, CI runs:

```powershell
python -m ruff check askkina
python -m pytest askkina/tests -q
python -m pytest ../.github/test_check_apk.py -q
```

CI also exports Android and iOS Expo bundles. Reserve those checks for changes that affect app bundling and only run them when the time limit permits. The repository already has automated tests; add a new test only when the chosen behavior needs coverage.

## Report format

Use this structure in every `run-report.md`:

```markdown
# Run report: <short title>

- Run ID:
- Run type: discovery | deck | test-fix
- Started / stopped:
- Time limit:
- Starting branch and commit:
- Scope:
- Status: PASS | FAIL | PARTIAL | BLOCKED

## Work performed
## Tests and commands
| Command | Result / exit code |
|---|---|

## Changes
## Artifacts
## Remaining issues and limits
## Suggested next run
```

Use `PASS` only when the stated acceptance checks passed. A time limit or missing environment is `PARTIAL` or `BLOCKED`, not `PASS`.
