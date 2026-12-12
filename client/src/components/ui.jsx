import { useEffect, useState } from 'react';
import { Loader2, AlertTriangle } from 'lucide-react';
import { blobUrl } from '../lib/api.js';

const cx = (...c) => c.filter(Boolean).join(' ');

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="flex items-end justify-between gap-4 border-b border-neutral-800 px-6 py-4">
      <div>
        <h1 className="text-base font-semibold text-white">{title}</h1>
        {subtitle && <p className="mt-0.5 text-xs text-neutral-400">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({ title, actions, children, className, bodyClass = 'p-4' }) {
  return (
    <section className={cx('rounded border border-neutral-800 bg-neutral-900/60', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between border-b border-neutral-800 px-4 py-2">
          <h2 className="text-xs font-medium uppercase tracking-wide text-neutral-400">{title}</h2>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, tone }) {
  return (
    <div className="rounded border border-neutral-800 bg-neutral-900/60 px-4 py-3">
      <div className="text-[11px] uppercase tracking-wide text-neutral-500">{label}</div>
      <div className={cx('mt-1 text-xl font-semibold tabular-nums', tone === 'bad' ? 'text-red-400' : tone === 'good' ? 'text-green-400' : 'text-white')}>{value ?? '—'}</div>
      {hint && <div className="mt-0.5 text-[11px] text-neutral-500">{hint}</div>}
    </div>
  );
}

export function Button({ children, variant = 'default', size = 'md', busy, icon: Icon, className, ...props }) {
  const v = {
    default: 'border-neutral-700 bg-neutral-800 text-neutral-100 hover:bg-neutral-700',
    primary: 'border-accent bg-accent text-white hover:bg-accent-hover',
    danger: 'border-red-900 bg-red-950 text-red-200 hover:bg-red-900',
    ghost: 'border-transparent bg-transparent text-neutral-300 hover:bg-neutral-800',
  }[variant];
  const s = size === 'sm' ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-xs';
  return (
    <button type="button" disabled={busy || props.disabled} className={cx('inline-flex items-center gap-1.5 rounded border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50', v, s, className)} {...props}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : Icon && <Icon className="h-3.5 w-3.5" />}
      {children}
    </button>
  );
}

const STATUS_TONE = {
  good: ['succeeded', 'completed', 'connected', 'passed', 'approved', 'release_candidate', 'published'],
  run: ['running', 'starting', 'in_production', 'planning', 'building'],
  warn: ['waiting_approval', 'pending', 'paused', 'degraded', 'queued', 'skipped', 'blocked', 'interrupted', 'idle', 'draft', 'warn'],
  bad: ['failed', 'error', 'missing', 'cancelled', 'rejected', 'timed_out'],
};
export function StatusBadge({ status }) {
  const tone = Object.entries(STATUS_TONE).find(([, list]) => list.includes(status))?.[0];
  const c = { good: 'bg-green-950 text-green-300 border-green-900', run: 'bg-sky-950 text-sky-300 border-sky-900', warn: 'bg-amber-950/60 text-amber-300 border-amber-900/60', bad: 'bg-red-950 text-red-300 border-red-900' }[tone] ?? 'bg-neutral-800 text-neutral-300 border-neutral-700';
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[11px] font-medium', c)}>{tone === 'run' && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-400" />}{String(status ?? 'unknown').replace(/_/g, ' ')}</span>;
}

export function Progress({ value }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-sm bg-neutral-800" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full bg-accent transition-all" style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }} />
    </div>
  );
}

export function ErrorBanner({ error, onClose }) {
  if (!error) return null;
  return (
    <div className="flex items-start gap-2 rounded border border-red-900 bg-red-950/60 px-3 py-2 text-xs text-red-200" role="alert">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <div className="flex-1">
        <div>{error.message}</div>
        {Array.isArray(error.details) && <ul className="mt-1 list-disc pl-4">{error.details.map((d, i) => <li key={i}>{d.path ? `${d.path}: ` : ''}{d.message}</li>)}</ul>}
      </div>
      {onClose && <button type="button" onClick={onClose} className="text-red-300 hover:text-white">×</button>}
    </div>
  );
}

export function Loading({ label = 'Loading' }) {
  return <div className="flex items-center gap-2 p-4 text-xs text-neutral-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />{label}</div>;
}

export function Empty({ children }) {
  return <div className="p-6 text-center text-xs text-neutral-500">{children}</div>;
}

export function Table({ columns, rows, rowKey = (r) => r._id, onRowClick, empty = 'Nothing here yet.' }) {
  if (!rows?.length) return <Empty>{empty}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-neutral-800 text-[11px] uppercase tracking-wide text-neutral-500">
          <tr>{columns.map((c) => <th key={c.key} className={cx('px-3 py-2 font-medium', c.className)}>{c.label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx('border-b border-neutral-800/60 last:border-0', onRowClick && 'cursor-pointer hover:bg-neutral-800/40')}>
              {columns.map((c) => <td key={c.key} className={cx('px-3 py-2 align-top', c.className)}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-neutral-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-neutral-500">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full rounded border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-xs text-neutral-100 placeholder:text-neutral-600 focus:border-accent focus:outline-none';

/** Image served by the authenticated API (object URL, revoked on unmount). */
export function AuthImage({ path, alt, className }) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url;
    let live = true;
    setFailed(false);
    blobUrl(path).then((u) => { url = u; if (live) setSrc(u); else URL.revokeObjectURL(u); }).catch(() => live && setFailed(true));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [path]);
  if (failed) return <div className={cx('flex items-center justify-center bg-neutral-900 text-[11px] text-neutral-600', className)}>no preview</div>;
  return src ? <img src={src} alt={alt} className={className} /> : <div className={cx('animate-pulse bg-neutral-900', className)} />;
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex gap-1 border-b border-neutral-800 px-6" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)} className={cx('-mb-px border-b-2 px-3 py-2 text-xs font-medium', value === t.key ? 'border-accent text-white' : 'border-transparent text-neutral-400 hover:text-neutral-200')}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
