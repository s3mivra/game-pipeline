import { resolveAgentOptions } from './agentOptions.js';

/**
 * Token usage of agent runs, and an estimate for a whole project.
 *
 * Claude Code reports per-run token counts and an API-equivalent cost in its final `result` event.
 * On a subscription that cost is not billed; it is a size indicator. Plan limits themselves are
 * not exposed by the CLI, so this module never claims a percentage of a plan.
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

/**
 * Rough built-in sizes for one agent task at medium effort, used until this machine has finished
 * runs for that role. Totals include cached context, which dominates Claude Code sessions.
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

/** Effort changes how long a session thinks and works; scales the baseline only. */
export const EFFORT_FACTOR = Object.freeze({ low: 0.7, medium: 1, high: 1.4, xhigh: 1.8, max: 2.2 });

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
 * @param history per-role averages from finished runs on this machine: { [role]: { runs, avgTotalTokens, avgOutputTokens, avgCostUsd } }
 * @returns per-task rows plus totals; `low`/`high` bound the expected spread, `repairs` the extra if every check needs one fix.
 */
export function estimateProject({ definition, project, agents, history = {} }) {
  const rows = agentTasksOf(definition).map((t) => {
    const opt = resolveAgentOptions({ role: t.agent, project, agents });
    const h = history[t.agent];
    // Measured runs already reflect the model/effort they ran with; only the baseline is scaled.
    const measured = h && h.runs > 0;
    const factor = EFFORT_FACTOR[opt.effort] ?? 1;
    const base = BASELINE_PER_TASK[t.agent] ?? { totalTokens: 300_000, outputTokens: 8_000 };
    return {
      ...t, model: opt.model ?? null, effort: opt.effort ?? null,
      source: measured ? 'history' : 'baseline', basedOnRuns: measured ? h.runs : 0,
      totalTokens: Math.round(measured ? h.avgTotalTokens : base.totalTokens * factor),
      outputTokens: Math.round(measured ? h.avgOutputTokens : base.outputTokens * factor),
      costUsd: measured && h.avgCostUsd != null ? h.avgCostUsd : null,
    };
  });
  const sum = (k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
  const repairRows = repairTasksOf(definition).map((t) => rows.find((r) => r.agent === t.agent) ?? null).filter(Boolean);
  const allCosts = rows.every((r) => r.costUsd != null);
  const totals = { totalTokens: sum('totalTokens'), outputTokens: sum('outputTokens'), costUsd: allCosts ? sum('costUsd') : null };
  const anyBaseline = rows.some((r) => r.source === 'baseline');
  return {
    tasks: rows,
    agentRuns: rows.length,
    totals,
    // Baselines are guesses, so their spread is wider than measured averages.
    low: { totalTokens: Math.round(totals.totalTokens * (anyBaseline ? 0.5 : 0.75)) },
    high: { totalTokens: Math.round(totals.totalTokens * (anyBaseline ? 2 : 1.5)) },
    repairs: { maxRuns: repairRows.length, totalTokens: repairRows.reduce((a, r) => a + r.totalTokens, 0) },
    basis: anyBaseline ? (rows.some((r) => r.source === 'history') ? 'mixed' : 'baseline') : 'history',
  };
}
