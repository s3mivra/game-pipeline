import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { AGENT_ROLES, ModelId, Effort, ModelEffort, DEFAULT_ROLE_OPTIONS } from '../lib/agentOptions.js';

const PathStr = z.string().max(500).refine((s) => !s.includes('\0') && path.isAbsolute(s), 'Must be an absolute path').or(z.literal(''));
export const SettingsSchema = z.object({
  paths: z.object({ blender: PathStr, blenderPython: PathStr, robloxStudio: PathStr, rojo: PathStr, selene: PathStr, stylua: PathStr, git: PathStr }).partial().default({}),
  agents: z.object({
    permissionMode: z.enum(['acceptEdits', 'default', 'plan']).default('acceptEdits'),
    model: ModelId.optional(),
    effort: Effort.optional(),
    roles: z.record(z.enum(AGENT_ROLES), ModelEffort).default(() => structuredClone(DEFAULT_ROLE_OPTIONS)),
  }).prefault({}),
  engine: z.object({ paused: z.boolean().default(false) }).prefault({}),
}).strict();

/** Settings persisted as JSON in the data root (not in Mongo so they work before the DB connects). */
export async function createSettings(config) {
  const file = path.join(config.dataRoot, 'settings.json');
  let data = SettingsSchema.parse({});
  try { data = SettingsSchema.parse(JSON.parse(await fs.readFile(file, 'utf8'))); } catch (err) { if (err.code !== 'ENOENT') console.warn('settings.json invalid, using defaults:', err.message); }
  return {
    get(dotted) { return dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), data); },
    all() { return structuredClone(data); },
    async update(patch) {
      const next = SettingsSchema.parse({ ...data, ...patch, paths: { ...data.paths, ...(patch.paths ?? {}) }, agents: { ...data.agents, ...(patch.agents ?? {}), roles: { ...data.agents.roles, ...(patch.agents?.roles ?? {}) } }, engine: { ...data.engine, ...(patch.engine ?? {}) } });
      await fs.mkdir(config.dataRoot, { recursive: true });
      const tmp = `${file}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(next, null, 2));
      await fs.rename(tmp, file);
      data = next;
      return this.all();
    },
  };
}
