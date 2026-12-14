import { useEffect, useState } from 'react';
import { Save, Pause, Play } from 'lucide-react';
import { api } from '../lib/api.js';
import { useApi, useAction } from '../lib/hooks.js';
import { PageHeader, Panel, Field, Button, ErrorBanner, Loading, inputCls } from '../components/ui.jsx';
import { ModelEffortPicker } from '../components/ModelEffortPicker.jsx';
import { AGENT_ROLES } from '../lib/agentOptions.js';

const PATHS = [
  ['blender', 'Blender executable', 'e.g. C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe. Blank: auto-detect.'],
  ['blenderPython', 'Python with bpy module (alternative)', 'Used instead of Blender when set (pip install bpy).'],
  ['robloxStudio', 'Roblox Studio executable', 'Blank: auto-detect under %LOCALAPPDATA%\\Roblox\\Versions.'],
  ['rojo', 'Rojo', 'Blank: use PATH.'], ['selene', 'Selene', 'Blank: use PATH.'], ['stylua', 'StyLua', 'Blank: use PATH.'],
];

export default function Settings() {
  const { data, error, loading, refresh } = useApi('/settings');
  const engine = useApi('/engine');
  const [f, setF] = useState(null);
  const save = useAction();
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (data) setF(structuredClone(data)); }, [data]);
  if (loading || !f) return <Loading />;
  const setPath = (k) => (e) => setF((s) => ({ ...s, paths: { ...s.paths, [k]: e.target.value } }));
  return (
    <>
      <PageHeader title="Settings" subtitle={engine.data ? `Data root: ${engine.data.dataRoot}` : ''} />
      <div className="grid max-w-5xl grid-cols-1 gap-4 p-6 lg:grid-cols-2">
        <Panel title="Tool paths">
          <div className="space-y-3">{PATHS.map(([k, label, hint]) => <Field key={k} label={label} hint={hint}><input className={`${inputCls} font-mono`} value={f.paths?.[k] ?? ''} onChange={setPath(k)} /></Field>)}</div>
        </Panel>
        <div className="space-y-4">
          <Panel title="Agents">
            <div className="space-y-3">
              <Field label="Permission mode" hint="acceptEdits lets agents edit files inside the project; Bash is limited to the per-role allowlist."><select className={inputCls} value={f.agents?.permissionMode ?? 'acceptEdits'} onChange={(e) => setF((s) => ({ ...s, agents: { ...s.agents, permissionMode: e.target.value } }))}><option value="acceptEdits">acceptEdits</option><option value="default">default (edits need pre-approval)</option><option value="plan">plan (read-only)</option></select></Field>
              <Field label="Model and effort for every role" hint="Overrides the per-role settings below for all agents (a project's own setting still wins). Blank uses the per-role settings. Lower effort and smaller models use less of your plan's limits."><ModelEffortPicker inheritLabel="per role" value={{ model: f.agents?.model, effort: f.agents?.effort }} onChange={(v) => setF((s) => ({ ...s, agents: { ...s.agents, ...v } }))} /></Field>
              <div>
                <p className="mb-1 text-xs text-neutral-400">Per-role settings (used where the setting above and the project's own are blank)</p>
                <div className="space-y-1.5">{AGENT_ROLES.map((role) => (
                  <div key={role} className="grid grid-cols-[150px_1fr] items-center gap-2">
                    <span className="font-mono text-[11px] text-neutral-300">{role}</span>
                    <ModelEffortPicker value={f.agents?.roles?.[role] ?? {}} onChange={(v) => setF((s) => ({ ...s, agents: { ...s.agents, roles: { ...(s.agents?.roles ?? {}), [role]: v } } }))} />
                  </div>
                ))}</div>
              </div>
            </div>
          </Panel>
          <Panel title="Engine">
            <p className="mb-2 text-xs text-neutral-400">{engine.data?.paused ? 'Paused: no new tasks start.' : 'Running.'} {engine.data?.running ?? 0} task(s) executing.</p>
            <Button icon={engine.data?.paused ? Play : Pause} busy={save.busy} onClick={() => save.run(async () => { await api(`/engine/${engine.data?.paused ? 'resume' : 'pause'}`, { method: 'POST' }); engine.refresh(); refresh(); })}>{engine.data?.paused ? 'Resume engine' : 'Pause engine'}</Button>
          </Panel>
          <ErrorBanner error={error ?? save.error} onClose={save.clearError} />
          <Button variant="primary" icon={Save} busy={save.busy} onClick={() => save.run(async () => { const paths = Object.fromEntries(Object.entries(f.paths ?? {}).map(([k, v]) => [k, v.trim()])); await api('/settings', { method: 'PUT', body: { paths, agents: f.agents } }); setSaved(true); refresh(); })}>Save settings</Button>
          {saved && <p className="text-xs text-green-400">Saved. Run diagnostics on the Integrations page to re-detect tools.</p>}
        </div>
      </div>
    </>
  );
}
