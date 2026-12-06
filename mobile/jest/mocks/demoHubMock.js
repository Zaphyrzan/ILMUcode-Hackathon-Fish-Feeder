// Mock of demoHub.js for component tests. The real module drags in
// expo-sqlite at import time and owns a module-level singleton simulator;
// tests need a controllable fake with the same surface OperatorApp uses:
// disconnect(), reconnect(), dropNextReply(), session().
export const demoHub = {
  hubId: 'demo-hub',
  disconnect: jest.fn(),
  reconnect: jest.fn(),
  dropNextReply: jest.fn(),
  get dispenses() {
    return 0;
  },
  session() {
    return {
      hub: 'demo-hub',
      authorized: true,
      scheduleSupported: true,
      clockValid: true,
      async snapshot() {
        return { nodes: [], events: [], cursor: null };
      },
      async feed() {
        return null;
      },
      async writeSchedule() {},
      async readSchedule() {
        return null;
      },
    };
  },
};
export const DEMO_HUB = 'demo-hub';
