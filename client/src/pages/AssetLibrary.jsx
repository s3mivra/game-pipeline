import { useState } from 'react';
import { Sparkles, Trash2, GitBranch } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApi, useAction } from '../lib/hooks.js';
import { fmtTime, fmtBytes } from '../lib/format.js';
import { PageHeader, Panel, Loading, ErrorBanner, Button, Field, AuthImage, Empty, StatusBadge, inputCls } from '../components/ui.jsx';

const CATEGORIES = ['buildings', 'nature', 'furniture', 'weapons', 'characters', 'environment', 'decorations', 'props', 'ui', 'audio', 'animations'];
const GENERATORS = ['building', 'tree', 'rock', 'bush', 'table', 'chair', 'sword', 'barrel', 'crate', 'fence', 'lamp', 'character'];
const preview = (v) => v?.previewFile && `/library-file?path=${encodeURIComponent(v.previewFile)}`;

function parseParams(text) {
  if (!text.trim()) return {};
  const v = JSON.parse(text);
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Params must be a JSON object');
  return v;
}

function GenerateForm({ onDone }) {
  const [f, setF] = useState({ generator: 'tree', name: '', tags: '', params: '{ "style": "pine", "seed": 1 }', maxTris: 2000 });
  const { busy, error, run, clearError } = useAction();
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => {
      const r = await api('/assets/generate', { method: 'POST', body: { generator: f.generator, name: f.name, tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean), params: parseParams(f.params), maxTris: Number(f.maxTris) } });
      setMsg(r.reused ? `Identical asset already exists: reused ${r.asset.assetId}` : `Generated ${r.asset.assetId}`);
      onDone(r.asset.assetId);
    }); }}>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Generator"><select className={inputCls} value={f.generator} onChange={set('generator')}>{GENERATORS.map((g) => <option key={g}>{g}</option>)}</select></Field>
        <Field label="Name"><input required className={inputCls} value={f.name} onChange={set('name')} /></Field>
      </div>
      <Field label="Params (JSON)" hint="e.g. building: floors, width, depth, roof; tree: style, size, layers; any: seed, palette"><textarea rows={3} className={`${inputCls} font-mono`} value={f.params} onChange={set('params')} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Tags (comma separated)"><input className={inputCls} value={f.tags} onChange={set('tags')} /></Field>
        <Field label="Triangle budget"><input type="number" className={inputCls} value={f.maxTris} onChange={set('maxTris')} /></Field>
      </div>
      <ErrorBanner error={error} onClose={clearError} />
      {msg && <div className="text-xs text-green-400">{msg}</div>}
      <Button type="submit" variant="primary" icon={Sparkles} busy={busy}>Generate in Blender</Button>
    </form>
  );
}

function AssetDetail({ assetId, onChanged }) {
  const { data, error, loading, refresh } = useApi(`/assets/${assetId}`);
  const act = useAction();
  const [params, setParams] = useState('');
  const [msg, setMsg] = useState(null);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  const cur = data.versions[0];
  return (
    <div className="space-y-3 text-xs">
      {cur && preview(cur) && <AuthImage path={preview(cur)} alt={data.name} className="w-full rounded border border-neutral-800" />}
      <div><div className="text-sm font-semibold text-white">{data.name}</div><div className="font-mono text-[11px] text-neutral-500">{data.assetId}</div></div>
      {data.deletedAt && <StatusBadge status="cancelled" />}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-neutral-300">
        <dt className="text-neutral-500">Category</dt><dd>{data.category}</dd>
        <dt className="text-neutral-500">Generator</dt><dd className="font-mono">{data.generator?.name} {JSON.stringify(data.generator?.params)}</dd>
        <dt className="text-neutral-500">Dimensions</dt><dd>{cur && `${cur.dimensions.x} × ${cur.dimensions.y} × ${cur.dimensions.z} m`}</dd>
        <dt className="text-neutral-500">Polygons / tris</dt><dd>{cur?.polyCount} / {cur?.triCount}</dd>
        <dt className="text-neutral-500">Materials</dt><dd>{cur?.materials.join(', ')}</dd>
        <dt className="text-neutral-500">Blender</dt><dd>{cur?.blenderVersion}</dd>
        <dt className="text-neutral-500">Source</dt><dd className="break-all font-mono">{cur?.sourceFile}</dd>
        <dt className="text-neutral-500">Exports</dt><dd className="break-all font-mono">{cur?.exportFiles.map((f) => `${f.path} (${fmtBytes(f.bytes)})`).join(', ')}</dd>
        <dt className="text-neutral-500">Tags</dt><dd>{data.tags.join(', ') || '—'}</dd>
        <dt className="text-neutral-500">Used by</dt><dd>{data.projects.length} project(s)</dd>
      </dl>
      {cur?.validation?.warnings?.length > 0 && <ul className="space-y-1 text-amber-300">{cur.validation.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      <div>
        <div className="mb-1 text-[11px] uppercase tracking-wide text-neutral-500">Versions</div>
        <ul className="space-y-1">{data.versions.map((v) => <li key={v._id} className="flex justify-between text-neutral-400"><span>v{v.version} · {v.triCount} tris · {v.notes ?? ''}</span><span>{fmtTime(v.createdAt)}</span></li>)}</ul>
      </div>
      {!data.deletedAt && (
        <>
          <Field label="New version: param overrides (JSON)"><textarea rows={2} className={`${inputCls} font-mono`} value={params} onChange={(e) => setParams(e.target.value)} placeholder='{ "seed": 2 }' /></Field>
          <div className="flex gap-2">
            <Button icon={GitBranch} busy={act.busy} onClick={() => act.run(async () => { await api(`/assets/${assetId}/versions`, { method: 'POST', body: { params: parseParams(params), notes: 'manual revision' } }); setMsg('New version created; previous versions kept.'); refresh(); onChanged(); })}>Create new version</Button>
            <Button variant="danger" icon={Trash2} busy={act.busy} onClick={() => act.run(async () => { await api(`/assets/${assetId}`, { method: 'DELETE' }); setMsg('Deletion requested. Approve it under Approvals.'); })}>Request delete</Button>
          </div>
        </>
      )}
      <ErrorBanner error={act.error} onClose={act.clearError} />
      {msg && <div className="text-green-400">{msg}</div>}
    </div>
  );
}

export default function AssetLibrary() {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [sel, setSel] = useState(null);
  const qs = new URLSearchParams({ ...(q ? { q } : {}), ...(category ? { category } : {}) });
  const { data, error, loading, refresh } = useApi(`/assets?${qs}`);
  return (
    <>
      <PageHeader title="Asset Library" subtitle="Shared, versioned low-poly assets. Duplicates are detected by generator + params fingerprint." />
      <div className="grid grid-cols-1 gap-4 p-6 xl:grid-cols-3">
        <div className="space-y-3 xl:col-span-2">
          <div className="flex gap-2">
            <input className={`${inputCls} max-w-xs`} placeholder="Search name, description, tags" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className={`${inputCls} w-44`} value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
          </div>
          <ErrorBanner error={error} />
          {loading && !data ? <Loading /> : !data?.length ? <Empty>No assets match.</Empty> : (
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
              {data.map((a) => (
                <button key={a._id} type="button" onClick={() => setSel(a.assetId)} className={`overflow-hidden rounded border text-left ${sel === a.assetId ? 'border-accent' : 'border-neutral-800 hover:border-neutral-600'}`}>
                  {preview(a.current) ? <AuthImage path={preview(a.current)} alt={a.name} className="aspect-square w-full object-cover" /> : <div className="aspect-square bg-neutral-900" />}
                  <div className="p-2"><div className="truncate text-xs text-white">{a.name}</div><div className="text-[11px] text-neutral-500">{a.category} · {a.current?.triCount ?? '?'} tris · v{a.currentVersion}</div></div>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-4">
          <Panel title="Generate asset"><GenerateForm onDone={(id) => { refresh(); setSel(id); }} /></Panel>
          {sel && <Panel title="Details"><AssetDetail key={sel} assetId={sel} onChanged={refresh} /></Panel>}
        </div>
      </div>
    </>
  );
}
