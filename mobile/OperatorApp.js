import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Image,
  Modal,
  useWindowDimensions,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { randomUUID } from 'expo-crypto';
import { getFeederBackend } from './backend';
import { demoHub } from './demoHub';
import * as connection from './connectionManager';
import { nextSlot, parseRules } from './scheduleTime.mjs';
import useBluetoothCheck from './BluetoothCheck';
import FeederHelp from './FeederHelp';
import {
  Icon,
  Tap,
  Button,
  Pill,
  Heading,
  Filters,
  Row,
  Portion,
  blue,
  muted,
  green,
  red,
  teal,
  orange,
  states,
  s,
} from './operator-ui';

// Register the simulator adapter once; every adapter lookup (business
// logic, AskKina) then routes through the connection manager's active mode.
connection.registerSimulator(demoHub);

const tabs = [
  ['Dashboard', 'home'],
  ['Feeders', 'box'],
  ['AskKina', 'message-circle'],
  ['Activity', 'clock'],
  ['More', 'grid'],
];
const time = (t) =>
  new Date(t).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
const clock = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
function Operator() {
  const bluetooth = useBluetoothCheck();
  const [stack, setStack] = useState(['Dashboard']);
  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 350;
  const [history, setHistory] = useState('All');
  const [calendar, setCalendar] = useState([]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const next = calendar
    .map((item) => ({ ...item, at: nextSlot(item.parsed, now) }))
    .filter((item) => Number.isFinite(item.at))
    .sort((a, b) => a.at - b.at)[0];
  const screen = stack[stack.length - 1];
  // Floating AskKina chat overlay, reachable from any screen.
  const [chatOpen, setChatOpen] = useState(false);
  // Active connection mode ('simulator' | 'hardware') from the shared
  // connection manager — the UI never touches the adapter directly.
  const [mode, setMode] = useState(connection.activeMode());
  const hub = connection.activeHubId();
  const simulated = connection.isSimulated();
  const [nodes, setNodes] = useState([]),
    [records, setRecords] = useState([]),
    [totals, setTotals] = useState([]),
    [rules, setRules] = useState([]);
  const [id, setId] = useState(null),
    [connected, setConnected] = useState(false),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(true);
  const [amount, setAmount] = useState('20'),
    [drop, setDrop] = useState(false),
    [filter, setFilter] = useState('All'),
    [limit, setLimit] = useState(30);
  const [name, setName] = useState(''),
    [pond, setPond] = useState(''),
    [ruleId, setRuleId] = useState(''),
    [at, setAt] = useState('08:00');
  const lock = useRef(false);
  const selected = nodes.find((n) => n.node === id);
  const available = (n) => connected && !!n?.reachable;
  const online = nodes.filter(available).length;
  const ponds = new Map();
  for (const node of nodes) ponds.set(node.pond, (ponds.get(node.pond) ?? 0) + 1);
  const [pending, setPending] = useState([]);
  const [latest, setLatest] = useState(null);
  const valid = /^\d+$/.test(amount) && Number(amount) > 0 && Number(amount) <= selected?.maximum;
  const summary = totals.filter((t) => t.node === id);
  const sum = (rows, key) => rows.reduce((a, r) => a + r[key], 0);
  function go(page) {
    setMessage('');
    setStack((old) => [...old, page]);
  }
  function root(page) {
    if (page === 'Activity') setHistory('All');
    setMessage('');
    setStack([page]);
  }
  function back() {
    setMessage('');
    setStack((old) => (old.length > 1 ? old.slice(0, -1) : ['Dashboard']));
  }
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'Dashboard') return false;
      back();
      return true;
    });
    return () => sub.remove();
  }, [screen]);
  async function load(api, node = id, count = limit) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const [inventory, log, daily, schedules, outstanding, last] = await Promise.all([
      api.listFeeders(hub),
      api.recentCommands(hub, count),
      api.dailySummary(hub, +start, +end),
      api.hubSchedules(hub),
      api.unresolved(hub),
      node ? api.lastCompleted(hub, node) : null,
    ]);
    const byNode = new Map(inventory.map((f) => [f.node, f]));
    setCalendar(
      parseRules(schedules)
        .filter((r) => r.state === 'confirmed' && byNode.has(r.node))
        .map((r) => ({ ...r, feeder: byNode.get(r.node) })),
    );
    setNow(Date.now());
    setNodes(inventory);
    setRecords(log);
    setTotals(daily);
    setRules(schedules.filter((row) => row.node === node));
    setPending(outstanding);
    setLatest(last);
  }
  async function run(work) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await work(await getFeederBackend(connection.activeAdapter()));
    } catch (error) {
      setMessage(error.message || 'Please try again.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function sync(api) {
    if (simulated) demoHub.reconnect();
    try {
      await api.sync(hub);
      await load(api);
      setConnected(true);
    } catch (error) {
      if (simulated) demoHub.disconnect();
      setConnected(false);
      throw error;
    }
  }
  // Mode switches from the connection manager (Settings picker) refresh
  // the status bar and reload the inventory under the new adapter.
  useEffect(() => {
    const unsubscribe = connection.onChange(() => {
      setMode(connection.activeMode());
      run((api) => sync(api));
    });
    return () => {
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let cancelled = false;
    run(async (api) => {
      // run() queues behind an exclusive lock; awaiting keeps cleanup async-safe.
      const unresolved = await api.unresolved(hub);
      if (cancelled) return;
      if (unresolved.length) await load(api);
      else await sync(api);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function choose(n, page = 'Feeder details') {
    run(async (api) => {
      await load(api, n.node);
      setId(n.node);
      go(page);
    });
  }
  function feed() {
    if (!available(selected) || !valid || busy) return;
    const request = {
      hub,
      node: id,
      id: randomUUID(),
      amount: Number(amount),
      unit: selected.unit,
    };
    Alert.alert(
      'Confirm feed',
      selected.name +
        ' · ' +
        selected.pond +
        '\n' +
        amount +
        ' g' +
        (simulated ? '\n\nSimulated feeder' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm feed',
          onPress: () =>
            run(async (api) => {
              // Simulator-only failure injection; hardware never simulates.
              if (simulated && drop) {
                demoHub.dropNextReply();
                setDrop(false);
              }
              const receipt = await api.feed(request);
              if (receipt.state === 'unknown' && simulated) {
                demoHub.disconnect();
                setConnected(false);
              }
              await load(api);
              root('Activity');
            }),
        },
      ],
    );
  }
  function save(key, rule) {
    run(async (api) => {
      try {
        await api.saveSchedule({ hub, node: id, id: key, ...rule });
      } finally {
        await load(api);
      }
      if (screen === 'Edit schedule') back();
    });
  }
  const logs = (items, empty) =>
    items.length ? (
      <View style={s.card}>
        {items.map((e, i) => (
          <React.Fragment key={e.id}>
            {i > 0 && <View style={s.line} />}
            <Row
              icon={e.state === 'completed' ? 'check-circle' : 'alert-circle'}
              color={e.state === 'completed' ? green : orange}
              title={nodes.find((n) => n.node === e.node)?.name ?? e.node}
              sub={states[e.state] + ' · ' + time(e.created)}
              value={e.amount + ' ' + e.unit}
            />
          </React.Fragment>
        ))}
      </View>
    ) : (
      <View style={[s.card, { paddingVertical: 20, gap: 7 }]}>
        <Icon name="clock" color={muted} />
        <Text style={s.label}>{empty || 'No feeding activity yet'}</Text>
        <Text style={s.small}>
          {empty
            ? 'Try another filter or load earlier requests.'
            : 'Feeding requests and their outcomes will appear here.'}
        </Text>
      </View>
    );
  const badge = (n) => (
    <Pill
      text={available(n) ? 'Online' : connected ? 'Offline' : 'Cached'}
      color={available(n) ? green : connected ? red : muted}
    />
  );
  const nodeList = (list) =>
    !list.length ? (
      <View style={s.card}>
        <Row
          icon="search"
          title="No matching feeders"
          sub={
            connected
              ? 'Choose another status to see more feeders.'
              : 'Connect the hub to refresh feeder status.'
          }
        />
      </View>
    ) : (
      list.map((n) => (
        <View style={s.card} key={n.node}>
          <Row photo title={n.name} sub={n.pond} value={badge(n)} onPress={() => choose(n)} />
          <View style={s.line} />
          <View style={[s.between, { paddingVertical: 12, flexWrap: 'wrap' }]}>
            <Text style={s.small}>
              {sum(
                totals.filter((t) => t.node === n.node),
                'cycles',
              )}{' '}
              completed today
            </Text>
            <Tap
              label={'Schedules for ' + n.name}
              style={s.inlineAction}
              onPress={() =>
                run(async (api) => {
                  await load(api, n.node);
                  setId(n.node);
                  go('Feeding schedule');
                })
              }
            >
              <Icon name="calendar" size={16} color={blue} />
              <Text style={s.link}>Schedule</Text>
            </Tap>
          </View>
        </View>
      ))
    );
  const reconnect = (
    <Button disabled={busy} onPress={() => run(sync)} icon="bluetooth">
      {connected ? 'Sync now' : simulated ? 'Connect to demo hub' : 'Connect to hub'}
    </Button>
  );
  const warning = pending.length > 0 && (
    <View style={s.notice}>
      <Text style={s.text}>
        A feed may already have run. Sync the hub and check its result before feeding again.
      </Text>
      {reconnect}
    </View>
  );
  const showList = (f) => {
    setFilter(f);
    root('Feeders');
  };
  const tab = stack[0];
  let content;
  switch (screen) {
    case 'Dashboard':
      content = (
        <>
          {' '}
          {bluetooth.device && (
            <View style={s.card}>
              <Row
                icon="bluetooth"
                title={bluetooth.device.name}
                sub="Bluetooth connected · Integration pending"
                onPress={() => go('Hub connection')}
              />
            </View>
          )}
          {warning || (!connected && reconnect)}
          <View style={s.hero}>
            <View pointerEvents="none" style={s.ripple} />
            <View
              pointerEvents="none"
              style={[s.ripple, { right: -88, top: -84, width: 270, height: 270 }]}
            />
            <Text style={s.eyebrow}>
              {new Date(now)
                .toLocaleDateString('en-MY', { weekday: 'long', day: 'numeric', month: 'long' })
                .toUpperCase()}
            </Text>
            <Text style={s.heroLabel}>Feed requested today</Text>
            <Text style={s.heroNumber}>
              {sum(totals, 'amount')} <Text style={{ fontSize: 24 }}>g</Text>
            </Text>
            <Text style={s.heroNote}>
              Across {sum(totals, 'cycles')} completed {sum(totals, 'cycles') === 1 ? 'cycle' : 'cycles'}
            </Text>
            <View style={s.heroStats}>
              {[
                ['All', nodes.length, 'Feeders'],
                ['Online', connected ? online : '—', 'Online'],
                ['Offline', connected ? nodes.length - online : '—', 'Offline'],
              ].map(([key, value, label], i) => (
                <Tap key={key} style={s.stat} onPress={() => showList(key)}>
                  <Text style={[s.statValue, { color: ['white', '#84F1D2', '#FFD3A3'][i] }]}>{value}</Text>
                  <Text style={s.heroNote}>{label}</Text>
                </Tap>
              ))}
            </View>
          </View>
          {connected && online < nodes.length && (
            <View style={[s.card, { backgroundColor: '#FFF6E8', borderColor: '#F4DEBC' }]}>
              <Row
                icon="wifi-off"
                color={orange}
                title={
                  nodes.length - online === 1
                    ? '1 feeder offline'
                    : nodes.length - online + ' feeders offline'
                }
                sub={nodes
                  .filter((n) => !available(n))
                  .map((n) => n.name + ' · ' + n.pond)
                  .join(', ')}
                onPress={() => showList('Offline')}
              />
            </View>
          )}
          <View style={s.card}>
            <Row
              icon="calendar"
              title={next ? 'Next scheduled feed' : 'No upcoming schedule'}
              sub={
                next
                  ? next.feeder.name +
                    ' · ' +
                    new Date(next.at).toLocaleString('en-MY', {
                      timeZone: 'Asia/Kuala_Lumpur',
                      weekday: 'short',
                      hour: 'numeric',
                      minute: '2-digit',
                    }) +
                    ' MYT · ' +
                    next.parsed.amount +
                    ' g'
                  : 'Choose a feeder to review its feeding times.'
              }
              onPress={() => (next ? choose(next.feeder, 'Feeding schedule') : showList('All'))}
            />
          </View>
          <Heading link="All feeders" onPress={() => showList('All')}>
            Ponds
          </Heading>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {[...ponds].map(([p, count]) => {
              const active = nodes.filter((n) => n.pond === p && available(n)).length;
              return (
                <Tap
                  key={p}
                  style={[s.card, s.pond, { flexBasis: compact ? '100%' : width >= 760 ? '30%' : '45%' }]}
                  onPress={() => showList(p)}
                >
                  <View style={s.between}>
                    <View style={[s.symbol, { backgroundColor: '#E0F5F2' }]}>
                      <Icon name="droplet" color={teal} />
                    </View>
                    <Icon name="arrow-up-right" size={18} color={muted} />
                  </View>
                  <Text style={s.heading}>{p}</Text>
                  <Text style={s.small}>
                    {connected ? active + ' of ' + count + ' online' : count + ' saved'}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    {nodes
                      .filter((n) => n.pond === p)
                      .map((n) => (
                        <View
                          key={n.node}
                          style={{
                            height: 5,
                            flex: 1,
                            borderRadius: 4,
                            backgroundColor: !connected ? '#CBD5E1' : available(n) ? '#119889' : '#E89A42',
                          }}
                        />
                      ))}
                  </View>
                </Tap>
              );
            })}
          </View>
          <Heading link="View all" onPress={() => root('Activity')}>
            Recent activity
          </Heading>
          {logs(records.slice(0, 3))}
        </>
      );
      break;
    case 'Feeders':
      content = (
        <>
          <Heading>Feeder status</Heading>
          <Filters options={['All', 'Online', 'Offline']} value={filter} onChange={setFilter} />
          {!['All', 'Online', 'Offline'].includes(filter) && <Heading>{filter}</Heading>}
          {!connected && reconnect}
          {nodeList(
            nodes.filter(
              (n) =>
                filter === 'All' ||
                filter === n.pond ||
                (connected && (filter === 'Online' ? available(n) : filter === 'Offline' && !available(n))),
            ),
          )}
        </>
      );
      break;
    case 'Feeder details':
      content = selected && (
        <>
          <View
            style={[s.card, { flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 20 }]}
          >
            <Image
              source={require('./assets/feeder.png')}
              style={{ width: 86, height: 108 }}
              resizeMode="contain"
            />
            <View style={{ flex: 1, gap: 7, alignItems: 'flex-start' }}>
              <Text style={s.number}>{selected.name}</Text>
              <Text style={s.text}>{selected.pond}</Text>
              {badge(selected)}
            </View>
          </View>
          <View style={s.card}>
            <Row title="Last completed cycle" value={latest ? time(latest.created) : '—'} />
            <Row title="Feeds today" value={String(sum(summary, 'cycles'))} />
            <Row title="Requested grams today" value={sum(summary, 'amount') + ' g'} />
            <Row title="Last sync" value={time(selected.seen)} />
          </View>
          {!connected && reconnect}
          <Button
            disabled={!available(selected)}
            onPress={() => {
              setAmount('20');
              go('Manual feed');
            }}
          >
            Manual feed
          </Button>
          <View style={s.card}>
            <Row icon="calendar" title="Feeding schedule" onPress={() => go('Feeding schedule')} />
            <Row
              icon="edit-2"
              title="Rename or change pond"
              onPress={() => {
                setName(selected.name);
                setPond(selected.pond);
                go('Edit feeder');
              }}
            />
          </View>
        </>
      );
      break;
    case 'Edit feeder':
      content = (
        <>
          <Text style={s.label}>Feeder name</Text>
          <TextInput value={name} onChangeText={setName} style={s.input} maxLength={60} />
          <Text style={s.label}>Pond</Text>
          <TextInput value={pond} onChangeText={setPond} style={s.input} maxLength={60} />
          <Button
            disabled={busy || !name.trim() || !pond.trim()}
            onPress={() =>
              run(async (api) => {
                await api.labelFeeder(hub, id, name.trim(), pond.trim());
                await load(api);
                setFilter('All');
                back();
              })
            }
          >
            Save changes
          </Button>
        </>
      );
      break;
    case 'Manual feed':
      content = (
        <>
          <View style={s.card}>
            <Row photo title={selected.name} sub={selected.pond} value={badge(selected)} />
          </View>
          <Portion amount={amount} setAmount={setAmount} max={selected.maximum} />
          {warning}
          <Button
            disabled={busy || !available(selected) || !valid || pending.some((e) => e.node === id)}
            onPress={feed}
          >
            Feed now
          </Button>
          {drop && <Text style={s.small}>The simulator will drop the next reply.</Text>}
        </>
      );
      break;
    case 'Activity':
      content = (
        <>
          {warning}
          <Heading>Feeding history</Heading>
          <Filters
            options={['All', 'Completed', 'Pending', 'Failed']}
            value={history}
            onChange={setHistory}
          />
          {logs(
            records.filter(
              (e) =>
                history === 'All' ||
                (history === 'Pending'
                  ? ['requested', 'accepted', 'unknown'].includes(e.state)
                  : e.state === history.toLowerCase()),
            ),
            history === 'All' ? null : 'No matching requests in this history',
          )}
          {records.length === limit && (
            <Button
              outline
              onPress={() =>
                run(async (api) => {
                  await load(api, id, limit + 30);
                  setLimit(limit + 30);
                })
              }
            >
              Load earlier feeds
            </Button>
          )}
        </>
      );
      break;
    case 'Hub connection':
      content = (
        <>
          {bluetooth.controls}
          <Heading>Dashboard data</Heading>
          {bluetooth.device && (
            <View style={s.card}>
              <Row
                icon="bluetooth"
                title={bluetooth.device.name}
                sub="Bluetooth connected · Feeder integration pending"
                value={<Pill text="Linked" />}
              />
            </View>
          )}
          <View style={[s.card, { paddingBottom: 16, gap: 8 }]}>
            <Row
              icon={simulated ? 'test' : 'box'}
              color={simulated ? orange : blue}
              title={simulated ? 'Simulator' : 'Physical hub'}
              sub={simulated ? 'Test only · Sample data' : 'Device records'}
              value={
                <Pill text={connected ? 'Connected' : 'Disconnected'} color={connected ? green : muted} />
              }
            />
            <Button outline icon="refresh-cw" disabled={busy} onPress={() => run(sync)}>
              {simulated ? (connected ? 'Sync simulator' : 'Connect simulator') : 'Sync hub'}
            </Button>
            {connected && simulated && (
              <Tap
                style={[s.inlineAction, { justifyContent: 'center' }]}
                onPress={() => {
                  demoHub.disconnect();
                  setConnected(false);
                }}
              >
                <Text style={s.link}>Disconnect simulator</Text>
              </Tap>
            )}
          </View>
          {bluetooth.reportPanel}
        </>
      );
      break;
    case 'More':
      content = (
        <>
          <View style={s.card}>
            <Row
              icon="bluetooth"
              title="Hub connection"
              sub={bluetooth.device?.name || 'Scan or manage Bluetooth devices'}
              value={bluetooth.device ? <Pill text="BLE linked" /> : null}
              onPress={() => go('Hub connection')}
            />
            <Row icon="bell" title="Notifications" onPress={() => go('Notifications')} />
            <Row
              icon="help-circle"
              title="AskKina"
              sub="English and Bahasa Melayu"
              onPress={() => setChatOpen(true)}
            />
          </View>
          <Heading>Connection mode</Heading>
          <Text style={s.small}>
            {simulated
              ? 'Simulator mode uses sample ponds. No physical feed is dispensed.'
              : 'Hardware availability depends on the connected hub.'}
          </Text>
          <View style={s.card}>
            <Row
              icon="test"
              color={orange}
              title="Simulator · Test only"
              sub={mode === connection.MODE_SIMULATOR ? 'Active' : 'Demo feeders for development'}
              onPress={() => connection.useSimulator()}
            />
            <Row
              icon="bluetooth"
              title="Bluetooth check"
              sub="Find a physical hub and share its device report"
              onPress={() => go('Hub connection')}
            />
          </View>
          {simulated ? (
            <>
              <Heading>Simulator settings</Heading>
              <View style={s.card}>
                <Row
                  title="Drop next reply"
                  sub="Simulate a lost connection after feeding."
                  value={<Switch accessibilityLabel="Drop next reply" value={drop} onValueChange={setDrop} />}
                />
              </View>
            </>
          ) : null}
        </>
      );
      break;
    case 'Notifications':
      content = (
        <>
          {warning}
          {connected &&
            nodes
              .filter((n) => !available(n))
              .map((n) => (
                <View key={n.node} style={s.card}>
                  <Row
                    icon="wifi-off"
                    color={red}
                    title={n.name + ' is offline'}
                    sub={n.pond}
                    onPress={() => choose(n)}
                  />
                </View>
              ))}
          {!connected && reconnect}
          {!pending.length && connected && online === nodes.length && (
            <Text style={s.small}>No current alerts.</Text>
          )}
        </>
      );
      break;
    case 'Feeding schedule':
      content = (
        <>
          <Heading>{selected.name}</Heading>
          <Text style={s.small}>
            Daily · Malaysia time. The simulator saves schedules for review. Timed dispensing requires
            hardware.
          </Text>
          {!rules.length && (
            <View style={s.card}>
              <Row
                icon="clock"
                title="No feeding times yet"
                sub="Add a time and portion to start a daily schedule."
              />
            </View>
          )}
          {parseRules(rules).map((row) => {
            const rule = row.parsed;
            return (
              <View key={row.id} style={[s.card, s.between]}>
                <Tap
                  style={{ flex: 1, paddingVertical: 18 }}
                  onPress={() => {
                    setRuleId(row.id);
                    setAt(clock(rule.minute));
                    setAmount(String(rule.amount));
                    go('Edit schedule');
                  }}
                >
                  <Text style={[s.number, { color: rule.enabled ? blue : muted }]}>{clock(rule.minute)}</Text>
                  <Text style={s.small}>
                    {rule.amount} g · {rule.enabled ? 'Enabled' : 'Paused'} · Tap to edit
                  </Text>
                  {row.state !== 'confirmed' && <Text>Unconfirmed</Text>}
                </Tap>
                <Switch
                  accessibilityLabel={'Enable ' + clock(rule.minute)}
                  disabled={busy || !available(selected)}
                  value={rule.enabled}
                  onValueChange={(enabled) => save(row.id, { ...rule, enabled })}
                />
              </View>
            );
          })}
          <Button
            disabled={!available(selected)}
            onPress={() => {
              setRuleId(randomUUID());
              setAt('08:00');
              setAmount('20');
              go('Edit schedule');
            }}
            icon="plus"
          >
            Add schedule
          </Button>
        </>
      );
      break;
    case 'Edit schedule':
      content = (
        <>
          <Text style={s.label}>Daily time (HH:MM)</Text>
          <TextInput style={s.input} value={at} onChangeText={setAt} maxLength={5} />
          <Portion amount={amount} setAmount={setAmount} max={selected.maximum} />
          <Button
            disabled={busy || !valid || !/^([01]\d|2[0-3]):[0-5]\d$/.test(at)}
            onPress={() =>
              save(ruleId, {
                days: 127,
                minute: Number(at.slice(0, 2)) * 60 + Number(at.slice(3)),
                amount: Number(amount),
                unit: selected.unit,
                enabled: JSON.parse(rules.find((r) => r.id === ruleId)?.rule ?? '{}').enabled ?? true,
              })
            }
          >
            Save schedule
          </Button>
        </>
      );
      break;
  }
  return (
    <SafeAreaView style={s.root}>
      <StatusBar style="dark" />
      <View style={s.header}>
        <Tap
          style={s.hit}
          label={stack.length > 1 ? 'Back' : 'Hub connection'}
          onPress={stack.length > 1 ? back : () => go('Hub connection')}
        >
          <Icon name={stack.length > 1 ? 'arrow-left' : 'bluetooth'} color={blue} />
        </Tap>
        <Text style={s.title}>
          {screen === 'Dashboard'
            ? 'IKAN Feeder'
            : screen === 'Activity'
              ? 'Activity log'
              : screen === 'Help'
                ? 'AskKina'
                : screen}
        </Text>
        <Tap style={s.hit} label="Notifications" onPress={() => go('Notifications')}>
          <Icon name="bell" />
        </Tap>
      </View>
      {screen !== 'Hub connection' && (
        <Text
          style={{
            textAlign: 'center',
            paddingVertical: 5,
            fontSize: 12,
            color: muted,
            backgroundColor: connected ? '#E0F5F2' : '#FFF3DB',
            fontWeight: '600',
          }}
        >
          {simulated && <Icon name="test" size={15} color={orange} />}
          {mode === connection.MODE_HARDWARE
            ? `Hardware · ${connected ? 'Hub connected' : 'Hub disconnected'}`
            : ` Simulator · Test only · ${connected ? 'Connected' : 'Disconnected'}`}
        </Text>
      )}
      {screen === 'Help' ? (
        <FeederHelp key={hub} getApi={() => getFeederBackend(connection.activeAdapter())} hub={hub} />
      ) : (
        <ScrollView
          style={{ backgroundColor: '#F3F6FA' }}
          key={screen}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={s.body}
        >
          {!!message && <Text style={s.notice}>{message}</Text>}
          {content}
        </ScrollView>
      )}
      {/* Full-screen AskKina chat overlay. */}
      <Modal visible={chatOpen} animationType="slide" onRequestClose={() => setChatOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#f4f7fb' }} edges={['top', 'bottom']}>
          <View style={s.chatBar}>
            <Tap style={s.hit} label="Close chat" onPress={() => setChatOpen(false)}>
              <Icon name="arrow-left" color={blue} />
            </Tap>
            <Text style={s.title}>AskKina</Text>
            <View style={{ width: 36 }} />
          </View>
          <FeederHelp
            key={hub}
            embedded
            getApi={() => getFeederBackend(connection.activeAdapter())}
            hub={hub}
          />
        </SafeAreaView>
      </Modal>
      <View style={s.nav}>
        {tabs.map(([page, icon]) =>
          page === 'AskKina' ? (
            <Tap key={page} label="Open AskKina chat" style={s.tab} onPress={() => setChatOpen(true)}>
              <Image source={require('./assets/askkina.jpeg')} style={s.navAvatar} />
              <Text style={{ fontSize: 12, color: blue, fontWeight: '700' }}>AskKina</Text>
            </Tap>
          ) : (
            <Tap
              key={page}
              selected={page === tab}
              style={s.tab}
              onPress={() => {
                if (page === 'Feeders') setFilter('All');
                root(page);
              }}
            >
              <View style={[s.tabIcon, page === tab && { backgroundColor: '#E4EFFF' }]}>
                <Icon name={icon} color={page === tab ? blue : muted} />
              </View>
              <Text
                style={{
                  color: page === tab ? blue : muted,
                  fontSize: 12,
                  fontWeight: page === tab ? '700' : '400',
                }}
              >
                {page === 'Dashboard' ? 'Home' : page}
              </Text>
            </Tap>
          ),
        )}
      </View>
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Operator />
    </SafeAreaProvider>
  );
}
