import { z } from 'zod';
import mongoose from 'mongoose';
import { TEMPLATES, ASSET_CATEGORIES } from '../models/enums.js';
import { AppError } from './errors.js';
import { ModelId, Effort } from './agentOptions.js';

const text = (max) => z.string().trim().max(max);
export const objectId = z.string().refine((s) => mongoose.isValidObjectId(s), 'Invalid id');

export const ProjectCreate = z.object({
  name: text(120).min(1),
  concept: text(8000).min(10),
  genre: text(80).optional(),
  template: z.enum(TEMPLATES).default('custom'),
  visualStyle: text(2000).optional(),
  mechanics: z.array(text(300).min(1)).max(30).default([]),
  multiplayer: z.object({ mode: z.enum(['single', 'coop', 'pvp', 'mmo']), maxPlayers: z.number().int().min(1).max(700) }).partial()
    // Single player always means one player, whatever count was sent.
    .transform((m) => (m.mode === 'single' ? { ...m, maxPlayers: 1 } : m)).optional(),
  targetAudience: text(300).optional(),
  production: z.object({ autoAdvance: z.boolean(), requireStageApproval: z.boolean(), maxTaskAttempts: z.number().int().min(1).max(5), agentModel: ModelId, agentEffort: Effort }).partial().optional(),
  assetSettings: z.object({ maxTriangles: z.number().int().min(50).max(20000), reuseFirst: z.boolean(), exportFormats: z.array(z.enum(['fbx', 'obj'])).min(1) }).partial().optional(),
  startPipeline: z.boolean().default(false),
}).strict();

export const ProjectUpdate = ProjectCreate.omit({ startPipeline: true }).partial().strict();

export const AssetGenerate = z.object({
  generator: z.enum(['kit', 'building', 'tree', 'rock', 'bush', 'table', 'chair', 'sword', 'barrel', 'crate', 'fence', 'lamp', 'character']),
  name: text(120).min(1),
  description: text(2000).optional(),
  category: z.enum(ASSET_CATEGORIES).optional(),
  tags: z.array(text(40).min(1)).max(20).default([]),
  params: z.record(z.string().max(40), z.union([z.number(), z.string().max(6000), z.boolean(), z.array(z.number()).max(4), z.record(z.string().max(40), z.union([z.array(z.number().min(0).max(1)).length(3), z.string().regex(/^(#[0-9a-fA-F]{6}|[a-z][a-z0-9_]{0,19})$/, 'Use "#rrggbb" (or a theme name for "theme")')]))])).default({}),
  maxTris: z.number().int().min(50).max(20000).default(2000),
}).strict().refine((b) => b.generator !== 'kit' || typeof b.params.recipe === 'string', { message: 'A kit asset needs params.recipe', path: ['params', 'recipe'] });

export const KitPreview = z.object({
  recipe: z.string().max(6000),
  palette: z.record(z.string().max(40), z.string().regex(/^(#[0-9a-fA-F]{6}|[a-z][a-z0-9_]{0,19})$/, 'Use "#rrggbb" (or a theme name for "theme")')).optional(),
}).strict();

export const AssetNewVersion = z.object({ params: AssetGenerate.shape.params.optional(), notes: text(500).optional() }).strict();

export const Decision = z.object({ approved: z.boolean(), note: text(1000).optional() }).strict();

export function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) throw AppError.badRequest('Validation failed', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}
