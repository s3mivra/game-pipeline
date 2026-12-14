import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { runCommand } from '../lib/safeSpawn.js';
import { limitsFromEvent, planKeyOf } from '../lib/usage.js';
import { bus } from './events.js';

/**
 * Latest known utilization of the Claude plan's 5-hour session and 7-day windows.
 * Updated from every agent run's `rate_limit_event`; `check()` asks the CLI with one tiny request.
 * Persisted in the data root so the page has a value after a restart.
 */
export function createPlanLimits(config) {
  const file = path.join(config.dataRoot, 'plan-limits.json');
  let state = { current: null, subscription: null, checkedAt: null };
  let loaded = false;

  async function load() {
    if (loaded) return;
    loaded = true;
    try { state = { ...state, ...JSON.parse(await fs.readFile(file, 'utf8')) }; } catch { /* first run */ }
  }
  async function save() {
    await fs.mkdir(config.dataRoot, { recursive: true });
    await fs.writeFile(`${file}.tmp`, JSON.stringify(state, null, 2));
    await fs.rename(`${file}.tmp`, file);
  }

  async function update(limits) {
    if (!limits) return;
    await load();
    state.current = limits;
    await save().catch(() => {});
    bus.emit('planLimits', state.current);
  }

  /** Plan tier from `claude auth status --json`; only the subscription name is kept. */
  async function subscription() {
    await load();
    if (state.subscription && Date.now() - new Date(state.subscriptionAt ?? 0) < 3_600_000) return state.subscription;
    const r = await runCommand(config.claude.bin, ['auth', 'status', '--json'], { timeoutMs: 20_000, allowAs: 'claude' });
    try {
      const a = JSON.parse(r.stdout);
      state.subscription = a.subscriptionType ?? a.planTier ?? null;
      state.subscriptionAt = new Date();
      await save().catch(() => {});
    } catch { /* keep previous */ }
    return state.subscription;
  }

  /**
   * One minimal request (Haiku, low effort, no tools) to read the current windows. It counts against
   * the plan like any request, but at a tiny fraction of a percent.
   */
  async function check() {
    const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'semivra-limits-'));
    try {
      const r = await runCommand(config.claude.bin, ['-p', 'Reply with the single word: ok', '--model', 'haiku', '--effort', 'low', '--output-format', 'stream-json', '--verbose', '--tools', ''], { cwd, timeoutMs: 90_000, allowAs: 'claude' });
      let found;
      for (const line of r.stdout.split(/\r?\n/)) {
        try { const evt = JSON.parse(line); if (evt.type === 'rate_limit_event') found = limitsFromEvent(evt) ?? found; } catch { /* not json */ }
      }
      if (!found) throw new Error(`Claude Code did not report plan limits${r.code ? ` (exit ${r.code}: ${(r.stderr || '').slice(-300)})` : ''}`);
      state.checkedAt = new Date();
      await update(found);
      return get();
    } finally {
      await fs.rm(cwd, { recursive: true, force: true }).catch(() => {});
    }
  }

  async function get() {
    await load();
    const sub = await subscription().catch(() => state.subscription);
    const cur = state.current;
    // A window whose reset time has passed is back to 0.
    const fresh = (w) => (w && w.resetsAt && new Date(w.resetsAt) < new Date() ? { ...w, utilization: 0, expired: true } : w);
    return { subscription: sub, plan: planKeyOf(sub), current: cur ? { fiveHour: fresh(cur.fiveHour), sevenDay: fresh(cur.sevenDay), at: cur.at } : null, checkedAt: state.checkedAt };
  }

  return { update, check, get };
}
