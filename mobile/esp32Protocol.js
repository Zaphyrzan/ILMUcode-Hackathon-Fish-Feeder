// ESP32 hub protocol adapter.
//
// Separates the layers that change at different rates:
//   transport (esp32ble.js)  — moves bytes over BLE;
//   THIS MODULE              — encodes/decodes messages + capability gating;
//   connectionManager.js     — simulator/hardware mode selection;
//   service.mjs              — application business logic + SQLite.
//
// >>> FIRMWARE CONTRACT STATUS: UNCONFIRMED <<<
// The firmware owner has not yet supplied ANY of: the BLE service UUID,
// characteristic UUIDs (read/write/notify), pairing/authorization
// procedure, payload encoding, feeder addressing, error codes, unit
// definitions or sensor availability (see ARCHITECTURE.md "Device
// contract and failure behaviour" — these are bench-check questions).
//
// Therefore every constant below is explicitly UNSET, and every physical
// operation is DISABLED until the contract arrives. The app never guesses
// UUIDs, packets or responses. When the contract is captured, fill in the
// PROTOCOL block and flip capability flags; the adapter then exposes the
// existing HubAdapter session contract (hub.d.ts) with zero UI changes.

export const PROTOCOL = {
  // --- fill from a captured trace when the firmware owner provides it ---
  SERVICE_UUID: null, // e.g. '0000xxxx-...' (DO NOT invent)
  WRITE_CHARACTERISTIC: null, // command channel (write)
  NOTIFY_CHARACTERISTIC: null, // event/ack channel (subscribe)
  READ_CHARACTERISTIC: null, // device info/status (read, if any)
  // Pairing/authorization: unknown. The architecture proposes the owner's
  // supported access procedure; nothing is assumed here.
  AUTH_PROCEDURE: 'unconfirmed',
  // Payload format: unknown (JSON? binary struct? CBOR?). No encoder is
  // implemented until a real exchange is captured.
  ENCODING: 'unconfirmed',
};

// Capability flags — the single source of truth for what hardware mode can
// do. Every flag is false until confirmed by device evidence. The UI and
// AskKina read these; unconfirmed operations are hidden, not merely broken.
export const CAPABILITIES = {
  inventory: false, // discover feeder inventory
  deviceInfo: false, // read device information (model, firmware)
  feederStatus: false, // read current feeder status
  sensors: false, // retrieve sensor readings
  feed: false, // submit an operator-confirmed feeding request
  acknowledgements: false, // retrieve feeding acknowledgements
  history: false, // read feeding history / event paging
  scheduleWrite: false, // write a schedule to the device
  scheduleRead: false, // read a schedule back
  clockSync: false, // device clock synchronisation
};

/** Advertisement filter: is this BLE device one of our hubs?
 * Until the firmware's advertised identity (service UUID or local name
 * prefix in the advertisement) is confirmed, NO device matches. */
export function isCompatibleHub(_device) {
  if (PROTOCOL.SERVICE_UUID) {
    return Boolean(_device && (_device.serviceUUIDs || []).includes(PROTOCOL.SERVICE_UUID));
  }
  return false;
}

// --- byte plumbing used by the transport (works once UUIDs exist) ----------

export async function writeToDevice(device, bytes) {
  if (!PROTOCOL.WRITE_CHARACTERISTIC) {
    throw Object.assign(new Error('Firmware write channel unconfigured'), {
      code: 'protocol_unconfirmed',
    });
  }
  const encoded = Array.isArray(bytes) || bytes instanceof Uint8Array ? base64(bytes) : bytes;
  await device.writeCharacteristicWithResponseForService(
    PROTOCOL.SERVICE_UUID,
    PROTOCOL.WRITE_CHARACTERISTIC,
    encoded,
  );
}

export async function subscribeToDevice(device, onBytes) {
  if (!PROTOCOL.NOTIFY_CHARACTERISTIC) {
    throw Object.assign(new Error('Firmware notify channel unconfigured'), {
      code: 'protocol_unconfirmed',
    });
  }
  const subscription = device.monitorCharacteristicForService(
    PROTOCOL.SERVICE_UUID,
    PROTOCOL.NOTIFY_CHARACTERISTIC,
    (error, characteristic) => {
      if (error || !characteristic?.value) return;
      onBytes(fromBase64(characteristic.value));
    },
  );
  return subscription; // caller keeps and removes it on disconnect
}

function base64(bytes) {
  // Minimal btoa equivalent for RN (no Buffer):
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return global.btoa ? global.btoa(binary) : Buffer.from(bytes).toString('base64');
}

function fromBase64(text) {
  if (global.atob) {
    const binary = global.atob(text);
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  }
  return new Uint8Array(Buffer.from(text, 'base64'));
}

// --- HubAdapter session over a live transport --------------------------------

/**
 * Build the HubAdapter (see backend/hub.d.ts) for a connected BLE transport.
 * With every capability flag false, the session throws a clear
 * 'protocol_unconfirmed' error for each operation and never fabricates
 * data — the app shows hardware mode as connected-but-unsupported rather
 * than pretending to feed.
 */
export function createHardwareAdapter(transport) {
  return {
    hubId: transport.id,
    hardware: true,
    capabilities: CAPABILITIES,
    session() {
      return {
        hub: transport.id,
        // Authorization is unconfirmed until the firmware's pairing
        // procedure is captured; feeding is unreachable in this state.
        authorized: false,
        scheduleSupported: false,
        clockValid: false,
        async snapshot(_cursor, _signal) {
          throw unconfirmed('inventory');
        },
        async feed(_command, _signal) {
          throw unconfirmed('feed');
        },
        async writeSchedule(_node, _id, _rule, _signal) {
          throw unconfirmed('scheduleWrite');
        },
        async readSchedule(_node, _id, _signal) {
          throw unconfirmed('scheduleRead');
        },
      };
    },
    async close() {
      await transport.disconnect();
    },
  };
}

function unconfirmed(operation) {
  return Object.assign(
    new Error(
      `The feeder hub firmware has not confirmed the "${operation}" operation. ` +
        'Connect the stakeholder prototype and capture its protocol before using hardware mode.',
    ),
    { code: 'protocol_unconfirmed', operation },
  );
}

// Message encode/decode functions (inventory, feed command, acknowledgements,
// schedules) are deliberately NOT implemented: the payload format is one of
// the unconfirmed items above. Add them next to PROTOCOL once a trace exists:
//   encodeFeedCommand({id, node, amount, unit}) → bytes
//   decodeFeedEvent(bytes) → {id, node, command, state, observed}
//   encodeSnapshotRequest(cursor) → bytes / decodeSnapshot(bytes) → {nodes, events, cursor}
