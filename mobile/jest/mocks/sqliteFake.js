// Minimal in-memory SQLite fake exposing the async driver surface that
// backend/service.mjs and demoHub.js expect. It does NOT implement SQL —
// the tests that need real SQL use the Node sqlite backend tests instead.
// Component tests mock getFeederBackend() directly, so this only has to
// satisfy module loading (openDatabaseAsync at import time).
export function createSqliteFake() {
  const noop = async () => {};
  const database = () => ({
    execAsync: noop,
    runAsync: noop,
    getFirstAsync: async () => undefined,
    getAllAsync: async () => [],
    withExclusiveTransactionAsync: async () => {},
    closeAsync: noop,
    execSync: noop,
    runSync: noop,
    getFirstSync: () => null,
    getAllSync: () => [],
  });
  return { database };
}
