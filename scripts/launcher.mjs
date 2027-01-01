import { spawn, execFileSync } from 'node:child_process';
import {
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  openSync,
  closeSync,
  unlinkSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';

const root = resolve(import.meta.dirname, '..');
process.chdir(root);
process.umask(0o077);
process.env.CHECKPOINT_DISABLE = '1';
mkdirSync('logs', { recursive: true });
const entry = resolve('backend/dist/server.js'),
  pidFile = 'logs/local-server.json',
  lock = 'logs/launch.lock';
const base = 'http://localhost:3000';
function owns({ pid, token }) {
  if (!Number.isSafeInteger(pid) || pid < 2 || !token) return false;
  try {
    const command = execFileSync('/bin/ps', ['-ww', '-p', String(pid), '-o', 'command='], {
      encoding: 'utf8',
    }).trim();
    return command.endsWith(' ' + entry + ' --local ' + token);
  } catch {
    return false;
  }
}
async function stop() {
  if (!existsSync(pidFile)) return console.info('No launcher-managed instance.');
  const proc = JSON.parse(readFileSync(pidFile, 'utf8'));
  if (!owns(proc)) return console.info('No matching process. Left all services untouched.');
  process.kill(proc.pid, 'SIGTERM');
  for (let i = 0; i < 100 && owns(proc); i++) await pause(100);
  if (owns(proc)) throw new Error('Still closing. Wait for local operations to finish.');
  unlinkSync(pidFile);
  console.info('TrackMyExpense stopped.');
}
function npm(...args) {
  execFileSync('npm', args, { stdio: 'inherit' });
}
function newer(path, time) {
  if (!existsSync(path)) return false;
  const file = statSync(path);
  if (!file.isDirectory()) return file.mtimeMs > time;
  return readdirSync(path).some((n) => n !== 'generated' && newer(resolve(path, n), time));
}
async function ready() {
  try {
    const result = await fetch(base + '/api/health/database', {
      signal: AbortSignal.timeout(1500),
      redirect: 'error',
    });
    return (
      result.ok &&
      result.headers.get('x-trackmyexpense-app') === 'local' &&
      (await result.json()).status === 'ok'
    );
  } catch {
    return false;
  }
}
function openWorkspace() {
  console.info('TrackMyExpense is ready at ' + base);
  if (process.env.TME_NO_OPEN !== '1') execFileSync('/usr/bin/open', ['-a', 'Google Chrome', base]);
}
async function start() {
  if (await ready()) return openWorkspace();
  for (const port of [3000, 3001]) {
    await new Promise((done, reject) => {
      const server = createServer();
      server.once('error', () =>
        reject(new Error('Port ' + port + ' is in use. Close the conflicting service and retry.')),
      );
      server.listen(port, '127.0.0.1', () => server.close(done));
    });
  }
  if (!/^24\./.test(process.versions.node))
    throw new Error('Please use Node.js 24.11 or newer in the 24.x line.');
  const stamp = 'logs/build.stamp',
    time = existsSync(stamp) ? statSync(stamp).mtimeMs : 0;
  const missing = [
    'node_modules/.bin/prisma',
    'node_modules/.bin/vite',
    'node_modules/better-sqlite3',
    'node_modules/puppeteer-core',
    'node_modules/selenium-webdriver',
    'node_modules/csv-parse',
    'node_modules/htmlparser2',
  ].some((f) => !existsSync(f));
  if (missing) npm('ci', '--no-audit', '--no-fund');
  const dirty =
    missing ||
    ![
      entry,
      'frontend/dist/index.html',
      'backend/dist/receipt-reader',
      'shared/dist/index.js',
      'extension/dist/manifest.json',
      'extension/dist/zepto.js',
      'backend/src/generated/prisma/client.ts',
    ].every((f) => existsSync(f)) ||
    [
      'package-lock.json',
      'frontend/index.html',
      'frontend/public',
      'backend/prisma/schema.prisma',
      'backend/native',
      'backend/scripts',
      'extension/public',
      ...['backend', 'frontend', 'shared', 'extension'].flatMap((p) => [
        p + '/src',
        p + '/package.json',
      ]),
    ].some((p) => newer(p, time));
  if (dirty) npm('run', 'db:generate');
  npm('run', 'db:migrate');
  npm('run', 'db:seed');
  if (dirty) {
    npm('run', 'build');
    writeFileSync(stamp, 'ready');
  }
  const log = openSync('logs/service.log', 'a'),
    token = randomUUID();
  const child = spawn(process.execPath, [entry, '--local', token], {
    detached: true,
    stdio: ['ignore', log, log],
    env: { ...process.env, BACKEND_PORT: '3001', FRONTEND_PORT: '3000' },
  });
  closeSync(log);
  child.unref();
  writeFileSync(pidFile, JSON.stringify({ pid: child.pid, token }));
  for (let i = 0; i < 80 && child.exitCode === null; i++) {
    await pause(200);
    if (await ready()) return openWorkspace();
  }
  throw new Error('Could not start. Check logs/service.log and ports 3000 and 3001.');
}
try {
  if (existsSync(lock)) {
    const previous = Number(readFileSync(lock, 'utf8'));
    try {
      process.kill(previous, 0);
      console.info('A launcher is already running.');
      process.exit(0);
    } catch {
      unlinkSync(lock);
    }
  }
  writeFileSync(lock, String(process.pid), { flag: 'wx' });
  try {
    if (process.argv[2] === 'stop') await stop();
    else await start();
  } finally {
    unlinkSync(lock);
  }
} catch (error) {
  console.error('TrackMyExpense — ' + error.message);
  process.exitCode = 1;
}
