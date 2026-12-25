import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import type { PoolClient } from 'pg';

test('milestone API contracts with an isolated in-memory database stub', async t => {
  // Override local configuration before importing the application. No database is contacted.
  process.env.DATABASE_URL = 'postgresql://localhost:1/not_a_real_database';
  process.env.JWT_SECRET = 'test-only-secret-at-least-32-characters';
  process.env.OPENROUTER_API_KEY = 'test-only-key';
  const { app } = await import('./index.js');
  assert.equal(app.get('trust proxy'), 1);
  const { pool } = await import('./db.js');
  const { issueToken } = await import('./auth.js');
  const { initialState } = await import('./simulation.js');
  const id = '11111111-1111-4111-8111-111111111111';
  const missing = '22222222-2222-4222-8222-222222222222';
  const row = { id, title: 'Test', teams: [], state: initialState(), status: 'running', sequence: '2' };
  const balls = [
    { sequence: '1', innings: 1, over_number: 1, event: { runs: 1 } },
    { sequence: '2', innings: 1, over_number: 1, event: { runs: 4 } },
  ];
  let queries = 0;
  const query = async (sql: string, values: unknown[] = []) => {
    queries++;
    if (sql === 'SELECT 1') return { rows: [{ '?column?': 1 }] };
    if (sql.startsWith('SELECT * FROM matches')) return { rows: values[0] === id ? [row] : [] };
    if (sql.startsWith('SELECT sequence AS seq,innings,over_number,event FROM deliveries')) {
      assert.match(sql, /sequence>\$2 ORDER BY sequence ASC/);
      return { rows: balls.filter(ball => Number(ball.sequence) > Number(values[1]))
        .map(({ sequence, ...ball }) => ({ seq: sequence, ...ball })) };
    }
    if (sql.startsWith('SELECT innings,over_number,event FROM deliveries')) return { rows: balls };
    if (sql.startsWith('INSERT INTO questions')) return { rows: [] };
    if (sql.startsWith('INSERT INTO deliveries')) return { rows: [] };
    if (sql.startsWith('UPDATE matches SET state=')) {
      row.state = JSON.parse(String(values[1])) as typeof row.state;
      row.status = String(values[2]);
      row.sequence = String(values[3]);
      return { rows: [row] };
    }
    if (['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql)) return { rows: [] };
    throw new Error('Unexpected test query: ' + sql);
  };
  t.mock.method(pool, 'query', query as typeof pool.query);
  const client = { query, release: () => {} } as unknown as PoolClient;
  t.mock.method(pool, 'connect', (async () => client) as typeof pool.connect);
  let providerOk = true;
  t.mock.method(globalThis, 'fetch', async () => providerOk
    ? Response.json({ choices: [{ message: { content: 'Stored answer' } }] })
    : new Response(null, { status: 503 }));
  const server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = 'http://127.0.0.1:' + address.port + '/api';
  const fan = issueToken({ id, role: 'fan' });
  const admin = issueToken({ id, role: 'admin' });
  // Use HTTP directly so the provider fetch stub cannot intercept test requests.
  const { request } = await import('node:http');
  async function call(path: string, status: number, body?: unknown, token?: string) {
    return new Promise<unknown>((resolve, reject) => {
      const req = request(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
      }, res => {
        let data = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          try { assert.equal(res.statusCode, status, data); resolve(JSON.parse(data) as unknown); }
          catch (error) { reject(error); }
        });
      });
      req.on('error', reject);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  }
  assert.deepEqual(await call('/health', 200), { status: 'ok' });
  assert.equal(queries, 1);
  assert.deepEqual(await call('/matches/' + id + '/balls?since=1', 200), {
    balls: [{ seq: 2, innings: 1, over_number: 1, event: { runs: 4 } }],
  });
  assert.deepEqual(await call('/matches/' + id + '/balls?since=2', 200), { balls: [] });
  assert.deepEqual(await call('/matches/' + id + '/balls', 200), {
    balls: balls.map(({ sequence, ...ball }) => ({ seq: Number(sequence), ...ball })),
  });
  for (const cursor of ['-1', '1.5', 'abc', '', '1&since=2', '9007199254740992']) {
    await call('/matches/' + id + '/balls?since=' + cursor, 400);
  }
  await call('/matches/invalid/balls', 400);
  await call('/matches/' + missing + '/balls', 404);
  await call('/matches/' + id + '/ask', 401, { question: 'Who is batting?' });
  await call('/matches/' + id + '/ask', 400, { question: ' ' }, fan);
  assert.deepEqual(await call('/matches/' + id + '/ask', 200, { question: 'Who is batting?' }, fan),
    { answer: 'Stored answer' });
  assert.deepEqual(await call('/matches/' + id + '/questions', 200, { question: 'Who is batting?' }, fan),
    { question: 'Who is batting?', answer: 'Stored answer' });
  providerOk = false;
  await call('/matches/' + id + '/ask', 502, { question: 'Who is batting?' }, fan);
  await call('/matches/' + id + '/simulate', 401, {});
  await call('/matches/' + id + '/simulate', 403, {}, fan);
  await call('/matches/' + missing + '/simulate', 404, {}, admin);
  row.status = 'paused';
  await call('/matches/' + id + '/simulate', 409, {}, admin);
  row.status = 'running';
  const simulated = await call('/matches/' + id + '/simulate', 200, {}, admin) as { sequence: number };
  assert.equal(simulated.sequence, 3);
  const legacy = await call('/admin/matches/' + id + '/step', 200, {}, admin) as { sequence: number };
  assert.equal(legacy.sequence, 4);
});
