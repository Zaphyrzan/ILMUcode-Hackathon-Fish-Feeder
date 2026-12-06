# Copyable ILMUcode Orchestrator Prompt

Copy one of the prompts below into ILMUcode. Start a new task for each run so each has its own time limit and report. You do not need to know the repository's features before starting: the discovery and QA roles inspect it and identify a sensible first target.

---

Read and follow `.ilmucode/agents/orchestrator.md` and the role file(s) it names. Use the repository's `.ilmucode/agents/` instructions as the source of agent responsibilities.

Run type: **[discovery / deck / test-fix]**

Run ID slug: **[short-unique-name]**

Time limit: **20 minutes**

For a **discovery** run, follow `.ilmucode/agents/orchestrator.md`'s discovery section. Report the product features, current test coverage, and up to three safe candidate test-fix targets. Do not edit files.

For a **deck** run, delegate to `.ilmucode/agents/presenter.md`. Create a PowerPoint about the repository and save it under this run's folder.

For a **test-fix** run, delegate first to `.ilmucode/agents/qa-tester.md`. Behavior/area: **[describe one, or write AUTO-DISCOVER if I have not selected one]**. For AUTO-DISCOVER, have QA explain the main features, map current tests, identify up to three coverage gaps, and choose one low-risk, offline, deterministic behavior with a documented expected result. If QA finds a reproducible failure, pass the exact test, command, output, and relevant source paths to `.ilmucode/agents/qa-fixer.md`. Have the fixer make a focused patch and rerun focused and relevant regression checks. Allow at most two fix-and-rerun attempts after the initial test.

Before editing, inspect `git status --short` and preserve existing changes. Use a new folder at `.ilmucode/runs/YYYY-MM-DD-HHmm-[run-id-slug]/`; do not overwrite earlier runs. Do not install packages, expose secrets, use paid API calls, access production, deploy, or operate physical hardware.

Write `run-report.md` in the run folder using the report format in `.ilmucode/agents/orchestrator.md`. Include exact commands, exit codes, changes, artifact paths, elapsed time, and unresolved issues. Stop at the time/attempt limit. Do not start another run automatically. If ILMUcode cannot actually delegate to named agents, say so and perform the roles sequentially only if the app supports that; do not claim delegation that did not occur.

## Suggested first test-fix prompt

Use this as-is when you want ILMUcode to inspect the repo and choose the first behavior:

> Read and follow `.ilmucode/agents/orchestrator.md`, `.ilmucode/agents/qa-tester.md`, and `.ilmucode/agents/qa-fixer.md`. Run type: test-fix. Run ID slug: `first-auto-discovery`. Time limit: 20 minutes. I have not selected a feature because I have not read the repository yet. Have QA inspect and explain the main features and existing test coverage, then choose one small, important, offline, deterministic behavior with a documented expected result that appears to need coverage. Add a focused regression test only if needed, run it, and pass a valid reproducible failure to the fixer. Stop after two fix-and-rerun attempts or the time limit. Save the selected behavior and rationale, exact commands, results, changes, and unresolved issues in a unique `.ilmucode/runs/` folder. Preserve existing changes. Do not install packages, use secrets or paid APIs, access production, deploy, or operate physical hardware. Do not invent a bug if the tests pass.
