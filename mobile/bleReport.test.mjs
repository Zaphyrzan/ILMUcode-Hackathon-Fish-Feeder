import test from 'node:test';
import assert from 'node:assert/strict';
import { describe, inspect } from './bleReport.mjs';

const uuid = (id) => '0000' + id + '-0000-1000-8000-00805f9b34fb';
const device = (services) => ({
  discoverAllServicesAndCharacteristics: async () => {},
  services: async () => services,
});
test('report includes only selected device metadata', () => {
  const d = describe({ id: 'x', localName: 'Hub', rssi: -53, manufacturerData: 'private' });
  assert.equal(d.name, 'Hub');
  assert.equal(d.rssi, -53);
  assert.equal(d.manufacturerData, undefined);
});
test('discover custom flags without touching proprietary values or writing commands', async () => {
  const calls = [];
  const services = [
    {
      uuid: uuid('180a'),
      characteristics: async () => [
        { uuid: uuid('2a26'), isReadable: true, read: async () => ({ value: 'MS4y' }) },
      ],
    },
    {
      uuid: 'custom',
      characteristics: async () => [
        {
          uuid: 'control',
          isReadable: true,
          isNotifiable: true,
          isWritableWithResponse: true,
          read: () => calls.push('read'),
          writeWithResponse: () => calls.push('write'),
        },
      ],
    },
  ];
  const report = await inspect(device(services), { services: [], info: {} });
  assert.equal(report.info.firmware, '1.2');
  assert.deepEqual(calls, []);
  assert.deepEqual(report.services[1].characteristics[0].properties, [
    'Readable',
    'WritableWithResponse',
    'Notifiable',
  ]);
});
test('empty service list and interrupted discovery cannot report success', async () => {
  await assert.rejects(inspect(device([]), { services: [] }), /No services/);
  await assert.rejects(
    inspect(device([{}]), { services: [] }, () => false),
    /ended/,
  );
});
