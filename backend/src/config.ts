import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const backendDir = resolve(import.meta.dirname, '..');
const envFile = resolve(backendDir, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const port = z.coerce.number().int().min(1).max(65535);
const environment = z
  .object({
    BACKEND_PORT: port.default(3001),
    FRONTEND_PORT: port.default(3000),
    OLLAMA_PORT: port.default(11434),
    DATABASE_URL: z
      .string()
      .regex(/^file:\.\/prisma\/[\w-]+\.db$/)
      .default('file:./prisma/trackmyexpense.db'),
  })
  .safeParse(process.env);

if (!environment.success) {
  const keys = environment.error.issues.map((issue) => issue.path[0]);
  throw new Error(
    `Invalid backend configuration for ${keys.join(', ')}. See backend/.env.example.`,
  );
}

const env = environment.data;
const databasePath = resolve(backendDir, env.DATABASE_URL.slice('file:'.length));
export const config = {
  port: env.BACKEND_PORT,
  frontendPort: env.FRONTEND_PORT,
  frontendOrigin: `http://localhost:${env.FRONTEND_PORT}`,
  ollamaTagsUrl: `http://127.0.0.1:${env.OLLAMA_PORT}/api/tags`,
  // Resolve once, so both the Prisma CLI and the driver open the same local file.
  databasePath,
  databaseUrl: `file://${databasePath}`,
};
