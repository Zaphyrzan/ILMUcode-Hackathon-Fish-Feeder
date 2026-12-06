// Regression tests for the local (offline) farm answer renderer.
//
// mobile/farmAnswer.js documents that it mirrors services/askkina/farm.py so
// a farm query answered on the phone reads exactly like one answered by the
// backend. These tests pin the shared summary shape: the backend's summary
// reply and widget (farm.py "summary" branch) lead with the summary title
// line right after the simulator notice, in both languages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { localFarmAnswer } from './farmAnswer.js';

const feeders = [
  { node: 'demo-node', name: 'Feeder A', pond: 'Pond 1', reachable: true, lastSeen: 1, unit: 'g' },
  { node: 'demo-b', name: 'Feeder B', pond: 'Pond 1', reachable: true, lastSeen: 1, unit: 'g' },
  { node: 'demo-c', name: 'Feeder C', pond: 'Pond 2', reachable: false, lastSeen: 1, unit: 'g' },
];
const summaryContext = (lang) => ({
  query: 'summary',
  lang,
  simulated: true,
  feeders,
  today: { totalCycles: 2, totalAmount: 40, unit: 'g' },
  unresolved: [],
  schedules: [
    {
      node: 'demo-node',
      name: 'Feeder A',
      pond: 'Pond 1',
      days: 127,
      minute: 480,
      amount: 30,
      unit: 'g',
      enabled: true,
      state: 'confirmed',
    },
  ],
});

test('phone summary mirrors the backend reply: title line first, in both languages', () => {
  for (const [lang, title, feedersLine, scheduleLine] of [
    ['en', "Today's farm summary", 'Feeders: 3 (2 online, 1 offline)', 'Next confirmed schedule: Feeder A (Pond 1) at 08:00 on every day'],
    ['ms', 'Ringkasan ladang hari ini', 'Penabur: 3 (2 dalam talian, 1 luar talian)', 'Jadual disahkan berikutnya: Feeder A (Pond 1) pada 08:00 hari setiap hari'],
  ]) {
    const { reply, widget, meta } = localFarmAnswer(summaryContext(lang));
    // Same line order as services/askkina/farm.py: simulator notice, title, then details.
    const lines = reply.split('\n');
    assert.equal(lines[1], title, `${lang}: summary reply must include the title line`);
    assert.equal(widget.lines[1], title, `${lang}: widget lines must include the title line`);
    assert.equal(widget.title, title);
    // Remaining summary lines are identical to the backend templates.
    assert.equal(lines[2], feedersLine);
    assert.equal(lines[5], scheduleLine);
    assert.equal(meta.route, 'local_farm');
    assert.equal(meta.provider_calls, 0);
    assert.equal(meta.offline, true);
  }
});

test('non-summary answers carry no title line', () => {
  const { reply, widget } = localFarmAnswer({
    query: 'offlineFeeders',
    lang: 'en',
    simulated: true,
    feeders,
  });
  assert.match(reply, /Feeders reported unreachable: Feeder C \(Pond 2\)/);
  assert.equal(widget, null);
});
