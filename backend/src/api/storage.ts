import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chmod, lstat, mkdir, readdir, realpath, rename, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { database as db } from '../database.js';
import { config } from '../config.js';
import { classifying, resumeJobs } from '../services/classify.js';
import { clearPreviews, syncing } from './imports.js';
import { LocalError } from './common.js';

const run = promisify(execFile);
const dir = resolve(
  dirname(config.databasePath),
  '../backups',
  basename(config.databasePath, '.db'),
);
const filename = /^(?:backup|safety)-[0-9T-]+-[a-f0-9-]{36}\.db$/;
const storagePath = async () => {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if ((await realpath(dir)) !== dir)
    throw new LocalError('Backup folder must be local and not a symbolic link.');
  return dir;
};
async function files() {
  const entries = await readdir(await storagePath(), { withFileTypes: true });
  return Promise.all(
    entries
      .filter((e) => e.isFile() && filename.test(e.name))
      .map(async (e) => {
        const file = await lstat(join(dir, e.name));
        return { name: e.name, date: file.mtime.toISOString(), size: file.size };
      }),
  ).then((rows) => rows.sort((a, b) => b.date.localeCompare(a.date)));
}
async function sqlite(file: string, command: string, write = false) {
  const { stdout } = await run(
    '/usr/bin/sqlite3',
    ['-batch', '-bail', '-init', '/dev/null', ...(write ? [] : ['-readonly']), file, command],
    { cwd: dir, timeout: 90000, maxBuffer: 2 * 1024 * 1024 },
  );
  return stdout.trim();
}
async function validate(name: string) {
  const path = join(await storagePath(), name);
  if (!filename.test(name) || !(await lstat(path)).isFile() || (await realpath(path)) !== path)
    throw new LocalError('Unknown backup.');
  const schema =
    'SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY type,name; SELECT migration_name,checksum FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name;';
  const [a, b, ok] = await Promise.all([
    sqlite(path, schema),
    sqlite(config.databasePath, schema),
    sqlite(path, 'PRAGMA trusted_schema=OFF; PRAGMA integrity_check; PRAGMA foreign_key_check;'),
  ]);
  if (a !== b || ok !== 'ok')
    throw new LocalError('Backup is damaged or incompatible with this schema.');
}
async function snapshot(kind: 'backup' | 'safety') {
  await storagePath();
  const name =
    kind +
    '-' +
    new Date().toISOString().slice(0, 19).replaceAll(':', '-') +
    '-' +
    randomUUID() +
    '.db';
  const temp = join(dir, name + '.partial');
  await sqlite(config.databasePath, '.backup ' + name + '.partial');
  await chmod(temp, 0o600);
  if ((await sqlite(temp, 'PRAGMA integrity_check; PRAGMA foreign_key_check;')) !== 'ok')
    throw new LocalError('Backup validation failed.');
  await rename(temp, join(dir, name));
  return name;
}
let restoring = false,
  active = 0;
export const storageGate: RequestHandler = (_req, res, next) => {
  if (restoring) return next(new LocalError('Restoring the workspace. Try again shortly.', 503));
  active++;
  res.once('close', () => {
    active--;
  });
  next();
};
export const storage = Router();
storage.get('/backups', async (_req, res) => {
  const [orders, products, file, backups] = await Promise.all([
    db.order.count(),
    db.product.count(),
    stat(config.databasePath),
    files(),
  ]);
  res.json({ orders, products, size: file.size, backups, canOpen: process.platform === 'darwin' });
});
storage.post('/backups', async (_req, res) => {
  res.json({ name: await snapshot('backup') });
});
storage.post('/backups/open', async (_req, res) => {
  if (process.platform !== 'darwin')
    throw new LocalError('Open the backups directory manually on this platform.');
  await run('/usr/bin/open', [await storagePath()]);
  res.json({ opened: true });
});
storage.post('/backups/restore', async (req, res) => {
  const { name } = z
    .strictObject({ name: z.string().regex(filename), confirmation: z.literal('RESTORE') })
    .parse(req.body);
  if (syncing() || classifying() || active > 1)
    throw new LocalError('Close other operations and retry once the workspace is idle.', 409);
  restoring = true;
  let safety: string | undefined;
  try {
    await validate(name);
    await db.$disconnect();
    safety = await snapshot('safety');
    await validate(safety);
    // The SQLite backup API commits the destination as one transaction.
    await sqlite(config.databasePath, '.restore ' + name, true);
    try {
      await db.appMetadata.count();
      await db.syncRun.updateMany({
        where: { status: 'RUNNING' },
        data: {
          status: 'FAILED',
          completedAt: new Date(),
          errorSummary: 'Snapshot was taken during an import. Review orders before retrying.',
        },
      });
      if (
        (await sqlite(config.databasePath, 'PRAGMA integrity_check; PRAGMA foreign_key_check;')) !==
        'ok'
      )
        throw new Error();
    } catch {
      await db.$disconnect();
      await sqlite(config.databasePath, '.restore ' + safety, true);
      throw new LocalError('Restore failed validation. The safety copy was restored.');
    }
    clearPreviews();
    res.json({ restored: true, safety });
  } catch (error) {
    if (error instanceof LocalError) throw error;
    throw new LocalError(
      safety
        ? 'Unable to finish restoration. A safety snapshot is available.'
        : 'Unable to validate the backup. No changes were made.',
    );
  } finally {
    restoring = false;
    void resumeJobs().catch(() => undefined);
  }
});
