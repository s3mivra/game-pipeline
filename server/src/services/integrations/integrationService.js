import { Integration } from '../../models/index.js';
import { createDetectors } from './detectors.js';
import { bus } from '../events.js';

export const INTEGRATION_NAMES = {
  'claude-code': 'Claude Code', git: 'Git', rojo: 'Rojo', selene: 'Selene', stylua: 'StyLua', blender: 'Blender',
  'roblox-studio': 'Roblox Studio', 'blender-mcp': 'Blender MCP', 'roblox-studio-mcp': 'Roblox Studio MCP', mongodb: 'MongoDB',
};

export function createIntegrationService(config, settings) {
  const detectors = createDetectors(config, settings);

  async function check(key) {
    const detect = detectors[key];
    if (!detect) return null;
    let r;
    try { r = await detect(); } catch (err) { r = { status: 'error', diagnostics: [{ level: 'error', message: err.message }] }; }
    const now = new Date();
    const update = {
      name: INTEGRATION_NAMES[key], status: r.status, version: r.version ?? null, path: r.path ?? null,
      diagnostics: r.diagnostics ?? [], config: r.config ?? null, lastCheckedAt: now,
      ...(r.status === 'connected' ? { lastConnectedAt: now } : {}),
    };
    const doc = await Integration.findOneAndUpdate({ key }, { $set: update }, { upsert: true, returnDocument: 'after' }).lean();
    bus.emit('integration', doc);
    return doc;
  }

  return {
    keys: Object.keys(detectors),
    check,
    async checkAll() { return Promise.all(Object.keys(detectors).map(check)); },
    async list() { return Integration.find().sort({ key: 1 }).lean(); },
    async isConnected(key) { const d = await Integration.findOne({ key }).lean(); return d?.status === 'connected'; },
  };
}
