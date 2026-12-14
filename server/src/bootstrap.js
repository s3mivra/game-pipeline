import fs from 'node:fs/promises';
import http from 'node:http';
import { connectDb, disconnectDb } from './db/connect.js';
import { createSettings } from './services/settings.js';
import { createProjectService } from './services/projectService.js';
import { createReferenceService } from './services/referenceService.js';
import { createIntegrationService } from './services/integrations/integrationService.js';
import { createAssetService } from './services/assetService.js';
import { createClaudeRunner } from './runtime/claudeRunner.js';
import { createPlanLimits } from './services/planLimits.js';
import { createExecutors } from './workflow/executors/index.js';
import { createEngine } from './workflow/engine.js';
import { seedWorkflows } from './workflow/definitions.js';
import { createApp } from './app.js';
import { attachSockets } from './sockets.js';
import { logActivity } from './services/events.js';

/** Wires every service. `listen: false` is used by tests. */
export async function bootstrap(config, { listen = true, startEngine = true, checkIntegrations = true, overrides = {} } = {}) {
  await fs.mkdir(config.projectsRoot, { recursive: true });
  await fs.mkdir(config.assetLibraryRoot, { recursive: true });
  await connectDb(config.mongoUri);
  await seedWorkflows();
  const settings = await createSettings(config);
  const integrations = overrides.integrations ?? createIntegrationService(config, settings);
  const planLimits = overrides.planLimits ?? createPlanLimits(config);
  const runner = overrides.runner ?? createClaudeRunner(config, settings, { onLimits: (l) => planLimits.update(l).catch(() => {}) });
  const assets = createAssetService(config, settings);
  const projects = createProjectService(config);
  const references = createReferenceService();
  const executors = { ...createExecutors({ config, settings, runner, integrations, assets, references }), ...(overrides.executors ?? {}) };
  const engine = createEngine({ config, settings, executors });

  const interruptedRuns = await runner.recover?.();
  const recovered = await engine.recover();
  if (recovered || interruptedRuns?.modifiedCount) await logActivity({ source: 'engine', level: 'warn', message: `Startup recovery: ${recovered} task(s) requeued, ${interruptedRuns?.modifiedCount ?? 0} agent run(s) marked interrupted` });

  const deps = { config, settings, projects, engine, integrations, assets, runner, references, planLimits };
  const app = createApp(deps);
  const server = http.createServer(app);
  let sockets = null;
  if (listen) {
    sockets = attachSockets(server, config);
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(config.port, config.host, resolve); });
  }
  if (checkIntegrations) integrations.checkAll().catch((e) => console.error('integration check', e));
  if (startEngine) engine.startLoop();

  async function shutdown() {
    await engine.stopLoop();
    sockets?.close();
    await new Promise((r) => server.close(() => r()));
    await disconnectDb();
  }
  return { ...deps, app, server, shutdown };
}
