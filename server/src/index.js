import { loadConfig } from './config.js';
import { bootstrap } from './bootstrap.js';

const config = loadConfig();
const studio = await bootstrap(config).catch((err) => {
  console.error(`Semivra server failed to start: ${err.message}`);
  process.exit(1);
});

// The Electron main process reads this line to learn the port; the token is passed in via env, never printed.
console.log(`SEMIVRA_READY ${JSON.stringify({ port: config.port, pid: process.pid })}`);
process.send?.({ type: 'ready', port: config.port });

let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    await studio.shutdown().catch(() => {});
    process.exit(0);
  });
}
