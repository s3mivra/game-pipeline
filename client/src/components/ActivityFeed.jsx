import { useEffect, useState } from 'react';
import { useApi, useLive } from '../lib/hooks.js';
import { fmtTime } from '../lib/format.js';
import { Empty, Loading } from './ui.jsx';

const LEVEL = { error: 'text-red-400', warn: 'text-amber-300', info: 'text-neutral-300', debug: 'text-neutral-500' };

export function ActivityFeed({ projectId, limit = 50, level, className = 'max-h-96' }) {
  const qs = new URLSearchParams({ limit: String(limit), ...(projectId ? { project: projectId } : {}), ...(level ? { level } : {}) });
  const { data, loading } = useApi(`/activity?${qs}`);
  const [items, setItems] = useState([]);
  useEffect(() => { if (data) setItems(data); }, [data]);
  useLive(['activity'], (_e, entry) => {
    if (projectId && String(entry.project) !== String(projectId)) return;
    if (level && entry.level !== level) return;
    setItems((prev) => [entry, ...prev].slice(0, limit));
  });
  if (loading && !items.length) return <Loading />;
  if (!items.length) return <Empty>No activity recorded yet.</Empty>;
  return (
    <ul className={`divide-y divide-neutral-800/60 overflow-y-auto font-mono text-[11px] ${className}`}>
      {items.map((a) => (
        <li key={a._id} className="flex gap-3 px-4 py-1.5">
          <span className="shrink-0 text-neutral-500">{fmtTime(a.createdAt)}</span>
          <span className="w-32 shrink-0 truncate text-neutral-500">{a.source}</span>
          <span className={LEVEL[a.level] ?? 'text-neutral-300'}>{a.message}</span>
        </li>
      ))}
    </ul>
  );
}
