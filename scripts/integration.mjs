import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import process from 'node:process';
import console from 'node:console';
import { setTimeout, clearTimeout } from 'node:timers';
import { promisify } from 'node:util';

const { fetch, WebSocket } = globalThis;
if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to an isolated test database');
const run = promisify(execFile);
const env = { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL,
  JWT_SECRET: randomBytes(32).toString('hex'), API_PORT: '4411', SIMULATION_INTERVAL_MS: '600000',
  OPENAI_API_KEY: '' };
const cli = (...args) => run(process.execPath, ['apps/api/dist/cli.js', ...args], { env });
await cli('migrate');
const server = spawn(process.execPath, ['apps/api/dist/index.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let logs = '';
server.stderr.on('data', data => { logs += data; });
server.stdout.on('data', data => { logs += data; });
const base = 'http://localhost:4411/api';
async function request(path, body, token, expected = 200) {
  const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const data = await response.json();
  assert.equal(response.status, expected, JSON.stringify(data));
  return data;
}
let socket;
try {
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try { await request('/health'); ready = true; break; }
    catch { await new Promise(resolve => setTimeout(resolve, 200)); }
  }
  assert.ok(ready, logs);
  const email = randomUUID() + '@example.test';
  const password = randomBytes(20).toString('hex');
  await request('/auth/signup', { email, password, displayName: 'Test Admin' }, null, 201);
  await cli('promote', email);
  const { token } = await request('/auth/login', { email, password });
  const fan = await request('/auth/signup', { email: randomUUID() + '@example.test', password, displayName: 'Test Fan' }, null, 201);
  const team = name => ({ name, players: Array.from({ length: 11 }, (_, i) => name + ' ' + i) });
  await request('/admin/matches', { title: 'Integration', teams: [team('A'), team('B')] }, fan.token, 403);
  const match = await request('/admin/matches', { title: 'Integration', teams: [team('Alpha'), team('Beta')] }, token, 201);
  socket = new WebSocket('ws://localhost:4411/ws?matchId=' + match.id);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  const update = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('WebSocket update timed out')), 5000);
    socket.onmessage = event => { clearTimeout(timeout); resolve(JSON.parse(event.data)); };
  });
  await request('/admin/matches/' + match.id + '/start', {}, token);
  assert.equal((await update).type, 'match');
  await request('/matches/' + match.id + '/predictions', { bucket: 'low', innings: 1, over: 2 }, fan.token, 201);
  await request('/matches/' + match.id + '/predictions', { bucket: 'high', innings: 1, over: 2 }, fan.token, 409);
  await request('/matches/' + match.id + '/chat', { message: 'Good coverage' }, fan.token, 201);
  await request('/matches/' + match.id + '/chat', { message: 'https://example.test' }, fan.token, 422);
  const stepped = await request('/admin/matches/' + match.id + '/step', {}, token);
  assert.ok(stepped.sequence > match.sequence);
  assert.equal((await request('/matches/' + match.id + '/deliveries')).length, 1);
  assert.equal((await request('/matches/' + match.id + '/scorecard')).length, 2);
  assert.equal((await request('/matches/' + match.id + '/leaderboard')).length, 1);
  let progress = stepped;
  for (let i = 0; i < 40 && progress.status === 'running' &&
    progress.state.innings === 1 && progress.state.balls < 12; i++) {
    progress = await request('/admin/matches/' + match.id + '/step', {}, token);
  }
  const predictions = await request('/matches/' + match.id + '/predictions', undefined, fan.token);
  assert.ok(['scored', 'void'].includes(predictions[0].status));
  if (predictions[0].status === 'scored') {
    const actual = predictions[0].actual_runs;
    assert.equal(predictions[0].points, actual <= 5 ? 10 : 0);
  }
  await request('/matches/' + match.id + '/questions', { question: 'What happened?' }, fan.token, 503);
  await request('/admin/matches/' + match.id + '/pause', {}, token);
  console.log('Database, authentication, simulation, WebSocket, predictions, chat, rankings and AI configuration checks passed.');
} finally {
  socket?.close();
  server.kill();
}
