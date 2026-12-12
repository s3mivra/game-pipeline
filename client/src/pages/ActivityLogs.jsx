import { useState } from 'react';
import { PageHeader, Panel, inputCls } from '../components/ui.jsx';
import { ActivityFeed } from '../components/ActivityFeed.jsx';
import { useApi } from '../lib/hooks.js';

export default function ActivityLogs() {
  const [level, setLevel] = useState('');
  const [project, setProject] = useState('');
  const { data: projects } = useApi('/projects?includeArchived=1');
  return (
    <>
      <PageHeader title="Activity Logs" subtitle="Persistent, append-only record of everything the studio did" actions={<>
        <select className={`${inputCls} w-48`} value={project} onChange={(e) => setProject(e.target.value)}><option value="">All projects</option>{projects?.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select>
        <select className={`${inputCls} w-32`} value={level} onChange={(e) => setLevel(e.target.value)}><option value="">All levels</option><option>info</option><option>warn</option><option>error</option></select>
      </>} />
      <div className="p-6"><Panel bodyClass=""><ActivityFeed key={`${level}${project}`} level={level || undefined} projectId={project || undefined} limit={500} className="max-h-[75vh]" /></Panel></div>
    </>
  );
}
