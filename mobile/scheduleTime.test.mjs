import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSlot } from './scheduleTime.mjs';

// Times are chosen in UTC evenings so the next Malaysian feeding slot is the
// following local day. Day bits are Monday-first: bit 0 = Monday (bit 5 = Saturday).
const wednesdayEvening = Date.parse('2026-12-09T01:00:00Z');
const saturdayEvening = Date.parse('2026-12-12T01:00:00Z');

test('day boundaries and minute extremes map to the next enabled Malaysian slot', () => {
  // Monday 2026-12-07, 20:00 MYT with minute 0 and all days enabled -> same local day at 00:00.
  assert.equal(
    nextSlot({ minute: 0, days: 127, enabled: true }, Date.parse('2026-12-07T01:00:00Z')),
    Date.parse('2026-12-07T16:00:00Z'),
  );
  // Last minute of the day rolls to the next enabled day (Sunday, 23:59 MYT).
  assert.equal(
    nextSlot({ minute: 1439, days: 64, enabled: true }, saturdayEvening),
    Date.parse('2026-12-13T15:59:00Z'),
  );
  // A slot exactly at `now` must be skipped, not returned.
  assert.equal(
    nextSlot({ minute: 480, days: 127, enabled: true }, Date.parse('2026-12-07T00:00:00Z')),
    Date.parse('2026-12-08T00:00:00Z'),
  );
});

test('single-day rules look ahead up to a week and fall back to Infinity', () => {
  // Wednesday evening with only Monday enabled -> next Monday, 08:00 MYT.
  assert.equal(
    nextSlot({ minute: 480, days: 1, enabled: true }, wednesdayEvening),
    Date.parse('2026-12-13T24:00:00.000Z'),
  );
  // No enabled day in the 7-day window -> disabled semantics.
  assert.equal(nextSlot({ minute: 480, days: 0, enabled: true }, wednesdayEvening), Infinity);
});

test('invalid rules are rejected with Infinity instead of a thrown error', () => {
  const now = Date.parse('2026-12-07T01:00:00Z');
  assert.equal(nextSlot({ minute: -1, days: 127, enabled: true }, now), Infinity);
  assert.equal(nextSlot({ minute: 1440, days: 127, enabled: true }, now), Infinity);
  assert.equal(nextSlot({ minute: 780.5, days: 127, enabled: true }, now), Infinity);
  assert.equal(nextSlot({ minute: 480, enabled: true }, now), Infinity);
});
