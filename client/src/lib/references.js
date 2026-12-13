import { api, getToken, ApiError } from './api.js';

// Mirrors server/src/services/referenceService.js; the server re-checks everything.
export const ACCEPT = ['.png', '.jpg', '.jpeg', '.webp', '.md', '.txt', '.blend', '.fbx', '.obj', '.rbxl', '.rbxm', '.rbxlx', '.rbxmx'];
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export function precheck(file) {
  const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
  if (!ACCEPT.includes(ext)) return `Unsupported type ${ext || '(none)'}`;
  if (file.size === 0) return 'Empty file';
  if (file.size > MAX_FILE_BYTES) return 'Larger than 25 MB';
  return null;
}

export async function uploadReference(projectId, file, note = '') {
  const qs = new URLSearchParams({ name: file.name, note });
  const res = await fetch(`/api/projects/${projectId}/references?${qs}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await getToken()}`, 'Content-Type': 'application/octet-stream' },
    body: file,
  });
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
  return res.json();
}

export const addReferenceLink = (projectId, url, note = '') => api(`/projects/${projectId}/references/link`, { method: 'POST', body: { url, note } });
export const removeReference = (projectId, refId) => api(`/projects/${projectId}/references/${refId}`, { method: 'DELETE' });

/** Uploads drafts sequentially (keeps memory flat, keeps manifest order). Returns per-item failures. */
export async function uploadDrafts(projectId, { files, links }) {
  const failures = [];
  for (const d of files) {
    try { await uploadReference(projectId, d.file, d.note); } catch (e) { failures.push(`${d.file.name}: ${e.message}`); }
  }
  for (const l of links) {
    try { await addReferenceLink(projectId, l.url, l.note); } catch (e) { failures.push(`${l.url}: ${e.message}`); }
  }
  return failures;
}
