import { Panel, Table, Stat, Loading, ErrorBanner } from './ui.jsx';
import { useApi, useLiveRefresh } from '../lib/hooks.js';

/** 1234567 -> "1.2M", 45600 -> "45.6k". */
export const fmtTokens = (n) => (n == null ? '—' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
export const fmtUsd = (n) => (n == null ? '—' : `$${n < 10 ? n.toFixed(2) : n.toFixed(0)}`);

export const USAGE_NOTE = 'Tokens and the API-equivalent cost are what Claude Code reports at the end of each run. On a Pro/Max plan that cost is not billed; it shows relative size. Claude Code does not expose how much of your plan\'s limit is left.';

const BASIS = {
  baseline: 'Built-in rough guess: no finished runs on this machine yet. It gets accurate after your first project.',
  mixed: 'Partly measured from your past runs, partly a built-in rough guess for roles that have not run yet.',
  history: 'Measured: averages of your past successful runs for each role.',
};

/** The size of one project's agent work: range, per-task rows and the repair-loop extra. */
export function EstimateView({ estimate, compact = false }) {
  if (!estimate) return null;
  const e = estimate;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Estimated tokens" value={fmtTokens(e.totals.totalTokens)} hint={`likely ${fmtTokens(e.low.totalTokens)} – ${fmtTokens(e.high.totalTokens)}`} />
        <Stat label="Output tokens" value={fmtTokens(e.totals.outputTokens)} hint="text and code agents write" />
        <Stat label="Agent runs" value={e.agentRuns} hint={`+ up to ${e.repairs.maxRuns} repair runs`} />
        <Stat label="API-equivalent" value={fmtUsd(e.totals.costUsd)} hint={e.totals.costUsd == null ? 'known after runs' : 'not billed on a plan'} />
      </div>
      <p className="text-[11px] text-neutral-500">{BASIS[e.basis]} If tests fail, each repair adds about {fmtTokens(e.repairs.maxRuns ? e.repairs.totalTokens / e.repairs.maxRuns : 0)} (up to {fmtTokens(e.repairs.totalTokens)} in all).</p>
      {!compact && (
        <Table rowKey={(r) => r.key} rows={e.tasks} columns={[
          { key: 'title', label: 'Task' },
          { key: 'agent', label: 'Role', className: 'font-mono text-neutral-400' },
          { key: 'model', label: 'Model / effort', render: (r) => <span className="font-mono">{r.model ?? 'default'} · {r.effort ?? 'default'}</span> },
          { key: 'totalTokens', label: 'Tokens', className: 'text-right tabular-nums', render: (r) => fmtTokens(r.totalTokens) },
          { key: 'source', label: 'Based on', render: (r) => (r.source === 'history' ? `${r.basedOnRuns} past run${r.basedOnRuns === 1 ? '' : 's'}` : <span className="text-neutral-500">rough guess</span>) },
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
      <Panel title="Estimate for the whole project"><EstimateView estimate={data.estimate} /></Panel>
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
