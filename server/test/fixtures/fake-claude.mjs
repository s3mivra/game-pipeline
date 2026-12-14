#!/usr/bin/env node
// Test double for the Claude Code CLI: speaks the real `--output-format stream-json` protocol and
// writes the artifacts a task asks for. Used only by the automated test suite.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('9.9.9 (Fake Claude Code)'); process.exit(0); }
if (args[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, authMethod: 'test', apiProvider: 'firstParty' })); process.exit(0); }
if (args[0] === 'mcp') { console.log('No MCP servers configured.'); process.exit(0); }

const prompt = args[args.indexOf('-p') + 1] ?? '';
const agent = args.includes('--agent') ? args[args.indexOf('--agent') + 1] : null;
const key = (prompt.match(/Semivra task key: (\S+)/) ?? [])[1];
const sessionId = crypto.randomUUID();
const emit = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const write = (rel, content) => { fs.mkdirSync(path.dirname(rel), { recursive: true }); fs.writeFileSync(rel, content); };
emit({ type: 'system', subtype: 'init', session_id: sessionId, tools: ['Read', 'Write'], mcp_servers: [] });

const mode = process.env.FAKE_CLAUDE_MODE ?? 'ok';
if (mode === 'crash') { process.stderr.write('simulated crash\n'); process.exit(3); }

const GDD = ['Overview', 'Core Gameplay Loop', 'Player Progression', 'Game Mechanics', 'World Design', 'UI Requirements', 'Technical Requirements', 'Asset Requirements', 'Development Roadmap'];
const files = {
  'asset-review': () => write('reports/asset-review.md', '# Asset review\n\nNo changes: the set matches the GDD.\n'),
  gdd: () => write('docs/GDD.md', `# GDD\n\n${GDD.map((s) => `## ${s}\n\nContent for ${s}.\n`).join('\n')}`),
  architecture: () => {
    write('docs/ARCHITECTURE.md', '# Architecture\n\n## Systems\nx\n## Networking and Remotes\nx\n## Data Persistence\nx\n## Performance Budgets\nx\n');
    write('docs/task-plan.json', JSON.stringify({ tasks: [{ key: 'currency', title: 'Currency', owner: 'gameplay-programmer', dependsOn: [], files: [] }] }));
    write('docs/asset-manifest.json', JSON.stringify({ palette: { accent: '#ffd23f' }, assets: [
      { name: 'Coin', kit: 'cyl(1,.25,20) | bevel(.06) | rot(90,0,0) | color(gold) + star(5,.55,.25,.1) | rot(90,0,0) | move(0,0,.15) | color(accent) | mirror(z)', category: 'props', tags: ['pickup'] },
      { name: 'Cottage', generator: 'building', params: { floors: 1, seed: 7 }, tags: ['village'] },
      { name: 'Pine', generator: 'tree', params: { style: 'pine', seed: 2 }, tags: ['nature'] },
      { name: 'Pine', generator: 'tree', params: { style: 'pine', seed: 2 }, tags: ['nature'] },
    ] }));
  },
  environment: () => {
    write('game/src/shared/WorldLayout.luau', 'return {\n\tsize = { x = 256, y = 1, z = 256 },\n\tspawn = { x = 0, y = 3, z = 0 },\n\tzones = {},\n\tprops = {},\n}\n');
    write('game/src/server/WorldBuilder.server.luau', 'local ReplicatedStorage = game:GetService("ReplicatedStorage")\nlocal layout = require(ReplicatedStorage.Shared.WorldLayout)\nlocal spawnPart = Instance.new("SpawnLocation")\nspawnPart.Anchored = true\nspawnPart.Position = Vector3.new(layout.spawn.x, layout.spawn.y, layout.spawn.z)\nspawnPart.Parent = workspace\n');
    write('docs/environment.md', '# Environment\n\nFlat 256x256 map.\n');
  },
  // Deliberately introduces a bug (reward doubles instead of +1) so the QA repair loop has something real to fix.
  gameplay: () => {
    write('game/src/shared/Rewards.luau', '--!strict\nlocal Rewards = {}\n\nfunction Rewards.next(level: number): number\n\treturn level * 2\nend\n\nreturn Rewards\n');
    write('game/src/server/Services/RewardService.luau', 'local RewardService = {}\n\nfunction RewardService:Start() end\n\nreturn RewardService\n');
    write('game/tests/rewards.spec.luau', 'local Rewards = require("../src/shared/Rewards")\n\nreturn function()\n\tdescribe("Rewards", function()\n\t\tit("increments level by one", function()\n\t\t\texpect(Rewards.next(3)).to.equal(4)\n\t\tend)\n\tend)\nend\n');
  },
  ui: () => write('game/src/client/UI/Hud.luau', 'local Hud = {}\n\nfunction Hud.mount() end\n\nreturn Hud\n'),
  'qa-report': () => write('reports/qa-report.md', `# QA\n\n## Summary\n${fs.readFileSync('reports/unit-tests.txt', 'utf8').split('\n').find((l) => /passed/.test(l))}\n`),
  optimization: () => write('reports/optimization.md', '# Optimization\n\n## Models\nok\n'),
  'release-docs': () => ['VALIDATION', 'CHANGELOG', 'DESCRIPTION', 'ASSET_INVENTORY'].forEach((n) => write(`reports/release/${n}.md`, `# ${n}\n`)),
};

let text = `did ${key}`;
if (/check failed/.test(prompt) && fs.existsSync('game/src/shared/Rewards.luau')) {
  // Repair request from the QA loop.
  const p = 'game/src/shared/Rewards.luau';
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('level * 2', 'level + 1'));
  text = 'Fixed Rewards.next: level + 1';
} else if (mode === 'no-artifacts') {
  text = 'claimed done without writing files';
} else if (files[key]) {
  files[key]();
}
emit({ type: 'assistant', session_id: sessionId, message: { content: [{ type: 'tool_use', name: 'Write', input: {} }, { type: 'text', text }] } });
emit({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', unifiedWindows: { five_hour: { utilization: 0.2, resetsAt: 1900000000, status: 'allowed' }, seven_day: { utilization: 0.1, resetsAt: 1900500000, status: 'allowed' } } } });
emit({ type: 'result', subtype: 'success', is_error: false, result: `${agent}: ${text}`, session_id: sessionId, total_cost_usd: 0.05, num_turns: 2, usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 5000, cache_creation_input_tokens: 300 } });
