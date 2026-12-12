import { useState } from 'react';
import { Play, Pause, Square, RotateCcw, RefreshCw } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApi, useAction, useLiveRefresh } from '../lib/hooks.js';
import { fmtRel } from '../lib/format.js';
import { Button, ErrorBanner, Loading, StatusBadge, Progress } from './ui.jsx';

export function PipelineControls({ project, onChange }) {
  const { busy, error, run, clearError } = useAction();
  const act = (a) => run(async () => { await api(`/projects/${project._id}/pipeline/${a}`, { method: 'POST' }); onChange?.(); });
  const ps = project.pipelineStatus;
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        <StatusBadge status={ps} />
        {(ps === 'idle' || ps === 'paused') && <Button variant="primary" icon={Play} busy={busy} onClick={() => act('start')}>{ps === 'idle' ? 'Start pipeline' : 'Continue'}</Button>}
        {ps === 'running' && <Button icon={Pause} busy={busy} onClick={() => act('pause')}>Pause</Button>}
        {['blocked', 'cancelled', 'failed'].includes(ps) && <Button variant="primary" icon={RotateCcw} busy={busy} onClick={() => act('resume')}>Resume (retry failed)</Button>}
        {['running', 'paused', 'blocked'].includes(ps) && <Button variant="danger" icon={Square} busy={busy} onClick={() => { if (window.confirm('Cancel the pipeline? Running agents are stopped.')) act('cancel'); }}>Cancel</Button>}
      </div>
      <ErrorBanner error={error} onClose={clearError} />
    </div>
  );
}

export function PipelineBoard({ projectId, onSelectTask }) {
  const { data, error, loading, refresh } = useApi(`/projects/${projectId}/pipeline`);
  const retry = useAction();
  const [open, setOpen] = useState(null);
  useLiveRefresh(['task', 'stage', 'pipeline'], refresh);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  const tasks = data.stages.flatMap((s) => s.tasks);
  const done = tasks.filter((t) => ['succeeded', 'skipped'].includes(t.status)).length;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 text-xs text-neutral-400">
        <span className="tabular-nums">{done}/{tasks.length} tasks complete</span>
        <div className="w-48"><Progress value={tasks.length ? (done / tasks.length) * 100 : 0} /></div>
        <Button size="sm" variant="ghost" icon={RefreshCw} onClick={refresh}>Refresh</Button>
      </div>
      <ErrorBanner error={retry.error} onClose={retry.clearError} />
      <div className="grid grid-cols-1 gap-2 md:grid-cols-3 xl:grid-cols-5">
        {data.stages.map((s) => (
          <div key={s._id} className="rounded border border-neutral-800 bg-neutral-900/50">
            <div className="flex items-center justify-between border-b border-neutral-800 px-3 py-2">
              <div className="text-xs font-medium text-white"><span className="mr-1 text-neutral-500">{s.order}.</span>{s.name}</div>
              <div className="flex items-center gap-1">
                {['completed', 'failed', 'cancelled'].includes(s.status) && !tasks.some((t) => t.status === 'running') && (
                  <button type="button" title="Re-run this stage and everything downstream" className="rounded p-0.5 text-neutral-500 hover:bg-neutral-800 hover:text-white" onClick={() => window.confirm(`Re-run "${s.name}" and all downstream tasks?`) && retry.run(async () => { await api(`/projects/${projectId}/stages/${s.key}/rerun`, { method: 'POST' }); refresh(); })}><RotateCcw className="h-3 w-3" /></button>
                )}
                <StatusBadge status={s.status} />
              </div>
            </div>
            <ul className="space-y-1 p-2">
              {s.tasks.map((t) => (
                <li key={t._id} className="rounded border border-neutral-800 bg-neutral-950 px-2 py-1.5">
                  <button type="button" className="w-full text-left" onClick={() => { setOpen(open === t._id ? null : t._id); onSelectTask?.(t); }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-neutral-200">{t.title}</span>
                      <StatusBadge status={t.status} />
                    </div>
                    <div className="mt-0.5 text-[11px] text-neutral-500">{t.agent ?? t.type} · attempt {t.attempts}/{t.maxAttempts}{t.completedAt ? ` · ${fmtRel(t.completedAt)}` : ''}</div>
                  </button>
                  {open === t._id && (
                    <div className="mt-2 space-y-1 border-t border-neutral-800 pt-2 text-[11px]">
                      {t.error && <div className="whitespace-pre-wrap break-words text-red-300">{t.error.message}</div>}
                      {t.result?.reason && <div className="text-amber-300">Not run: {t.result.reason}</div>}
                      {t.artifacts.length > 0 && <div className="text-neutral-400">Artifacts: {(t.verifiedArtifacts?.length ? t.verifiedArtifacts.map((a) => a.path) : t.artifacts).join(', ')}</div>}
                      {t.result?.commit && <div className="font-mono text-neutral-500">commit {t.result.commit.slice(0, 10)}</div>}
                      <ul className="max-h-32 overflow-y-auto font-mono text-neutral-500">{t.history.map((h, i) => <li key={i}>{new Date(h.at).toLocaleTimeString()} {h.status}{h.message ? ` · ${h.message.slice(0, 120)}` : ''}</li>)}</ul>
                      {['failed', 'cancelled'].includes(t.status) && <Button size="sm" icon={RotateCcw} busy={retry.busy} onClick={() => retry.run(async () => { await api(`/tasks/${t._id}/retry`, { method: 'POST' }); refresh(); })}>Retry task</Button>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
