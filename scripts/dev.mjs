import { spawn } from 'node:child_process';
import process from 'node:process';

const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run this script through npm');
const children = ['@krikbuzz/api', '@krikbuzz/web'].map(workspace =>
  spawn(process.execPath, [npm, 'run', 'dev', '--workspace', workspace], { stdio: 'inherit' }));
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill();
  process.exitCode = code;
}
for (const child of children) {
  child.on('exit', code => stop(code ?? 1));
  child.on('error', () => stop(1));
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
