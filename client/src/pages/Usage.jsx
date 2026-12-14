import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApi, useLiveRefresh } from '../lib/hooks.js';
import { PageHeader, Panel, Table, Stat, Loading, ErrorBanner, Tabs } from '../components/ui.jsx';
import { ModelEffortPicker } from '../components/ModelEffortPicker.jsx';
import { EstimateView, RoleTable, USAGE_NOTE, fmtTokens, fmtUsd } from '../components/Usage.jsx';

const RANGES = [{ key: '1', label: 'Today' }, { key: '7', label: '7 days' }, { key: '30', label: '30 days' }, { key: '0', label: 'All time' }];

function DayBars({ days }) {
  const max = Math.max(1, ...days.map((d) => d.totalTokens));
  if (!days.length) return <p className="text-xs text-neutral-500">No runs in the last 14 days.</p>;
  return (
    <div className="flex h-28 items-end gap-1" role="img" aria-label="Tokens per day, last 14 days">
      {days.map((d) => (
        <div key={d.day} className="flex flex-1 flex-col items-center gap-1" title={`${d.day}: ${fmtTokens(d.totalTokens)} tokens, ${d.runs} runs`}>
          <div className="w-full rounded-sm bg-accent/70" style={{ height: `${Math.max(2, (d.totalTokens / max) * 88)}px` }} />
          <span className="text-[9px] tabular-nums text-neutral-500">{d.day.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}

export default function Usage() {
  const nav = useNavigate();
  const [range, setRange] = useState('7');
  const [pick, setPick] = useState({ model: '', effort: '' });
  const usage = useApi(`/usage?days=${range}`);
  const qs = new URLSearchParams(Object.entries(pick).filter(([, v]) => v)).toString();
  const est = useApi(`/usage/estimate${qs ? `?${qs}` : ''}`);
  useLiveRefresh(['agentRun'], () => { usage.refresh(); est.refresh(); }, 1000);
  const u = usage.data;
  return (
    <>
      <PageHeader title="Usage" subtitle="Tokens your agents used, and how big a new project is likely to be" />
      <div className="space-y-4 p-6">
        {usage.error && <ErrorBanner error={usage.error} />}
        <Tabs value={range} onChange={setRange} tabs={RANGES} />
        {!u ? <Loading /> : (
          <>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              <Stat label="Tokens" value={fmtTokens(u.totals.totalTokens)} hint={`${fmtTokens(u.totals.cacheReadTokens)} from cache`} />
              <Stat label="Output tokens" value={fmtTokens(u.totals.outputTokens)} />
              <Stat label="Agent runs" value={u.totals.runs} hint={`${u.totals.turns} turns`} />
              <Stat label="API-equivalent" value={fmtUsd(u.totals.costUsd)} hint="not billed on a plan" />
            </div>
            <Panel title="Last 14 days"><DayBars days={u.byDay} /></Panel>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <Panel title="By project" bodyClass="">
                <Table rowKey={(r) => r.project} rows={u.byProject} onRowClick={(r) => nav(`/projects/${r.project}`)} empty="No agent runs in this period." columns={[
                  { key: 'name', label: 'Project' },
                  { key: 'runs', label: 'Runs', className: 'text-right tabular-nums' },
                  { key: 'totalTokens', label: 'Tokens', className: 'text-right tabular-nums', render: (r) => fmtTokens(r.totalTokens) },
                  { key: 'costUsd', label: 'API-equiv.', className: 'text-right tabular-nums', render: (r) => fmtUsd(r.costUsd) },
                ]} />
              </Panel>
              <Panel title="By model" bodyClass="">
                <Table rowKey={(r) => r.model} rows={u.byModel} empty="No agent runs in this period." columns={[
                  { key: 'model', label: 'Model', className: 'font-mono' },
                  { key: 'runs', label: 'Runs', className: 'text-right tabular-nums' },
                  { key: 'totalTokens', label: 'Tokens', className: 'text-right tabular-nums', render: (r) => fmtTokens(r.totalTokens) },
                  { key: 'costUsd', label: 'API-equiv.', className: 'text-right tabular-nums', render: (r) => fmtUsd(r.costUsd) },
                ]} />
              </Panel>
            </div>
            <Panel title="By role" bodyClass="">{u.byRole.length ? <RoleTable rows={u.byRole} /> : <p className="p-4 text-xs text-neutral-500">No agent runs in this period.</p>}</Panel>
          </>
        )}
        <Panel title="Estimated size of a new project">
          <div className="mb-3 max-w-md">
            <p className="mb-1 text-[11px] uppercase tracking-wide text-neutral-400">Model and effort for every agent</p>
            <ModelEffortPicker inheritLabel="from Settings" value={pick} onChange={(v) => setPick((s) => ({ ...s, ...v }))} />
          </div>
          {est.error ? <ErrorBanner error={est.error} /> : !est.data ? <Loading /> : <EstimateView estimate={est.data} onChecked={est.refresh} />}
        </Panel>
        <p className="text-[11px] text-neutral-500">{USAGE_NOTE}</p>
      </div>
    </>
  );
}
