import { useState } from 'react';
import { Square } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApi, useAction, useLive, useLiveRefresh } from '../lib/hooks.js';
import { fmtTime } from '../lib/format.js';
import { PageHeader, Panel, Table, StatusBadge, Loading, ErrorBanner, Button, Empty } from '../components/ui.jsx';

function RunLog({ runId }) {
  const { data, error, loading, refresh } = useApi(`/agent-runs/${runId}/log?limit=500`);
  const [live, setLive] = useState([]);
  useLive(['agentOutput'], (_e, p) => { if (String(p.run) === String(runId)) setLive((l) => [...l, p.text].slice(-200)); });
  useLiveRefresh(['agentRun'], refresh, 500);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  return (
    <div className="max-h-[60vh] space-y-1 overflow-y-auto rounded bg-neutral-950 p-3 font-mono text-[11px]">
      {data.events.map((e, i) => e.text && <div key={i} className={e.type === 'result' ? 'text-green-300' : e.type === 'user' ? 'text-neutral-500' : 'text-neutral-200'}><span className="mr-2 text-neutral-600">{e.type}</span><span className="whitespace-pre-wrap">{e.text}</span></div>)}
      {data.run.status === 'running' && live.map((t, i) => <div key={`l${i}`} className="text-sky-300">{t}</div>)}
      {data.run.error && <div className="text-red-300">{data.run.error.message}</div>}
    </div>
  );
}

export default function Workforce() {
  const agents = useApi('/agents');
  const runs = useApi('/agent-runs?limit=100');
  const [selected, setSelected] = useState(null);
  const [role, setRole] = useState(null);
  const stop = useAction();
  useLiveRefresh(['agentRun'], () => { agents.refresh(); runs.refresh(); }, 500);
  const shownRuns = (runs.data ?? []).filter((r) => !role || r.agent === role);
  return (
    <>
      <PageHeader title="AI Workforce" subtitle="Claude Code subagents (.claude/agents) launched headless per task; every run is logged and verified" />
      <div className="space-y-4 p-6">
        {agents.error && <ErrorBanner error={agents.error} />}
        {!agents.data ? <Loading /> : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4">
            {agents.data.agents.map((a) => (
              <button key={a.role} type="button" onClick={() => setRole(role === a.role ? null : a.role)} className={`rounded border p-3 text-left ${role === a.role ? 'border-accent bg-accent/5' : 'border-neutral-800 bg-neutral-900/60 hover:border-neutral-600'}`}>
                <div className="flex items-center justify-between"><span className="text-xs font-semibold text-white">{a.role}</span>{a.runs.running ? <StatusBadge status="running" /> : null}</div>
                <p className="mt-1 line-clamp-3 text-[11px] text-neutral-400">{a.description}</p>
                <div className="mt-2 text-[11px] text-neutral-500">Model {a.defaults?.model ?? 'default'} · effort {a.defaults?.effort ?? 'default'} <span className="text-neutral-600">(the global Settings value and a project's own setting override this)</span></div>
                <div className="mt-1 text-[11px] text-neutral-500">Tools: {a.tools.join(', ')}</div>
                <div className="mt-1 text-[11px] tabular-nums text-neutral-500">Runs: {Object.values(a.runs).reduce((x, y) => x + y, 0)} · ok {a.runs.succeeded ?? 0} · failed {(a.runs.failed ?? 0) + (a.runs.timed_out ?? 0)}{a.costUsd ? ` · $${a.costUsd.toFixed(2)} reported` : ''}</div>
              </button>
            ))}
          </div>
        )}
        {role && agents.data && <Panel title={`${role} instructions`}><pre className="whitespace-pre-wrap font-mono text-[11px] text-neutral-300">{agents.data.agents.find((a) => a.role === role)?.instructions}</pre></Panel>}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Panel title={`Agent runs${role ? ` · ${role}` : ''}`} bodyClass="">
            <ErrorBanner error={stop.error} onClose={stop.clearError} />
            <Table rows={shownRuns} onRowClick={(r) => setSelected(r._id)} empty="No agent runs yet." columns={[
              { key: 'at', label: 'Started', render: (r) => <span className="text-neutral-400">{fmtTime(r.startedAt)}</span> },
              { key: 'agent', label: 'Agent', render: (r) => <span className="text-white">{r.agent}</span> },
              { key: 'task', label: 'Task', render: (r) => <span className="text-neutral-300">{r.project?.name} · {r.task?.key}</span> },
              { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              { key: 'x', label: '', render: (r) => (r.status === 'running' ? <Button size="sm" variant="danger" icon={Square} busy={stop.busy} onClick={(e) => { e.stopPropagation(); stop.run(() => api(`/agent-runs/${r._id}/stop`, { method: 'POST' })); }}>Stop</Button> : null) },
            ]} />
          </Panel>
          <Panel title="Run log">{selected ? <RunLog key={selected} runId={selected} /> : <Empty>Select a run to view its stream-json transcript.</Empty>}</Panel>
        </div>
      </div>
    </>
  );
}
