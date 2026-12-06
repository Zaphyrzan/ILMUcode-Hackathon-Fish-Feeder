// Local (offline) farm answer renderer — Route A without the backend.
//
// Mirrors services/askkina/farm.py templates so a farm query answered on
// the phone (backend unreachable) reads exactly like one answered by the
// backend. The context's numbers were computed deterministically by
// farmContext.js; this only formats them.

const PACKS = {
  en: {
    simulated: 'Simulator data — not real hardware.',
    summary_title: "Today's farm summary",
    feeders_total: 'Feeders: {total} ({online} online, {offline} offline)',
    cycles_today:
      'Completed feeding cycles today: {cycles} ({amount} {unit} requested across completed cycles)',
    cycles_none: 'No completed feeding cycles today.',
    unresolved_list: 'Unresolved feeding attempts: {count}',
    unresolved_none: 'No unresolved feeding attempts.',
    unresolved_advice:
      'Reconnect the hub and check the Activity tab; the entries update when device evidence arrives. Verify at the pond before feeding again.',
    unresolved_item: '• {name}: {amount} {unit} requested at {time} — result {state}',
    schedules_next: 'Next confirmed schedule: {name} ({pond}) at {clock} on {days}',
    schedules_none: 'No confirmed schedules recorded.',
    offline_list: 'Feeders reported unreachable: {names}',
    offline_none: 'All recorded feeders are reachable.',
    fed_yes: 'Yes — {names} have fed today.',
    fed_partial: 'Partially — {fed} fed today, {notfed} have not.',
    fed_no: 'No feeding recorded yet today.',
    last_feed: 'Last feeding request: {name}, {amount} {unit} at {time} — {state}',
    last_feed_none: 'No feeding requests recorded yet.',
    states: {
      completed: 'completed',
      failed: 'failed',
      unknown: 'result unknown',
      accepted: 'accepted by hub, not yet completed',
      requested: 'still being sent',
    },
  },
  ms: {
    simulated: 'Data simulator — bukan perkakasan sebenar.',
    summary_title: 'Ringkasan ladang hari ini',
    feeders_total: 'Penabur: {total} ({online} dalam talian, {offline} luar talian)',
    cycles_today:
      'Kitaran pemberian makan selesai hari ini: {cycles} ({amount} {unit} diminta merentas kitaran selesai)',
    cycles_none: 'Tiada kitaran pemberian makan selesai hari ini.',
    unresolved_list: 'Cubaan pemberian makan belum selesai: {count}',
    unresolved_none: 'Tiada cubaan pemberian makan yang belum selesai.',
    unresolved_advice:
      'Sambung semula hub dan semak tab Activity; rekod dikemas kini apabila bukti peranti tiba. Semak di kolam dahulu sebelum memberi makan lagi.',
    unresolved_item: '• {name}: {amount} {unit} diminta pada {time} — keputusan {state}',
    schedules_next: 'Jadual disahkan berikutnya: {name} ({pond}) pada {clock} hari {days}',
    schedules_none: 'Tiada jadual disahkan direkodkan.',
    offline_list: 'Penabur dilaporkan tidak dapat dihubungi: {names}',
    offline_none: 'Semua penabur yang direkodkan boleh dihubungi.',
    fed_yes: 'Ya — {names} telah memberi makan hari ini.',
    fed_partial: 'Sebahagian — {fed} telah memberi makan hari ini, {notfed} belum.',
    fed_no: 'Tiada rekod pemberian makan hari ini.',
    last_feed: 'Permintaan makan terakhir: {name}, {amount} {unit} pada {time} — {state}',
    last_feed_none: 'Tiada permintaan pemberian makan direkodkan.',
    states: {
      completed: 'selesai',
      failed: 'gagal',
      unknown: 'keputusan tidak diketahui',
      accepted: 'diterima hub, belum selesai',
      requested: 'sedang dihantar',
    },
  },
};

const DAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYS_MS = ['Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab', 'Ahd'];

function when(ts, lang) {
  if (!ts) return '—';
  const d = new Date(ts);
  return (
    d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) +
    (lang === 'ms' ? ' (masa telefon)' : ' (phone time)')
  );
}

function clock(minute) {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function days(bits, lang) {
  if (!Number.isInteger(bits) || bits === 0 || bits === 127) {
    return lang === 'ms' ? 'setiap hari' : 'every day';
  }
  const names = lang === 'ms' ? DAYS_MS : DAYS_EN;
  return names.filter((_, i) => bits & (1 << i)).join(', ');
}

function stateName(state, lang) {
  return PACKS[lang].states[state] || state || '—';
}

function feederName(feeders, node) {
  const f = feeders.find((x) => x.node === node);
  return f ? `${f.name} (${f.pond})` : node;
}

// Mirrors farm.answer(): (reply, widget, citations, metadata).
export function localFarmAnswer(context) {
  const lang = String(context.lang || 'en').startsWith('ms') ? 'ms' : 'en';
  const pack = PACKS[lang];
  const { query, feeders = [], simulated } = context;
  const lines = [];
  let widget = null;

  if (simulated) lines.push(pack.simulated);

  // Substitute {k} placeholders across a template.
  const fmt = (tpl, values) => tpl.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '—');

  if (query === 'summary') {
    lines.push(pack.summary_title);
    const online = feeders.filter((f) => f.reachable).length;
    lines.push(fmt(pack.feeders_total, { total: feeders.length, online, offline: feeders.length - online }));
    const today = context.today || {};
    if (today.totalCycles) {
      lines.push(
        fmt(pack.cycles_today, { cycles: today.totalCycles, amount: today.totalAmount, unit: today.unit }),
      );
    } else {
      lines.push(pack.cycles_none);
    }
    const unresolved = context.unresolved || [];
    lines.push(
      unresolved.length
        ? fmt(pack.unresolved_list, { count: unresolved.length }) + ' — ' + pack.unresolved_advice
        : pack.unresolved_none,
    );
    const confirmed = (context.schedules || []).filter((s) => s.state === 'confirmed' && s.enabled !== false);
    if (confirmed.length) {
      const nxt = confirmed.reduce((a, b) => (a.minute <= b.minute ? a : b));
      lines.push(
        fmt(pack.schedules_next, {
          name: nxt.name,
          pond: nxt.pond,
          clock: clock(nxt.minute),
          days: days(nxt.days, lang),
        }),
      );
    } else {
      lines.push(pack.schedules_none);
    }
    widget = { type: 'summary_card', title: pack.summary_title, lines: [...lines] };
  } else if (query === 'fedToday') {
    const today = context.today || {};
    const fedNodes = new Set((today.perFeeder || []).filter((s) => s.cycles > 0).map((s) => s.node));
    const fed = feeders.filter((f) => fedNodes.has(f.node));
    if (feeders.length && fed.length === feeders.length) {
      lines.push(fmt(pack.fed_yes, { names: fed.map((f) => `${f.name} (${f.pond})`).join(', ') }));
    } else if (fed.length) {
      const notfed = feeders.filter((f) => !fedNodes.has(f.node));
      lines.push(
        fmt(pack.fed_partial, {
          fed: fed.map((f) => `${f.name} (${f.pond})`).join(', '),
          notfed: notfed.map((f) => `${f.name} (${f.pond})`).join(', '),
        }),
      );
    } else {
      lines.push(pack.fed_no);
    }
  } else if (query === 'offlineFeeders') {
    const offline = feeders.filter((f) => !f.reachable);
    lines.push(
      offline.length
        ? fmt(pack.offline_list, { names: offline.map((f) => `${f.name} (${f.pond})`).join(', ') })
        : pack.offline_none,
    );
  } else if (query === 'cyclesToday') {
    const today = context.today || {};
    if (today.totalCycles) {
      lines.push(
        fmt(pack.cycles_today, { cycles: today.totalCycles, amount: today.totalAmount, unit: today.unit }),
      );
    } else {
      lines.push(pack.cycles_none);
    }
  } else if (query === 'lastFeed') {
    const last = context.lastFeed;
    if (last) {
      lines.push(
        fmt(pack.last_feed, {
          name: feederName(feeders, last.node),
          amount: last.amount,
          unit: last.unit,
          time: when(last.requested, lang),
          state: stateName(last.state, lang),
        }),
      );
    } else {
      lines.push(pack.last_feed_none);
    }
  } else if (query === 'unresolved') {
    const items = context.unresolved || [];
    if (items.length) {
      lines.push(fmt(pack.unresolved_list, { count: items.length }));
      for (const u of items) {
        lines.push(
          fmt(pack.unresolved_item, {
            name: feederName(feeders, u.node),
            amount: u.amount,
            unit: u.unit,
            time: when(u.requested, lang),
            state: stateName(u.state, lang),
          }),
        );
      }
      lines.push(pack.unresolved_advice);
    } else {
      lines.push(pack.unresolved_none);
    }
  } else if (query === 'nextSchedule') {
    const confirmed = (context.schedules || []).filter((s) => s.state === 'confirmed' && s.enabled !== false);
    if (confirmed.length) {
      const nxt = confirmed.reduce((a, b) => (a.minute <= b.minute ? a : b));
      lines.push(
        fmt(pack.schedules_next, {
          name: nxt.name,
          pond: nxt.pond,
          clock: clock(nxt.minute),
          days: days(nxt.days, lang),
        }),
      );
    } else {
      lines.push(pack.schedules_none);
    }
  } else {
    lines.push(
      lang === 'ms'
        ? 'Soalan ladang ini belum disokong. Cuba tanya ringkasan hari ini, penabur luar talian, atau jadual.'
        : "I don't recognise that farm question yet. Try the daily summary, offline feeders or schedules.",
    );
  }

  return {
    reply: lines.join('\n'),
    widget,
    citations: [],
    meta: { model: null, route: 'local_farm', latency_ms: 0, provider_calls: 0, offline: true },
  };
}
