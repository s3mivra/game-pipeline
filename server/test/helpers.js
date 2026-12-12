import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { loadConfig } from '../src/config.js';
import { bootstrap } from '../src/bootstrap.js';

export const MONGO = process.env.SEMIVRA_TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27017';
export const FAKE_CLAUDE = path.join(import.meta.dirname, 'fixtures', 'fake-claude.mjs');

export async function mongoAvailable() {
  try {
    const c = await mongoose.createConnection(`${MONGO}/ping`, { serverSelectionTimeoutMS: 1500 }).asPromise();
    await c.close();
    return true;
  } catch { return false; }
}

export async function startStudio({ overrides = {}, settings = {} } = {}) {
  const dataRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'semivra-test-'));
  const dbName = `semivra_test_${crypto.randomBytes(4).toString('hex')}`;
  process.env.SEMIVRA_CLAUDE_BIN = FAKE_CLAUDE;
  await fs.writeFile(path.join(dataRoot, 'settings.json'), JSON.stringify(settings));
  const config = loadConfig({ dataRoot, mongoUri: `${MONGO}/${dbName}`, apiToken: 'test-token', port: 4999, tickMs: 50 });
  const studio = await bootstrap(config, { listen: false, startEngine: false, checkIntegrations: false, overrides });
  return {
    ...studio,
    async stop() {
      await mongoose.connection.dropDatabase().catch(() => {});
      await studio.shutdown();
      await fs.rm(dataRoot, { recursive: true, force: true });
    },
  };
}

export const brief = (name = 'Test Game') => ({ name, concept: 'A cozy village simulator where players gather wood and build houses.', genre: 'Simulator', template: 'simulator', mechanics: ['gather', 'build'] });
