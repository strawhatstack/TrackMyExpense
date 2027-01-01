import { open } from 'node:fs/promises';
import { config } from '../src/config.js';

// Prisma's SQLite engine needs a file on first run. Append mode never truncates it.
const database = await open(config.databasePath, 'a', 0o600);
await database.close();
