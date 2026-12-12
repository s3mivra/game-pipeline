import { RefreshCw } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApi, useAction, useLiveRefresh } from '../lib/hooks.js';
import { fmtRel } from '../lib/format.js';
import { PageHeader, StatusBadge, Button, ErrorBanner, Loading } from '../components/ui.jsx';

export default function Integrations() {
  const { data, error, loading, refresh } = useApi('/integrations');
  const all = useAction();
  const one = useAction();
  useLiveRefresh(['integration'], refresh, 200);
  return (
    <>
      <PageHeader title="Integrations" subtitle="Detected from your machine on every check. Nothing is reported as connected unless the check succeeded." actions={<Button variant="primary" icon={RefreshCw} busy={all.busy} onClick={() => all.run(async () => { await api('/integrations/check', { method: 'POST' }); refresh(); })}>Run diagnostics</Button>} />
      <div className="space-y-3 p-6">
        <ErrorBanner error={error ?? all.error ?? one.error} />
        {loading && !data ? <Loading /> : (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {data.map((i) => (
              <div key={i.key} className="rounded border border-neutral-800 bg-neutral-900/60 p-3 text-xs">
                <div className="flex items-center justify-between"><span className="font-semibold text-white">{i.name}</span><StatusBadge status={i.status} /></div>
                <dl className="mt-2 grid grid-cols-3 gap-y-1 text-neutral-300">
                  <dt className="text-neutral-500">Version</dt><dd className="col-span-2 break-all font-mono">{i.version ?? '—'}</dd>
                  <dt className="text-neutral-500">Path</dt><dd className="col-span-2 break-all font-mono">{i.path ?? '—'}</dd>
                  <dt className="text-neutral-500">Last success</dt><dd className="col-span-2">{fmtRel(i.lastConnectedAt)}</dd>
                  <dt className="text-neutral-500">Checked</dt><dd className="col-span-2">{fmtRel(i.lastCheckedAt)}</dd>
                  {i.config && <><dt className="text-neutral-500">Config</dt><dd className="col-span-2 break-all font-mono text-[11px]">{JSON.stringify(i.config)}</dd></>}
                </dl>
                {i.diagnostics?.length > 0 && <ul className="mt-2 space-y-1">{i.diagnostics.map((d, k) => <li key={k} className={d.level === 'error' ? 'text-red-300' : 'text-amber-300'}>{d.message}</li>)}</ul>}
                <Button size="sm" className="mt-2" icon={RefreshCw} busy={one.busy} onClick={() => one.run(async () => { await api(`/integrations/${i.key}/check`, { method: 'POST' }); refresh(); })}>Reconnect / recheck</Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
