// Global test setup: stub the native modules OperatorApp/FeederHelp import.
//
// Mirrors the pattern of testStubs.mjs (BLE tests) — no native stack, no
// network, no real SQLite. Timers are controlled by tests where needed.
require('./jest/mocks/nativeMocks');
