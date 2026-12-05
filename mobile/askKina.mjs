import { nextSlot } from './scheduleTime.mjs';
// Keep only the subject between turns. Always read fresh records from this hub.
const normalize = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
export function smallTalk(text, lang) {
  const q = normalize(text)
    .replace(/^(kina|askkina) /, '')
    .replace(/ (kina|askkina)$/, '');
  if (/^(thanks|thank you|thanks a lot|thank you so much|tq|terima kasih|terima kasih banyak)$/.test(q))
    return q.startsWith('terima') || lang === 'ms'
      ? 'Sama-sama! Kalau nak semak kolam lain, beritahu saya ya.'
      : 'You’re welcome! Just let me know if you’d like me to check another pond.';
  if (/^(how are you|how are you doing|apa khabar)$/.test(q))
    return q === 'apa khabar'
      ? 'Baik, terima kasih! Macam mana keadaan kolam hari ini?'
      : 'I’m doing well, thanks for asking! How are things at the ponds?';
  if (/^(help|what can you do|apa awak boleh buat|boleh tolong)$/.test(q))
    return lang === 'ms'
      ? 'Boleh! Saya boleh semak rekod, jadual dan sambungan penabur. Kolam mana yang nak kita semak?'
      : 'I can check when a feeder last ran, compare portions or look up the next feeding time. Which pond should we start with?';
  return null;
}
export function language(text, fallback) {
  if (
    /\b(terima|khabar|kolam|ikan|dah|semalam|berapa|makan|jadual|banding|hai|siapa|awak|saya|hari|mana|penabur|bila|kenapa|boleh|paling|macam)\b/i.test(
      text,
    )
  )
    return 'ms';
  return /\b(thanks|thank|what|which|how|yesterday|today|when|hello|compare|why|who|should)\b/i.test(text)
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
  const join = (names) =>
    names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + say(' and ', ' dan ') + names.at(-1);
  const pondsHere = [...new Set(selected.map((f) => f.pond))];
  const place = !nodes
    ? say('all ponds', 'semua kolam')
    : pondsHere.length === 1 && all.filter((f) => f.pond === pondsHere[0]).length === selected.length
      ? pondsHere[0]
      : join(selected.map((f) => f.name + ' (' + f.pond + ')'));
  const finish = (lines) => ({ reply: lines.filter(Boolean).join('\n\n') + '\n\n' + note, memory });
  const matches = (r) => selected.some((f) => f.node === r.node);
  const pending = (await api.unresolved(hub)).filter(matches);
  memory.pending = pending.length > 0;
  memory.disconnected = selected.some((f) => !f.reachable);
  const warning = pending.length
    ? [
        say('I’m still waiting for confirmation from ', 'Saya masih tunggu pengesahan daripada ') +
          selected
            .filter((f) => pending.some((r) => r.node === f.node))
            .map((f) => f.name)
            .join(', ') +
          say(
            '. The feeder may already have run. Please check Activity and the pond before feeding again.',
            '. Mungkin makanan dah keluar. Semak Aktiviti dan kolam dulu sebelum beri makan lagi.',
          ),
      ]
    : [];
  const time = (t) =>
    new Date(t).toLocaleString(ms ? 'ms-MY' : 'en-MY', {
      timeZone: 'Asia/Kuala_Lumpur',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  if (pending.length && /\b(again|should|patut|lagi|selamat|safe)\b/.test(q)) return finish(warning);
  if (!advice && ['status', 'offlineFeeders'].includes(intent)) {
    const offline = selected.filter((f) => !f.reachable);
    const names = join(offline.map((f) => f.name + ' (' + f.pond + ')'));
    const count = selected.length - offline.length;
    const status = offline.length
      ? say(
          `The last time I checked, I couldn’t reach ${names}.`,
          `Kali terakhir saya semak, saya tak dapat hubungi ${names}.`,
        )
      : say(
          `Good news! Every feeder in ${place} was online at the last check.`,
          `Berita baik! Semua penabur di ${place} dalam talian masa saya semak tadi.`,
        );
    return finish([
      status,
      offline.length && count
        ? say(
            `${count} of ${selected.length} feeders were online.`,
            `${count} daripada ${selected.length} penabur dalam talian.`,
          )
        : null,
      ...warning,
    ]);
  }
  if (!advice && intent === 'unresolved')
    return finish(
      warning.length
        ? warning
        : [
            say(
              'You’re all caught up. I don’t see any feeds waiting for confirmation.',
              'Semua dah disemak. Tiada pemberian makan yang masih menunggu pengesahan.',
            ),
          ],
    );
  if (!advice && intent === 'lastFeed') {
    const rows = await Promise.all(
      selected.map(async (f) => ({ f, t: (await api.lastCompleted(hub, f.node))?.created })),
    );
    const last = rows.filter((r) => r.t).sort((a, b) => b.t - a.t)[0];
    return finish([
      last
        ? say(
            `The last feed I can confirm was from ${last.f.name} in ${last.f.pond} on ${time(last.t)}.`,
            `Kali terakhir yang saya boleh sahkan ialah daripada ${last.f.name} di ${last.f.pond} pada ${time(last.t)}.`,
          )
        : say(
            `I don’t see a completed feed for ${place} yet. Try syncing the hub to check for newer records.`,
            `Saya belum nampak rekod pemberian makan yang disahkan untuk ${place}. Cuba segerakkan hab dulu ya.`,
          ),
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
        const t = nextSlot(rule, now);
        if (Number.isFinite(t)) slots.push({ t, name: f.name });
      }
    slots.sort((a, b) => a.t - b.t);
    return finish([
      slots.length
        ? say(
            `${slots[0].name} is scheduled to run next, on ${time(slots[0].t)} MYT.`,
            `Mengikut jadual, ${slots[0].name} akan beroperasi pada ${time(slots[0].t)} MYT.`,
          )
        : say(
            `I don’t see an upcoming feed for ${place}. You can add a time under Feeding schedule.`,
            `Saya tak nampak jadual seterusnya untuk ${place}. Kalau nak tetapkan masa, buka Feeding schedule.`,
          ),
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
  const amount = (t) => join(t.amounts.map((v) => v.amount + ' ' + v.unit));
  const describe = (rows, past) => {
    const t = totals(rows),
      dayName = past ? say('yesterday', 'semalam') : say('today', 'hari ini');
    if (!t.cycles)
      return say(
        `I don’t see a confirmed feed for ${place} ${dayName}. Try syncing the hub in case I’m missing an update.`,
        `Saya belum boleh sahkan sama ada ikan di ${place} dah diberi makan ${dayName}. Cuba sync hab dulu ya.`,
      );
    const times =
      t.cycles === 1
        ? say('once', 'sekali')
        : t.cycles === 2
          ? say('twice', 'dua kali')
          : t.cycles + say(' times', ' kali');
    return say(
      `The records for ${place} show the feeder ran ${times} ${dayName}. You requested ${amount(t)} in total.`,
      `Mengikut rekod ${place}, penabur dah berjalan ${times} ${dayName}. Jumlah yang diminta ialah ${amount(t)}.`,
    );
  };
  const lines = [];
  if (compare) {
    const a = totals(today),
      b = totals(before);
    if (a.amounts.length === 1 && b.amounts.length === 1 && a.amounts[0].unit === b.amounts[0].unit) {
      const delta = a.amounts[0].amount - b.amounts[0].amount,
        diff = Math.abs(delta) + ' ' + a.amounts[0].unit;
      lines.push(
        say(
          `For ${place}, you’ve requested ${amount(a)} so far today, compared with ${amount(b)} yesterday.`,
          `Untuk ${place}, jumlah yang diminta setakat hari ini ialah ${amount(a)}. Semalam pula ${amount(b)}.`,
        ),
      );
      lines.push(
        delta
          ? say(
              `That’s ${diff} ${delta > 0 ? 'more' : 'less'} than yesterday’s total.`,
              `Bezanya ${diff} ${delta > 0 ? 'lebih banyak' : 'lebih sedikit'} berbanding semalam.`,
            )
          : say('That matches yesterday’s total.', 'Jumlahnya sama dengan semalam.'),
      );
    } else lines.push(describe(today, false), describe(before, true));
  } else lines.push(describe(yesterday ? before : today, yesterday));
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
      const winners = [...groups].filter(([, v]) => v === top).map(([k]) => k);
      const names = join(winners),
        amount = top + ' ' + rows[0].unit;
      lines.unshift(
        winners.length === 1
          ? say(
              `${names} had the highest requested total at ${amount}.`,
              `Jumlah paling tinggi ialah ${amount} untuk ${names}.`,
            )
          : say(
              `${names} tied for the highest total, with ${amount} requested each.`,
              `${names} berkongsi jumlah tertinggi, iaitu ${amount} setiap satu.`,
            ),
      );
    } else if (rows.length)
      lines.push(say('I can’t rank different units together.', 'Saya tak boleh bandingkan unit berbeza.'));
  }
  if (!advice) {
    if (quick === 'summary' && today.length) {
      for (const f of selected.slice(0, 8)) {
        const rows = (yesterday ? before : today).filter((r) => r.node === f.node);
        if (rows.length) lines.push(f.name + ' (' + f.pond + ') · ' + amount(totals(rows)));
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
