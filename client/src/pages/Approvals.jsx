import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApi, useAction, useLiveRefresh } from '../lib/hooks.js';
import { fmtTime } from '../lib/format.js';
import { PageHeader, Panel, Table, StatusBadge, Button, ErrorBanner, Loading, inputCls } from '../components/ui.jsx';

export default function Approvals() {
  const [filter, setFilter] = useState('pending');
  const { data, error, loading, refresh } = useApi(`/approvals${filter ? `?status=${filter}` : ''}`);
  const act = useAction();
  const [notes, setNotes] = useState({});
  useLiveRefresh(['approval'], refresh);
  const decide = (a, approved) => act.run(async () => { await api(`/approvals/${a._id}/decision`, { method: 'POST', body: { approved, note: notes[a._id] || undefined } }); refresh(); });
  return (
    <>
      <PageHeader title="Approvals" subtitle="Publishing, shared-asset deletion and other gated operations wait here for you" actions={<select className={`${inputCls} w-40`} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="pending">Pending</option><option value="">All</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select>} />
      <div className="space-y-3 p-6">
        <ErrorBanner error={error ?? act.error} onClose={act.clearError} />
        <Panel bodyClass="">{loading && !data ? <Loading /> : <Table rows={data} empty="No approvals." columns={[
          { key: 'at', label: 'Requested', render: (a) => <span className="text-neutral-400">{fmtTime(a.createdAt)}</span> },
          { key: 'kind', label: 'Kind', render: (a) => <span className="text-neutral-300">{a.kind.replace(/_/g, ' ')}</span> },
          { key: 'summary', label: 'Summary', render: (a) => <div><div className="text-white">{a.summary}</div><div className="text-[11px] text-neutral-500">{a.project?.name}</div></div> },
          { key: 'status', label: 'Status', render: (a) => <StatusBadge status={a.status} /> },
          { key: 'x', label: '', className: 'w-80', render: (a) => (a.status === 'pending' ? (
            <div className="flex items-center gap-1">
              <input className={inputCls} placeholder="Note (optional)" value={notes[a._id] ?? ''} onChange={(e) => setNotes((n) => ({ ...n, [a._id]: e.target.value }))} />
              <Button size="sm" variant="primary" icon={Check} busy={act.busy} onClick={() => decide(a, true)}>Approve</Button>
              <Button size="sm" variant="danger" icon={X} busy={act.busy} onClick={() => decide(a, false)}>Reject</Button>
            </div>
          ) : <span className="text-[11px] text-neutral-500">{a.note}</span>) },
        ]} />}</Panel>
      </div>
    </>
  );
}
