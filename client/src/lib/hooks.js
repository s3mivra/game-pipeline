import { useCallback, useEffect, useRef, useState } from 'react';
import { api, getSocket } from './api.js';

/** GET a resource; `refresh()` refetches. Aborts in-flight requests on change/unmount. */
export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: Boolean(path) });
  const ctrl = useRef(null);
  const load = useCallback(async () => {
    if (!path) return;
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await api(path, { signal: c.signal });
      if (!c.signal.aborted) setState({ data, error: null, loading: false });
    } catch (error) {
      if (!c.signal.aborted) setState((s) => ({ ...s, error, loading: false }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => { load(); return () => ctrl.current?.abort(); }, [load]);
  return { ...state, refresh: load };
}

/** Subscribe to server events; handler identity may change without resubscribing. */
export function useLive(events, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  const key = events.join(',');
  useEffect(() => {
    let s;
    let cancelled = false;
    const fns = events.map((e) => [e, (p) => ref.current(e, p)]);
    getSocket().then((sock) => {
      if (cancelled) return;
      s = sock;
      for (const [e, f] of fns) s.on(e, f);
    }).catch(() => {});
    return () => { cancelled = true; if (s) for (const [e, f] of fns) s.off(e, f); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/** Refetch (debounced) when any of the given events arrives. */
export function useLiveRefresh(events, refresh, delay = 300) {
  const t = useRef(null);
  useLive(events, () => { clearTimeout(t.current); t.current = setTimeout(refresh, delay); });
  useEffect(() => () => clearTimeout(t.current), []);
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = useCallback(async (fn) => {
    setBusy(true); setError(null);
    try { return await fn(); } catch (e) { setError(e); return undefined; } finally { setBusy(false); }
  }, []);
  return { busy, error, run, clearError: () => setError(null) };
}
