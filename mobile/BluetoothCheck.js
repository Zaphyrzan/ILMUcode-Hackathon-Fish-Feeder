import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Share, Linking, Platform, ActivityIndicator } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { ensureManager, requestBlePermissions } from './esp32ble';
import { describe, inspect } from './bleReport.mjs';
import { s, Button, Heading, Row, Icon, Tap, blue, muted } from './operator-ui';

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
// Owned by Operator so navigation never tears down the active BLE session.
export default function useBluetoothCheck() {
  const [devices, setDevices] = useState([]),
    [phase, setPhase] = useState('idle'),
    [message, setMessage] = useState(
      'Turn on the hub and keep your phone nearby. Select the hub from the devices found.',
    ),
    [report, setReport] = useState(previous),
    [error, setError] = useState('');
  const [details, setDetails] = useState(false);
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
    setDetails(false);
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
      setMessage('Services discovered. Share the report below before testing another hub.');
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
  const controls = (
    <>
      <View style={[s.hero, { gap: 14 }]}>
        <View style={s.ripple} pointerEvents="none" />
        <View style={s.between}>
          <Text style={s.eyebrow}>BLUETOOTH LE</Text>
          {scanning || phase === 'connecting' ? (
            <ActivityIndicator color="#9FE5DD" />
          ) : (
            <Icon name={phase === 'connected' ? 'check-circle' : 'bluetooth'} size={26} color="#9FE5DD" />
          )}
        </View>
        <Text accessibilityLiveRegion="polite" style={{ fontSize: 24, fontWeight: '700', color: 'white' }}>
          {phase === 'connected'
            ? 'Connected · ' + devices[0]?.name
            : phase === 'connecting'
              ? 'Connecting…'
              : scanning
                ? 'Finding devices…'
                : devices.length
                  ? 'Select a device'
                  : 'Find your hub'}
        </Text>
        <Text style={{ color: '#E5F0FB', lineHeight: 22, fontSize: 15 }}>{message}</Text>
        <Tap
          style={[s.button, { backgroundColor: 'white', borderColor: 'white' }]}
          onPress={idle ? scan : () => finish('Ready for another scan.')}
        >
          <Icon name={idle ? 'search' : 'x'} color={blue} />
          <Text style={[s.label, { color: blue }]}>
            {idle
              ? devices.length
                ? 'Scan again'
                : 'Scan nearby devices'
              : scanning
                ? 'Stop scan'
                : phase === 'connected'
                  ? 'Disconnect'
                  : 'Cancel connection'}
          </Text>
        </Tap>
      </View>
      {(idle || scanning) && devices.length > 0 && (
        <>
          <Heading>Nearby devices ({devices.length})</Heading>
          {devices.map((d) => (
            <View key={d.id} style={s.card}>
              <Row
                icon="bluetooth"
                color={d.connectable === false ? muted : blue}
                title={d.name}
                sub={d.id + '\n' + (d.rssi == null ? 'Signal unavailable' : d.rssi + ' dBm')}
                value={d.connectable === false ? 'Unavailable' : 'Connect'}
                onPress={d.connectable === false ? undefined : () => connect(d)}
              />
            </View>
          ))}
        </>
      )}
      {idle && (
        <Tap style={s.inlineAction} onPress={() => Linking.openSettings()}>
          <Icon name="settings" size={17} color={blue} />
          <Text style={s.link}>Bluetooth permissions</Text>
        </Tap>
      )}
      {!!error && <Text style={s.notice}>{error}</Text>}
    </>
  );
  const reportPanel = (
    <>
      {' '}
      {report && (
        <>
          <Heading>{phase === 'connected' ? 'Device report' : 'Last saved report'}</Heading>
          <View style={[s.card, { paddingVertical: 16, gap: 12 }]}>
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
              Includes this device’s Bluetooth identifier. Share privately. The next connection report
              replaces this one.
            </Text>
            <Button icon="share-2" onPress={share}>
              Share JSON report
            </Button>
            <Tap style={s.inlineAction} onPress={() => setDetails(!details)}>
              <Icon name={details ? 'chevron-up' : 'chevron-down'} color={blue} />
              <Text style={s.link}>{details ? 'Hide' : 'Show'} technical details</Text>
            </Tap>
          </View>
          {details &&
            Object.entries(report.info).map(([key, value]) => (
              <Text key={key} style={s.text}>
                {key} · {value}
              </Text>
            ))}
          {details &&
            report.services.map((service, i) => (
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
  return { controls, reportPanel, device: phase === 'connected' ? devices[0] : null };
}
