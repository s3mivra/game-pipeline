import { useState } from 'react';
import { useApi, useLiveRefresh } from '../lib/hooks.js';
import { fmtTime, fmtDuration } from '../lib/format.js';
import { Table, StatusBadge, Loading, ErrorBanner } from './ui.jsx';

export function TestResults({ projectId }) {
  const { data, error, loading, refresh } = useApi(`/test-results?limit=200${projectId ? `&project=${projectId}` : ''}`);
  const [open, setOpen] = useState(null);
  useLiveRefresh(['testResult'], refresh);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  return (
    <Table rows={data} onRowClick={(r) => setOpen(open === r._id ? null : r._id)} empty="No test runs recorded yet. QA tasks record lint, format, unit and playtest results here." columns={[
      { key: 'createdAt', label: 'When', render: (r) => <span className="text-neutral-400">{fmtTime(r.createdAt)}</span> },
      ...(projectId ? [] : [{ key: 'project', label: 'Project', render: (r) => r.project?.name }]),
      { key: 'suite', label: 'Suite', render: (r) => (
        <div>
          <div className="text-white">{r.suite}</div>
          {open === r._id && (
            <div className="mt-2 space-y-2">
              {r.failures?.length > 0 && <ul className="space-y-1">{r.failures.map((f, i) => <li key={i} className="text-red-300">{f.file ? `${f.file}${f.line ? `:${f.line}` : ''} ` : ''}{f.name}: {f.message}</li>)}</ul>}
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded bg-neutral-950 p-2 font-mono text-[11px] text-neutral-300">{r.output || '(no output)'}</pre>
            </div>
          )}
        </div>
      ) },
      { key: 'kind', label: 'Kind', render: (r) => <span className="text-neutral-300">{r.kind}</span> },
      { key: 'status', label: 'Result', render: (r) => <StatusBadge status={r.status} /> },
      { key: 'counts', label: 'Passed / failed', render: (r) => <span className="tabular-nums"><span className="text-green-400">{r.passed}</span> / <span className={r.failed ? 'text-red-400' : 'text-neutral-400'}>{r.failed}</span></span> },
      { key: 'dur', label: 'Duration', render: (r) => <span className="text-neutral-400">{fmtDuration(r.durationMs)}</span> },
    ]} />
  );
}
