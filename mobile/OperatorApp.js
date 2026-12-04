import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Image,
  Modal,
  Pressable,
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
import FeederHelp from './FeederHelp';
import {
  Icon,
  Tap,
  Button,
  Pill,
  Heading,
  Tile,
  Row,
  Portion,
  blue,
  ink,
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
  const [stack, setStack] = useState(['Dashboard']);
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
      node ? api.listSchedules(hub, node) : [],
      api.unresolved(hub),
      node ? api.lastCompleted(hub, node) : null,
    ]);
    setNodes(inventory);
    setRecords(log);
    setTotals(daily);
    setRules(schedules);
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
  function choose(n) {
    run(async (api) => {
      await load(api, n.node);
      setId(n.node);
      go('Feeder details');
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
  const logs = (items) =>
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
      <Text style={s.small}>Your first feeding request will appear here.</Text>
    );
  const badge = (n) => (
    <Pill
      text={available(n) ? 'Online' : connected ? 'Offline' : 'Cached'}
      color={available(n) ? green : connected ? red : muted}
    />
  );
  const nodeList = (list) =>
    list.map((n) => (
      <View style={s.card} key={n.node}>
        <Row photo title={n.name} sub={n.pond} value={badge(n)} onPress={() => choose(n)} />
      </View>
    ));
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
          {warning || (!connected && reconnect)}
          <Heading>Overview</Heading>
          <View style={s.between}>
            <Tile
              icon="box"
              color={blue}
              value={nodes.length}
              label="Feeders"
              onPress={() => showList('All')}
            />
            <Tile
              icon="wifi"
              color={green}
              value={connected ? online : '—'}
              label="Online"
              onPress={() => showList('Online')}
            />
            <Tile
              icon="wifi-off"
              color={red}
              value={connected ? nodes.length - online : '—'}
              label="Offline"
              onPress={() => showList('Offline')}
            />
          </View>
          <Heading>Today’s summary</Heading>
          <View style={s.card}>
            <Row
              icon="check-circle"
              color={teal}
              title="Completed cycles"
              value={String(sum(totals, 'cycles'))}
            />
            <View style={s.line} />
            <Row
              icon="package"
              color={blue}
              title="Feed requested"
              sub="Across completed cycles"
              value={sum(totals, 'amount') + ' g'}
            />
          </View>
          <Heading link="All feeders" onPress={() => showList('All')}>
            Pond overview
          </Heading>
          <View style={[s.between, { flexWrap: 'wrap' }]}>
            {[...ponds].map(([p, count]) => (
              <Tile
                key={p}
                icon="droplet"
                color={teal}
                value={p}
                label={count + (count === 1 ? ' feeder' : ' feeders')}
                onPress={() => showList(p)}
              />
            ))}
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
          <View style={s.between}>
            {['All', 'Online', 'Offline'].map((f) => (
              <Tap
                key={f}
                style={[
                  s.step,
                  {
                    flex: 1,
                    borderRadius: 10,
                    backgroundColor: filter === f ? blue : '#F1F5FA',
                  },
                ]}
                onPress={() => setFilter(f)}
              >
                <Text
                  style={{
                    color: filter === f ? 'white' : ink,
                    fontWeight: '600',
                  }}
                >
                  {f}
                </Text>
              </Tap>
            ))}
          </View>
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
          <View style={s.center}>
            <Image
              source={require('./assets/feeder.png')}
              style={{ width: 156, height: 148 }}
              resizeMode="contain"
            />
            <Text style={s.number}>{selected.name}</Text>
            <Text style={s.text}>{selected.pond}</Text>
            {badge(selected)}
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
          {logs(records)}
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
          <View style={s.center}>
            <View
              style={{
                width: 166,
                height: 166,
                borderRadius: 83,
                backgroundColor: '#F0F7FF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  padding: 23,
                  borderRadius: 60,
                  backgroundColor: '#DCEBFF',
                }}
              >
                <Icon
                  name={connected ? 'check-circle' : 'bluetooth'}
                  size={54}
                  color={connected ? green : blue}
                />
              </View>
            </View>
            <Text style={s.number}>{connected ? 'Connected' : 'Disconnected'}</Text>
            <Text style={s.text}>
              {mode === connection.MODE_HARDWARE ? 'Physical ESP32 hub' : 'IKAN demo hub (simulator)'}
            </Text>
            {mode === connection.MODE_HARDWARE ? (
              <Text style={s.text}>
                The feeder firmware protocol is not confirmed yet — feeding and schedules stay disabled in
                hardware mode until it is captured.
              </Text>
            ) : null}
          </View>
          {reconnect}
          {connected && simulated && (
            <Button
              outline
              onPress={() => {
                demoHub.disconnect();
                setConnected(false);
              }}
            >
              Disconnect
            </Button>
          )}
        </>
      );
      break;
    case 'More':
      content = (
        <>
          <View style={s.card}>
            <Row icon="bluetooth" title="Hub connection" onPress={() => go('Hub connection')} />
            <Row icon="bell" title="Notifications" onPress={() => go('Notifications')} />
            <Row
              icon="help-circle"
              title="AskKina"
              sub="English and Bahasa Melayu"
              onPress={() => go('Help')}
            />
          </View>
          <Heading>Connection mode</Heading>
          <View style={s.card}>
            <Row
              icon="cpu"
              title="Simulator hub"
              sub={mode === connection.MODE_SIMULATOR ? 'Active' : 'Demo feeders for development'}
              onPress={() => connection.useSimulator()}
            />
            <Row
              icon="bluetooth"
              title="Physical hub (ESP32)"
              sub={
                mode === connection.MODE_HARDWARE
                  ? 'Active — firmware protocol not yet confirmed'
                  : 'Needs Bluetooth and a confirmed firmware protocol'
              }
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
          {rules.map((row) => {
            const rule = JSON.parse(row.rule);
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
                  <Text style={s.label}>
                    {clock(rule.minute)} {rule.amount} g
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
        <Text style={s.title}>{screen === 'Activity' ? 'Activity log' : screen}</Text>
        <Tap style={s.hit} label="Notifications" onPress={() => go('Notifications')}>
          <Icon name="bell" />
        </Tap>
      </View>
      <Text
        style={{
          textAlign: 'center',
          paddingVertical: 5,
          fontSize: 12,
          color: muted,
          backgroundColor: '#F3F7FB',
        }}
      >
        {mode === connection.MODE_HARDWARE
          ? `Hardware · ${connected ? 'Hub connected' : 'Hub disconnected'}`
          : `Simulator · ${connected ? 'Hub connected' : 'Hub disconnected'}`}
      </Text>
      {screen === 'Help' ? (
        <FeederHelp key={hub} getApi={() => getFeederBackend(connection.activeAdapter())} hub={hub} />
      ) : (
        <ScrollView key={screen} keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
          {!!message && <Text style={s.notice}>{message}</Text>}
          {content}
        </ScrollView>
      )}
      {/* Floating AskKina button — bottom right, above the nav bar. */}
      {!chatOpen && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open AskKina chat"
          style={s.fab}
          onPress={() => setChatOpen(true)}
        >
          <Image source={require('./assets/askkina.jpeg')} style={s.fabAvatar} />
          <View style={s.fabDot} />
        </Pressable>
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
        {tabs.map(([page, icon]) => (
          <Tap
            key={page}
            selected={page === tab}
            style={s.tab}
            onPress={() => {
              if (page === 'Feeders') setFilter('All');
              root(page);
            }}
          >
            <Icon name={icon} color={page === tab ? blue : muted} />
            <Text
              style={{
                color: page === tab ? blue : muted,
                fontSize: 12,
                fontWeight: page === tab ? '700' : '400',
              }}
            >
              {page}
            </Text>
          </Tap>
        ))}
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
