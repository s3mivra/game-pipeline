import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, Copy, FolderOpen, Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApi, useAction, useLiveRefresh } from '../lib/hooks.js';
import { fmtRel } from '../lib/format.js';
import { PageHeader, Panel, Table, StatusBadge, Progress, Button, ErrorBanner, Loading, inputCls } from '../components/ui.jsx';

export function openProjectDir(id) { return window.semivra?.openProjectDir?.(id); }

export default function Projects() {
  const [showArchived, setShowArchived] = useState(false);
  const [q, setQ] = useState('');
  const { data, error, loading, refresh } = useApi(`/projects${showArchived ? '?includeArchived=1' : ''}`);
  const action = useAction();
  const nav = useNavigate();
  useLiveRefresh(['pipeline', 'task'], refresh, 800);
  const rows = (data ?? []).filter((p) => !q || `${p.name} ${p.genre ?? ''} ${p.template}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Projects" subtitle="Each project has an isolated directory and Git history" actions={<Link to="/create"><Button variant="primary" icon={Plus}>New game</Button></Link>} />
      <div className="space-y-3 p-6">
        <div className="flex items-center gap-3">
          <input className={`${inputCls} max-w-xs`} placeholder="Filter by name, genre, template" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="flex items-center gap-1.5 text-xs text-neutral-400"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label>
        </div>
        <ErrorBanner error={error ?? action.error} onClose={action.clearError} />
        <Panel bodyClass="">
          {loading && !data ? <Loading /> : (
            <Table rows={rows} onRowClick={(p) => nav(`/projects/${p._id}`)} columns={[
              { key: 'name', label: 'Name', render: (p) => <div><div className="text-white">{p.name}</div><div className="font-mono text-[11px] text-neutral-500">{p.slug}</div></div> },
              { key: 'template', label: 'Template', render: (p) => <span className="capitalize text-neutral-300">{p.template}</span> },
              { key: 'status', label: 'Status', render: (p) => <StatusBadge status={p.status} /> },
              { key: 'progress', label: 'Progress', className: 'w-44', render: (p) => <div className="flex items-center gap-2"><Progress value={p.progress.percent} /><span className="tabular-nums text-neutral-400">{p.progress.done}/{p.progress.total}</span></div> },
              { key: 'updated', label: 'Updated', render: (p) => <span className="text-neutral-400">{fmtRel(p.updatedAt)}</span> },
              { key: 'actions', label: '', className: 'text-right', render: (p) => (
                <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                  {window.semivra && <Button size="sm" variant="ghost" icon={FolderOpen} title="Open directory" onClick={() => openProjectDir(p._id)} />}
                  <Button size="sm" variant="ghost" icon={Copy} title="Duplicate" busy={action.busy} onClick={() => action.run(async () => { const c = await api(`/projects/${p._id}/duplicate`, { method: 'POST' }); nav(`/projects/${c._id}`); })} />
                  {p.status !== 'archived' && <Button size="sm" variant="ghost" icon={Archive} title="Archive" busy={action.busy} onClick={() => window.confirm(`Archive ${p.name}?`) && action.run(async () => { await api(`/projects/${p._id}/archive`, { method: 'POST' }); refresh(); })} />}
                </div>
              ) },
            ]} />
          )}
        </Panel>
      </div>
    </>
  );
}
