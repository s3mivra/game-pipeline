import crypto from 'node:crypto';
import { AppError } from '../lib/errors.js';

const safeEqual = (a, b) => {
  const ab = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

/**
 * Local API hardening: loopback Host only (DNS-rebinding defence), same-origin or no Origin,
 * and a per-launch bearer token held by the Electron main process (CSRF defence).
 */
export function localOnly(config) {
  const allowedHosts = new Set([`127.0.0.1:${config.port}`, `localhost:${config.port}`]);
  return (req, _res, next) => {
    if (!allowedHosts.has(req.headers.host)) return next(AppError.forbidden('Invalid host'));
    const origin = req.headers.origin;
    if (origin && !allowedHosts.has(origin.replace(/^https?:\/\//, '')) && origin !== 'http://localhost:5173' && origin !== 'http://127.0.0.1:5173') return next(AppError.forbidden('Invalid origin'));
    return next();
  };
}

export function requireToken(config) {
  return (req, _res, next) => {
    const h = req.headers.authorization ?? '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token || !safeEqual(token, config.apiToken)) return next(new AppError(401, 'UNAUTHORIZED', 'Missing or invalid API token'));
    return next();
  };
}

export function errorHandler(err, _req, res, _next) {
  if (err?.name === 'ValidationError') return res.status(400).json({ error: { code: 'BAD_REQUEST', message: err.message } });
  if (err?.name === 'CastError') return res.status(400).json({ error: { code: 'BAD_REQUEST', message: `Invalid ${err.path}` } });
  if (err?.code === 11000) return res.status(409).json({ error: { code: 'CONFLICT', message: 'Duplicate key' } });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Malformed JSON' } });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Upload exceeds the size limit' } });
  const status = err?.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500) console.error(err);
  return res.status(status).json({ error: { code: err?.code && typeof err.code === 'string' ? err.code : 'INTERNAL', message: status >= 500 ? 'Internal error' : err.message, details: err?.details } });
}

export const asyncH = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
