import { runCommand } from '../lib/safeSpawn.js';

const GIT_ENV = { GIT_AUTHOR_NAME: 'Semivra Studio', GIT_AUTHOR_EMAIL: 'studio@semivra.local', GIT_COMMITTER_NAME: 'Semivra Studio', GIT_COMMITTER_EMAIL: 'studio@semivra.local' };

export async function gitInit(cwd) {
  const r = await runCommand('git', ['init', '-b', 'main'], { cwd });
  if (r.code !== 0) throw new Error(`git init failed: ${r.stderr}`);
}

/** Commits all changes; returns the commit hash, or null when there is nothing to commit. */
export async function gitCheckpoint(cwd, message) {
  await runCommand('git', ['add', '-A'], { cwd });
  const status = await runCommand('git', ['status', '--porcelain'], { cwd });
  if (status.code !== 0) throw new Error(`git status failed: ${status.stderr}`);
  if (!status.stdout.trim()) return null;
  const c = await runCommand('git', ['commit', '--no-verify', '-m', message], { cwd, env: GIT_ENV });
  if (c.code !== 0) throw new Error(`git commit failed: ${c.stderr || c.stdout}`);
  const h = await runCommand('git', ['rev-parse', 'HEAD'], { cwd });
  return h.stdout.trim();
}

export async function gitHead(cwd) {
  const h = await runCommand('git', ['rev-parse', 'HEAD'], { cwd });
  return h.code === 0 ? h.stdout.trim() : null;
}
