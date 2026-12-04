// Tests for the ESP32 BLE integration layers using simulated device
// responses — no physical hardware, no physical feeding commands, and no
// real Bluetooth stack required.
//
// Run: node --test ble.test.mjs  (from mobile/)
//
// esp32ble.js imports react-native-ble-plx (native), so it is loaded via
// loadBleModule() which rewrites the import specifiers to the stubs in
// testStubs.mjs. esp32Protocol.js and connectionManager.js have no native
// imports and load directly.
import test from 'node:test';
import assert from 'node:assert/strict';

import { loadBleModule } from './testStubs.mjs';
import * as protocol from './esp32Protocol.js';
import * as connection from './connectionManager.js';

const ble = await loadBleModule();

// Minimal simulator stand-in (the real demoHub pulls expo-sqlite).
const fakeSim = () => ({
  hubId: 'demo-hub',
  session: () => ({ authorized: true, hub: 'demo-hub' }),
});

// ---------------------------------------------------------------------------
// Fake BleManager exercising the transport paths.

function fakeManager({ state = 'poweredOn', devices = {} } = {}) {
  const calls = { scanned: false, stopped: false, connected: [] };
  const manager = {
    onStateChange(handler, emitCurrent) {
      if (emitCurrent) {
        setImmediate(() => handler(state));
      }
      return { remove() {} };
    },
    startDeviceScan(_uuids, _opts, onResult) {
      calls.scanned = true;
      setImmediate(() => {
        for (const d of Object.values(devices)) onResult(null, d);
      });
      return null;
    },
    stopDeviceScan() {
      calls.stopped = true;
    },
    async connectToDevice(id) {
      calls.connected.push(id);
      const device = devices[id];
      if (!device) throw new Error('device not found');
      if (device.connectBehavior === 'timeout') {
        return new Promise(() => {}); // transport's own timeout must fire
      }
      return {
        ...device,
        async discoverAllServicesAndCharacteristics() {
          return this;
        },
        async cancelConnection() {
          this.cancelled = true;
        },
      };
    },
    destroy() {},
  };
  return { manager, calls };
}

test('bluetooth unavailable is reported, not retried', async () => {
  await ble.installTestManager(fakeManager({ state: 'poweredOff' }).manager);
  assert.equal(await ble.bluetoothState(), 'poweredOff');
});

test('scan rejects when Bluetooth is off', async () => {
  await ble.installTestManager(fakeManager({ state: 'poweredOff' }).manager);
  await assert.rejects(
    () => ble.scanForHubs(protocol.isCompatibleHub),
    (error) => {
      assert.equal(error.code, 'ble_unavailable');
      return true;
    },
  );
});

test('connect times out when the device never completes', async () => {
  await ble.installTestManager(
    fakeManager({ devices: { hub1: { id: 'hub1', connectBehavior: 'timeout' } } }).manager,
  );
  await assert.rejects(
    () => ble.connectHub('hub1'),
    (error) => {
      assert.equal(error.code, 'connect_timeout');
      return true;
    },
  );
});

test('connection succeeds and exposes a transport', async () => {
  await ble.installTestManager(
    fakeManager({ devices: { hub1: { id: 'hub1', name: 'Feeder hub' } } }).manager,
  );
  const transport = await ble.connectHub('hub1');
  assert.equal(transport.id, 'hub1');
  assert.ok(transport.isConnected());
  await transport.disconnect();
  assert.equal(transport.isConnected(), false);
});

test('write and subscribe refuse unconfirmed protocol channels', async () => {
  await ble.installTestManager(
    fakeManager({ devices: { hub1: { id: 'hub1', name: 'Feeder hub' } } }).manager,
  );
  const transport = await ble.connectHub('hub1');
  await assert.rejects(
    () => transport.write([1, 2, 3]),
    (error) => {
      assert.equal(error.code, 'protocol_unconfirmed');
      return true;
    },
  );
  await assert.rejects(
    () => transport.subscribe(() => {}),
    (error) => {
      assert.equal(error.code, 'protocol_unconfirmed');
      return true;
    },
  );
});

test('reconnection is bounded and reports exhaustion', async () => {
  const { manager } = fakeManager({ devices: {} }); // connect always fails
  await ble.installTestManager(manager);
  // Seed a previous connection target.
  const { manager: m2 } = fakeManager({ devices: { gone: { id: 'gone' } } });
  await ble.installTestManager(m2);
  await ble.connectHub('gone');
  // Now every connect fails (empty device table).
  await ble.installTestManager(manager);
  await assert.rejects(
    () => ble.reconnect(),
    (error) => {
      assert.equal(error.code, 'reconnect_exhausted');
      return true;
    },
  );
});

// ---------------------------------------------------------------------------
// Protocol adapter: no invented values, unconfirmed operations disabled.

test('no device matches until the firmware advertises an identity', () => {
  // A plausible-looking advertisement must NOT be treated as our hub
  // before the service UUID is confirmed.
  assert.equal(protocol.isCompatibleHub({ serviceUUIDs: ['0000fe59-0000-1000-8000-00805f9b34fb'] }), false);
  assert.equal(protocol.isCompatibleHub(null), false);
});

test('every physical capability is disabled until confirmed', () => {
  for (const [flag, value] of Object.entries(protocol.CAPABILITIES)) {
    assert.equal(value, false, `${flag} must default to disabled`);
  }
});

test('hardware session throws protocol_unconfirmed instead of fabricating', async () => {
  const transport = {
    id: 'hub-physical',
    name: 'bench hub',
    write: async () => {},
    subscribe: async () => ({ remove() {} }),
    disconnect: async () => {},
    isConnected: () => true,
  };
  const adapter = protocol.createHardwareAdapter(transport);
  const session = adapter.session();
  assert.equal(session.authorized, false);
  assert.equal(session.scheduleSupported, false);
  await assert.rejects(
    () => session.snapshot(null, null),
    (error) => {
      assert.equal(error.code, 'protocol_unconfirmed');
      return true;
    },
  );
  await assert.rejects(
    () => session.feed({ hub: 'x', node: 'n', id: 'cmd', amount: 10, unit: 'g' }, null),
    (error) => {
      assert.equal(error.code, 'protocol_unconfirmed');
      // The refusal must explain the situation, not just fail.
      assert.match(error.message, /firmware has not confirmed/i);
      return true;
    },
  );
});

// ---------------------------------------------------------------------------
// Connection manager: mode switching rules.

test('starts in simulator mode and exposes the demo hub', () => {
  connection.resetForTests(fakeSim());
  assert.equal(connection.activeMode(), connection.MODE_SIMULATOR);
  assert.equal(connection.isSimulated(), true);
  assert.ok(connection.activeAdapter());
});

test('hardware mode wraps a transport and never fabricates a session', async () => {
  connection.resetForTests(fakeSim());
  const transport = {
    id: 'hw-1',
    name: 'bench',
    write: async () => {},
    subscribe: async () => ({ remove() {} }),
    disconnect: async () => {},
    isConnected: () => true,
  };
  await connection.useHardware(transport);
  assert.equal(connection.activeMode(), connection.MODE_HARDWARE);
  assert.equal(connection.isSimulated(), false);
  assert.equal(connection.activeHubId(), 'hw-1');
  assert.equal(connection.activeAdapter().session().authorized, false);
});

test('switching back to simulator disconnects hardware first', async () => {
  connection.resetForTests(fakeSim());
  let disconnected = false;
  const transport = {
    id: 'hw-2',
    write: async () => {},
    subscribe: async () => ({ remove() {} }),
    disconnect: async () => {
      disconnected = true;
    },
    isConnected: () => !disconnected,
  };
  await connection.useHardware(transport);
  await connection.useSimulator();
  assert.equal(disconnected, true, 'hardware transport must be closed on switch');
  assert.equal(connection.activeMode(), connection.MODE_SIMULATOR);
});

test('useHardware without a transport is rejected', async () => {
  connection.resetForTests(fakeSim());
  await assert.rejects(() => connection.useHardware(null));
});

test('mode change notifies listeners', async () => {
  connection.resetForTests(fakeSim());
  const events = [];
  const off = connection.onChange((e) => events.push(e));
  const transport = {
    id: 'hw-3',
    write: async () => {},
    subscribe: async () => ({ remove() {} }),
    disconnect: async () => {},
    isConnected: () => true,
  };
  await connection.useHardware(transport);
  assert.equal(events.length, 1);
  assert.equal(events[0].mode, connection.MODE_HARDWARE);
  off();
});

test('simulator unaffected when no BLE manager exists', async () => {
  connection.resetForTests(fakeSim());
  // (no installFakeManager — the BLE stack is never even created)
  assert.equal(connection.activeMode(), connection.MODE_SIMULATOR);
  assert.ok(connection.activeAdapter());
});
