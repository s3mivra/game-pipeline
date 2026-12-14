import { RefreshCw } from 'lucide-react';
import { Panel, Table, Stat, Loading, ErrorBanner, Button } from './ui.jsx';
import { useApi, useLiveRefresh, useAction } from '../lib/hooks.js';
import { api } from '../lib/api.js';

/** 1234567 -> "1.2M", 45600 -> "45.6k". */
export const fmtTokens = (n) => (n == null ? '—' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
export const fmtUsd = (n) => (n == null ? '—' : `$${n < 10 ? n.toFixed(2) : n.toFixed(0)}`);

export const USAGE_NOTE = 'Tokens and the API-equivalent cost are what Claude Code reports at the end of each run; on a Pro/Max plan that cost is not billed. Session (5-hour) and weekly (7-day) usage come from Claude Code\'s own limit readings. The share a project takes is converted from its cost, calibrated from your runs once there are a few dollars of work measured.';
const fmtPct = (n) => (n == null ? '—' : n < 1 ? '<1%' : `${Math.round(n)}%`);
const fmtReset = (d) => {
  if (!d) return '';
  const ms = new Date(d) - Date.now();
  if (ms <= 0) return 'reset';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.round((ms % 3_600_000) / 60_000);
  return h >= 24 ? `resets in ${Math.round(h / 24)} d` : h ? `resets in ${h} h ${m} min` : `resets in ${m} min`;
};

/** Bar: what is already used (grey), plus what the project would add (accent, red past 100%). */
function LimitBar({ label, w }) {
  const used = Math.min(100, w.usedNowPct ?? 0);
  const add = Math.max(0, Math.min(100 - used, w.estimatedPct));
  const over = (w.usedNowPct ?? 0) + w.estimatedPct > 100;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-[11px]">
        <span className="uppercase tracking-wide text-neutral-400">{label}</span>
        <span className="tabular-nums text-neutral-300">
          this project <b className={over ? 'text-red-400' : 'text-white'}>~{fmtPct(w.estimatedPct)}</b>
          <span className="text-neutral-500"> ({fmtPct(w.lowPct)}–{fmtPct(w.highPct)})</span>
          {w.usedNowPct != null && <span className="text-neutral-500"> · used now {fmtPct(w.usedNowPct)} · {fmtReset(w.resetsAt)}</span>}
        </span>
      </div>
      <div className="flex h-2 overflow-hidden rounded bg-neutral-800" role="img" aria-label={`${label}: ${fmtPct(w.usedNowPct)} used, project adds about ${fmtPct(w.estimatedPct)}`}>
        <div className="bg-neutral-500" style={{ width: `${used}%` }} />
        <div className={over ? 'bg-red-500/80' : 'bg-accent'} style={{ width: `${add}%` }} />
      </div>
    </div>
  );
}

/** Session/weekly share of the plan a project would take, with a button to read the current usage. */
export function PlanLimits({ limits, onChecked }) {
  const check = useAction();
  if (!limits) return null;
  const s = limits.fiveHour;
  const advice = s.usedNowPct == null ? 'Press "Check now" to read your current session usage.'
    : s.fitsNow ? 'Fits in what is left of your current session.'
      : s.windowsNeeded > 1 ? `Bigger than one session: expect it to pause at the limit and continue after about ${s.windowsNeeded - 1} reset${s.windowsNeeded > 2 ? 's' : ''}.`
        : `Not enough left in this session (${fmtReset(s.resetsAt)}): it will pause at the limit and continue after the reset, or start it later.`;
  return (
    <div className="space-y-2 rounded border border-neutral-800 p-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-wide text-neutral-400">Plan limits ({limits.plan}){limits.calibrated ? '' : ' · rough until calibrated'}</span>
        <Button size="sm" icon={RefreshCw} busy={check.busy} onClick={() => check.run(async () => { await api('/usage/limits/check', { method: 'POST' }); onChecked?.(); })} title="Sends one tiny Haiku request to read your current usage">Check now</Button>
      </div>
      <LimitBar label="Session (5 h)" w={s} />
      <LimitBar label="Week (7 d)" w={limits.sevenDay} />
      <p className={`text-[11px] ${s.fitsNow === false ? 'text-amber-300' : 'text-neutral-500'}`}>{advice}</p>
      {check.error && <ErrorBanner error={check.error} onClose={check.clearError} />}
    </div>
  );
}

const BASIS = {
  baseline: 'Built-in rough guess: no finished runs on this machine yet. It gets accurate after your first project.',
  mixed: 'Partly measured from your past runs (some with a different model, repriced), partly a built-in rough guess for roles that have not run yet.',
  history: 'Measured: averages of your past successful runs for each role.',
};

/** The size of one project's agent work: range, per-task rows and the repair-loop extra. */
export function EstimateView({ estimate, compact = false, onChecked }) {
  if (!estimate) return null;
  const e = estimate;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Estimated tokens" value={fmtTokens(e.totals.totalTokens)} hint={`likely ${fmtTokens(e.low.totalTokens)} – ${fmtTokens(e.high.totalTokens)}`} />
        <Stat label="Output tokens" value={fmtTokens(e.totals.outputTokens)} hint="text and code agents write" />
        <Stat label="Agent runs" value={e.agentRuns} hint={`+ up to ${e.repairs.maxRuns} repair runs`} />
        <Stat label="API-equivalent" value={fmtUsd(e.totals.costUsd)} hint="not billed on a plan" />
      </div>
      <PlanLimits limits={e.limits} onChecked={onChecked} />
      <p className="text-[11px] text-neutral-500">{BASIS[e.basis]} If tests fail, each repair adds about {fmtTokens(e.repairs.maxRuns ? e.repairs.totalTokens / e.repairs.maxRuns : 0)} (up to {fmtTokens(e.repairs.totalTokens)}). Worst case, with every task failing and retried {e.worstCase.attempts}×: {fmtTokens(e.worstCase.totalTokens)}.</p>
      {!compact && (
        <Table rowKey={(r) => r.key} rows={e.tasks} columns={[
          { key: 'title', label: 'Task' },
          { key: 'agent', label: 'Role', className: 'font-mono text-neutral-400' },
          { key: 'model', label: 'Model / effort', render: (r) => <span className="font-mono">{r.model ?? 'default'} · {r.effort ?? 'default'}</span> },
          { key: 'totalTokens', label: 'Tokens', className: 'text-right tabular-nums', render: (r) => fmtTokens(r.totalTokens) },
          { key: 'costUsd', label: 'API-equiv.', className: 'text-right tabular-nums', render: (r) => fmtUsd(r.costUsd) },
          { key: 'source', label: 'Based on', render: (r) => (r.source === 'baseline' ? <span className="text-neutral-500">rough guess</span> : `${r.basedOnRuns} past run${r.basedOnRuns === 1 ? '' : 's'}${r.source === 'history-other-model' ? ' (other model)' : ''}`) },
        ]} />
      )}
    </div>
  );
}

/** Usage tab of a project: what it used so far against its estimate. */
export function ProjectUsage({ projectId }) {
  const { data, error, loading, refresh } = useApi(`/projects/${projectId}/usage`);
  useLiveRefresh(['agentRun'], refresh, 1000);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  const a = data.actual;
  const pct = a && data.estimate.totals.totalTokens ? Math.round((a.totalTokens / data.estimate.totals.totalTokens) * 100) : 0;
  return (
    <div className="space-y-4">
      <Panel title="Used so far">
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Stat label="Tokens" value={fmtTokens(a?.totalTokens ?? 0)} hint={`${pct}% of the estimate`} />
          <Stat label="Output tokens" value={fmtTokens(a?.outputTokens ?? 0)} />
          <Stat label="Agent runs" value={a?.runs ?? 0} hint={a && a.measuredRuns < a.runs ? `${a.runs - a.measuredRuns} without usage data` : undefined} />
          <Stat label="API-equivalent" value={fmtUsd(a?.costUsd ?? 0)} hint="not billed on a plan" />
        </div>
        {data.byRole.length > 0 && <div className="mt-3"><RoleTable rows={data.byRole} /></div>}
      </Panel>
      <Panel title="Estimate for the whole project"><EstimateView estimate={data.estimate} onChecked={refresh} /></Panel>
      <p className="text-[11px] text-neutral-500">{USAGE_NOTE}</p>
    </div>
  );
}

export function RoleTable({ rows }) {
  return (
    <Table rowKey={(r) => r.role} rows={rows} columns={[
      { key: 'role', label: 'Role', className: 'font-mono' },
      { key: 'runs', label: 'Runs', className: 'text-right tabular-nums' },
      { key: 'totalTokens', label: 'Tokens', className: 'text-right tabular-nums', render: (r) => fmtTokens(r.totalTokens) },
      { key: 'outputTokens', label: 'Output', className: 'text-right tabular-nums', render: (r) => fmtTokens(r.outputTokens) },
      { key: 'costUsd', label: 'API-equiv.', className: 'text-right tabular-nums', render: (r) => fmtUsd(r.costUsd) },
    ]} />
  );
}
