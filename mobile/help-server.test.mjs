import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { once } from 'node:events';
import { makeServer } from './help-server.mjs';

test('matches published topics, rejects unknown output, and caps calls', async () => {
  const db = new DatabaseSync(':memory:');
  let calls = 0;
  const request = async (url, options) => {
    assert.equal(url, 'https://api.ilmu.ai/v1/chat/completions');
    assert.equal(JSON.parse(options.body).model, 'ilmu-glm-5.3');
    const content = ++calls === 1 ? 'unknown' : 'unpublished text';
    return Response.json({ choices: [{ message: { content } }] });
  };
  const server = makeServer({ key: 'test', db, dailyLimit: 2, request });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const post = (question) =>
    fetch('http://127.0.0.1:' + server.address().port + '/help', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    });
  try {
    assert.equal((await post('')).status, 400);
    assert.deepEqual(await (await post('Feed disconnected')).json(), { topic: 'unknown' });
    assert.deepEqual(await (await post('Something else')).json(), { topic: null });
    assert.equal((await post('Over limit')).status, 429);
    assert.equal(calls, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }
});
