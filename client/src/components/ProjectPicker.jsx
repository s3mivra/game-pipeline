import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../lib/hooks.js';
import { inputCls } from './ui.jsx';

/** Project selector bound to ?project= so views are linkable. */
export function useProjectSelection() {
  const [params, setParams] = useSearchParams();
  const { data: projects } = useApi('/projects');
  const selected = params.get('project');
  useEffect(() => {
    if (!selected && projects?.length) setParams({ project: projects[0]._id }, { replace: true });
  }, [projects, selected, setParams]);
  return { projects, selected, select: (id) => setParams({ project: id }) };
}

export function ProjectPicker({ projects, selected, select }) {
  return (
    <select className={`${inputCls} w-64`} value={selected ?? ''} onChange={(e) => select(e.target.value)} aria-label="Project">
      {!projects?.length && <option value="">No projects</option>}
      {projects?.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
    </select>
  );
}
