import { useApi, useLiveRefresh } from '../lib/hooks.js';
import { PageHeader, Empty } from '../components/ui.jsx';
import { PipelineBoard, PipelineControls } from '../components/PipelineBoard.jsx';
import { ProjectPicker, useProjectSelection } from '../components/ProjectPicker.jsx';

function Controls({ id }) {
  const { data, refresh } = useApi(`/projects/${id}`);
  useLiveRefresh(['pipeline'], refresh);
  return data ? <PipelineControls project={data} onChange={refresh} /> : null;
}

export default function Pipeline() {
  const sel = useProjectSelection();
  return (
    <>
      <PageHeader title="Pipeline" subtitle="Persistent DAG of stages and tasks: dependencies, retries, locks, approvals" actions={<><ProjectPicker {...sel} />{sel.selected && <Controls id={sel.selected} />}</>} />
      <div className="p-6">{sel.selected ? <PipelineBoard key={sel.selected} projectId={sel.selected} /> : <Empty>Create a project to see its pipeline.</Empty>}</div>
    </>
  );
}
