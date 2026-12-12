import { useState } from 'react';
import { Folder, FileText, ChevronLeft } from 'lucide-react';
import { useApi } from '../lib/hooks.js';
import { fmtBytes } from '../lib/format.js';
import { Loading, ErrorBanner, Empty, AuthImage } from './ui.jsx';

export function FileViewer({ projectId, path }) {
  const isImg = /\.(png|jpe?g)$/i.test(path);
  const { data, error, loading } = useApi(isImg ? null : `/projects/${projectId}/file?path=${encodeURIComponent(path)}`);
  if (isImg) return <AuthImage path={`/projects/${projectId}/file?path=${encodeURIComponent(path)}`} alt={path} className="max-h-[70vh] rounded border border-neutral-800" />;
  if (loading) return <Loading />;
  if (error) return <ErrorBanner error={error} />;
  return <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap break-words rounded border border-neutral-800 bg-neutral-950 p-3 font-mono text-[11px] leading-relaxed text-neutral-200">{data}</pre>;
}

export function FileBrowser({ projectId, root = 'docs' }) {
  const [dir, setDir] = useState(root);
  const [file, setFile] = useState(null);
  const { data, error, loading } = useApi(`/projects/${projectId}/files?path=${encodeURIComponent(dir)}`);
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      <div className="rounded border border-neutral-800">
        <div className="flex items-center gap-2 border-b border-neutral-800 px-3 py-2 font-mono text-[11px] text-neutral-400">
          {dir.includes('/') && <button type="button" onClick={() => setDir(dir.split('/').slice(0, -1).join('/'))} aria-label="Up"><ChevronLeft className="h-3.5 w-3.5" /></button>}
          {dir}/
        </div>
        {loading ? <Loading /> : error ? <ErrorBanner error={error} /> : !data.length ? <Empty>Empty directory</Empty> : (
          <ul className="max-h-[70vh] overflow-y-auto text-xs">
            {data.map((e) => (
              <li key={e.path}>
                <button type="button" onClick={() => (e.dir ? setDir(e.path) : setFile(e.path))} className={`flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-neutral-800/50 ${file === e.path ? 'bg-neutral-800 text-white' : 'text-neutral-300'}`}>
                  {e.dir ? <Folder className="h-3.5 w-3.5 text-neutral-500" /> : <FileText className="h-3.5 w-3.5 text-neutral-500" />}
                  <span className="flex-1 truncate">{e.name}</span>
                  {!e.dir && <span className="text-[11px] text-neutral-500">{fmtBytes(e.bytes)}</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="lg:col-span-2">{file ? <FileViewer projectId={projectId} path={file} /> : <Empty>Select a file</Empty>}</div>
    </div>
  );
}
