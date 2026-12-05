import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Share, Linking, Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { ensureManager, requestBlePermissions } from './esp32ble';
import { describe, inspect } from './bleReport.mjs';
import { s, Button, Heading, Row, green, muted } from './operator-ui';

const file = () => new File(Paths.document, 'IKAN-Bluetooth.json');
function persist(value) {
  const out = file();
  if (!out.exists) out.create();
  out.write(value);
  return out;
}
function previous() {
  try {
    return JSON.parse(file().textSync());
  } catch {
    return null;
  }
}
export default function BluetoothCheck() {
  const [devices, setDevices] = useState([]),
    [phase, setPhase] = useState('idle'),
    [message, setMessage] = useState(
      'Turn on the hub and Bluetooth. Scan, then choose the device the owner identifies.',
    ),
    [report, setReport] = useState(previous),
    [error, setError] = useState('');
  const job = useRef(null);
  function release() {
    const current = job.current;
    job.current = null;
    if (!current) return;
    clearTimeout(current.timer);
    current.listener?.remove();
    if (current.scanning) current.manager?.stopDeviceScan().catch(() => {});
    if (current.id) current.manager.cancelDeviceConnection(current.id).catch(() => {});
  }
  useEffect(() => () => release(), []);
  function finish(note) {
    release();
    setPhase('idle');
    setMessage(note);
  }
  function save(data) {
    const value = JSON.stringify(data, null, 2);
    setReport(JSON.parse(value));
    try {
      persist(value);
    } catch {
      setError('Could not save on this phone. Share the report before leaving.');
    }
  }
  async function scan() {
    release();
    const task = {};
    job.current = task;
    setError('');
    setDevices([]);
    setPhase('scan');
    setMessage('Looking for nearby BLE devices…');
    try {
      const permission = await requestBlePermissions();
      if (job.current !== task) return;
      if (!permission.granted)
        throw new Error(
          'Allow Nearby devices in app settings. On Android 11 or earlier allow Location and turn Location on.',
        );
      const manager = ensureManager();
      task.manager = manager;
      const state = await manager.state();
      if (job.current !== task) return;
      if (state !== 'PoweredOn')
        throw new Error('Bluetooth is ' + state + '. Turn it on, check permissions and scan again.');
      const found = new Map();
      task.scanning = true;
      task.timer = setTimeout(() => {
        if (job.current === task)
          finish(
            found.size
              ? 'Choose your device below.'
              : 'No devices found. Check that the hub advertises BLE, move closer and disconnect other phones. On older Android, turn Location on.',
          );
      }, 12000);
      await manager.startDeviceScan(null, { allowDuplicates: false }, (err, d) => {
        if (job.current !== task) return;
        if (err) {
          finish(err.message);
          return;
        }
        if (!d) return;
        found.set(d.id, describe(d));
        setDevices([...found.values()].sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999)));
      });
    } catch (e) {
      if (job.current === task) finish(e.message);
    }
  }
  async function connect(target) {
    release();
    setDevices([target]);
    setError('');
    setPhase('connecting');
    setMessage('Connecting to ' + target.name + '…');
    const manager = ensureManager(),
      task = { manager, id: target.id };
    job.current = task;
    const data = {
      capturedAt: new Date().toISOString(),
      platform: Platform.OS,
      osVersion: Platform.Version,
      device: target,
      result: 'Connecting',
      info: {},
      services: [],
    };
    function fail(reason) {
      if (job.current !== task) return;
      if (!task.done) save({ ...data, result: 'Incomplete', error: reason });
      finish(reason + ' You can reconnect or share the saved report.');
    }
    task.timer = setTimeout(() => fail('Connection or discovery timed out.'), 35000);
    try {
      const device = await manager.connectToDevice(target.id, { timeout: 15000 });
      if (job.current !== task) return;
      task.listener = manager.onDeviceDisconnected(target.id, () => fail('Device disconnected.'));
      setMessage('Bluetooth connected. Reading services…');
      await inspect(device, data, () => job.current === task);
      if (job.current !== task) return;
      clearTimeout(task.timer);
      task.done = true;
      save(data);
      setPhase('connected');
      setMessage('Connected to ' + target.name + '. Services discovered. Share the report with your team.');
    } catch (e) {
      fail(e.message || 'Could not connect.');
    }
  }
  async function share() {
    const message = JSON.stringify(report, null, 2);
    try {
      const out = persist(message);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(out.uri, {
          mimeType: 'application/json',
          dialogTitle: 'Share Bluetooth report',
        });
        return;
      }
    } catch {
      /* Fall back to sharing plain JSON. */
    }
    try {
      await Share.share({ message });
    } catch {
      setError('Sharing failed. Try again.');
    }
  }
  const idle = phase === 'idle',
    scanning = phase === 'scan';
  return (
    <>
      <Heading>Check a Bluetooth device</Heading>
      <Text style={s.text}>
        Read-only check. This won’t dispense feed or change settings. Leaving this screen disconnects the
        device.
      </Text>
      <View style={s.card}>
        <Row
          icon="bluetooth"
          color={phase === 'connected' ? green : muted}
          title={
            { idle: 'Ready', scan: 'Scanning', connecting: 'Connecting', connected: 'BLE connected' }[phase]
          }
          sub={message}
        />
      </View>
      {idle ? (
        <Button icon="search" onPress={scan}>
          Scan nearby devices
        </Button>
      ) : (
        <Button
          outline
          onPress={() => finish('Disconnected or stopped. Your last report is still available.')}
        >
          {scanning ? 'Stop scan' : phase === 'connected' ? 'Disconnect' : 'Cancel connection'}
        </Button>
      )}
      {idle && (
        <Button outline onPress={() => Linking.openSettings()}>
          App permissions
        </Button>
      )}
      {(idle || scanning) &&
        devices.map((d) => (
          <View key={d.id} style={s.card}>
            <Row
              title={d.name}
              sub={d.id + ' · ' + (d.rssi == null ? 'Signal unavailable' : d.rssi + ' dBm')}
              value={d.connectable === false ? 'Unavailable' : 'Connect'}
              onPress={d.connectable === false ? undefined : () => connect(d)}
            />
          </View>
        ))}
      {!!error && <Text style={s.notice}>{error}</Text>}
      {report && (
        <>
          <Heading>Last report</Heading>
          <Text style={s.text}>
            {report.device.name} · {new Date(report.capturedAt).toLocaleString()}
            {'\n'}
            {report.result} · {report.services.length} services
          </Text>
          {!!report.error && (
            <Text selectable style={s.small}>
              {report.error}
            </Text>
          )}
          <Text style={s.small}>
            Includes this device’s Bluetooth identifier. Share privately. The next connection report replaces
            this one.
          </Text>
          <Button icon="share-2" onPress={share}>
            Share JSON report
          </Button>
          {Object.entries(report.info).map(([key, value]) => (
            <Text key={key} style={s.text}>
              {key} · {value}
            </Text>
          ))}
          {report.services.map((service, i) => (
            <View key={i} style={[s.card, { paddingVertical: 14, gap: 10 }]}>
              <Text style={s.label}>Service {i + 1}</Text>
              <Text selectable style={s.small}>
                {service.uuid}
              </Text>
              {service.characteristics.map((c, j) => (
                <View key={j}>
                  <Text selectable style={s.small}>
                    {c.uuid}
                  </Text>
                  <Text style={s.text}>{c.properties.join(', ') || 'No flags reported'}</Text>
                </View>
              ))}
            </View>
          ))}
        </>
      )}
    </>
  );
}
