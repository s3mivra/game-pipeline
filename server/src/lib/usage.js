import { resolveAgentOptions } from './agentOptions.js';

/**
 * Token usage of agent runs, an estimate for a whole project, and the share of the plan's
 * session (5-hour) and weekly (7-day) limits it is likely to take.
 *
 * Claude Code reports per-run tokens and an API-equivalent cost in its `result` event, and the
 * plan's current utilization of each window in `rate_limit_event`. On a subscription the cost is
 * not billed; it is used here as the common unit that limits are spent in.
 */

/** Normalises the `usage` object of a stream-json `result` event. */
export function usageFromResult(u) {
  if (!u || typeof u !== 'object') return undefined;
  const n = (v) => (Number.isFinite(v) ? v : 0);
  return {
    inputTokens: n(u.input_tokens),
    outputTokens: n(u.output_tokens),
    cacheReadTokens: n(u.cache_read_input_tokens),
    cacheCreationTokens: n(u.cache_creation_input_tokens),
  };
}

export const totalTokens = (u) => (u ? u.inputTokens + u.outputTokens + u.cacheReadTokens + u.cacheCreationTokens : 0);

/** Reads a stream-json `rate_limit_event` into { fiveHour, sevenDay } windows: utilization 0..1 and reset time. */
export function limitsFromEvent(evt) {
  const w = evt?.rate_limit_info?.unifiedWindows;
  if (!w) return undefined;
  const win = (x) => (x && Number.isFinite(x.utilization) ? { utilization: x.utilization, resetsAt: x.resetsAt ? new Date(x.resetsAt * 1000) : null, status: x.status ?? null } : undefined);
  return { fiveHour: win(w.five_hour), sevenDay: win(w.seven_day), at: new Date() };
}

/**
 * API list prices per million tokens (Anthropic pricing, cached 2026-11-03): input, output, cache read.
 * Cache writes are priced at 2x input (Claude Code writes 1-hour cache entries).
 */
export const PRICES = Object.freeze({
  haiku: { input: 0.1, output: 0.5, cacheRead: 0.01 },
  sonnet: { input: 2, output: 10, cacheRead: 0.1 },
  opus: { input: 4, output: 20, cacheRead: 0.2 },
  fable: { input: 8, output: 40, cacheRead: 0.2 },
});
/** Claude Code picks the model when none is set; Sonnet is assumed for pricing. */
export const DEFAULT_FAMILY = 'sonnet';
export function familyOf(model) {
  const m = String(model ?? '').toLowerCase();
  return Object.keys(PRICES).find((f) => m.includes(f)) ?? DEFAULT_FAMILY;
}

/** Typical token mix of a Claude Code session besides output: mostly cached context. */
const MIX = { input: 0.03, cacheRead: 0.87, cacheWrite: 0.1 };
export function costOf(family, { totalTokens: total, outputTokens: out }) {
  const p = PRICES[family] ?? PRICES[DEFAULT_FAMILY];
  const rest = Math.max(0, total - out);
  return (out * p.output + rest * (MIX.input * p.input + MIX.cacheRead * p.cacheRead + MIX.cacheWrite * 2 * p.input)) / 1e6;
}

/**
 * Rough built-in sizes for one agent task at medium effort and an average brief (4 mechanics,
 * no references), used until this machine has finished runs for that role.
 */
export const BASELINE_PER_TASK = Object.freeze({
  'game-director': { totalTokens: 300_000, outputTokens: 8_000 },
  'technical-architect': { totalTokens: 450_000, outputTokens: 12_000 },
  '3d-asset-artist': { totalTokens: 200_000, outputTokens: 5_000 },
  'environment-designer': { totalTokens: 450_000, outputTokens: 12_000 },
  'gameplay-programmer': { totalTokens: 900_000, outputTokens: 30_000 },
  'ui-designer': { totalTokens: 400_000, outputTokens: 12_000 },
  'qa-engineer': { totalTokens: 200_000, outputTokens: 6_000 },
  'build-engineer': { totalTokens: 150_000, outputTokens: 4_000 },
});

/** Effort changes how long a session thinks and works. */
export const EFFORT_FACTOR = Object.freeze({ low: 0.7, medium: 1, high: 1.4, xhigh: 1.8, max: 2.2 });
/** Roles whose work grows with the number of mechanics in the brief. */
const SCOPE_ROLES = new Set(['game-director', 'technical-architect', 'gameplay-programmer', 'ui-designer', 'environment-designer']);
/** Roles that read the reference samples. */
const REFERENCE_ROLES = new Set(['game-director', 'technical-architect', 'environment-designer', '3d-asset-artist']);
const TOKENS_PER_REFERENCE = 25_000;

/** Networked games need replication, server checks and more tests; single player skips them. */
export const MULTIPLAYER_FACTOR = Object.freeze({ single: 0.85, coop: 1, pvp: 1.15, mmo: 1.3 });
const NETWORK_ROLES = new Set(['technical-architect', 'gameplay-programmer', 'qa-engineer']);

/** Size multiplier from the brief: about +10% per mechanic beyond 4 (-10% per one fewer, within 0.7..2), times the multiplayer mode. */
export function scopeFactor(role, { mechanics = 4, multiplayer = 'coop' } = {}) {
  const m = SCOPE_ROLES.has(role) ? Math.min(2, Math.max(0.7, 1 + 0.1 * (mechanics - 4))) : 1;
  return m * (NETWORK_ROLES.has(role) ? (MULTIPLAYER_FACTOR[multiplayer] ?? 1) : 1);
}

/**
 * Rough share of each window per dollar of API-equivalent work, by plan, used until the
 * studio has calibrated it from its own runs (utilization before and after each run).
 */
export const DEFAULT_PCT_PER_USD = Object.freeze({
  pro: { fiveHour: 20, sevenDay: 2.5 },
  max5x: { fiveHour: 4, sevenDay: 0.5 },
  max20x: { fiveHour: 1, sevenDay: 0.125 },
});
export function planKeyOf(subscription) {
  const s = String(subscription ?? '').toLowerCase();
  if (s.includes('20')) return 'max20x';
  if (s.includes('max')) return 'max5x';
  return 'pro';
}

/** The agent tasks a workflow definition will run, in stage order. */
export function agentTasksOf(definition) {
  return [...definition.stages].sort((a, b) => a.order - b.order)
    .flatMap((s) => s.tasks.filter((t) => t.type === 'agent').map((t) => ({ key: t.key, title: t.title, agent: t.agent })));
}

/** The test tasks that can call a repair agent when they fail. */
export function repairTasksOf(definition) {
  return definition.stages.flatMap((s) => s.tasks.filter((t) => t.params?.repairAgent).map((t) => ({ key: t.key, agent: t.params.repairAgent })));
}

/**
 * @param scope { mechanics, references, maxAttempts } from the brief
 * @param history per role and model family, from finished runs on this machine:
 *   { [role]: { [family]: { runs, avgTotalTokens, avgOutputTokens, avgCostUsd } } }
 * @param limits { plan, pctPerUsd: { fiveHour, sevenDay, calibrated }, current: { fiveHour, sevenDay } }
 */
export function estimateProject({ definition, project, agents, history = {}, scope = {}, limits } = {}) {
  const rows = agentTasksOf(definition).map((t) => {
    const opt = resolveAgentOptions({ role: t.agent, project, agents });
    const family = familyOf(opt.model);
    const effort = EFFORT_FACTOR[opt.effort] ?? 1;
    const sf = scopeFactor(t.agent, scope);
    const refTokens = REFERENCE_ROLES.has(t.agent) ? (scope.references ?? 0) * TOKENS_PER_REFERENCE : 0;
    const byFamily = history[t.agent] ?? {};
    const same = byFamily[family];
    const other = Object.entries(byFamily).sort((a, b) => b[1].runs - a[1].runs)[0];
    let source = 'baseline';
    let basedOnRuns = 0;
    let total;
    let output;
    let cost;
    if (same?.runs) {
      // Measured with this model; past runs already include their own effort, so only the brief scales them.
      source = 'history'; basedOnRuns = same.runs;
      total = same.avgTotalTokens * sf + refTokens; output = same.avgOutputTokens * sf;
      cost = same.avgCostUsd != null ? same.avgCostUsd * sf + costOf(family, { totalTokens: refTokens, outputTokens: 0 }) : null;
    } else if (other?.[1]?.runs) {
      // Measured with another model: the work is similar, the price per token differs.
      source = 'history-other-model'; basedOnRuns = other[1].runs;
      total = other[1].avgTotalTokens * sf + refTokens; output = other[1].avgOutputTokens * sf;
    } else {
      const base = BASELINE_PER_TASK[t.agent] ?? { totalTokens: 300_000, outputTokens: 8_000 };
      total = base.totalTokens * effort * sf + refTokens; output = base.outputTokens * effort * sf;
    }
    total = Math.round(total); output = Math.round(output);
    cost ??= costOf(family, { totalTokens: total, outputTokens: output });
    return { ...t, model: opt.model ?? null, effort: opt.effort ?? null, family, source, basedOnRuns, totalTokens: total, outputTokens: output, costUsd: cost };
  });
  const sum = (k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
  const repairRows = repairTasksOf(definition).map((t) => rows.find((r) => r.agent === t.agent)).filter(Boolean);
  const totals = { totalTokens: sum('totalTokens'), outputTokens: sum('outputTokens'), costUsd: sum('costUsd') };
  const sources = new Set(rows.map((r) => r.source));
  const basis = sources.size === 1 && sources.has('history') ? 'history' : sources.has('baseline') && sources.size === 1 ? 'baseline' : 'mixed';
  // Baselines are guesses, so their spread is wider than measured averages. Failed tasks are retried
  // up to maxAttempts times, which bounds the worst case.
  const spread = basis === 'history' ? [0.75, 1.5] : [0.5, 2];
  const repairs = { maxRuns: repairRows.length, totalTokens: repairRows.reduce((a, r) => a + r.totalTokens, 0), costUsd: repairRows.reduce((a, r) => a + r.costUsd, 0) };
  const attempts = Math.max(1, scope.maxAttempts ?? 1);
  const range = (k) => ({ low: totals[k] * spread[0], high: totals[k] * spread[1] + repairs[k] });
  const out = {
    tasks: rows, agentRuns: rows.length, totals, basis, repairs,
    low: { totalTokens: Math.round(range('totalTokens').low), costUsd: range('costUsd').low },
    high: { totalTokens: Math.round(range('totalTokens').high), costUsd: range('costUsd').high },
    worstCase: { totalTokens: Math.round((totals.totalTokens + repairs.totalTokens) * attempts), costUsd: (totals.costUsd + repairs.costUsd) * attempts, attempts },
  };
  if (limits?.pctPerUsd) {
    const pct = (usd, w) => usd * limits.pctPerUsd[w];
    const windowView = (w) => {
      const cur = limits.current?.[w];
      const usedNow = cur ? cur.utilization * 100 : null;
      const need = pct(totals.costUsd, w);
      return {
        estimatedPct: need, lowPct: pct(out.low.costUsd, w), highPct: pct(out.high.costUsd, w),
        usedNowPct: usedNow, resetsAt: cur?.resetsAt ?? null,
        // How many full windows of this kind the project spans at the expected size.
        windowsNeeded: Math.max(1, Math.ceil(need / 100)),
        fitsNow: usedNow == null ? null : usedNow + need <= 100,
      };
    };
    out.limits = { plan: limits.plan, calibrated: Boolean(limits.pctPerUsd.calibrated), calibrationRuns: limits.pctPerUsd.runs ?? 0, fiveHour: windowView('fiveHour'), sevenDay: windowView('sevenDay') };
  }
  return out;
}

/**
 * Learns % of each window per API-equivalent dollar from runs that recorded utilization before and
 * after, within the same window. Other use of the plan at the same time (chats, other sessions) shows
 * up as extra; the ratio of sums keeps single noisy runs from dominating.
 */
export function calibrate(runs, fallback) {
  const acc = { fiveHour: { pct: 0, usd: 0 }, sevenDay: { pct: 0, usd: 0 } };
  let n = 0;
  for (const r of runs) {
    if (!r.costUsd || !r.limits?.start || !r.limits?.end) continue;
    let used = false;
    for (const w of ['fiveHour', 'sevenDay']) {
      const a = r.limits.start[w];
      const b = r.limits.end[w];
      if (!a || !b || String(a.resetsAt) !== String(b.resetsAt) || b.utilization < a.utilization) continue;
      acc[w].pct += (b.utilization - a.utilization) * 100;
      acc[w].usd += r.costUsd;
      used = true;
    }
    if (used) n += 1;
  }
  // Below about $2 of measured work, 1% utilization steps are too coarse to trust.
  const ready = (w) => acc[w].usd >= 2 && acc[w].pct > 0;
  return {
    fiveHour: ready('fiveHour') ? acc.fiveHour.pct / acc.fiveHour.usd : fallback.fiveHour,
    sevenDay: ready('sevenDay') ? acc.sevenDay.pct / acc.sevenDay.usd : fallback.sevenDay,
    calibrated: ready('fiveHour') || ready('sevenDay'),
    runs: n,
  };
}
