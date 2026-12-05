const standard = (id) => '0000' + id + '-0000-1000-8000-00805f9b34fb';
const fields = new Map(
  [
    ['2a29', 'manufacturer'],
    ['2a24', 'model'],
    ['2a26', 'firmware'],
    ['2a27', 'hardware'],
    ['2a28', 'software'],
  ].map(([id, name]) => [standard(id), name]),
);
export function describe(device) {
  return {
    id: device.id,
    name: device.localName || device.name || 'Unnamed BLE device',
    rssi: device.rssi ?? null,
    advertisedServices: device.serviceUUIDs || [],
    connectable: device.isConnectable ?? null,
  };
}
export async function inspect(device, report, active = () => true) {
  await device.discoverAllServicesAndCharacteristics();
  for (const service of await device.services()) {
    if (!active()) throw new Error('Connection ended during discovery.');
    const entry = { uuid: service.uuid, characteristics: [] };
    report.services.push(entry);
    for (const c of await service.characteristics()) {
      const properties = [
        'Readable',
        'WritableWithResponse',
        'WritableWithoutResponse',
        'Notifiable',
        'Indicatable',
      ].filter((key) => c['is' + key]);
      entry.characteristics.push({ uuid: c.uuid, properties });
      const field = fields.get(c.uuid.toLowerCase());
      if (active() && service.uuid.toLowerCase() === standard('180a') && field && c.isReadable) {
        try {
          report.info[field] = globalThis
            .atob((await c.read()).value)
            .replace(/[^ -~]/g, '')
            .slice(0, 100);
        } catch {
          report.info[field] = 'Unavailable';
        }
      }
    }
  }
  if (!report.services.length) throw new Error('No services found. Check pairing and reconnect.');
  report.result = 'Services discovered';
  return report;
}
