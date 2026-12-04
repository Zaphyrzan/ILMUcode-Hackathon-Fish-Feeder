// Keep only the subject between turns. Always read fresh records from this hub.
const normalize = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
export function language(text, fallback) {
  if (
    /\b(kolam|ikan|dah|semalam|berapa|makan|jadual|banding|hai|siapa|awak|saya|hari|mana|penabur|bila|kenapa|boleh|paling|macam)\b/i.test(
      text,
    )
  )
    return 'ms';
  return /\b(what|which|how|yesterday|today|when|hello|compare|why|who|should)\b/i.test(text)
    ? 'en'
    : fallback;
}
function totals(rows) {
  const amounts = new Map();
  let cycles = 0;
  for (const r of rows) {
    cycles += r.cycles;
    amounts.set(r.unit, (amounts.get(r.unit) || 0) + r.amount);
  }
  return { cycles, amounts: [...amounts].map(([unit, amount]) => ({ amount, unit })) };
}
function nextTime(rule, now) {
  for (let offset = 0; offset <= 7; offset++) {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    d.setHours(0, rule.minute, 0, 0);
    if (+d > now && (!rule.days || rule.days & (1 << ((d.getDay() + 6) % 7)))) return +d;
  }
  return Infinity;
}
export async function answerRecords(api, hub, text, quick, previous, lang, simulated, now = Date.now()) {
  const ms = lang === 'ms',
    say = (en, bm) => (ms ? bm : en);
  const raw = normalize(text);
  const q = raw
    .replace(/\bkolam\b/g, 'pond')
    .replace(/\bpenabur\b/g, 'feeder')
    .replace(/\b(?:kedua|dua)\b/g, '2')
    .replace(/\b(?:pertama|satu)\b/g, '1')
    .replace(/\b(?:ketiga|tiga)\b/g, '3');
  if (!quick && /\b(report|laporkan|lapor)\b/.test(q)) return null;
  const prior = previous?.hub === hub ? previous : null;
  const all = await api.listFeeders(hub);
  const includes = (name) => normalize(name) && (' ' + q + ' ').includes(' ' + normalize(name) + ' ');
  const named = all.filter((f) => includes(f.name)),
    ponds = all.filter((f) => includes(f.pond));
  const explicit = named.length ? named : ponds;
  const follow = prior && !quick && !/\b(all|semua|overall)\b/.test(q);
  const nodes = explicit.length ? explicit.map((f) => f.node) : follow ? prior.nodes : null;
  const selected = all.filter((f) => !nodes || nodes.includes(f.node));
  const note = simulated ? say('Simulator data', 'Data simulasi') : say('Phone records', 'Rekod telefon');
  const clarify = (reply) => ({ reply });
  if (!explicit.length && /\b(?:pond \d+|feeder [a-z])\b/.test(q))
    return clarify(
      say('I couldn’t find that name. Try ', 'Saya tak jumpa nama itu. Cuba ') +
        all.map((f) => f.name + ' (' + f.pond + ')').join(', '),
    );
  const compare = /\b(compare|compared|comparison|banding\w*|beza|versus|vs)\b/.test(q);
  const yesterday = /\b(yesterday|semalam)\b/.test(q);
  const rank = /\b(most|highest|paling|terbanyak)\b/.test(q);
  let advice =
    /\b(why|explain|should|recommend|suggest|advice|normal|safe|again|problem|understand|kenapa|perlu|selamat|cadang|masalah|patut|tips|troubleshoot|fix|help|cara|how do i|how to|how can|macam mana)\b/.test(
      q,
    );
  let intent = quick;
  if (!intent) {
    if (/\b(last feed|last feeding|terakhir|kali terakhir)\b/.test(q)) intent = 'lastFeed';
    else if (/\b(schedule\w*|jadual|next feed)\b/.test(q)) intent = 'nextSchedule';
    else if (/\b(offline|online|reachable|status|talian)\b/.test(q)) intent = 'status';
    else if (/\b(unknown|pending|unresolved|tertangguh|putus)\b/.test(q)) intent = 'unresolved';
    else if (
      rank ||
      compare ||
      yesterday ||
      /\b(today|fed|feeding|feed|makan|summary|ringkasan|berapa|how much)\b/.test(q)
    )
      intent = 'summary';
    else if (explicit.length || (follow && /\b(it|that|there|again|tadi|itu|pula|more|why)\b/.test(q)))
      intent = prior?.intent || 'summary';
  }
  if (!intent && (/\b(ponds?|feeders?|fish|portion|ration|ikan|pelet)\b/.test(q) || (follow && advice))) {
    intent = 'overview';
    advice = true;
  }
  if (!intent) return null;
  if (/\b(last week|last month|this week|days ago|minggu|bulan|kelmarin)\b/.test(q))
    return clarify(
      say(
        'I can compare today and yesterday. For older entries, check Activity.',
        'Saya boleh bandingkan hari ini dengan semalam. Untuk rekod lama, semak Aktiviti.',
      ),
    );
  if (/\b(feed now|dispense|send feed|beri makan sekarang)\b/.test(q))
    return clarify(
      say(
        'I can check records, but I can’t start a feed. Check Activity before using Manual feed.',
        'Saya boleh semak rekod, tapi tak boleh mengaktifkan penabur. Semak Aktiviti dahulu.',
      ),
    );
  if (!selected.length)
    return clarify(
      say(
        'I can’t find any matching feeders. Check the hub connection.',
        'Saya tak jumpa penabur yang sepadan. Cuba semak sambungan hab.',
      ),
    );
  const memory = { hub, nodes, intent, period: compare ? 'comparison' : yesterday ? 'yesterday' : 'today' };
  const scope = nodes
    ? selected.map((f) => f.name + ' (' + f.pond + ')').join(', ')
    : say('All ponds', 'Semua kolam');
  const finish = (lines) => ({ reply: [scope, ...lines, note].join('\n'), memory });
  const matches = (r) => selected.some((f) => f.node === r.node);
  const pending = (await api.unresolved(hub)).filter(matches);
  memory.pending = pending.length > 0;
  memory.disconnected = selected.some((f) => !f.reachable);
  const warning = pending.length
    ? [
        say('Still waiting for confirmation from ', 'Masih menunggu pengesahan daripada ') +
          selected
            .filter((f) => pending.some((r) => r.node === f.node))
            .map((f) => f.name)
            .join(', ') +
          say(
            '. Check Activity and the pond before feeding again.',
            '. Semak Aktiviti dan kolam sebelum beri makan lagi.',
          ),
      ]
    : [];
  const time = (t) =>
    new Date(t).toLocaleString(ms ? 'ms-MY' : 'en-MY', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  if (pending.length && /\b(again|should|patut|lagi|selamat|safe)\b/.test(q)) return finish(warning);
  if (!advice && ['status', 'offlineFeeders'].includes(intent))
    return finish([
      ...selected.map(
        (f) =>
          f.name +
          ' · ' +
          f.pond +
          ' — ' +
          (f.reachable ? say('online', 'dalam talian') : say('offline', 'luar talian')),
      ),
      ...warning,
    ]);
  if (!advice && intent === 'unresolved')
    return finish(
      warning.length
        ? warning
        : [say('No requests are waiting for confirmation.', 'Tiada permintaan yang menunggu pengesahan.')],
    );
  if (!advice && intent === 'lastFeed') {
    const rows = await Promise.all(
      selected.map(async (f) => ({ f, t: (await api.lastCompleted(hub, f.node))?.created })),
    );
    const last = rows.filter((r) => r.t).sort((a, b) => b.t - a.t)[0];
    return finish([
      last
        ? say('Last completed request', 'Permintaan terakhir yang selesai') +
          ' · ' +
          last.f.name +
          ' · ' +
          time(last.t)
        : say('I don’t see a completed request yet.', 'Belum ada rekod permintaan yang selesai.'),
      ...warning,
    ]);
  }
  if (!advice && intent === 'nextSchedule') {
    const slots = [];
    for (const f of selected)
      for (const row of await api.listSchedules(hub, f.node)) {
        if (row.state !== 'confirmed') continue;
        let rule;
        try {
          rule = JSON.parse(row.rule);
        } catch {
          continue;
        }
        if (rule?.enabled === false || !Number.isInteger(rule?.minute)) continue;
        const t = nextTime(rule, now);
        if (Number.isFinite(t)) slots.push({ t, name: f.name });
      }
    slots.sort((a, b) => a.t - b.t);
    return finish([
      slots.length
        ? say('Next confirmed time', 'Waktu seterusnya yang disahkan') +
          ' · ' +
          slots[0].name +
          ' · ' +
          time(slots[0].t)
        : say('I don’t see a confirmed schedule yet.', 'Belum ada jadual yang disahkan.'),
      ...warning,
    ]);
  }
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const day = (n) => {
    const d = new Date(start);
    return d.setDate(d.getDate() + n);
  };
  const read = async (n) => (await api.dailySummary(hub, day(n), day(n + 1))).filter(matches);
  const today = await read(0),
    before = compare || yesterday || advice ? await read(-1) : [];
  const describe = (rows) => {
    const t = totals(rows);
    if (!t.cycles)
      return say(
        'I don’t see a completed feed in your records.',
        'Saya belum jumpa rekod pemberian makan yang selesai.',
      );
    const amount = t.amounts.map((v) => v.amount + ' ' + v.unit).join(' + ');
    return say(
      `I found ${t.cycles} completed ${t.cycles === 1 ? 'feed' : 'feeds'} (${amount} requested).`,
      `Ada ${t.cycles} rekod pemberian makan yang selesai (jumlah diminta ${amount}).`,
    );
  };
  const lines = [];
  if (compare || !yesterday) lines.push(say('Today', 'Hari ini') + ' — ' + describe(today));
  if (compare || yesterday) lines.push(say('Yesterday', 'Semalam') + ' — ' + describe(before));
  if (compare) {
    const a = totals(today).amounts,
      b = totals(before).amounts;
    if (a.length === 1 && b.length === 1 && a[0].unit === b[0].unit) {
      const delta = a[0].amount - b[0].amount;
      lines.push(
        say('Change so far', 'Perubahan setakat ini') +
          ' ' +
          (delta > 0 ? '+' : '') +
          delta +
          ' ' +
          a[0].unit,
      );
    }
  }
  if (rank) {
    const rows = yesterday ? before : today;
    if (totals(rows).amounts.length === 1) {
      const groups = new Map();
      for (const r of rows) {
        const f = selected.find((x) => x.node === r.node);
        const key = q.includes('feeder') ? f.name : f.pond;
        groups.set(key, (groups.get(key) || 0) + r.amount);
      }
      const top = Math.max(...groups.values());
      lines.push(
        say('Highest requested total', 'Jumlah diminta tertinggi') +
          ' · ' +
          [...groups]
            .filter(([, v]) => v === top)
            .map(([k]) => k)
            .join(', ') +
          ' · ' +
          top +
          ' ' +
          rows[0].unit,
      );
    } else if (rows.length)
      lines.push(say('I can’t rank different units together.', 'Saya tak boleh bandingkan unit berbeza.'));
  }
  if (!advice) {
    if (quick === 'summary' || explicit.length > 1) {
      for (const f of selected.slice(0, 8)) {
        const rows = (yesterday ? before : today).filter((r) => r.node === f.node);
        lines.push(f.name + ' · ' + f.pond + ' — ' + describe(rows));
      }
    }
    return finish([...lines, ...warning]);
  }
  // Explanations go to ILMU with a bounded snapshot, never raw command history.
  return {
    memory,
    fallback: finish([...lines, ...warning]).reply,
    warning: warning[0],
    evidence: {
      simulated,
      subject: intent,
      previousSubject: follow ? prior.intent : undefined,
      previousPeriod: follow ? prior.period : undefined,
      meaning:
        'Amounts are requested portions for completed requests, not measured dispensing. Times follow the phone clock.',
      scope: scope.slice(0, 180),
      today: totals(today),
      yesterday: totals(before),
      unconfirmed: pending.length,
      feeders: selected.slice(0, 8).map((f) => ({
        name: f.name,
        pond: f.pond,
        reachable: !!f.reachable,
        today: totals(today.filter((r) => r.node === f.node)),
        yesterday: totals(before.filter((r) => r.node === f.node)),
        unconfirmed: pending.filter((r) => r.node === f.node).length,
      })),
      partial: selected.length > 8,
    },
  };
}

export function suggestions(memory, lang) {
  if (!memory) return [];
  const bm = lang === 'ms';
  const next = [];
  if (memory.pending && memory.intent !== 'unresolved')
    next.push(bm ? 'Ada yang tertangguh?' : 'Any pending requests?');
  if (memory.disconnected && !['status', 'offlineFeeders'].includes(memory.intent))
    next.push(bm ? 'Semak status' : 'Which feeders are offline?');
  if (memory.period !== 'comparison') next.push(bm ? 'Banding dengan semalam' : 'Compare with yesterday');
  if (memory.intent !== 'nextSchedule') next.push(bm ? 'Semak jadual' : 'What’s scheduled next?');
  if (memory.intent !== 'lastFeed') next.push(bm ? 'Bila kali terakhir?' : 'When was the last feed?');
  return next.slice(0, 3);
}
