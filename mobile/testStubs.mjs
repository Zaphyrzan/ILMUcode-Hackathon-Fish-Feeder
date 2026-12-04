// Test stubs for the BLE integration tests.
//
// Node's ESM loader cannot be redirected via Module._resolveFilename, so
// esp32ble.js is loaded through loadBleModule() below, which rewrites the
// 'react-native-ble-plx' / 'react-native' import specifiers to point at
// this module. This module then exports the BLE library surface plus a
// settable fake manager, so the transport can be driven with simulated
// device responses without any native stack.
import { Platform, PermissionsAndroid } from './testRnStub.mjs';

export { Platform, PermissionsAndroid };

export const State = { PoweredOn: 'poweredOn', PoweredOff: 'poweredOff' };
export const LogLevel = { Info: 'info' };

let fakeManager = null;

/** Install the fake manager the transport will use (replaces BleManager). */
export function installFakeManager(manager) {
  fakeManager = manager;
}

export class BleManager {
  constructor() {
    if (!fakeManager) {
      throw new Error('No fake manager installed; call installFakeManager() first');
    }
    // The transport calls methods on the instance; delegate everything.
    return fakeManager;
  }
}

/** Load esp32ble.js against these stubs. */
export async function loadBleModule() {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const url = await import('node:url');
  const os = await import('node:os');
  const here = path.dirname(url.fileURLToPath(import.meta.url));
  let source = fs.readFileSync(path.join(here, 'esp32ble.js'), 'utf8');
  // The rewritten copy lives in the OS temp dir, so its relative imports
  // must be redirected to absolute file URLs back into the project.
  const stubUrl = url.pathToFileURL(path.join(here, 'testStubs.mjs')).href;
  const protoUrl = url.pathToFileURL(path.join(here, 'esp32ProtocolStub.mjs')).href;
  source = source
    .replace("from 'react-native-ble-plx'", `from '${stubUrl}'`)
    .replace("from 'react-native'", `from '${stubUrl}'`)
    .replace("from './esp32Protocol.js'", `from '${protoUrl}'`)
    .replace("from './esp32Protocol'", `from '${protoUrl}'`);
  const tmp = path.join(os.tmpdir(), `esp32ble-${process.pid}-${Date.now()}.mjs`);
  fs.writeFileSync(tmp, source);
  return await import(url.pathToFileURL(tmp).href);
}
