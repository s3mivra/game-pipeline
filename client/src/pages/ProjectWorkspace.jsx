import { useState } from 'react';
import { useParams, useSearchParams, useLocation } from 'react-router-dom';
import { FolderOpen, Save } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApi, useAction, useLiveRefresh } from '../lib/hooks.js';
import { fmtTime } from '../lib/format.js';
import { ProjectUsage } from '../components/Usage.jsx';
import { PageHeader, Panel, Tabs, Loading, ErrorBanner, StatusBadge, Button, Field, Table, AuthImage, inputCls } from '../components/ui.jsx';
import { PipelineBoard, PipelineControls } from '../components/PipelineBoard.jsx';
import { FileBrowser } from '../components/FileBrowser.jsx';
import { TestResults } from '../components/TestResults.jsx';
import { ActivityFeed } from '../components/ActivityFeed.jsx';
import { ReferenceSamples } from '../components/ReferenceSamples.jsx';
import { openProjectDir } from './Projects.jsx';

function ProjectAssets({ projectId }) {
  const { data, error, loading } = useApi(`/assets?project=${projectId}`);
  if (loading) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  if (!data.length) return <p className="text-xs text-neutral-500">No assets linked yet. The Asset Generation stage registers them.</p>;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
      {data.map((a) => (
        <div key={a._id} className="rounded border border-neutral-800 bg-neutral-950">
          {a.current?.previewFile && <AuthImage path={`/library-file?path=${encodeURIComponent(a.current.previewFile)}`} alt={a.name} className="aspect-square w-full object-cover" />}
          <div className="p-2 text-xs"><div className="text-white">{a.name}</div><div className="text-[11px] text-neutral-500">{a.category} · {a.current?.triCount} tris · v{a.currentVersion}</div></div>
        </div>
      ))}
    </div>
  );
}

function ProjectSettings({ project, onSaved }) {
  const [f, setF] = useState({ name: project.name, concept: project.concept, genre: project.genre ?? '', visualStyle: project.visualStyle ?? '', targetAudience: project.targetAudience ?? '', mechanics: (project.mechanics ?? []).join('\n'), maxTaskAttempts: project.production?.maxTaskAttempts ?? 2, maxTriangles: project.assetSettings?.maxTriangles ?? 2000 });
  const { busy, error, run, clearError } = useAction();
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value }));
  const save = () => run(async () => {
    await api(`/projects/${project._id}`, { method: 'PATCH', body: { name: f.name, concept: f.concept, genre: f.genre, visualStyle: f.visualStyle, targetAudience: f.targetAudience, mechanics: f.mechanics.split('\n').map((x) => x.trim()).filter(Boolean), production: { maxTaskAttempts: f.maxTaskAttempts }, assetSettings: { maxTriangles: f.maxTriangles } } });
    onSaved();
  });
  const ro = project.status === 'archived';
  return (
    <div className="max-w-3xl space-y-3">
      <div className="grid grid-cols-2 gap-3"><Field label="Name"><input disabled={ro} className={inputCls} value={f.name} onChange={set('name')} /></Field><Field label="Genre"><input disabled={ro} className={inputCls} value={f.genre} onChange={set('genre')} /></Field></div>
      <Field label="Concept"><textarea disabled={ro} rows={4} className={inputCls} value={f.concept} onChange={set('concept')} /></Field>
      <Field label="Mechanics (one per line)"><textarea disabled={ro} rows={4} className={inputCls} value={f.mechanics} onChange={set('mechanics')} /></Field>
      <Field label="Visual style"><textarea disabled={ro} rows={2} className={inputCls} value={f.visualStyle} onChange={set('visualStyle')} /></Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Target audience"><input disabled={ro} className={inputCls} value={f.targetAudience} onChange={set('targetAudience')} /></Field>
        <Field label="Max attempts per task"><input disabled={ro} type="number" min={1} max={5} className={inputCls} value={f.maxTaskAttempts} onChange={set('maxTaskAttempts')} /></Field>
        <Field label="Triangle budget"><input disabled={ro} type="number" min={50} max={20000} className={inputCls} value={f.maxTriangles} onChange={set('maxTriangles')} /></Field>
      </div>
      <ErrorBanner error={error} onClose={clearError} />
      <Button variant="primary" icon={Save} busy={busy} disabled={ro} onClick={save}>Save</Button>
      <p className="text-[11px] text-neutral-500">Saved changes are written to project.json; agents read it on their next task.</p>
    </div>
  );
}

function Builds({ projectId }) {
  const { data, loading } = useApi(`/builds?project=${projectId}`);
  if (loading) return <Loading />;
  return <Table rows={data} empty="No builds yet." columns={[
    { key: 'label', label: 'Build', render: (b) => <span className="text-white">{b.label}</span> },
    { key: 'status', label: 'Status', render: (b) => <StatusBadge status={b.status} /> },
    { key: 'file', label: 'File', render: (b) => <span className="font-mono text-neutral-400">{b.outputFile}</span> },
    { key: 'commit', label: 'Commit', render: (b) => <span className="font-mono text-neutral-500">{b.gitCommit?.slice(0, 10)}</span> },
    { key: 'approval', label: 'Publish approval', render: (b) => (b.approval ? <StatusBadge status={b.approval.status} /> : <span className="text-neutral-500">—</span>) },
    { key: 'at', label: 'Created', render: (b) => fmtTime(b.createdAt) },
  ]} />;
}

export default function ProjectWorkspace() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const location = useLocation();
  const [tab, setTab] = useState(search.get('tab') ?? 'pipeline');
  const [notice, setNotice] = useState(location.state?.notice ?? null);
  const { data: p, error, loading, refresh } = useApi(`/projects/${id}`);
  useLiveRefresh(['pipeline', 'task'], refresh, 800);
  if (loading && !p) return <Loading />;
  if (error) return <div className="p-6"><ErrorBanner error={error} /></div>;
  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-2">{p.name} <StatusBadge status={p.status} /></span>}
        subtitle={<span className="font-mono">{p.directory}</span>}
        actions={<>{window.semivra && <Button icon={FolderOpen} onClick={() => openProjectDir(p._id)}>Open folder</Button>}<PipelineControls project={p} onChange={refresh} /></>}
      />
      <Tabs value={tab} onChange={setTab} tabs={[{ key: 'pipeline', label: 'Pipeline' }, { key: 'docs', label: 'Documents' }, { key: 'reports', label: 'Reports' }, { key: 'code', label: 'Game code' }, { key: 'references', label: 'References' }, { key: 'assets', label: 'Assets' }, { key: 'tests', label: 'Tests' }, { key: 'builds', label: 'Builds' }, { key: 'history', label: 'History' }, { key: 'usage', label: 'Usage' }, { key: 'settings', label: 'Settings' }]} />
      <div className="p-6">
        {notice && <div className="mb-4"><ErrorBanner error={{ message: notice }} onClose={() => setNotice(null)} /></div>}
        {tab === 'pipeline' && <PipelineBoard projectId={id} />}
        {tab === 'usage' && <ProjectUsage projectId={id} />}
        {tab === 'docs' && <FileBrowser projectId={id} root="docs" />}
        {tab === 'reports' && <FileBrowser projectId={id} root="reports" />}
        {tab === 'code' && <FileBrowser projectId={id} root="game" />}
        {tab === 'references' && <ReferenceSamples projectId={id} readOnly={p.status === 'archived'} />}
        {tab === 'assets' && <ProjectAssets projectId={id} />}
        {tab === 'tests' && <Panel bodyClass=""><TestResults projectId={id} /></Panel>}
        {tab === 'builds' && <Panel bodyClass=""><Builds projectId={id} /></Panel>}
        {tab === 'history' && <Panel bodyClass=""><ActivityFeed projectId={id} limit={300} className="max-h-[70vh]" /></Panel>}
        {tab === 'settings' && <ProjectSettings project={p} onSaved={refresh} />}
      </div>
    </>
  );
}
