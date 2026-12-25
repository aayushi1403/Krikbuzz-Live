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
  const { config } = await import('./config.js');
  const match = { id: 'test', title: 'Test', teams: [],
    state: { innings: 1, runs: 42, wickets: 2, balls: 17 }, status: 'running', sequence: '0' };
  const deliveries = [{ innings: 1, over_number: 3, event: { runs: 4, wicket: false, extra: false } }];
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

  const scoreQuestion = 'What is the current score?';
  const scoreAnswer = 'Innings 1: 42/2 after 2.5 overs.';
  for (const status of [401, 403, 429, 500]) {
    logs.length = 0;
    requests.length = 0;
    reply = async () => Response.json({ error: { message: 'test-private-key private question' } }, { status });
    assert.deepEqual(await askMatch('test', 'user', scoreQuestion), { question: scoreQuestion, answer: scoreAnswer });
    assert.equal(requests.length, 1);
    assert.deepEqual(logs, [['OpenRouter HTTP failure', { status }]]);
    assert.deepEqual(inserts.at(-1)?.slice(1), ['test', 'user', scoreQuestion, scoreAnswer]);
  }
  logs.length = 0;
  reply = async () => { throw new Error('test-private-key private question'); };
  assert.equal((await askMatch('test', 'user', 'What happened on the last ball?')).answer,
    'Recent deliveries (latest first) innings 1, over 3: 4 runs.');
  assert.deepEqual(logs, [['OpenRouter network failure']]);
  for (const response of [
    () => new Response('private question'),
    () => Response.json(null),
    () => Response.json({ choices: [] }),
    () => Response.json({ choices: [{ message: { content: 123 } }] }),
  ]) {
    reply = async () => response();
    assert.equal((await askMatch('test', 'user', 'How many wickets have fallen?')).answer, scoreAnswer);
  }
  // Even explicitly configured OpenAI credentials must never be used by this path.
  config.OPENAI_FALLBACK_ENABLED = 'true';
  requests.length = 0;
  reply = async () => new Response('private question', { status: 503 });
  assert.equal((await askMatch('test', 'user', 'Show recent deliveries')).answer,
    'Recent deliveries (latest first) innings 1, over 3: 4 runs.');
  assert.deepEqual(requests.map(request => request.url), ['https://openrouter.ai/api/v1/chat/completions']);
  assert.equal((await askMatch('test', 'user', 'Who will win tomorrow?')).answer,
    'I cannot answer that from the stored match data.');
  deliveries.length = 0;
  assert.equal((await askMatch('test', 'user', 'What happened on the last ball?')).answer,
    'I cannot answer that from the stored match data.');
  config.OPENROUTER_API_KEY = undefined;
  requests.length = 0;
  assert.equal((await askMatch('test', 'user', 'How many overs have been bowled?')).answer, scoreAnswer);
  assert.equal(requests.length, 0);
  assert.equal(inserts.at(-1)?.[4], scoreAnswer);
});
