import { useState, useEffect } from 'react';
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

const KIT_EXAMPLES = {
  Coin: 'coin(1)',
  Checkpoint: 'checkpoint(3)',
  'Start island': 'floating_island(8) + spawn_pad(3) | move(0,1,0)',
  Hazard: 'spinner(9) + spike_strip(4) | move(0,0,4)',
  Custom: 'cyl(1, .25, 20) | bevel(.06) | rot(90,0,0) | color(gold)\n+ star(5, .55, .25, .1) | rot(90,0,0) | move(0,0,.15) | color(accent) | mirror(z)',
};
const KIT_HINT = 'Prefabs: coin gem heart key star_pickup trophy chest platform floating_island checkpoint spawn_pad finish_arch jump_pad ramp stairs pillar wall door fence bridge spike spike_strip spinner hazard_block lava_pool tree_round tree_pine bush rock flower cloud crate barrel lamp_post sign flag mushroom vase potion torch bench well portal, e.g. coin(1). Shapes: lathe(seg, r,y, ...) capsule(r,h) box(w,h,d) cyl(r,h,seg) cone(r1,r2,h,seg) prism(n,r,h) sphere(r,detail) torus(R,r) wedge(w,h,d) star(n,rOut,rIn,h). Changes: | move | rot | scale | color(slot or #hex) | bevel | array | ring | mirror | jitter. Join parts with +. Studs, Y up.';

function parsePalette(text) {
  const v = parseParams(text);
  for (const [k, c] of Object.entries(v)) if (typeof c !== 'string' || !(k === 'theme' ? /^[a-z]+$/.test(c) : /^#[0-9a-f]{6}$/i.test(c))) throw new Error(k === 'theme' ? 'theme must be a theme name' : `Palette "${k}" must be "#rrggbb"`);
  return v;
}

/** Debounced server-side render of a recipe; nothing is saved. */
function useKitPreview(recipe, paletteText, maxTris) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!recipe.trim()) { setState(null); return undefined; }
    let palette;
    try { palette = parsePalette(paletteText); } catch (err) { setState({ ok: false, error: err.message }); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      api('/assets/kit/preview', { method: 'POST', body: { recipe, palette } })
        .then((r) => live && setState(r))
        .catch((err) => live && setState({ ok: false, error: err.message }));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [recipe, paletteText]);
  const over = state?.ok && state.tris > Number(maxTris);
  return { ...state, over };
}

function KitPreview({ p }) {
  if (!p) return <div className="flex aspect-square items-center justify-center rounded border border-dashed border-neutral-800 text-xs text-neutral-600">Preview</div>;
  if (!p.ok) return <div className="rounded border border-red-900 bg-red-950/40 p-2 font-mono text-[11px] text-red-300">{p.error}</div>;
  return (
    <div className="space-y-1">
      <img src={p.png} alt="Recipe preview" className="w-full rounded border border-neutral-800" />
      <div className={`text-[11px] ${p.over ? 'text-red-400' : 'text-neutral-400'}`}>
        {p.tris} tris · {p.dimensions.x} × {p.dimensions.y} × {p.dimensions.z} studs · {p.stats.parts} parts · {p.stats.colors} colours{p.stats.culledFaces ? ` · ${p.stats.culledFaces} hidden faces removed` : ''}{p.over ? ' · over budget' : ''}
      </div>
      {p.warnings?.length > 0 && <ul className="text-[11px] text-amber-300">{p.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
    </div>
  );
}

function GenerateForm({ onDone }) {
  const [mode, setMode] = useState('kit');
  const [f, setF] = useState({ generator: 'tree', name: '', tags: '', params: '{ "style": "pine", "seed": 1 }', maxTris: 2000, recipe: KIT_EXAMPLES.Coin, palette: '', category: 'props' });
  const { busy, error, run, clearError } = useAction();
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const kit = useKitPreview(mode === 'kit' ? f.recipe : '', f.palette, f.maxTris);
  const tags = () => f.tags.split(',').map((t) => t.trim()).filter(Boolean);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => {
      const palette = mode === 'kit' ? parsePalette(f.palette) : null;
      const body = mode === 'kit'
        ? { generator: 'kit', name: f.name, category: f.category, tags: tags(), params: { recipe: f.recipe, ...(Object.keys(palette).length ? { palette } : {}) }, maxTris: Number(f.maxTris) }
        : { generator: f.generator, name: f.name, tags: tags(), params: parseParams(f.params), maxTris: Number(f.maxTris) };
      const r = await api('/assets/generate', { method: 'POST', body });
      setMsg(r.reused ? `Identical asset already exists: reused ${r.asset.assetId}` : `Generated ${r.asset.assetId}`);
      onDone(r.asset.assetId);
    }); }}>
      <div className="flex gap-1 rounded border border-neutral-800 p-0.5 text-xs">
        {[['kit', 'Kit recipe'], ['preset', 'Blender preset']].map(([k, label]) => (
          <button key={k} type="button" onClick={() => setMode(k)} className={`flex-1 rounded px-2 py-1 ${mode === k ? 'bg-neutral-700 text-white' : 'text-neutral-400 hover:text-white'}`}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {mode === 'kit'
          ? <Field label="Category"><select className={inputCls} value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          : <Field label="Generator"><select className={inputCls} value={f.generator} onChange={set('generator')}>{GENERATORS.map((g) => <option key={g}>{g}</option>)}</select></Field>}
        <Field label="Name"><input required className={inputCls} value={f.name} onChange={set('name')} /></Field>
      </div>
      {mode === 'kit' ? (
        <>
          <div className="flex flex-wrap gap-1">
            {Object.keys(KIT_EXAMPLES).map((k) => <button key={k} type="button" onClick={() => setF((s) => ({ ...s, recipe: KIT_EXAMPLES[k], name: s.name || k }))} className="rounded border border-neutral-800 px-2 py-0.5 text-[11px] text-neutral-400 hover:border-neutral-600 hover:text-white">{k}</button>)}
          </div>
          <Field label="Recipe" hint={KIT_HINT}><textarea rows={6} spellCheck={false} className={`${inputCls} font-mono text-[11px]`} value={f.recipe} onChange={set('recipe')} /></Field>
          <Field label="Palette (JSON, optional)" hint='Theme and colours, e.g. { "theme": "candy", "accent": "#ff5a4e" }. Themes: classic candy forest desert snow lava scifi spooky ocean'><input className={`${inputCls} font-mono`} value={f.palette} onChange={set('palette')} placeholder='{ "theme": "candy" }' /></Field>
          <KitPreview p={kit} />
        </>
      ) : (
        <Field label="Params (JSON)" hint="e.g. building: floors, width, depth, roof; tree: style, size, layers; any: seed, palette"><textarea rows={3} className={`${inputCls} font-mono`} value={f.params} onChange={set('params')} /></Field>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Tags (comma separated)"><input className={inputCls} value={f.tags} onChange={set('tags')} /></Field>
        <Field label="Triangle budget"><input type="number" className={inputCls} value={f.maxTris} onChange={set('maxTris')} /></Field>
      </div>
      <ErrorBanner error={error} onClose={clearError} />
      {msg && <div className="text-xs text-green-400">{msg}</div>}
      <Button type="submit" variant="primary" icon={Sparkles} busy={busy} disabled={mode === 'kit' && (!kit?.ok || kit.over)}>{mode === 'kit' ? 'Create asset' : 'Generate in Blender'}</Button>
    </form>
  );
}

function AssetDetail({ assetId, onChanged }) {
  const { data, error, loading, refresh } = useApi(`/assets/${assetId}`);
  const act = useAction();
  const [params, setParams] = useState('');
  const [recipe, setRecipe] = useState(null);
  const [msg, setMsg] = useState(null);
  const isKit = data?.generator?.name === 'kit';
  const editing = recipe ?? data?.generator?.params?.recipe ?? '';
  const kit = useKitPreview(isKit && recipe != null ? recipe : '', JSON.stringify(data?.generator?.params?.palette ?? {}), 20000);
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
        <dt className="text-neutral-500">Generator</dt><dd className="break-all font-mono">{isKit ? 'kit recipe' : `${data.generator?.name} ${JSON.stringify(data.generator?.params)}`}</dd>
        <dt className="text-neutral-500">Dimensions</dt><dd>{cur && `${cur.dimensions.x} × ${cur.dimensions.y} × ${cur.dimensions.z} ${isKit ? 'studs' : 'm'}`}</dd>
        <dt className="text-neutral-500">Polygons / tris</dt><dd>{cur?.polyCount} / {cur?.triCount}</dd>
        <dt className="text-neutral-500">Materials</dt><dd>{cur?.materials.join(', ')}</dd>
        <dt className="text-neutral-500">{isKit ? 'Builder' : 'Blender'}</dt><dd>{cur?.blenderVersion}{cur?.stats?.buildMs ? ` (${cur.stats.buildMs} ms)` : ''}</dd>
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
          {isKit ? (
            <>
              <Field label="Recipe (edit to create a new version)" hint={KIT_HINT}><textarea rows={6} spellCheck={false} className={`${inputCls} font-mono text-[11px]`} value={editing} onChange={(e) => setRecipe(e.target.value)} /></Field>
              {recipe != null && recipe !== data.generator.params.recipe && <KitPreview p={kit} />}
            </>
          ) : (
            <Field label="New version: param overrides (JSON)"><textarea rows={2} className={`${inputCls} font-mono`} value={params} onChange={(e) => setParams(e.target.value)} placeholder='{ "seed": 2 }' /></Field>
          )}
          <div className="flex gap-2">
            <Button icon={GitBranch} busy={act.busy} disabled={isKit && (recipe == null || recipe === data.generator.params.recipe || !kit?.ok)} onClick={() => act.run(async () => {
              const body = isKit ? { params: { recipe }, notes: 'recipe revision' } : { params: parseParams(params), notes: 'manual revision' };
              await api(`/assets/${assetId}/versions`, { method: 'POST', body });
              setRecipe(null); setMsg('New version created; previous versions kept.'); refresh(); onChanged();
            })}>Create new version</Button>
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
      <PageHeader title="Asset Library" subtitle="Shared, versioned low-poly assets. Kit recipes build in milliseconds; identical recipes or params are reused, not rebuilt." />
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
