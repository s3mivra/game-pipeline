import { useApi, useLiveRefresh } from '../lib/hooks.js';
import { fmtTime, fmtBytes } from '../lib/format.js';
import { PageHeader, Panel, Table, StatusBadge, Loading, ErrorBanner } from '../components/ui.jsx';

export default function BuildManager() {
  const { data, error, loading, refresh } = useApi('/builds');
  useLiveRefresh(['build', 'approval'], refresh);
  return (
    <>
      <PageHeader title="Build Manager" subtitle="Rojo place builds recorded by the pipeline. Publishing requires explicit owner approval." />
      <div className="space-y-3 p-6">
        <ErrorBanner error={error} />
        <Panel bodyClass="">{loading && !data ? <Loading /> : <Table rows={data} empty="No builds yet. The Integration and Release stages produce them." columns={[
          { key: 'project', label: 'Project', render: (b) => <span className="text-white">{b.project?.name}</span> },
          { key: 'label', label: 'Build' },
          { key: 'status', label: 'Status', render: (b) => <StatusBadge status={b.status} /> },
          { key: 'file', label: 'Output', render: (b) => <span className="font-mono text-neutral-400">{b.outputFile} ({fmtBytes(b.bytes)})</span> },
          { key: 'commit', label: 'Commit', render: (b) => <span className="font-mono text-neutral-500">{b.gitCommit?.slice(0, 10)}</span> },
          { key: 'approval', label: 'Publish approval', render: (b) => (b.approval ? <StatusBadge status={b.approval.status} /> : b.status === 'release_candidate' ? <StatusBadge status="pending" /> : '—') },
          { key: 'at', label: 'Created', render: (b) => <span className="text-neutral-400">{fmtTime(b.createdAt)}</span> },
        ]} />}</Panel>
        <p className="text-[11px] text-neutral-500">Approving publication marks the release candidate as approved. Uploading to Roblox is a separate step you perform from Studio (File → Publish to Roblox) or with Rojo + Open Cloud credentials you configure yourself; Semivra never uploads without that.</p>
      </div>
    </>
  );
}
