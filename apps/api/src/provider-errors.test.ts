import assert from 'node:assert/strict';
import test from 'node:test';

test('Ask the Match uses OpenRouter and handles provider failures safely', async t => {
  process.env.DATABASE_URL = 'postgresql://localhost:1/not_a_real_database';
  process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
  process.env.OPENROUTER_API_KEY = 'test-private-key';
  process.env.OPENROUTER_MODEL = 'test/router-model';
  process.env.OPENAI_FALLBACK_ENABLED = 'false';
  process.env.OPENAI_API_KEY = 'test-openai-key';
  process.env.OPENAI_MODEL = 'test-openai-model';
  const { pool } = await import('./db.js');
  const { askMatch } = await import('./engagement.js');
  const { HttpError } = await import('./matches.js');
  const { config } = await import('./config.js');
  const match = { id: 'test', title: 'Test', teams: [], state: {}, status: 'running', sequence: '0' };
  const deliveries = [{ innings: 1, over_number: 2, event: { runs: 4 } }];
  const inserts: unknown[][] = [];
  t.mock.method(pool, 'query', (async (sql: string, values: unknown[]) => {
    if (sql.startsWith('INSERT INTO questions')) inserts.push(values);
    return { rows: sql.startsWith('SELECT * FROM matches') ? [match]
      : sql.startsWith('SELECT innings') ? deliveries : [] };
  }) as typeof pool.query);
  const logs: unknown[][] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => { logs.push(args); });
  const requests: { url: string; init: RequestInit | undefined }[] = [];
  let reply: () => Promise<Response> = async () => Response.json({ choices: [{ message: { content: 'Four runs.' } }] });
  t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => {
    requests.push({ url, init });
    return reply();
  });
  const question = 'private question';
  assert.deepEqual(await askMatch('test', 'user', question), { question, answer: 'Four runs.' });
  assert.equal(requests[0]?.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.deepEqual(requests[0]?.init?.headers, {
    Authorization: 'Bearer test-private-key', 'Content-Type': 'application/json',
  });
  assert.ok(requests[0]?.init?.signal instanceof AbortSignal);
  const body = JSON.parse(String(requests[0]?.init?.body));
  assert.equal(body.model, 'test/router-model');
  assert.equal(body.messages[0].role, 'system');
  assert.deepEqual(JSON.parse(body.messages[1].content), {
    match: { ...match, sequence: 0 }, recentDeliveries: deliveries, question,
  });
  assert.deepEqual(inserts[0]?.slice(1), ['test', 'user', question, 'Four runs.']);

  const rejected = (message: string) => assert.rejects(askMatch('test', 'user', question),
    (error: unknown) => error instanceof HttpError && error.status === 502 && error.message === message);
  for (const status of [401, 403, 429, 500]) {
    logs.length = 0;
    requests.length = 0;
    reply = async () => Response.json({ error: { message: 'test-private-key private question' } }, { status });
    await rejected('AI provider unavailable');
    assert.equal(requests.length, 1);
    assert.deepEqual(logs, [['OpenRouter HTTP failure', { status }]]);
  }
  logs.length = 0;
  reply = async () => { throw new Error('test-private-key private question'); };
  await rejected('AI provider unavailable');
  assert.deepEqual(logs, [['OpenRouter network failure']]);
  for (const response of [
    () => new Response('private question'),
    () => Response.json(null),
    () => Response.json({ choices: [] }),
    () => Response.json({ choices: [{ message: { content: 123 } }] }),
  ]) {
    reply = async () => response();
    await rejected('AI returned no answer');
  }
  assert.equal(inserts.length, 1);

  config.OPENAI_FALLBACK_ENABLED = 'true';
  requests.length = 0;
  reply = async () => requests.length === 1
    ? new Response('private question', { status: 503 })
    : Response.json({ choices: [{ message: { content: 'Fallback answer.' } }] });
  assert.equal((await askMatch('test', 'user', question)).answer, 'Fallback answer.');
  assert.deepEqual(requests.map(request => request.url), [
    'https://openrouter.ai/api/v1/chat/completions', 'https://api.openai.com/v1/chat/completions',
  ]);
  assert.equal(JSON.parse(String(requests[1]?.init?.body)).model, 'test-openai-model');
  config.OPENAI_MODEL = undefined;
  requests.length = 0;
  reply = async () => new Response('private question', { status: 503 });
  await rejected('AI provider unavailable');
  assert.equal(requests.length, 1);
});
