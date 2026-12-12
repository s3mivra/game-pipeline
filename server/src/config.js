import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

function intFromEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid integer for ${name}: ${raw}`);
  return n;
}

export function loadConfig(overrides = {}) {
  const dataRoot = path.resolve(
    overrides.dataRoot ?? process.env.SEMIVRA_DATA_ROOT ?? path.join(os.homedir(), 'SemivraStudio'),
  );
  return Object.freeze({
    host: '127.0.0.1',
    port: overrides.port ?? intFromEnv('SEMIVRA_PORT', 4317),
    mongoUri: overrides.mongoUri ?? process.env.SEMIVRA_MONGO_URI ?? 'mongodb://127.0.0.1:27017/semivra',
    apiToken: overrides.apiToken ?? process.env.SEMIVRA_API_TOKEN ?? crypto.randomBytes(32).toString('hex'),
    dataRoot,
    projectsRoot: path.join(dataRoot, 'projects'),
    assetLibraryRoot: path.join(dataRoot, 'asset-library'),
    studioRoot: path.resolve(overrides.studioRoot ?? process.env.SEMIVRA_STUDIO_ROOT ?? path.join(import.meta.dirname, '..', '..', 'studio')),
    clientDist: path.resolve(import.meta.dirname, '..', '..', 'client', 'dist'),
    instanceId: `${os.hostname()}:${process.pid}:${crypto.randomBytes(4).toString('hex')}`,
    engine: {
      tickMs: overrides.tickMs ?? intFromEnv('SEMIVRA_ENGINE_TICK_MS', 1000),
      maxConcurrentTasks: intFromEnv('SEMIVRA_MAX_CONCURRENT_TASKS', 2),
      leaseMs: intFromEnv('SEMIVRA_LEASE_MS', 60_000),
    },
    claude: {
      bin: process.env.SEMIVRA_CLAUDE_BIN ?? 'claude',
      defaultTimeoutMs: intFromEnv('SEMIVRA_AGENT_TIMEOUT_MS', 30 * 60_000),
    },
  });
}
