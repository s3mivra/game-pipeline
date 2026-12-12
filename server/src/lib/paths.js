import path from 'node:path';
import fs from 'node:fs/promises';
import { AppError } from './errors.js';

/** Resolve `rel` under `root`, rejecting traversal, absolute paths and NUL bytes. */
export function resolveInside(root, rel) {
  if (typeof rel !== 'string' || rel.includes('\0')) throw AppError.badRequest('Invalid path');
  if (path.isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) throw AppError.forbidden('Absolute paths are not allowed');
  const absRoot = path.resolve(root);
  const abs = path.resolve(absRoot, rel);
  const relCheck = path.relative(absRoot, abs);
  if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) throw AppError.forbidden('Path escapes sandbox');
  return abs;
}

export function slugify(input) {
  const s = String(input).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim()
    .replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 48);
  return s || 'project';
}

export async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

export async function fileStat(p) {
  try { return await fs.stat(p); } catch { return null; }
}
