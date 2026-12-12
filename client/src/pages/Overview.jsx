import { Link } from 'react-router-dom';
import { useApi, useLiveRefresh } from '../lib/hooks.js';
import { PageHeader, Panel, Stat, Progress, Loading, ErrorBanner, StatusBadge, Table } from '../components/ui.jsx';
import { ActivityFeed } from '../components/ActivityFeed.jsx';

export default function Overview() {
  const { data, error, refresh } = useApi('/overview');
  const projects = useApi('/projects');
  useLiveRefresh(['task', 'pipeline', 'agentRun', 'build'], () => { refresh(); projects.refresh(); }, 800);
  return (
    <>
      <PageHeader title="Overview" subtitle="Live production state across all projects" />
      <div className="space-y-4 p-6">
        <ErrorBanner error={error} />
        {!data ? <Loading /> : (
          <>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-8">
              <Stat label="Projects" value={data.projects.total} />
              <Stat label="Active" value={data.projects.active} />
              <Stat label="Completed / RC" value={data.projects.completed} tone={data.projects.completed ? 'good' : undefined} />
              <Stat label="Agents running" value={data.agentsRunning} />
              <Stat label="Pending tasks" value={data.tasks.pending} />
              <Stat label="Failed tasks" value={data.tasks.failed} tone={data.tasks.failed ? 'bad' : undefined} />
              <Stat label="Assets" value={data.assets} />
              <Stat label="Approvals" value={data.pendingApprovals} hint="awaiting owner" />
            </div>
            <Panel title="Overall production progress">
              <div className="flex items-center gap-3"><div className="flex-1"><Progress value={data.progress} /></div><span className="tabular-nums text-xs text-neutral-300">{data.progress}%</span></div>
              <p className="mt-2 text-[11px] text-neutral-500">Computed from {data.tasks.total} persisted pipeline tasks (succeeded or explicitly skipped ÷ total).</p>
            </Panel>
          </>
        )}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Panel title="Projects" bodyClass="">
            <Table rows={projects.data?.slice(0, 8)} empty={<span>No projects. <Link className="text-accent" to="/create">Create one</Link>.</span>} columns={[
              { key: 'name', label: 'Name', render: (p) => <Link className="text-white hover:text-accent" to={`/projects/${p._id}`}>{p.name}</Link> },
              { key: 'status', label: 'Status', render: (p) => <StatusBadge status={p.status} /> },
              { key: 'pipe', label: 'Pipeline', render: (p) => <StatusBadge status={p.pipelineStatus} /> },
              { key: 'progress', label: 'Progress', className: 'w-40', render: (p) => <div className="flex items-center gap-2"><Progress value={p.progress.percent} /><span className="tabular-nums text-neutral-400">{p.progress.percent}%</span></div> },
            ]} />
          </Panel>
          <Panel title="Recent activity" bodyClass=""><ActivityFeed limit={40} /></Panel>
        </div>
      </div>
    </>
  );
}
