import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { z, ZodError } from 'zod';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.js';
import { pool } from './db.js';
import { authenticate, admin, hashPassword, verifyPassword, issueToken, type Identity } from './auth.js';
import { changeStatus, createMatch, getMatch, listMatches, predict, tick, HttpError } from './matches.js';
import { askMatch, chatHistory, leaderboard, sendChat } from './engagement.js';

export const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin: config.WEB_ORIGIN }));
app.use(express.json({ limit: '32kb' }));
app.use('/api', rateLimit({ windowMs: 60000, limit: 300 }));
const authLimit = rateLimit({ windowMs: 60000, limit: 15 });
const askLimit = rateLimit({ windowMs: 60000, limit: 10 });
const credentials = z.object({ email: z.string().email().max(254).transform(v => v.toLowerCase()),
  password: z.string().min(8).max(128) });
const uuid = z.string().uuid();
const identity = (res: Response) => res.locals.user as Identity;

app.param('id', (_req, _res, next, id: string) => {
  if (!uuid.safeParse(id).success) { next(new HttpError(400, 'Invalid match ID')); return; }
  next();
});
app.get('/api/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});
app.post('/api/auth/signup', authLimit, async (req, res) => {
  const input = credentials.extend({ displayName: z.string().trim().min(2).max(40) }).parse(req.body);
  const passwordHash = await hashPassword(input.password);
  const id = randomUUID();
  const result = await pool.query(
    'INSERT INTO users(id,email,display_name,password_hash) VALUES($1,$2,$3,$4) ON CONFLICT(email) DO NOTHING RETURNING id,display_name,role',
    [id, input.email, input.displayName, passwordHash]);
  const user = result.rows[0];
  if (!user) throw new HttpError(409, 'Email already registered');
  res.status(201).json({ token: issueToken(user), user });
});
app.post('/api/auth/login', authLimit, async (req, res) => {
  const input = credentials.parse(req.body);
  const result = await pool.query('SELECT * FROM users WHERE email=$1', [input.email]);
  const user = result.rows[0];
  if (!user || !await verifyPassword(input.password, user.password_hash)) throw new HttpError(401, 'Invalid email or password');
  res.json({ token: issueToken(user), user: { id: user.id, display_name: user.display_name, role: user.role } });
});
app.get('/api/auth/me', authenticate, async (_req, res) => {
  const result = await pool.query('SELECT id,display_name,role FROM users WHERE id=$1', [identity(res).id]);
  if (!result.rows[0]) throw new HttpError(401, 'User not found');
  res.json(result.rows[0]);
});
app.get('/api/matches', async (_req, res) => { res.json(await listMatches()); });
app.get('/api/matches/:id', async (req, res) => { res.json(await getMatch(String(req.params.id))); });
app.get('/api/matches/:id/deliveries', async (req, res) => {
  await getMatch(String(req.params.id));
  const result = await pool.query(
    'SELECT sequence,innings,over_number,event FROM deliveries WHERE match_id=$1 ORDER BY sequence DESC LIMIT 120', [req.params.id]);
  res.json(result.rows);
});
const ballsQuery = z.object({ since: z.string().regex(/^\d+$/).transform(Number)
  .refine(Number.isSafeInteger).optional().default(0) });
app.get('/api/matches/:id/balls', async (req, res) => {
  const { since } = ballsQuery.parse(req.query);
  await getMatch(String(req.params.id));
  const result = await pool.query<{ seq: string; innings: number; over_number: number; event: unknown }>(
    'SELECT sequence AS seq,innings,over_number,event FROM deliveries WHERE match_id=$1 AND sequence>$2 ORDER BY sequence ASC',
    [req.params.id, since]);
  res.json({ balls: result.rows.map(row => ({ ...row, seq: Number(row.seq) })) });
});
app.get('/api/matches/:id/scorecard', async (req, res) => {
  const match = await getMatch(String(req.params.id));
  const result = await pool.query<{ innings: number; event: { striker: number; bowler: number; runs: number; extra: boolean; wicket: boolean } }>(
    'SELECT innings,event FROM deliveries WHERE match_id=$1 ORDER BY sequence', [req.params.id]);
  const innings = [1, 2].map(number => {
    const batting = match.teams[number - 1]!.players.map(name => ({ name, runs: 0, balls: 0, out: false }));
    const bowling = match.teams[2 - number]!.players.map(name => ({ name, runs: 0, balls: 0, wickets: 0 }));
    for (const row of result.rows.filter(r => r.innings === number)) {
      const event = row.event;
      const batter = batting[event.striker];
      const bowler = bowling[event.bowler];
      if (batter && !event.extra) { batter.runs += event.runs; batter.balls++; batter.out ||= event.wicket; }
      if (bowler) { bowler.runs += event.runs; if (!event.extra) bowler.balls++; if (event.wicket) bowler.wickets++; }
    }
    return { number, batting, bowling: bowling.filter(p => p.balls || p.runs) };
  });
  res.json(innings);
});
app.get('/api/matches/:id/predictions', authenticate, async (req, res) => {
  await getMatch(String(req.params.id));
  const result = await pool.query('SELECT * FROM predictions WHERE match_id=$1 AND user_id=$2 ORDER BY innings,over_number', [req.params.id, identity(res).id]);
  res.json(result.rows);
});
app.post('/api/matches/:id/predictions', authenticate, async (req, res) => {
  const input = z.object({ bucket: z.enum(['low', 'medium', 'high']), innings: z.number().int().min(1).max(2),
    over: z.number().int().min(1).max(20) }).parse(req.body);
  res.status(201).json(await predict(String(req.params.id), identity(res).id, input.bucket, input.innings, input.over));
});
app.get('/api/matches/:id/leaderboard', async (req, res) => { res.json(await leaderboard(String(req.params.id))); });
app.get('/api/matches/:id/chat', async (req, res) => { res.json(await chatHistory(String(req.params.id))); });
app.post('/api/matches/:id/chat', authenticate, async (req, res) => {
  const { message } = z.object({ message: z.string().trim().min(1).max(280) }).parse(req.body);
  const result = await sendChat(String(req.params.id), identity(res).id, message);
  publish(String(req.params.id), { type: 'chat' });
  res.status(201).json(result);
});
app.get('/api/matches/:id/questions', authenticate, async (req, res) => {
  const result = await pool.query(
    'SELECT question,answer FROM questions WHERE match_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 30', [req.params.id, identity(res).id]);
  res.json(result.rows.reverse());
});
app.post('/api/matches/:id/questions', authenticate, askLimit, async (req, res) => {
  const { question } = z.object({ question: z.string().trim().min(3).max(500) }).parse(req.body);
  res.json(await askMatch(String(req.params.id), identity(res).id, question));
});
app.post('/api/matches/:id/ask', authenticate, askLimit, async (req, res) => {
  const { question } = z.object({ question: z.string().trim().min(3).max(500) }).parse(req.body);
  const { answer } = await askMatch(String(req.params.id), identity(res).id, question);
  res.json({ answer });
});
app.post('/api/matches/:id/commentary', authenticate, askLimit, async (req, res) => {
  const brief = await askMatch(String(req.params.id), identity(res).id,
    'Provide a short factual broadcast commentary on the latest play and match situation.');
  res.json({ commentary: brief.answer });
});
const teamSchema = z.object({ name: z.string().trim().min(2).max(60),
  players: z.array(z.string().trim().min(2).max(60)).length(11) });
app.post('/api/admin/matches', authenticate, admin, async (req, res) => {
  const input = z.object({ title: z.string().trim().min(3).max(100), teams: z.array(teamSchema).length(2) }).parse(req.body);
  res.status(201).json(await createMatch(input.title, input.teams));
});
async function simulateMatch(id: string) {
  const match = await tick(id);
  if (!match) throw new HttpError(409, 'Match must be running');
  publish(match.id, { type: 'match', match });
  return match;
}
app.post('/api/matches/:id/simulate', authenticate, admin, async (req, res) => {
  res.json(await simulateMatch(String(req.params.id)));
});
app.post('/api/admin/matches/:id/:action', authenticate, admin, async (req, res) => {
  const action = z.enum(['start', 'pause', 'step']).parse(req.params.action);
  if (action === 'step') {
    res.json(await simulateMatch(String(req.params.id)));
  } else {
    const match = await changeStatus(String(req.params.id), action);
    publish(match.id, { type: 'match', match });
    res.json(match);
  }
});
app.use((_req, res) => { res.status(404).json({ error: 'Not found' }); });
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  void _next;
  if (error instanceof ZodError) { res.status(400).json({ error: 'Invalid request', details: error.issues }); return; }
  if (error instanceof HttpError) { res.status(error.status).json({ error: error.message }); return; }
  console.error(error);
  res.status(500).json({ error: 'Internal server error' });
});

const server = createServer(app);
const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
const subscriptions = new Map<WebSocket, string>();
function publish(id: string, payload: unknown) {
  const message = JSON.stringify(payload);
  for (const [socket, matchId] of subscriptions) {
    if (matchId === id && socket.readyState === WebSocket.OPEN) socket.send(message);
  }
}
server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const id = url.searchParams.get('matchId');
  if (url.pathname !== '/ws' || !uuid.safeParse(id).success ||
    (request.headers.origin && request.headers.origin !== config.WEB_ORIGIN)) {
    socket.destroy(); return;
  }
  sockets.handleUpgrade(request, socket, head, ws => {
    subscriptions.set(ws, id!);
    ws.on('close', () => subscriptions.delete(ws));
    ws.on('error', () => subscriptions.delete(ws));
  });
});
function start() {
  let ticking = false;
  const timer = setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      const running = await pool.query("SELECT id FROM matches WHERE status='running'");
      for (const row of running.rows) {
        const match = await tick(row.id);
        if (match) publish(match.id, { type: 'match', match });
      }
    } catch (error) { console.error('Simulation tick failed', error); }
    finally { ticking = false; }
  }, config.SIMULATION_INTERVAL_MS);
  server.listen(config.API_PORT, () => console.log('API listening on port ' + config.API_PORT));
  async function shutdown() {
    clearInterval(timer);
    for (const socket of subscriptions.keys()) socket.close();
    sockets.close();
    server.close(async () => { await pool.end(); });
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) start();
