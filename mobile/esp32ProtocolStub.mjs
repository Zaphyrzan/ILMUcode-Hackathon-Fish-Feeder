// Stub for esp32Protocol when loaded from the rewritten esp32ble copy.
// Mirrors the real module's refusal behaviour so transport tests exercise
// the same error contract.
export const PROTOCOL = {
  SERVICE_UUID: null,
  WRITE_CHARACTERISTIC: null,
  NOTIFY_CHARACTERISTIC: null,
};
export async function writeToDevice() {
  throw Object.assign(
    new Error('Firmware write channel unconfigured — the ESP32 protocol is not confirmed yet.'),
    { code: 'protocol_unconfirmed' },
  );
}
export async function subscribeToDevice() {
  throw Object.assign(
    new Error('Firmware notify channel unconfigured — the ESP32 protocol is not confirmed yet.'),
    { code: 'protocol_unconfirmed' },
  );
}
