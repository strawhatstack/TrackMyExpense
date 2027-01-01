import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

function parsePort(value: string | undefined, fallback: number) {
  if (value === undefined) return fallback;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid port in the frontend environment.');
  }
  return port;
}

export default defineConfig(({ mode }) => {
  const root = import.meta.dirname;
  const env = loadEnv(mode, root, ['FRONTEND_PORT', 'BACKEND_PORT']);
  const apiPort = parsePort(env.BACKEND_PORT, 3001);
  const local = {
    host: '127.0.0.1',
    port: parsePort(env.FRONTEND_PORT, 3000),
    strictPort: true,
    cors: false,
    proxy: { '/api': { target: `http://127.0.0.1:${apiPort}`, changeOrigin: true } },
  };

  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': resolve(root, 'src') } },
    server: {
      ...local,
      // The rest of the monorepo includes private SQLite files and backend config.
      fs: { allow: [root, resolve(root, '../node_modules'), resolve(root, '../shared/dist')] },
    },
    preview: local,
  };
});
