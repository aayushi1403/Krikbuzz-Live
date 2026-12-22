import { pool, migrate } from './db.js';
import { createMatch } from './matches.js';

async function main() {
  const command = process.argv[2];
  if (command === 'migrate') {
    await migrate();
    console.log('Database schema ready');
  } else if (command === 'promote') {
    const email = process.argv[3]?.toLowerCase();
    if (!email) throw new Error('Provide the registered email to promote');
    const result = await pool.query("UPDATE users SET role='admin' WHERE email=$1 RETURNING id", [email]);
    if (!result.rowCount) throw new Error('User not found');
    console.log('User promoted. Sign in again to refresh the token.');
  } else if (command === 'seed') {
    const team = (name: string) => ({ name, players: Array.from({ length: 11 }, (_, i) => name + ' Player ' + (i + 1)) });
    const match = await createMatch('Harbour vs Valley · Simulated T20', [team('Harbour'), team('Valley')]);
    console.log('Created simulated match ' + match.id);
  } else throw new Error('Use migrate, promote <email>, or seed');
}
try { await main(); }
finally { await pool.end(); }
