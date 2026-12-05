import test from 'node:test';
import assert from 'node:assert/strict';
import { answerRecords, language, smallTalk } from './askKina.mjs';
const now = new Date(2026, 11, 4, 12).getTime();
const api = {
  listFeeders: async () =>
    [1, 2, 3].map((n) => ({
      node: n,
      name: 'Feeder ' + 'ABC'[n - 1],
      pond: n === 3 ? 'Pond 2' : 'Pond 1',
      reachable: n !== 3,
    })),
  unresolved: async () => [],
  dailySummary: async (_, start) =>
    [1, 2, 3].map((node) => ({ node, cycles: 1, unit: 'g', amount: start < now - 86400000 ? 50 : 100 })),
  lastCompleted: async () => ({ created: now }),
  listSchedules: async () => [
    { state: 'confirmed', rule: JSON.stringify({ minute: 780, enabled: true, days: 127 }) },
  ],
};
const ask = (q, prev, db = api, hub = 'demo') =>
  answerRecords(db, hub, q, null, prev, language(q, 'en'), true, now);
test('Malay pond names, English follow-up and fresh totals', async () => {
  const first = await ask('Ikan di kolam kedua dah makan ke?');
  assert.match(first.reply, /100 g/);
  assert.match(first.reply, /Data simulasi/);
  const next = await ask('Compare with yesterday', first.memory, {
    ...api,
    dailySummary: async (h, t) => (await api.dailySummary(h, t)).map((r) => ({ ...r, amount: r.amount * 2 })),
  });
  assert.match(next.reply, /100 g more/);
  assert.doesNotMatch(next.reply, /Feeder A/);
  assert.match((await ask('today', first.memory, api, 'other')).reply, /300 g/);
});
test('ranking groups feeders by pond', async () =>
  assert.match(
    (await ask('Which pond got the most food today?')).reply,
    /Pond 1 had the highest requested total at 200 g/,
  ));
test('missing pond and missing history never imply success', async () => {
  assert.match((await ask('Pond 44 today')).reply, /couldn’t find/);
  assert.match(
    (await ask('Feeder A today', null, { ...api, dailySummary: async () => [] })).reply,
    /don’t see/,
  );
});
test('unconfirmed request remains visible in answers and explanation context', async () => {
  const db = { ...api, unresolved: async () => [{ node: 3 }] };
  const first = await ask('Pond 2 today', null, db);
  assert.match(first.reply, /before feeding again/);
  assert.match((await ask('Should I feed again?', first.memory, db)).reply, /before feeding again/);
  const next = await ask('Why is it offline?', first.memory, db);
  assert.equal(next.evidence.unconfirmed, 1);
  assert.equal(next.evidence.feeders.length, 1);
  assert.equal(next.evidence.simulated, true);
});
test('schedule, last completion and report routing', async () => {
  assert.match((await ask('Next schedule for Pond 2')).reply, /scheduled to run next/);
  assert.match((await ask('Last feed for Feeder B')).reply, /last feed I can confirm/);
  assert.equal(await ask('Report a feeder issue'), null);
});

test('Malaysia schedules roll past Monday slots to the next enabled weekday', async () => {
  const { nextSlot, parseRules } = await import('./scheduleTime.mjs');
  const monday = Date.parse('2026-12-07T00:30:00Z');
  const rule = { minute: 480, days: 1, enabled: true };
  assert.equal(nextSlot(rule, monday), Date.parse('2026-12-14T00:00:00Z'));
  assert.equal(nextSlot({ ...rule, days: 3 }, monday), Date.parse('2026-12-08T00:00:00Z'));
  assert.equal(nextSlot({ ...rule, enabled: false }, monday), Infinity);
  assert.deepEqual(
    parseRules([{ rule: 'broken' }, { rule: '{"minute":720}' }, { rule: '{"minute":90}' }]).map(
      (r) => r.parsed.minute,
    ),
    [90, 720],
  );
});

test('Kina handles thanks locally and leaves record questions alone', () => {
  assert.match(smallTalk('Thanks, Kina!', 'en'), /welcome/);
  assert.match(smallTalk('Terima kasih Kina', 'ms'), /Sama-sama/);
  assert.equal(smallTalk('Thanks, what about yesterday?', 'en'), null);
});
test('equal totals and missing records get different answers', async () => {
  const db = { ...api, dailySummary: async () => [{ node: 3, amount: 80, unit: 'g', cycles: 1 }] };
  assert.match((await ask('Compare Pond 2 with yesterday', null, db)).reply, /matches yesterday/);
  assert.match(
    (await ask('Kolam kedua dah makan?', null, { ...api, dailySummary: async () => [] })).reply,
    /belum boleh sahkan/,
  );
});
