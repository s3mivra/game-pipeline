import { io } from 'socket.io-client';

let tokenPromise = null;

/** Token comes from the Electron main process via preload IPC; in browser dev mode from Vite env. */
export function getToken() {
  tokenPromise ??= (async () => {
    if (window.semivra?.getToken) return window.semivra.getToken();
    const t = import.meta.env.VITE_SEMIVRA_DEV_TOKEN;
    if (!t) throw new Error('No API token: run inside the desktop app or set VITE_SEMIVRA_DEV_TOKEN for dev.');
    return t;
  })();
  return tokenPromise;
}

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message ?? `HTTP ${status}`);
    this.status = status;
    this.code = body?.error?.code;
    this.details = body?.error?.details;
  }
}

export async function api(path, { method = 'GET', body, raw = false, signal } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    signal,
    headers: { Authorization: `Bearer ${await getToken()}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  if (raw) return res;
  const ct = res.headers.get('content-type') ?? '';
  return ct.includes('json') ? res.json() : res.text();
}

/** Fetches a protected binary (preview image) and returns an object URL. */
export async function blobUrl(path) {
  const res = await api(path, { raw: true });
  return URL.createObjectURL(await res.blob());
}

let socket = null;
export async function getSocket() {
  if (socket) return socket;
  const token = await getToken();
  socket = io({ auth: { token }, transports: ['websocket'] });
  return socket;
}
