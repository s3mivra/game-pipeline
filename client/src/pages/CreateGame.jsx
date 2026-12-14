import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Rocket } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAction, useApi } from '../lib/hooks.js';
import { EstimateView } from '../components/Usage.jsx';
import { TEMPLATES } from '../lib/templates.js';
import { PageHeader, Panel, Field, Button, ErrorBanner, inputCls } from '../components/ui.jsx';
import { ModelEffortPicker } from '../components/ModelEffortPicker.jsx';
import { ReferenceDraft } from '../components/ReferenceSamples.jsx';
import { uploadDrafts } from '../lib/references.js';

const DEFAULT_PLAYERS = { coop: 12, pvp: 16, mmo: 50 };
const DEFAULT_STYLE = 'Low-poly stylized, flat shading, simple geometry, consistent colors, minimal textures, reusable materials, optimized polygon counts';

export default function CreateGame() {
  const nav = useNavigate();
  const { busy, error, run, clearError } = useAction();
  const [refs, setRefs] = useState({ files: [], links: [] });
  const [f, setF] = useState({
    name: '', concept: '', template: 'simulator', genre: TEMPLATES.simulator.genre, visualStyle: DEFAULT_STYLE,
    mechanics: TEMPLATES.simulator.mechanics.join('\n'), targetAudience: TEMPLATES.simulator.audience,
    mpMode: 'coop', maxPlayers: 12, maxTaskAttempts: 2, agentModel: '', agentEffort: '', maxTriangles: 2000, reuseFirst: true, fbx: true, obj: true, startPipeline: true,
  });
  const mechanicsCount = f.mechanics.split('\n').filter((m) => m.trim()).length;
  const estQs = new URLSearchParams(Object.entries({
    model: f.agentModel, effort: f.agentEffort, mechanics: mechanicsCount, references: refs.files.length + refs.links.length,
    maxAttempts: f.maxTaskAttempts, multiplayer: f.mpMode,
  }).filter(([, v]) => v !== '' && v != null)).toString();
  const estimate = useApi(`/usage/estimate${estQs ? `?${estQs}` : ''}`);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Number(e.target.value) : e.target.value }));
  const pickTemplate = (t) => setF((s) => ({ ...s, template: t, genre: TEMPLATES[t].genre || s.genre, mechanics: TEMPLATES[t].mechanics.length ? TEMPLATES[t].mechanics.join('\n') : s.mechanics, targetAudience: TEMPLATES[t].audience || s.targetAudience }));

  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const body = {
        name: f.name, concept: f.concept, template: f.template, genre: f.genre || undefined, visualStyle: f.visualStyle,
        mechanics: f.mechanics.split('\n').map((m) => m.trim()).filter(Boolean), targetAudience: f.targetAudience || undefined,
        multiplayer: { mode: f.mpMode, maxPlayers: f.maxPlayers },
        production: { maxTaskAttempts: f.maxTaskAttempts, ...(f.agentModel ? { agentModel: f.agentModel } : {}), ...(f.agentEffort ? { agentEffort: f.agentEffort } : {}) },
        assetSettings: { maxTriangles: f.maxTriangles, reuseFirst: f.reuseFirst, exportFormats: [f.fbx && 'fbx', f.obj && 'obj'].filter(Boolean) },
        // Start only after the references are in place, so the first agent run sees them.
        startPipeline: false,
      };
      const p = await api('/projects', { method: 'POST', body });
      const failures = await uploadDrafts(p._id, refs);
      if (failures.length) {
        nav(`/projects/${p._id}?tab=references`, { state: { notice: `Project created, pipeline not started: ${failures.length} reference(s) failed. ${failures.join('; ')}` } });
        return;
      }
      if (f.startPipeline) await api(`/projects/${p._id}/pipeline/start`, { method: 'POST' });
      nav(`/projects/${p._id}`);
    });
  };

  return (
    <>
      <PageHeader title="Create Game" subtitle="Creates the project directory, initialises Git and the 9-stage pipeline, then (optionally) starts production" />
      <form onSubmit={submit} className="grid grid-cols-1 gap-4 p-6 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Panel title="Template">
            <div className="grid grid-cols-4 gap-2">
              {Object.keys(TEMPLATES).map((t) => (
                <button key={t} type="button" onClick={() => pickTemplate(t)} className={`rounded border px-3 py-2 text-left text-xs capitalize ${f.template === t ? 'border-accent bg-accent/10 text-white' : 'border-neutral-800 text-neutral-300 hover:border-neutral-600'}`}>{t}</button>
              ))}
            </div>
          </Panel>
          <Panel title="Game">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Game name"><input required maxLength={120} className={inputCls} value={f.name} onChange={set('name')} placeholder="Lumber Valley" /></Field>
                <Field label="Genre"><input maxLength={80} className={inputCls} value={f.genre} onChange={set('genre')} /></Field>
              </div>
              <Field label="Game concept" hint="At least 10 characters. The Game Director turns this into the GDD."><textarea required minLength={10} maxLength={8000} rows={5} className={inputCls} value={f.concept} onChange={set('concept')} /></Field>
              <Field label="Gameplay mechanics" hint="One per line"><textarea rows={5} className={inputCls} value={f.mechanics} onChange={set('mechanics')} /></Field>
              <Field label="Visual style"><textarea rows={2} maxLength={2000} className={inputCls} value={f.visualStyle} onChange={set('visualStyle')} /></Field>
              <div className="grid grid-cols-3 gap-3">
                <Field label="Platform"><input className={inputCls} value="Roblox" disabled /></Field>
                <Field label="Multiplayer"><select className={inputCls} value={f.mpMode} onChange={(e) => { const mode = e.target.value; setF((s) => ({ ...s, mpMode: mode, maxPlayers: mode === 'single' ? 1 : s.mpMode === 'single' ? DEFAULT_PLAYERS[mode] : s.maxPlayers })); }}><option value="single">Single player</option><option value="coop">Co-op</option><option value="pvp">PvP</option><option value="mmo">Large server</option></select></Field>
                <Field label="Max players" hint={f.mpMode === 'single' ? 'Single player is always 1' : undefined}><input type="number" min={f.mpMode === 'single' ? 1 : 2} max={700} className={`${inputCls} disabled:opacity-50`} value={f.maxPlayers} disabled={f.mpMode === 'single'} onChange={set('maxPlayers')} /></Field>
              </div>
              <Field label="Target audience"><input maxLength={300} className={inputCls} value={f.targetAudience} onChange={set('targetAudience')} /></Field>
            </div>
          </Panel>
          <ReferenceDraft value={refs} onChange={setRefs} />
        </div>
        <div className="space-y-4">
          <Panel title="Production">
            <div className="space-y-3">
              <Field label="Max attempts per task" hint="Bounded retries; failures beyond this block the pipeline"><input type="number" min={1} max={5} className={inputCls} value={f.maxTaskAttempts} onChange={set('maxTaskAttempts')} /></Field>
              <Field label="Agent model and effort (optional)" hint="Overrides the global and per-role settings for every agent in this project. Leave blank to use them."><ModelEffortPicker inheritLabel="default" value={{ model: f.agentModel, effort: f.agentEffort }} onChange={(v) => setF((s) => ({ ...s, agentModel: v.model ?? '', agentEffort: v.effort ?? '' }))} /></Field>
              <label className="flex items-center gap-2 text-xs text-neutral-300"><input type="checkbox" checked={f.startPipeline} onChange={set('startPipeline')} /> Start the pipeline immediately</label>
            </div>
          </Panel>
          <Panel title="Estimated usage">
            {estimate.data ? <EstimateView estimate={estimate.data} compact onChecked={estimate.refresh} /> : <p className="text-xs text-neutral-500">{estimate.error ? estimate.error.message : 'Estimating…'}</p>}
          </Panel>
          <Panel title="Asset generation">
            <div className="space-y-3">
              <Field label="Triangle budget per asset"><input type="number" min={50} max={20000} className={inputCls} value={f.maxTriangles} onChange={set('maxTriangles')} /></Field>
              <label className="flex items-center gap-2 text-xs text-neutral-300"><input type="checkbox" checked={f.reuseFirst} onChange={set('reuseFirst')} /> Reuse library assets first</label>
              <div className="flex gap-4 text-xs text-neutral-300">
                <label className="flex items-center gap-2"><input type="checkbox" checked={f.fbx} onChange={set('fbx')} /> FBX</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={f.obj} onChange={set('obj')} /> OBJ</label>
              </div>
            </div>
          </Panel>
          <ErrorBanner error={error} onClose={clearError} />
          <Button type="submit" variant="primary" icon={Rocket} busy={busy} className="w-full justify-center py-2">Create project</Button>
        </div>
      </form>
    </>
  );
}
