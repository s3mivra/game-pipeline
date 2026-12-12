import { useApi, useLiveRefresh } from '../lib/hooks.js';
import { PageHeader, Panel, Empty, Loading, StatusBadge } from '../components/ui.jsx';
import { FileViewer } from '../components/FileBrowser.jsx';
import { ProjectPicker, useProjectSelection } from '../components/ProjectPicker.jsx';

function EnvStage({ id }) {
  const { data, loading, refresh } = useApi(`/projects/${id}/pipeline`);
  const shots = useApi(`/projects/${id}/files?path=screenshots`);
  useLiveRefresh(['task'], refresh);
  if (loading && !data) return <Loading />;
  const env = data.stages.find((s) => s.key === 'environment');
  const assets = data.stages.find((s) => s.key === 'assets');
  const envTask = env?.tasks[0];
  const done = envTask?.status === 'succeeded';
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {[assets, env].filter(Boolean).flatMap((s) => s.tasks).map((t) => (
          <div key={t._id} className="rounded border border-neutral-800 bg-neutral-900/60 p-3 text-xs"><div className="text-neutral-300">{t.title}</div><div className="mt-1"><StatusBadge status={t.status} /></div>{t.error && <div className="mt-1 text-[11px] text-red-300">{t.error.message}</div>}</div>
        ))}
      </div>
      {!done ? <Empty>The Environment stage has not completed for this project yet. Its outputs (layout data, world builder, notes) appear here once verified.</Empty> : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Panel title="WorldLayout.luau (data)"><FileViewer projectId={id} path="game/src/shared/WorldLayout.luau" /></Panel>
          <Panel title="Environment notes"><FileViewer projectId={id} path="docs/environment.md" /></Panel>
          <Panel title="WorldBuilder.server.luau" className="xl:col-span-2"><FileViewer projectId={id} path="game/src/server/WorldBuilder.server.luau" /></Panel>
        </div>
      )}
      <Panel title="Screenshots">
        {shots.data?.filter((f) => /\.(png|jpe?g)$/i.test(f.name)).length ? (
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{shots.data.filter((f) => /\.(png|jpe?g)$/i.test(f.name)).map((f) => <FileViewer key={f.path} projectId={id} path={f.path} />)}</div>
        ) : <Empty>No screenshots captured. In-world screenshots require Roblox Studio with the Studio MCP server connected (see Integrations).</Empty>}
      </Panel>
    </div>
  );
}

export default function EnvironmentBuilder() {
  const sel = useProjectSelection();
  return (
    <>
      <PageHeader title="Environment Builder" subtitle="Map layout, world builder and visual checks produced by the Environment Designer" actions={<ProjectPicker {...sel} />} />
      <div className="p-6">{sel.selected ? <EnvStage key={sel.selected} id={sel.selected} /> : <Empty>Create a project first.</Empty>}</div>
    </>
  );
}
