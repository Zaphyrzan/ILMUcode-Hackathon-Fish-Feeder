# Run report: UI test setup — Jest + React Native Testing Library (HANDOFF)

- Run ID: 2026-12-06-1552-UI-TEST-SETUP
- Run type: UI test infrastructure setup (user-approved dependency install)
- Started / stopped: 2026-12-06 ~14:10 / 15:52
- Starting branch and commit: `the-rith-loop` @ 142de40ab (carrying QA-RUN-1/QA-RUN-2 changes)
- Scope: Install Jest + jest-expo + @testing-library/react-native, scaffold component-test harness, write first UI tests for `OperatorApp.js`, wire CI.
- Status: **PARTIAL** — harness works, 3 of 4 component tests green; the 4th test hangs after the heavy manual-feed test due to cross-test state leakage. User stopped the run and requested this handoff report. CI step NOT yet added.

## What was accomplished

### 1. Dependencies installed (user-approved)

`mobile/package.json` devDependencies now include `jest@30.5.2`, `jest-expo@58.0.16`, `@testing-library/react-native@14.1.1`, and `expo-asset` (needed transitively by `@expo/vector-icons` under Jest). `npm test:ui` script added. All offline, no network beyond the npm registry.

### 2. Harness scaffolded (new files)

- `mobile/jest.config.js` — jest-expo preset; widens the preset's babel transform regex `\.[jt]sx?$` → `\.[cm]?[jt]sx?$` so local `.mjs` modules (`askKina.mjs`, `scheduleTime.mjs`, `farmAnswer.mjs`, `backend/*.mjs`) transform correctly (this was a required fix — Jest loads them via require). moduleNameMapper maps `./demoHub` to a mock.
- `mobile/jest.setup.js` — loads the native mocks.
- `mobile/jest/mocks/nativeMocks.js` — mocks `expo-sqlite` (no-op driver), `expo-crypto`, `expo-sharing`, `expo-file-system`, `expo-status-bar`, `react-native-safe-area-context` (pass-through Views + zero insets — **required**: the real SafeAreaProvider renders nothing without native insets), and `../../esp32ble.js`. Alert is NOT mocked — jest-expo provides a mockable one; tests use `jest.spyOn(Alert, 'alert')`.
- `mobile/jest/mocks/demoHubMock.js` — controllable `demoHub` fake (disconnect/reconnect/dropNextReply jest.fns + inert session).
- `mobile/jest/mocks/sqliteFake.js` — no-op SQLite surface (component tests mock `./backend` instead).

### 3. Two real app bugs found and fixed by the harness

The strict test-renderer caught invalid JSX that React Native's production renderer silently tolerates — bare `{' '}` string children directly inside `<View>`/ScrollView fragments:

- `mobile/OperatorApp.js:370` (Dashboard fragment leading `{' '}`) — removed.
- `mobile/BluetoothCheck.js:236` (reportPanel fragment leading `{' '}`) — removed.

(The `{' '}` at `OperatorApp.js:326` is inside `<Text>` and is legal — left alone.)

### 4. Component tests written: `mobile/OperatorApp.test.jsx` (4 tests)

Mocks `./backend` (`getFeederBackend`) with a scriptable fake API returning the demo inventory (Feeder A/B online Pond 1, Feeder C offline Pond 2). Tests:

1. **dashboard renders the pond inventory and simulator status bar** — ✓ pass (asserts `Pond 1`/`Pond 2`, `2 of 2 online`/`0 of 1 online`, `Simulator · Test only · Connected`, `No upcoming schedule`).
2. **offline feeder is not available for manual feed** — ✓ pass (Feeders tab → Feeder C shown `Offline`).
3. **manual feed requires an explicit confirmation before dispatching** — ✓ pass (full navigation: Feeders → Feeder A → Manual feed → Feed now → asserts `Alert.alert('Confirm feed', …)` fires BEFORE `api.feed`, then `confirm.onPress()` → `api.feed` called once with `{node, amount 20, unit 'g'}` → Activity shows `Cycle completed · <date>` and `20 g`).
4. **cancel in the confirmation dialog never dispatches a feed** — ✗ **hangs/fails in full-suite runs** (passes in isolation).

## The one unresolved problem (start here next run)

**Symptom:** test 4 times out waiting for its initial dashboard render ("Unable to find Pond 1", even with a 10s waitFor), but only when it runs AFTER the heavy manual-feed test (test 3). Each test passes in isolation; four lightweight render-only tests in sequence also all pass. `Jest did not exit one second after…` warnings confirm dangling async handles.

**Facts established:**

- `cleanup()` runs in `afterEach` (unmounts the app, should clear the 30s `setInterval`).
- The `./backend` mock is re-created per test via the `global.__fakeApi` getter trick (Jest hoisting restriction workaround — see the mock factory in the test file).
- `connectionManager.js` and `demoHubMock.js` hold **module-level singleton state** that persists across tests in one worker: `registerSimulator(demoHub)` runs at `OperatorApp.js:44` import time; `activeMode`/`adapter` persist. Suspect #1.
- `Operator`'s `run()` uses a `lock` useRef — fresh per mount, so not it.
- A reproduction probe (heavy feed flow followed by a fresh mount) was written but the run was stopped before it completed. **Next step: re-run that probe** (script preserved in this report, below).

**Probe script (recreate as `mobile/probe.test.jsx`, run `npx jest probe --runInBand --testTimeout=30000`):** two tests — (a) the full feed-confirm flow, (b) a plain fresh mount with `waitFor(Pond 1)`. If (b) hangs after (a), bisect: comment out parts of the flow (tab press only? feed only? Alert confirm only?) to find what leaks. Likely fixes, in order of preference:

1. Add `jest.resetModules()` + dynamic `import('./OperatorApp')` per test (heavy but bulletproof against all module-level state).
2. Reset `connectionManager` state between tests (it exports no reset in app code — only tests' `resetForTests` in `connectionManager.js:110`, which exists! Call `connection.resetForTests(demoHub)` in `beforeEach` — check whether importing the real `connectionManager` in the test file conflicts with the demoHub moduleNameMapper).
3. Set `--forceExit` as a stopgap (not recommended for CI).

**Other known quirks of the harness (cost time to discover — don't rediscover):**

- `render()` from `@testing-library/react-native` under jest-expo is **async** — it returns a Promise; queries come from the awaited result. The global `screen` object is not bound in this setup. Use `const screen = await render(<App />)`.
- The bottom tab "Feeders" text collides with the dashboard stat card "3 Feeders" — use `screen.getAllByText('Feeders').pop()` for the tab.
- The Activity row renders composite text `Cycle completed · 6 Dec, 3:14 pm` — match with a regex `/Cycle completed · /`, not exact text.
- Never pass raw space template literals as View children (the two fixed bugs above); more may exist on other screens (`FeederHelp.js`, BluetoothCheck details screen) — the test renderer will catch them when those screens get tests.

## Tests and commands

| Command | Result |
|---|---|
| `npm install --save-dev jest jest-expo @testing-library/react-native` (mobile/) | ok |
| `npm install --save-dev expo-asset` (mobile/) | ok (fixed `Cannot find module 'expo-asset'`) |
| `npx jest --runInBand --testTimeout=30000` (mobile/) | 3 pass, 1 fail (test 4 hangs after test 3); suite does not exit cleanly (dangling handles) |
| `npx jest --runInBand -t "cancel"` | passes in isolation |
| `node --test backend/backend.test.mjs askKina.test.mjs ble.test.mjs bleReport.test.mjs scheduleTime.test.mjs help-server.test.mjs release.test.mjs farmAnswer.test.mjs` | 42/42 pass (existing node tests unaffected) |

## Changes (this run only)

- Modified: `mobile/package.json`, `mobile/package-lock.json` (dev deps + `test:ui` script), `mobile/OperatorApp.js` (stray space fix), `mobile/BluetoothCheck.js` (stray space fix).
- New: `mobile/jest.config.js`, `mobile/jest.setup.js`, `mobile/jest/mocks/{nativeMocks,demoHubMock,sqliteFake}.js`, `mobile/OperatorApp.test.jsx`.
- All QA-RUN-1/2 changes (farm.py, service.mjs, farmAnswer.js, their tests) still present and green.

## Remaining work (ordered)

1. Fix the cross-test state leak so all 4 tests pass in one run (see probe/fixes above).
2. Run `npm run lint` + `npm run format:check` in `mobile/` (binaries now installed!) and fix any issues in the new files — **not yet done**.
3. Add a CI job/step in `.github/workflows/ci.yml` (mirror `backend-tests`; working-directory `mobile`, `npm ci`, `npx jest`) — not yet done.
4. Consider wiring the four node-test files omitted from CI (`help-server`, `release`, `scheduleTime`, `farmAnswer`) into the backend-tests line (pre-existing issue from QA-RUN-1/2 reports).
5. Optional follow-ups: FeederHelp chat-overlay tests (offline FAQ fallback), BluetoothCheck screen tests (report JSON shape), Journey C reconciliation UI test (drop reply → unknown → reconnect → completed).

## Artifacts

- This report: `.ilmucode/runs/2026-12-06-1552-UI-TEST-SETUP/run-report.md`
- Test harness + tests in `mobile/` as listed above.

## Suggested next run

`test-fix` on the state-leak failure: reproduce with the two-test probe, apply fix #2 (`connection.resetForTests`) or #1 (module reset per test), verify all 4 green plus the 42 node tests, then add lint/format check and the CI step.
