import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { localOnly, requireToken, errorHandler } from './middleware/security.js';
import { createApiRouter } from './routes/api.js';
import { AppError } from './lib/errors.js';

export function createApp(deps) {
  const { config } = deps;
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'blob:', 'data:'], connectSrc: ["'self'", 'ws:'], styleSrc: ["'self'", "'unsafe-inline'"] } } }));
  app.use(localOnly(config));
  app.use(express.json({ limit: '256kb' }));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 1200, standardHeaders: true, legacyHeaders: false }), requireToken(config), createApiRouter(deps));
  app.use('/api', (_req, _res, next) => next(AppError.notFound('Route')));
  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist, { index: false }));
    app.get('*', (_req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
  }
  app.use(errorHandler);
  return app;
}
