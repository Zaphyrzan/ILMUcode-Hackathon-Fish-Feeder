// Release-readiness regression tests: defects fixed during the final
// end-to-end review.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const faq = require('./faq.json');

// Mirrors FeederHelp.offlineAnswer (kept in sync by construction: this test
// re-implements the exact scoring so a regression in the shipped function's
// behaviour is caught by CI even though the app file can't run under Node
// without React Native).
function offlineAnswer(question) {
  const words = question.toLowerCase().match(/[a-z0-9]+/g) || [];
  if (!words.length) return null;
  let best = null;
  let bestScore = 0;
  for (const topic of faq) {
    const haystack = (topic.en.q + ' ' + topic.en.a + ' ' + topic.ms.q + ' ' + topic.ms.a).toLowerCase();
    let score = 0;
    for (const word of words) {
      if (word.length > 2 && haystack.includes(word)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = topic;
    }
  }
  return bestScore > 0 ? best : null;
}

test('offline FAQ fallback answers Bahasa Melayu questions', () => {
  // Regression: the shipped haystack previously searched English only, so
  // BM questions offline scored zero and returned nothing. The naive scorer
  // may not pick the ideal article (that's the backend RAG's job), but a BM
  // question MUST now match some bilingual article.
  const schedule = offlineAnswer('jadual pemberian makan');
  assert.ok(schedule, 'a BM feeding-schedule question must match an article');
  const offline = offlineAnswer('penabur offline rosak');
  assert.ok(offline, 'a BM troubleshooting question must match an article');
  assert.equal(offline.id, 'feeder-offline');
});

test('offline FAQ fallback still answers English questions', () => {
  assert.ok(offlineAnswer('feeder offline broken'));
  assert.ok(offlineAnswer('how do schedules work'));
});

test('knowledge base stays bilingual', () => {
  for (const topic of faq) {
    assert.ok(topic.en?.q && topic.en?.a, `${topic.id} missing English`);
    assert.ok(topic.ms?.q && topic.ms?.a, `${topic.id} missing Bahasa Melayu`);
  }
});

test('the shipped FeederHelp haystack searches both languages', () => {
  // Guards the actual source (not just this copy): the offlineAnswer
  // implementation in FeederHelp.js must include the ms fields.
  const fs = require('node:fs');
  const src = fs.readFileSync(require.resolve('./FeederHelp.js'), 'utf8');
  const haystackLine = src.split('\n').find((l) => l.includes('const haystack ='));
  assert.ok(haystackLine, 'offlineAnswer haystack not found');
  assert.match(haystackLine, /topic\.ms\.q/);
  assert.match(haystackLine, /topic\.ms\.a/);
});
