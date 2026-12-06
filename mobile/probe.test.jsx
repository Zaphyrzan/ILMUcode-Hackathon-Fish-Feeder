// Diagnostic probe for cross-test state leak (see prior run report).
// Test (a) = full feed-confirm flow (copy of test 3 behavior).
// Test (b) = plain fresh mount; if it hangs after (a), something in the
// flow leaks state that breaks the next render.
import React from 'react';
import { render, fireEvent, waitFor, act, cleanup } from '@testing-library/react-native';
import { Alert } from 'react-native';
import * as connection from './connectionManager';
import App from './OperatorApp';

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

afterEach(() => {
  cleanup();
});

test('a: full feed-confirm flow', async () => {
  const screen = await render(<App />);
  await waitFor(() => expect(screen.getByText('Pond 1')).toBeTruthy());

  fireEvent.press(screen.getAllByText('Feeders').pop());
  await waitFor(() => expect(screen.getByText('Feeder A')).toBeTruthy());
  fireEvent.press(screen.getByText('Feeder A'));
  await waitFor(() => expect(screen.getByText('Manual feed')).toBeTruthy());
  fireEvent.press(screen.getByText('Manual feed'));

  await waitFor(() => expect(screen.getByText('Feed now')).toBeTruthy());
  fireEvent.press(screen.getByText('Feed now'));

  expect(Alert.alert).toHaveBeenCalledTimes(1);
  const confirm = Alert.alert.mock.calls[0][2].find((b) => b.text === 'Confirm feed');
  await act(async () => {
    await confirm.onPress();
  });
  await waitFor(() => expect(fakeApi.feed).toHaveBeenCalledTimes(1));
  await waitFor(() => {
    expect(screen.getByText(/Cycle completed · /)).toBeTruthy();
  });
});

test('b: plain fresh mount after the flow', async () => {
  const screen = await render(<App />);
  await waitFor(() => expect(screen.getByText('Pond 1')).toBeTruthy(), { timeout: 10000 });
});
