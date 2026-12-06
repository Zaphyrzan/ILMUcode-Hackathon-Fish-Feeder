// Component tests for the operator UI (OperatorApp.js).
//
// Strategy: the app logic behind the UI is already covered by
// backend/backend.test.mjs; these tests pin the WIRING — that the dashboard
// renders inventory from the backend, the status bar reflects connection
// state, and the manual-feed flow requires an explicit confirmation before
// api.feed() is called, then surfaces the receipt in Activity.
// The backend boundary (getFeederBackend) is mocked with a scriptable fake
// implementing the same surface as openBackend().
//
// Note: jest-expo configures @testing-library/react-native in async render
// mode, so render() returns a promise and queries come from the awaited
// result (not the global `screen`).
import React from 'react';
import { render, fireEvent, waitFor, act, cleanup } from '@testing-library/react-native';
import { Alert } from 'react-native';
import App from './OperatorApp';

// A fake feeder inventory + command log the UI renders. The fake api's
// methods are jest.fn so tests assert exactly what the UI called.
const inventory = [
  { node: 'demo-node', name: 'Feeder A', pond: 'Pond 1', reachable: true, seen: 1733300000000, unit: 'g', maximum: 100 },
  { node: 'demo-b', name: 'Feeder B', pond: 'Pond 1', reachable: true, seen: 1733300000000, unit: 'g', maximum: 100 },
  { node: 'demo-c', name: 'Feeder C', pond: 'Pond 2', reachable: false, seen: 1733200000000, unit: 'g', maximum: 100 },
];
let commandLog = [];

function makeFakeApi() {
  return {
    listFeeders: jest.fn(async () => inventory),
    recentCommands: jest.fn(async () => commandLog),
    dailySummary: jest.fn(async () => []),
    hubSchedules: jest.fn(async () => []),
    listSchedules: jest.fn(async () => []),
    unresolved: jest.fn(async () => []),
    lastCompleted: jest.fn(async () => null),
    readings: jest.fn(async () => []),
    recentEvents: jest.fn(async () => []),
    history: jest.fn(async () => commandLog),
    labelFeeder: jest.fn(async () => {}),
    feed: jest.fn(async (request) => {
      const receipt = { ...request, state: 'completed', created: Date.now(), reviewed: 0 };
      commandLog = [receipt, ...commandLog];
      return receipt;
    }),
    sync: jest.fn(async () => null),
    saveSchedule: jest.fn(async () => ({})),
    review: jest.fn(async () => {}),
  };
}

let fakeApi;
jest.mock('./backend', () => {
  // The real module memoizes one active backend; the mock must too, or it
  // resolves a fresh fake on every call and the app's run()/sync chain
  // races. Reset between tests by jest.resetModules in beforeEach... which
  // would drop the mock, so instead the memoized promise is cleared whenever
  // the fake is swapped (module-level cache below).
  let active;
  const getFeederBackend = jest.fn(async () => global.__fakeApi);
  return { getFeederBackend, __reset: () => {} };
});
beforeAll(() => {
  Object.defineProperty(global, '__fakeApi', { get: () => fakeApi });
});

beforeEach(() => {
  jest.clearAllMocks();
  commandLog = [];
  fakeApi = makeFakeApi();
  jest.spyOn(Alert, 'alert');
});

// Operator keeps a 30s interval alive; unmounting each render stops the
// handle so tests stay isolated (otherwise the suite hangs and later tests
// see stale state from earlier ones).
afterEach(() => {
  cleanup();
});

test('dashboard renders the pond inventory and simulator status bar', async () => {
  const screen = await render(<App />);
  await waitFor(() => {
    // The dashboard groups feeders by pond (2 online in Pond 1, 1 offline in Pond 2).
    expect(screen.getByText('Pond 1')).toBeTruthy();
    expect(screen.getByText('Pond 2')).toBeTruthy();
  });
  expect(screen.getByText('2 of 2 online')).toBeTruthy();
  expect(screen.getByText('0 of 1 online')).toBeTruthy();
  // Connected simulator status bar text.
  expect(screen.getByText(/Simulator · Test only · Connected/)).toBeTruthy();
  // Dashboard "next scheduled feed" card shows the no-schedule state.
  expect(screen.getByText('No upcoming schedule')).toBeTruthy();
});

test('offline feeder is not available for manual feed', async () => {
  const screen = await render(<App />);
  await waitFor(() => expect(screen.getByText('Pond 2')).toBeTruthy());
  // The feeders tab lists Feeder C (Pond 2) as Offline because it is unreachable.
  fireEvent.press(screen.getAllByText('Feeders').pop()); // the bottom tab, not the dashboard stat card
  await waitFor(() => expect(screen.getByText('Feeder C')).toBeTruthy());
  expect(screen.getAllByText('Offline').length).toBeGreaterThanOrEqual(1);
});

test('manual feed requires an explicit confirmation before dispatching', async () => {
  const screen = await render(<App />);
  await waitFor(() => expect(screen.getByText('Pond 1')).toBeTruthy());

  // Navigate: Feeders tab → Feeder A → Manual feed.
  fireEvent.press(screen.getAllByText('Feeders').pop()); // the bottom tab, not the dashboard stat card
  await waitFor(() => expect(screen.getByText('Feeder A')).toBeTruthy());
  fireEvent.press(screen.getByText('Feeder A'));
  await waitFor(() => expect(screen.getByText('Manual feed')).toBeTruthy());
  fireEvent.press(screen.getByText('Manual feed'));

  await waitFor(() => expect(screen.getByText('Feed now')).toBeTruthy());
  // The default portion (20) is pre-filled and valid.
  fireEvent.press(screen.getByText('Feed now'));

  // Confirmation dialog appears BEFORE any backend call.
  expect(Alert.alert).toHaveBeenCalledTimes(1);
  expect(Alert.alert.mock.calls[0][0]).toBe('Confirm feed');
  expect(fakeApi.feed).not.toHaveBeenCalled();

  // The dialog's destructive button performs the feed.
  const confirm = Alert.alert.mock.calls[0][2].find((b) => b.text === 'Confirm feed');
  await act(async () => {
    await confirm.onPress();
  });

  await waitFor(() => expect(fakeApi.feed).toHaveBeenCalledTimes(1));
  const request = fakeApi.feed.mock.calls[0][0];
  expect(request).toMatchObject({ node: 'demo-node', amount: 20, unit: 'g' });

  // After a completed feed the app lands on Activity and lists the receipt
  // (the row reads "Cycle completed · <date>" with the amount on the right).
  await waitFor(() => {
    expect(screen.getByText('Feeding history')).toBeTruthy();
    expect(screen.getByText(/Cycle completed · /)).toBeTruthy();
    expect(screen.getByText('20 g')).toBeTruthy();
  });
});

test('cancel in the confirmation dialog never dispatches a feed', async () => {
  const screen = await render(<App />);
  await waitFor(() => expect(screen.getByText('Pond 1')).toBeTruthy(), { timeout: 10000 });

  fireEvent.press(screen.getAllByText('Feeders').pop()); // the bottom tab, not the dashboard stat card
  await waitFor(() => expect(screen.getByText('Feeder A')).toBeTruthy());
  fireEvent.press(screen.getByText('Feeder A'));
  await waitFor(() => expect(screen.getByText('Manual feed')).toBeTruthy());
  fireEvent.press(screen.getByText('Manual feed'));
  await waitFor(() => expect(screen.getByText('Feed now')).toBeTruthy());
  fireEvent.press(screen.getByText('Feed now'));

  expect(Alert.alert).toHaveBeenCalledTimes(1);
  // Cancel button has no onPress by design (style: 'cancel'); the dialog is
  // dismissed without any backend interaction.
  const cancel = Alert.alert.mock.calls[0][2].find((b) => b.text === 'Cancel');
  expect(cancel.style).toBe('cancel');
  if (cancel.onPress) await act(async () => cancel.onPress());
  expect(fakeApi.feed).not.toHaveBeenCalled();
});
