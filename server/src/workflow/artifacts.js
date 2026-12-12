import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import { resolveInside } from '../lib/paths.js';

function globToRegex(glob) {
  return new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/\\\\]*').replace(/\?/g, '.')}$`);
}

async function describeFile(abs, rel) {
  const st = await fs.stat(abs);
  if (!st.isFile() || st.size === 0) return null;
  const hash = crypto.createHash('sha256').update(await fs.readFile(abs)).digest('hex');
  return { path: rel, bytes: st.size, sha256: hash };
}

/**
 * Verifies each declared artifact exists inside the project and is non-empty.
 * A pattern with `*` in its last segment requires at least one match.
 * @returns {Promise<{ok:boolean, found:Array, missing:string[]}>}
 */
export async function verifyArtifacts(projectDir, patterns = []) {
  const found = [];
  const missing = [];
  for (const pattern of patterns) {
    const dirRel = path.posix.dirname(pattern);
    const base = path.posix.basename(pattern);
    if (base.includes('*') || base.includes('?')) {
      const re = globToRegex(base);
      let entries = [];
      try { entries = await fs.readdir(resolveInside(projectDir, dirRel)); } catch { /* none */ }
      const matches = [];
      for (const name of entries.filter((n) => re.test(n))) {
        // eslint-disable-next-line no-await-in-loop
        const d = await describeFile(resolveInside(projectDir, path.posix.join(dirRel, name)), path.posix.join(dirRel, name)).catch(() => null);
        if (d) matches.push(d);
      }
      if (matches.length) found.push(...matches); else missing.push(pattern);
    } else {
      const d = await describeFile(resolveInside(projectDir, pattern), pattern).catch(() => null);
      if (d) found.push(d); else missing.push(pattern);
    }
  }
  return { ok: missing.length === 0, found, missing };
}

/** Checks a Markdown file contains every required `#` heading (case-insensitive substring). */
export async function verifySections(projectDir, file, sections) {
  const text = await fs.readFile(resolveInside(projectDir, file), 'utf8');
  const headings = text.split(/\r?\n/).filter((l) => /^#{1,6}\s/.test(l)).map((l) => l.replace(/^#+\s*/, '').toLowerCase());
  const missing = sections.filter((s) => !headings.some((h) => h.includes(s.toLowerCase())));
  return { ok: missing.length === 0, missing };
}
