export const PROJECT_STATUS = ['draft', 'planning', 'in_production', 'blocked', 'release_candidate', 'completed', 'archived'];
export const PIPELINE_STATUS = ['idle', 'running', 'paused', 'blocked', 'completed', 'cancelled', 'failed'];
export const STAGE_STATUS = ['pending', 'running', 'completed', 'failed', 'skipped', 'cancelled'];
export const TASK_STATUS = ['blocked', 'queued', 'running', 'waiting_approval', 'succeeded', 'failed', 'cancelled', 'skipped'];
export const TASK_TYPES = ['agent', 'command', 'verify', 'approval', 'blender', 'checkpoint'];
export const AGENT_ROLES = [
  'game-director', 'technical-architect', '3d-asset-artist', 'environment-designer',
  'gameplay-programmer', 'ui-designer', 'qa-engineer', 'build-engineer',
];
export const RUN_STATUS = ['starting', 'running', 'succeeded', 'failed', 'cancelled', 'timed_out', 'interrupted'];
export const ASSET_CATEGORIES = ['buildings', 'nature', 'furniture', 'weapons', 'characters', 'environment', 'decorations', 'ui', 'audio', 'animations', 'props'];
export const INTEGRATION_STATUS = ['connected', 'degraded', 'missing', 'error', 'unknown'];
export const APPROVAL_STATUS = ['pending', 'approved', 'rejected'];
export const APPROVAL_KINDS = ['publish', 'delete_shared_asset', 'destructive_operation', 'unfamiliar_script', 'stage_gate'];
export const BUILD_STATUS = ['pending', 'building', 'succeeded', 'failed', 'release_candidate', 'published'];
export const TEST_STATUS = ['passed', 'failed', 'error', 'skipped'];
export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'];
export const TEMPLATES = ['simulator', 'tycoon', 'survival', 'adventure', 'horror', 'rpg', 'strategy', 'custom'];
