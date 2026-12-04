// Hub connection manager.
//
// Owns the choice between the simulator and physical-hardware adapters and
// enforces the switching rules both must obey:
//   - switching modes closes the previous connection first;
//   - hardware failures never silently fall back to the simulator;
//   - the active mode is always visible to callers (UI shows it);
//   - simulator-only controls can ask whether they should render.
//
// The existing HubAdapter contract (backend/hub.d.ts) is unchanged: both
// modes surface a session() with snapshot/feed/schedule operations. In
// hardware mode the adapter is created from the BLE transport + protocol
// layers (esp32ble.js + esp32Protocol.js), which refuse to enable any
// operation the firmware contract has not confirmed.
//
// The simulator adapter is injected (registerSimulator) rather than imported
// so Node-run tests can use the manager without pulling the expo-sqlite
// native chain that demoHub.js drags in. The app registers the real demo
// hub at startup (see OperatorApp.js).
import { createHardwareAdapter } from './esp32Protocol.js';

export const MODE_SIMULATOR = 'simulator';
export const MODE_HARDWARE = 'hardware';

let simulatorAdapter = null;
let mode = MODE_SIMULATOR;
let adapter = null; // set once a simulator is registered (app startup).
const listeners = new Set();

/** Register the simulator adapter (app calls this once with demoHub). */
export function registerSimulator(sim) {
  simulatorAdapter = sim;
  if (mode === MODE_SIMULATOR) adapter = sim;
}

export function activeMode() {
  return mode;
}

export function activeAdapter() {
  return adapter;
}

// The hub id of the current connection target ('demo-hub' in simulator).
export function activeHubId() {
  if (mode === MODE_SIMULATOR) return simulatorAdapter ? simulatorAdapter.hubId || 'demo-hub' : null;
  return adapter && adapter.hubId ? adapter.hubId : null;
}

export function isSimulated() {
  return mode === MODE_SIMULATOR;
}

export function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(event) {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      /* a broken listener must not break the manager */
    }
  }
}

/**
 * Switch the active connection mode.
 * Simulator → hardware requires a live BLE transport (from esp32ble.js
 * connectHub()); hardware → simulator closes the BLE connection first.
 * Never falls back to the simulator on hardware errors — callers see the
 * failure and the manager stays (or returns to) the requested mode.
 */
export async function useSimulator() {
  if (!simulatorAdapter) throw new Error('No simulator adapter registered');
  if (mode === MODE_SIMULATOR) return;
  // Close any hardware connection cleanly before returning to the simulator.
  if (adapter && typeof adapter.close === 'function') {
    try {
      await adapter.close();
    } catch {
      /* connection already gone */
    }
  }
  mode = MODE_SIMULATOR;
  adapter = simulatorAdapter;
  emit({ mode, hub: activeHubId() });
}

export async function useHardware(transport) {
  if (!transport) {
    throw new Error('A connected BLE transport is required for hardware mode');
  }
  if (mode !== MODE_SIMULATOR && adapter && typeof adapter.close === 'function') {
    try {
      await adapter.close();
    } catch {
      /* ignore */
    }
  }
  mode = MODE_HARDWARE;
  adapter = createHardwareAdapter(transport);
  emit({ mode, hub: activeHubId() });
}

// Testing seam: reset to pristine state.
export function resetForTests(simulator = null) {
  simulatorAdapter = simulator;
  mode = MODE_SIMULATOR;
  adapter = simulator;
  listeners.clear();
}
