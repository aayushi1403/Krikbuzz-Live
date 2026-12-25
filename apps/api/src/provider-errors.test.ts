import assert from 'node:assert/strict';
import test from 'node:test';

test('OpenAI failures log only safe diagnostics and return a generic error', async t => {
  process.env.DATABASE_URL = 'postgresql://localhost:1/not_a_real_database';
  process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
  process.env.OPENROUTER_API_KEY = 'test-private-key';
  const { pool } = await import('./db.js');
  const { askMatch } = await import('./engagement.js');
  const { HttpError } = await import('./matches.js');
  const match = { id: 'test', title: 'Test', teams: [], state: {}, status: 'running', sequence: '0' };
  t.mock.method(pool, 'query', (async (sql: string) => ({
    rows: sql.startsWith('SELECT * FROM matches') ? [match] : [],
  })) as typeof pool.query);
  const logs: unknown[][] = [];
  t.mock.method(console, 'error', (...args: unknown[]) => { logs.push(args); });
  let reply: () => Promise<Response> = async () => { throw new Error('test-private-key and private question'); };
  t.mock.method(globalThis, 'fetch', () => reply());
  const question = 'private question';
  const rejected = () => assert.rejects(askMatch('test', 'user', question),
    (error: unknown) => error instanceof HttpError && error.status === 502 &&
      error.message === 'AI provider unavailable');

  const cases = [
    { status: 401, code: 'invalid_api_key', type: 'invalid_request_error' },
    { status: 403, code: 'model_not_found', type: 'permission_error' },
    { status: 429, code: 'rate_limit_exceeded', type: 'rate_limit_error' },
    { status: 500, code: 'server_error', type: 'server_error' },
  ];
  for (const item of cases) {
    logs.length = 0;
    reply = async () => Response.json({
      error: { code: item.code, type: item.type, message: 'test-private-key private question' },
    }, { status: item.status, headers: { 'x-request-id': 'req_abc123' } });
    await rejected();
    assert.deepEqual(logs, [['OpenRouter HTTP failure', {
      status: item.status, requestId: 'req_abc123', code: item.code, type: item.type,
    }]]);
  }
  logs.length = 0;
  reply = async () => Response.json({
    error: { code: 'test-private-key', type: question, message: question },
  }, { status: 400, headers: { 'x-request-id': 'test-private-key' } });
  await rejected();
  assert.deepEqual(logs, [['OpenRouter HTTP failure', { status: 400, requestId: null, code: null, type: null }]]);

  logs.length = 0;
  reply = async () => new Response('private question', { status: 502 });
  await rejected();
  assert.deepEqual(logs, [['OpenRouter HTTP failure', { status: 502, requestId: null, code: null, type: null }]]);

  logs.length = 0;
  reply = async () => { throw new Error('test-private-key and private question'); };
  await rejected();
  assert.deepEqual(logs, [['OpenRouter network failure']]);
});
