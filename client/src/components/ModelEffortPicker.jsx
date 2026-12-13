import { MODEL_ALIASES, EFFORT_LEVELS } from '../lib/agentOptions.js';
import { inputCls } from './ui.jsx';

const CUSTOM = '__custom__';

/** Model alias dropdown (with free-text full id) + effort dropdown. Empty string = inherit. */
export function ModelEffortPicker({ value = {}, onChange, inheritLabel = 'inherit' }) {
  const model = value.model ?? '';
  const isCustom = model !== '' && !MODEL_ALIASES.includes(model);
  const set = (patch) => onChange({ ...value, ...patch });
  return (
    <div className="flex gap-2">
      <select className={inputCls} value={isCustom ? CUSTOM : model} onChange={(e) => set({ model: e.target.value === CUSTOM ? 'claude-' : e.target.value })}>
        <option value="">Model: {inheritLabel}</option>
        {MODEL_ALIASES.map((m) => <option key={m} value={m}>{m}</option>)}
        <option value={CUSTOM}>full model id…</option>
      </select>
      {isCustom && <input maxLength={80} className={`${inputCls} font-mono`} value={model} onChange={(e) => set({ model: e.target.value.trim() })} />}
      <select className={inputCls} value={value.effort ?? ''} onChange={(e) => set({ effort: e.target.value })}>
        <option value="">Effort: {inheritLabel}</option>
        {EFFORT_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
      </select>
    </div>
  );
}
