import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { pool } from './db.js';
import { applyEvent, bucketFor, initialState, sampleEvent, type State, type Team } from './simulation.js';

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
type MatchRow = { id: string; title: string; teams: Team[]; state: State; status: string; sequence: string };
export function snapshot(row: MatchRow) {
  return { id: row.id, title: row.title, teams: row.teams, state: row.state,
    status: row.status, sequence: Number(row.sequence) };
}
export async function getMatch(id: string) {
  const result = await pool.query<MatchRow>('SELECT * FROM matches WHERE id=$1', [id]);
  if (!result.rows[0]) throw new HttpError(404, 'Match not found');
  return snapshot(result.rows[0]);
}
export async function listMatches() {
  const result = await pool.query<MatchRow>('SELECT * FROM matches ORDER BY created_at DESC');
  return result.rows.map(snapshot);
}
export async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
async function lockedMatch(client: PoolClient, id: string) {
  const result = await client.query<MatchRow>('SELECT * FROM matches WHERE id=$1 FOR UPDATE', [id]);
  if (!result.rows[0]) throw new HttpError(404, 'Match not found');
  return result.rows[0];
}
export async function createMatch(title: string, teams: Team[]) {
  const result = await pool.query<MatchRow>(
    "INSERT INTO matches(id,title,teams,state,status) VALUES($1,$2,$3,$4,'scheduled') RETURNING *",
    [randomUUID(), title, JSON.stringify(teams), JSON.stringify(initialState())]);
  return snapshot(result.rows[0]!);
}
export async function changeStatus(id: string, action: 'start' | 'pause') {
  return transaction(async client => {
    const row = await lockedMatch(client, id);
    const status = action === 'start' ? 'running' : 'paused';
    if ((action === 'start' && !['scheduled', 'paused'].includes(row.status)) ||
      (action === 'pause' && row.status !== 'running')) throw new HttpError(409, 'Invalid match state');
    const result = await client.query<MatchRow>(
      'UPDATE matches SET status=$2,sequence=sequence+1,updated_at=now() WHERE id=$1 RETURNING *', [id, status]);
    return snapshot(result.rows[0]!);
  });
}
export async function tick(id: string) {
  return transaction(async client => {
    const row = await lockedMatch(client, id);
    if (row.status !== 'running') return null;
    const event = sampleEvent();
    const result = applyEvent(row.state, event);
    const sequence = Number(row.sequence) + 1;
    await client.query('INSERT INTO deliveries(match_id,sequence,innings,over_number,event) VALUES($1,$2,$3,$4,$5)',
      [id, sequence, result.innings, result.over, JSON.stringify({ ...event, striker: row.state.striker, bowler: row.state.bowler })]);
    if (result.overEnded) {
      const bucket = bucketFor(result.overRuns);
      await client.query(
        "UPDATE predictions SET actual_runs=$4,points=CASE WHEN bucket=$5 THEN 10 ELSE 0 END,status='scored' WHERE match_id=$1 AND innings=$2 AND over_number=$3 AND status='pending'",
        [id, result.innings, result.over, result.overRuns, bucket]);
    }
    if (result.inningsEnded) {
      await client.query("UPDATE predictions SET status='void' WHERE match_id=$1 AND innings=$2 AND status='pending'", [id, result.innings]);
    }
    const updated = await client.query<MatchRow>(
      'UPDATE matches SET state=$2,status=$3,sequence=$4,updated_at=now() WHERE id=$1 RETURNING *',
      [id, JSON.stringify(result.state), result.state.result ? 'completed' : 'running', sequence]);
    return snapshot(updated.rows[0]!);
  });
}
export async function predict(id: string, userId: string, bucket: string, innings: number, requestedOver: number) {
  return transaction(async client => {
    const row = await lockedMatch(client, id);
    if (row.status !== 'running') throw new HttpError(409, 'Predictions open while the match is running');
    const over = Math.floor(row.state.balls / 6) + 2;
    if (over > 20) throw new HttpError(409, 'No upcoming over');
    if (innings !== row.state.innings || requestedOver !== over) throw new HttpError(409, 'Prediction window has changed');
    const result = await client.query(
      "INSERT INTO predictions(id,user_id,match_id,innings,over_number,bucket) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id,match_id,innings,over_number) DO NOTHING RETURNING *",
      [randomUUID(), userId, id, row.state.innings, over, bucket]);
    if (!result.rows[0]) throw new HttpError(409, 'Prediction already submitted for this over');
    return result.rows[0];
  });
}
