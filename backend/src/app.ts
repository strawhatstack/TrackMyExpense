import { resolve } from 'node:path';
import { stringifyIntegers, type ApiErrorResponse } from '@trackmyexpense/shared';
import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { config } from './config.js';
import { health } from './health.js';
import { LocalError } from './api/common.js';
import { imports } from './api/imports.js';
import { storage, storageGate } from './api/storage.js';
import { ledger } from './api/ledger.js';
import { reports } from './api/reports.js';

export const app = express();
app.disable('x-powered-by');
app.disable('etag');
app.set('json replacer', stringifyIntegers);
const hosts = ['localhost', '127.0.0.1'];
const origins = hosts.map((h) => 'http://' + h + ':' + config.frontendPort);
const allowedHosts = hosts.flatMap((h) =>
  [config.port, config.frontendPort].map((p) => h + ':' + p),
);
// The Mac shortcut maps this exact host to the built frontend inside its own Chrome profile.
const shortcutHost = 'trackmyexpense.localhost';
app.use((req, res, next) => {
  res.set({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'X-TrackMyExpense-App': 'local',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; frame-src 'self' about:; object-src 'none'; base-uri 'none'; form-action 'self'",
  });
  const host = req.get('Host') ?? '',
    origin = req.get('Origin'),
    write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  const shortcut =
    process.argv.includes('--local') &&
    req.socket.localPort === config.frontendPort &&
    host === shortcutHost;
  const validHost = shortcut || allowedHosts.includes(host);
  const validOrigin = shortcut
    ? origin === 'http://' + shortcutHost
    : origins.includes(origin ?? '');
  if (
    !validHost ||
    (origin !== undefined && !validOrigin) ||
    (write && (!origin || req.get('X-TrackMyExpense') !== '1' || !req.is('application/json')))
  )
    return next(new LocalError('Local requests only.', 403));
  next();
});
app.use(
  cors({
    origin: origins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-TrackMyExpense'],
  }),
);
app.use('/api', storageGate);
app.use(health);
app.use('/api/imports/preview', express.json({ limit: '30mb', inflate: false }));
app.use(
  '/api',
  express.json({ limit: '128kb', inflate: false }),
  ledger,
  imports,
  storage,
  reports,
);
if (process.argv.includes('--local')) {
  const root = resolve(import.meta.dirname, '../../frontend/dist');
  app.use(express.static(root, { index: false, etag: false, cacheControl: false }));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && req.accepts('html'))
      res.sendFile(resolve(root, 'index.html'));
    else next();
  });
}
app.use((_req, _res, next) => next(new LocalError('Route not found.', 404)));
const handleError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  let status = 500,
    message = 'Unable to process the request. Check local services and retry.';
  if (error instanceof LocalError) {
    status = error.status;
    message = error.message;
  } else if (error instanceof ZodError) {
    status = 400;
    message = 'Check the value for ' + (error.issues[0]?.path.join('.') || 'this selection') + '.';
  } else if (error.code === 'P2025') {
    status = 404;
    message = 'Record not found.';
  } else if (error.code === 'P2002') {
    status = 409;
    message = 'That record already exists.';
  } else if ([400, 413, 415].includes(error.status)) {
    status = error.status;
    message =
      status === 413 ? 'Files are too large. Try a smaller batch.' : 'Invalid request body.';
  }
  const codes: Record<number, string> = {
    400: 'INVALID_REQUEST',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    409: 'CONFLICT',
    413: 'TOO_LARGE',
    415: 'UNSUPPORTED',
    503: 'BUSY',
  };
  res.status(status).json({
    error: { code: codes[status] ?? 'INTERNAL_ERROR', message },
  } satisfies ApiErrorResponse);
};
app.use(handleError);
