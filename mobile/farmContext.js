// Farm context builder for AskKina.
//
// The SQLite database lives on the phone, so ALL deterministic work —
// filtering, totals, timestamps, status — happens here before anything is
// sent. The chat request carries only the minimal structured snapshot a
// given question needs, never the whole database or full history.
//
// The context tags every value with what it is, so the backend (and the
// user) can always distinguish recorded data from interpretation, and
// simulator data from real hardware.
import { DEMO_HUB } from './demoHub';

// Formatting helpers shared by context and reply rendering.
export function when(ts, lang) {
  if (!ts) return null;
  const d = new Date(ts);
  return (
    d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }) + (lang === 'ms' ? ' (masa telefon)' : ' (phone time)')
  );
}

function dayBounds(now = Date.now()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return [+start, +end];
}

export const FARM_QUERIES = {
  summary: 'summary',
  fedToday: 'fedToday',
  offlineFeeders: 'offlineFeeders',
  cyclesToday: 'cyclesToday',
  lastFeed: 'lastFeed',
  unresolved: 'unresolved',
  nextSchedule: 'nextSchedule',
  readings: 'readings',
};

// Which structured context blocks each supported farm query needs.
const BLOCKS = {
  [FARM_QUERIES.summary]: ['feeders', 'today', 'unresolved', 'schedules'],
  [FARM_QUERIES.fedToday]: ['feeders', 'today'],
  [FARM_QUERIES.offlineFeeders]: ['feeders'],
  [FARM_QUERIES.cyclesToday]: ['feeders', 'today'],
  [FARM_QUERIES.lastFeed]: ['feeders', 'lastFeed'],
  [FARM_QUERIES.unresolved]: ['feeders', 'unresolved'],
  [FARM_QUERIES.nextSchedule]: ['feeders', 'schedules'],
  [FARM_QUERIES.readings]: ['feeders', 'readings'],
};

export async function buildContext(api, hub, query, lang = 'en', focus = null) {
  const blocks = BLOCKS[query] || [];
  const [start, end] = dayBounds();
  const feeders = blocks.includes('feeders') ? await api.listFeeders(hub) : [];
  const context = {
    query,
    lang,
    simulated: hub === DEMO_HUB, // callers display this so users always know
    feeders: feeders.map((f) => ({
      node: f.node,
      name: f.name,
      pond: f.pond,
      reachable: !!f.reachable,
      lastSeen: f.seen,
      unit: f.unit,
    })),
  };

  if (blocks.includes('today')) {
    const summary = await api.dailySummary(hub, start, end);
    context.today = {
      date: new Date(start).toDateString(),
      perFeeder: summary.map((s) => ({
        node: s.node,
        cycles: s.cycles,
        amount: s.amount,
        unit: s.unit,
      })),
      // Deterministic totals computed here, not by the LLM.
      totalCycles: summary.reduce((a, s) => a + s.cycles, 0),
      totalAmount: summary.reduce((a, s) => a + s.amount, 0),
      unit: summary[0]?.unit || 'g',
    };
  }

  if (blocks.includes('unresolved')) {
    const pending = await api.unresolved(hub);
    context.unresolved = pending.map((u) => ({
      node: u.node,
      name: feeders.find((f) => f.node === u.node)?.name,
      amount: u.amount,
      unit: u.unit,
      requested: u.created,
      state: u.state,
    }));
  }

  if (blocks.includes('lastFeed')) {
    // Focus feeder when the question names one; otherwise the most recent.
    const target = focus
      ? feeders.find((f) => f.node === focus || f.name === focus || f.pond === focus)
      : null;
    const recent = await api.recentCommands(hub, 30);
    const cmd = target ? recent.find((c) => c.node === target.node) : recent[0];
    context.lastFeed = cmd
      ? {
          node: cmd.node,
          name: feeders.find((f) => f.node === cmd.node)?.name,
          pond: feeders.find((f) => f.node === cmd.node)?.pond,
          amount: cmd.amount,
          unit: cmd.unit,
          requested: cmd.created,
          state: cmd.state,
        }
      : null;
  }

  if (blocks.includes('schedules')) {
    // Schedules live per feeder; fetch for the focus feeder or all reachable.
    const targets = focus ? feeders.filter((f) => f.node === focus || f.name === focus) : feeders;
    const entries = [];
    for (const f of targets) {
      const rules = await api.listSchedules(hub, f.node);
      for (const r of rules) {
        try {
          entries.push({ node: f.node, name: f.name, pond: f.pond, ...JSON.parse(r.rule), state: r.state });
        } catch {
          /* tolerate malformed legacy rules */
        }
      }
    }
    context.schedules = entries;
  }

  if (blocks.includes('readings') && focus) {
    const target = feeders.find((f) => f.node === focus || f.name === focus);
    if (target) {
      const rows = await api.readings(hub, target.node);
      context.readings = rows.map((r) => ({
        node: target.node,
        metric: r.metric,
        value: r.value,
        unit: r.unit,
        observed: r.observed,
      }));
    }
  }

  return context;
}
