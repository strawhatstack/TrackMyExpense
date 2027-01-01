import { once } from 'node:events';
import type { Server } from 'node:http';
import { app } from './app.js';
import { config } from './config.js';
import { database } from './database.js';
import { resumeJobs } from './services/classify.js';
import { cancelBrowserScan } from './api/imports.js';

const servers: Server[] = [];
async function shutdown() {
  cancelBrowserScan();
  await Promise.all(
    servers.map((server) => new Promise<void>((done) => server.close(() => done()))),
  );
  await database.$disconnect();
  process.exit();
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
for (const port of process.argv.includes('--local')
  ? [config.port, config.frontendPort]
  : [config.port]) {
  try {
    const server = app.listen(port, '127.0.0.1');
    servers.push(server);
    await once(server, 'listening');
    console.info('TrackMyExpense running at http://localhost:' + port);
  } catch {
    console.error('Could not start TrackMyExpense. Check port ' + port + '.');
    process.exitCode = 1;
    await shutdown();
  }
}
try {
  await database.syncRun.updateMany({
    where: { status: 'RUNNING' },
    data: {
      status: 'FAILED',
      completedAt: new Date(),
      errorSummary: 'Interrupted. Re-import the files to resume.',
    },
  });
  await resumeJobs();
} catch {
  console.error('Database unavailable. Check migrations and restart.');
}
