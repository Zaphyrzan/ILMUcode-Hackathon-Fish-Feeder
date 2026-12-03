import http from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const topics = JSON.parse(readFileSync(new URL('./faq.json', import.meta.url)));
const catalogue = topics.map((t) => [t.id, t.en.q, t.ms.q].join(' | ')).join('\n');
const valid = new Set(topics.map((t) => t.id));

export function makeServer({ key, db, dailyLimit = 30, request = fetch }) {
  db.exec('CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, calls INTEGER NOT NULL)');
  const reserve = db.prepare(
    'INSERT INTO usage VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET calls = calls + 1 WHERE calls < ?',
  );
  return http.createServer(async (req, res) => {
    function reply(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(data));
    }
    if (req.method !== 'POST' || req.url !== '/help') return reply(404, {});
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(415, {});
    let question;
    try {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4096) return reply(413, {});
        chunks.push(chunk);
      }
      question = JSON.parse(Buffer.concat(chunks)).question;
    } catch {
      return reply(400, {});
    }
    if (typeof question !== 'string' || !question.trim() || question.length > 400) return reply(400, {});
    if (!key) return reply(503, {});
    try {
      // Reserve before calling the provider so parallel requests and restarts respect the cap.
      const day = new Date().toISOString().slice(0, 10);
      if (!reserve.run(day, dailyLimit).changes) return reply(429, {});
      const response = await request('https://api.ilmu.ai/v1/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'ilmu-glm-5.3',
          max_tokens: 64,
          messages: [
            {
              role: 'system',
              content:
                'Match the user question to one guide below. Return only its exact ID or none for unrelated questions, including requests for live readings or actions.\n' +
                catalogue,
            },
            { role: 'user', content: question.trim() },
          ],
        }),
      });
      if (!response.ok) return reply(503, {});
      const id = (await response.json()).choices?.[0]?.message?.content?.trim();
      return reply(200, { topic: valid.has(id) ? id : null });
    } catch {
      return reply(503, {});
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const limit = Number(process.env.HELP_DAILY_LIMIT || 30);
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new Error('HELP_DAILY_LIMIT must be a positive integer');
  const db = new DatabaseSync(process.env.HELP_USAGE_DB || 'help-usage.sqlite');
  makeServer({ key: process.env.ILMU_API_KEY, db, dailyLimit: limit }).listen(
    Number(process.env.PORT || 8787),
    process.env.HOST || '127.0.0.1',
  );
}
