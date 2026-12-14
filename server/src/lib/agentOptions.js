import { z } from 'zod';

/** Values accepted by `claude --effort` (Claude Code 2.1.x). */
export const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
/** Aliases documented by `claude --model`; full model ids are also accepted. */
export const MODEL_ALIASES = ['sonnet', 'opus', 'haiku', 'fable'];
export const AGENT_ROLES = ['game-director', 'technical-architect', '3d-asset-artist', 'environment-designer', 'gameplay-programmer', 'ui-designer', 'qa-engineer', 'build-engineer'];

/**
 * Shipped per-role defaults: stronger model where planning quality compounds downstream,
 * cheaper model/effort for mechanical or tightly-scoped roles. Users can change any of them.
 */
export const DEFAULT_ROLE_OPTIONS = Object.freeze({
  'game-director': { model: 'opus', effort: 'medium' },
  'technical-architect': { model: 'opus', effort: 'medium' },
  'gameplay-programmer': { model: 'sonnet', effort: 'medium' },
  'environment-designer': { model: 'sonnet', effort: 'low' },
  'ui-designer': { model: 'sonnet', effort: 'low' },
  'qa-engineer': { model: 'sonnet', effort: 'low' },
  '3d-asset-artist': { model: 'haiku', effort: 'low' },
  'build-engineer': { model: 'haiku', effort: 'low' },
});

// Becomes a single argv element (no shell), but keep it to model-id characters so it can never look like a flag.
export const ModelId = z.string().trim().max(80).regex(/^[a-z0-9][a-z0-9.\-_[\]]*$/i, 'Model must be an alias or model id').or(z.literal(''));
export const Effort = z.enum(EFFORT_LEVELS).or(z.literal(''));
export const ModelEffort = z.object({ model: ModelId.optional(), effort: Effort.optional() }).strict();

/**
 * Precedence: project > global > role. A project's explicit choice is a deliberate per-game
 * decision; the global setting is an "every role" switch that beats the per-role settings.
 * Blank fields fall through. Empty/undefined everywhere means "let Claude Code decide".
 */
export function resolveAgentOptions({ role, project, agents }) {
  const roleOpt = agents?.roles?.[role] ?? {};
  const prod = project?.production ?? {};
  const pick = (...vals) => vals.find((v) => typeof v === 'string' && v.length > 0);
  return {
    model: pick(prod.agentModel, agents?.model, roleOpt.model),
    effort: pick(prod.agentEffort, agents?.effort, roleOpt.effort),
  };
}
