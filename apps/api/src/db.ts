import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { config } from './config.js';

export const pool = new pg.Pool({ connectionString: config.DATABASE_URL });
export async function migrate() {
  const sql = await readFile(new URL('../sql/001.sql', import.meta.url), 'utf8');
  await pool.query(sql);
}
