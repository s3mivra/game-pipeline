import { useRef, useState } from 'react';
import { Upload, Link2, Trash2, FileBox, FileText, Image as ImageIcon } from 'lucide-react';
import { useApi, useAction } from '../lib/hooks.js';
import { ACCEPT, precheck, uploadReference, addReferenceLink, removeReference } from '../lib/references.js';
import { Panel, Button, ErrorBanner, Loading, AuthImage, inputCls } from './ui.jsx';

const fmtBytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const KindIcon = ({ kind }) => (kind === 'image' ? <ImageIcon size={14} /> : kind === 'document' ? <FileText size={14} /> : kind === 'link' ? <Link2 size={14} /> : <FileBox size={14} />);

function AddControls({ onFiles, onLink, busy }) {
  const input = useRef(null);
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  return (
    <div className="space-y-2">
      <input ref={input} type="file" multiple accept={ACCEPT.join(',')} className="hidden" onChange={(e) => { onFiles([...e.target.files], note); e.target.value = ''; }} />
      <input className={inputCls} maxLength={500} placeholder="Note for the agents (optional), e.g. 'match this colour palette'" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="flex gap-2">
        <Button type="button" icon={Upload} busy={busy} onClick={() => input.current?.click()}>Add files</Button>
        <input className={inputCls} maxLength={2000} placeholder="https://… reference link (not downloaded)" value={url} onChange={(e) => setUrl(e.target.value)} />
        <Button type="button" icon={Link2} disabled={!/^https?:\/\/\S+$/i.test(url.trim())} onClick={() => { onLink(url.trim(), note); setUrl(''); }}>Add link</Button>
      </div>
      <p className="text-[11px] text-neutral-500">Images, notes (.md/.txt), Blender (.blend), models (.fbx/.obj) and Roblox files (.rbxl/.rbxm/.rbxlx/.rbxmx), 25 MB each. Agents see images and text directly; binary files are stored but never opened or run, so agents use their name and note.</p>
    </div>
  );
}

/** Pre-creation: collects files/links locally; CreateGame uploads them after the project exists. */
export function ReferenceDraft({ value, onChange }) {
  const [rejected, setRejected] = useState([]);
  const addFiles = (files, note) => {
    const bad = []; const ok = [];
    files.forEach((file) => { const err = precheck(file); if (err) bad.push(`${file.name}: ${err}`); else ok.push({ file, note }); });
    setRejected(bad);
    onChange({ ...value, files: [...value.files, ...ok] });
  };
  return (
    <Panel title="Reference samples (optional)">
      <AddControls onFiles={addFiles} onLink={(url, note) => onChange({ ...value, links: [...value.links, { url, note }] })} />
      {rejected.length > 0 && <ul className="mt-2 text-[11px] text-red-400">{rejected.map((r) => <li key={r}>{r}</li>)}</ul>}
      {(value.files.length > 0 || value.links.length > 0) && (
        <ul className="mt-3 divide-y divide-neutral-800 text-xs">
          {value.files.map((d, i) => (
            <li key={`f${i}`} className="flex items-center gap-2 py-1.5 text-neutral-300"><FileBox size={14} /> <span className="truncate">{d.file.name}</span><span className="text-neutral-500">{fmtBytes(d.file.size)}{d.note ? ` · ${d.note}` : ''}</span>
              <button type="button" className="ml-auto text-neutral-500 hover:text-red-400" aria-label="Remove" onClick={() => onChange({ ...value, files: value.files.filter((_, j) => j !== i) })}><Trash2 size={14} /></button></li>
          ))}
          {value.links.map((l, i) => (
            <li key={`l${i}`} className="flex items-center gap-2 py-1.5 text-neutral-300"><Link2 size={14} /> <span className="truncate">{l.url}</span><span className="text-neutral-500">{l.note}</span>
              <button type="button" className="ml-auto text-neutral-500 hover:text-red-400" aria-label="Remove" onClick={() => onChange({ ...value, links: value.links.filter((_, j) => j !== i) })}><Trash2 size={14} /></button></li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Live list for an existing project. */
export function ReferenceSamples({ projectId, readOnly }) {
  const { data, error, loading, refresh } = useApi(`/projects/${projectId}/references`);
  const act = useAction();
  const [failures, setFailures] = useState([]);
  const addFiles = (files, note) => act.run(async () => {
    const bad = [];
    for (const file of files) {
      const pre = precheck(file);
      if (pre) { bad.push(`${file.name}: ${pre}`); continue; }
      try { await uploadReference(projectId, file, note); } catch (e) { bad.push(`${file.name}: ${e.message}`); }
    }
    setFailures(bad);
    refresh();
  });
  if (loading) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  return (
    <div className="space-y-4">
      {!readOnly && <Panel title="Add reference samples"><AddControls busy={act.busy} onFiles={addFiles} onLink={(url, note) => act.run(async () => { await addReferenceLink(projectId, url, note); refresh(); })} /></Panel>}
      <ErrorBanner error={act.error} onClose={act.clearError} />
      {failures.length > 0 && <ul className="text-[11px] text-red-400">{failures.map((r) => <li key={r}>{r}</li>)}</ul>}
      {!data.items.length ? <p className="text-xs text-neutral-500">No reference samples. Agents work from the brief alone.</p> : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
          {data.items.map((r) => (
            <div key={r.id} className="rounded border border-neutral-800 bg-neutral-950">
              {r.kind === 'image'
                ? <AuthImage path={`/projects/${projectId}/file?path=${encodeURIComponent(r.file)}`} alt={r.originalName} className="aspect-square w-full object-cover" />
                : <div className="flex aspect-square items-center justify-center text-neutral-600"><KindIcon kind={r.kind} /></div>}
              <div className="space-y-0.5 p-2 text-xs">
                <div className="truncate text-white" title={r.url ?? r.originalName}>{r.type === 'link' ? <a href={r.url} target="_blank" rel="noreferrer noopener" className="hover:underline">{r.url}</a> : r.originalName}</div>
                <div className="text-[11px] text-neutral-500">{r.kind}{r.bytes ? ` · ${fmtBytes(r.bytes)}` : ''}</div>
                {r.note && <div className="text-[11px] text-neutral-400">{r.note}</div>}
                {!readOnly && <button type="button" className="text-[11px] text-neutral-500 hover:text-red-400" onClick={() => act.run(async () => { await removeReference(projectId, r.id); refresh(); })}>Remove</button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
