// BLE transport for the ESP32 hub.
//
// Owns everything Bluetooth: availability detection, Android runtime
// permissions, discovery, connection and reconnection — all UI-free and
// business-logic-free. Message encoding lives in esp32Protocol.js; this
// module only moves bytes.
//
// IMPORTANT — firmware protocol status: NO BLE service/characteristic
// UUIDs, pairing procedure or payload format for the ESP32 hub have been
// provided by the firmware owner yet. This transport is fully functional
// (scan/connect/subscribe plumbing) but CANNOT talk to a real hub until
// the constants in esp32Protocol.js are filled from a captured trace.
// It never guesses values.
import { BleManager, State, LogLevel } from 'react-native-ble-plx';
import * as esp32Protocol from './esp32Protocol.js';
import { Platform, PermissionsAndroid } from 'react-native';

const CONNECT_TIMEOUT_MS = 10000;
const SCAN_TIMEOUT_MS = 8000;
const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_DELAY_MS = 1500;

let manager = null;
let currentDevice = null; // hold a reference for reconnection
let connectedId = null;

function ensureManager() {
  if (!manager) {
    manager = new BleManager();
    if (manager.setLogLevel) manager.setLogLevel(LogLevel.Info);
  }
  return manager;
}

/** Availability detection. Resolves 'poweredOn' | 'off' | 'unauthorized' | 'unsupported' | 'unknown'. */
export async function bluetoothState() {
  try {
    const m = ensureManager();
    // Read the current state once rather than subscribing: connection screens
    // poll this on focus, and a subscription would leak listeners.
    const state = await new Promise((resolve) => {
      const sub = m.onStateChange((s) => {
        sub.remove();
        resolve(s);
      }, true /* emit current state immediately */);
    });
    return state;
  } catch {
    return 'unknown';
  }
}

/** Android runtime permissions for BLE on our supported versions (6–14+):
 * BLUETOOTH_SCAN + BLUETOOTH_CONNECT (12+) with neverForLocation, or the
 * legacy pair (≤11). Location is NOT requested — we scan only for the hub. */
export async function requestBlePermissions() {
  if (Platform.OS !== 'android') return { granted: true, missing: [] };
  const sdk = typeof Platform.Version === 'number' ? Platform.Version : parseInt(Platform.Version, 10);
  const names =
    sdk >= 31
      ? ['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_CONNECT']
      : ['android.permission.BLUETOOTH', 'android.permission.BLUETOOTH_ADMIN'];
  const results = await PermissionsAndroid.requestMultiple(names);
  const missing = names.filter((n) => results[n] !== PermissionsAndroid.RESULTS.GRANTED);
  return { granted: missing.length === 0, missing };
}

/**
 * User-initiated discovery of nearby compatible hubs.
 * `isCompatibleHub(metadata)` filters by the firmware's advertisement
 * identity (supplied by the protocol module; currently matches nothing —
 * see esp32Protocol.js). Resolves [{id, name, rssi}].
 */
export async function scanForHubs(isCompatibleHub, { onFound } = {}) {
  const state = await bluetoothState();
  if (state !== State.PoweredOn) {
    throw Object.assign(new Error('Bluetooth is not available'), { code: 'ble_unavailable', state });
  }
  const perms = await requestBlePermissions();
  if (!perms.granted) {
    throw Object.assign(new Error('Bluetooth permissions were denied'), {
      code: 'permissions_denied',
      missing: perms.missing,
    });
  }

  const m = ensureManager();
  return new Promise((resolve, reject) => {
    const found = new Map();
    const stop = () => {
      try {
        m.stopDeviceScan();
      } catch {
        /* already stopped */
      }
    };
    const timer = setTimeout(() => {
      stop();
      subscription?.remove();
      resolve([...found.values()]);
    }, SCAN_TIMEOUT_MS);
    let subscription = null;
    subscription = m.startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
      if (error) {
        clearTimeout(timer);
        stop();
        subscription?.remove();
        reject(Object.assign(new Error(error.message || 'Scan failed'), { code: 'scan_failed' }));
        return;
      }
      if (!device) return;
      if (isCompatibleHub(device)) {
        found.set(device.id, { id: device.id, name: device.name || 'Unnamed hub', rssi: device.rssi });
        if (onFound) onFound([...found.values()]);
      }
    });
  });
}

/**
 * Connect to a discovered hub with a bounded timeout. Returns a live
 * transport (the object the protocol adapter wraps):
 *   { id, name, write(bytes), subscribe(bytes → handler), disconnect(), isConnected() }
 * A BLE write success only proves transmission — never dispensing.
 */
export async function connectHub(deviceId, name = 'ESP32 hub') {
  const m = ensureManager();
  const device = await connectWithTimeout(m, deviceId);
  currentDevice = device;
  connectedId = deviceId;
  return {
    id: deviceId,
    name,
    async write(bytes) {
      await esp32Protocol.writeToDevice(device, bytes);
    },
    async subscribe(onBytes) {
      return esp32Protocol.subscribeToDevice(device, onBytes);
    },
    async disconnect() {
      if (!currentDevice || currentDevice.id !== deviceId) return;
      try {
        await currentDevice.cancelConnection();
      } finally {
        currentDevice = null;
        connectedId = null;
      }
    },
    isConnected() {
      return connectedId === deviceId && currentDevice !== null;
    },
  };
}

function connectWithTimeout(m, deviceId) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(Object.assign(new Error('Connection timed out'), { code: 'connect_timeout' }));
      }
    }, CONNECT_TIMEOUT_MS);
    m.connectToDevice(deviceId, { autoConnect: false })
      .then((device) => device.discoverAllServicesAndCharacteristics())
      .then((device) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(device);
        } else {
          device.cancelConnection().catch(() => {});
        }
      })
      .catch((error) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(Object.assign(new Error(error.message || 'Connection failed'), { code: 'connect_failed' }));
        }
      });
  });
}

/** Bounded reconnection after a drop. Returns a transport or throws; never
 * retries forever and never falls back to the simulator. */
export async function reconnect() {
  if (!connectedId && !currentDevice) {
    throw Object.assign(new Error('No previous hub to reconnect'), { code: 'nothing_to_reconnect' });
  }
  const id = connectedId || (currentDevice && currentDevice.id);
  let lastError = null;
  for (let attempt = 1; attempt <= MAX_RECONNECT_ATTEMPTS; attempt++) {
    try {
      return await connectHub(id);
    } catch (error) {
      lastError = error;
      if (attempt < MAX_RECONNECT_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, RECONNECT_DELAY_MS));
      }
    }
  }
  throw Object.assign(new Error(lastError ? lastError.message : 'Reconnection failed'), {
    code: 'reconnect_exhausted',
    attempts: MAX_RECONNECT_ATTEMPTS,
  });
}

/** Resource cleanup when leaving the connection screen / app. */
export function cleanup() {
  if (currentDevice) {
    currentDevice.cancelConnection().catch(() => {});
    currentDevice = null;
    connectedId = null;
  }
  if (manager) {
    manager.destroy();
    manager = null;
  }
}

// Test seam: inject a fake BleManager-like implementation.
export function installTestManager(fake) {
  manager = fake;
}
