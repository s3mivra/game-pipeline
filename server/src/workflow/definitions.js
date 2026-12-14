import { WorkflowDefinition } from '../models/index.js';

const MIN = 60_000;
const GDD_SECTIONS = ['Overview', 'Core Gameplay Loop', 'Player Progression', 'Game Mechanics', 'World Design', 'UI Requirements', 'Technical Requirements', 'Asset Requirements', 'Development Roadmap'];

/** Default 9-stage Roblox production workflow. Bump `version` when changing it. */
export const ROBLOX_DEFAULT = {
  key: 'roblox-default',
  version: 1,
  name: 'Roblox production (9 stages)',
  stages: [
    { key: 'planning', name: 'Game Planning', order: 1, tasks: [
      { key: 'gdd', title: 'Write the Game Design Document', type: 'agent', agent: 'game-director', artifacts: ['docs/GDD.md'], timeoutMs: 20 * MIN,
        params: { prompt: 'Read project.json (the brief below) and write docs/GDD.md following your instructions.\n\nBrief:\n{{brief}}' } },
      { key: 'gdd-verify', title: 'Verify GDD completeness', type: 'verify', dependsOn: ['gdd'], params: { checks: [{ kind: 'sections', file: 'docs/GDD.md', sections: GDD_SECTIONS }] } },
    ] },
    { key: 'technical', name: 'Technical Design', order: 2, tasks: [
      { key: 'architecture', title: 'Architecture, task plan and asset manifest', type: 'agent', agent: 'technical-architect', dependsOn: ['gdd-verify'], timeoutMs: 25 * MIN,
        artifacts: ['docs/ARCHITECTURE.md', 'docs/task-plan.json', 'docs/asset-manifest.json'],
        params: { prompt: 'Using docs/GDD.md and the StudioCore modules in game/src/shared/StudioCore, write docs/ARCHITECTURE.md, docs/task-plan.json and docs/asset-manifest.json following your instructions. Write the asset manifest as kit recipes (see .claude/docs/KIT.md) designed for this game.' } },
      { key: 'architecture-verify', title: 'Verify plan and manifest', type: 'verify', dependsOn: ['architecture'], params: { checks: [
        { kind: 'json', file: 'docs/task-plan.json', nonEmptyArray: 'tasks' },
        { kind: 'json', file: 'docs/asset-manifest.json', nonEmptyArray: 'assets' },
        { kind: 'sections', file: 'docs/ARCHITECTURE.md', sections: ['Systems', 'Networking', 'Data Persistence', 'Performance'] },
      ] } },
    ] },
    { key: 'assets', name: 'Asset Generation', order: 3, tasks: [
      { key: 'generate-assets', title: 'Generate/reuse Blender assets from manifest', type: 'blender', lock: 'blender', dependsOn: ['architecture-verify'], timeoutMs: 30 * MIN,
        artifacts: ['assets/registry.json', 'assets/export/*.obj', 'assets/preview/*.png', 'assets/preview/contact-sheet.png'] },
      { key: 'asset-review', title: 'Review the asset set against the GDD', type: 'agent', agent: '3d-asset-artist', dependsOn: ['generate-assets'], timeoutMs: 15 * MIN,
        artifacts: ['reports/asset-review.md'],
        params: { prompt: 'Review the generated assets following your instructions: look at assets/preview/contact-sheet.png (index: assets/preview/CONTACT_SHEET.md) against docs/GDD.md, fix docs/asset-manifest.json only where something clearly does not fit, and write reports/asset-review.md.' } },
      { key: 'rebuild-assets', title: 'Rebuild changed assets after review', type: 'blender', lock: 'blender', dependsOn: ['asset-review'], timeoutMs: 30 * MIN,
        artifacts: ['assets/registry.json', 'assets/preview/contact-sheet.png'] },
    ] },
    { key: 'environment', name: 'Environment Generation', order: 4, tasks: [
      { key: 'environment', title: 'Build world layout and world builder', type: 'agent', agent: 'environment-designer', dependsOn: ['rebuild-assets'], timeoutMs: 25 * MIN,
        artifacts: ['game/src/shared/WorldLayout.luau', 'game/src/server/WorldBuilder.server.luau', 'docs/environment.md'],
        params: { prompt: 'Build the environment for this game following your instructions. Asset registry: assets/registry.json.' } },
    ] },
    { key: 'programming', name: 'Game Programming', order: 5, tasks: [
      { key: 'gameplay', title: 'Implement gameplay systems', type: 'agent', agent: 'gameplay-programmer', dependsOn: ['environment'], timeoutMs: 40 * MIN,
        artifacts: ['game/src/server/Services/*.luau', 'game/tests/*.spec.luau'],
        params: { prompt: 'Implement the gameplay systems from docs/ARCHITECTURE.md and docs/task-plan.json (server services in game/src/server/Services, shared logic in game/src/shared, client controllers in game/src/client/Controllers). Add specs for pure logic in game/tests.' } },
      { key: 'ui', title: 'Implement HUD and menus', type: 'agent', agent: 'ui-designer', dependsOn: ['gameplay'], timeoutMs: 25 * MIN,
        artifacts: ['game/src/client/UI/*.luau'], params: { prompt: 'Implement the UI described in docs/GDD.md (UI Requirements) wired to the remotes in docs/ARCHITECTURE.md.' } },
    ] },
    { key: 'integration', name: 'Integration', order: 6, tasks: [
      { key: 'rojo-sourcemap', title: 'Generate Rojo sourcemap', type: 'command', dependsOn: ['ui'], artifacts: ['game/sourcemap.json'],
        params: { command: 'rojo', args: ['sourcemap', 'default.project.json', '--output', 'sourcemap.json'], cwd: 'game' } },
      { key: 'rojo-build', title: 'Build place file with Rojo', type: 'command', dependsOn: ['rojo-sourcemap'], artifacts: ['builds/game.rbxlx'],
        params: { command: 'rojo', args: ['build', 'default.project.json', '--output', '../builds/game.rbxlx'], cwd: 'game', recordBuild: { label: 'integration', file: 'builds/game.rbxlx', status: 'succeeded' } } },
    ] },
    { key: 'qa', name: 'Automated QA', order: 7, tasks: [
      { key: 'lint', title: 'Selene lint', type: 'command', dependsOn: ['rojo-build'], artifacts: ['reports/selene.txt'], maxAttempts: 3,
        params: { command: 'selene', args: ['src'], cwd: 'game', testKind: 'lint', suite: 'selene', outputFile: 'reports/selene.txt', repairAgent: 'gameplay-programmer' } },
      { key: 'format', title: 'StyLua format check', type: 'command', dependsOn: ['lint'], artifacts: ['reports/stylua.txt'], maxAttempts: 3,
        params: { command: 'stylua', args: ['--check', 'src'], cwd: 'game', testKind: 'format', suite: 'stylua', outputFile: 'reports/stylua.txt', repairAgent: 'gameplay-programmer' } },
      { key: 'unit-tests', title: 'Unit tests (Lune)', type: 'command', dependsOn: ['format'], artifacts: ['reports/unit-tests.txt'], maxAttempts: 3,
        params: { command: 'lune', args: ['run', 'tests/run'], cwd: 'game', testKind: 'unit', suite: 'lune specs', parse: 'semivra-tests', outputFile: 'reports/unit-tests.txt', repairAgent: 'gameplay-programmer' } },
      { key: 'playtest', title: 'Roblox Studio playtest', type: 'command', dependsOn: ['unit-tests'], artifacts: ['reports/playtest.txt'],
        params: { command: 'run-in-roblox', args: ['--place', '../builds/game.rbxlx', '--script', 'tests/playtest.server.luau'], cwd: 'game', testKind: 'playtest', suite: 'studio playtest', outputFile: 'reports/playtest.txt', skipIfMissing: true } },
      { key: 'qa-report', title: 'QA report', type: 'agent', agent: 'qa-engineer', dependsOn: ['playtest'], artifacts: ['reports/qa-report.md'], timeoutMs: 15 * MIN,
        params: { prompt: 'Write reports/qa-report.md from the real outputs in reports/ (selene.txt, stylua.txt, unit-tests.txt, playtest.txt or *.skipped.md).' } },
    ] },
    { key: 'optimization', name: 'Optimization', order: 8, tasks: [
      { key: 'optimization', title: 'Optimization report', type: 'agent', agent: 'qa-engineer', dependsOn: ['qa-report'], artifacts: ['reports/optimization.md'], timeoutMs: 15 * MIN,
        params: { prompt: 'Write reports/optimization.md following your optimization instructions, using assets/registry.json and the code in game/src.' } },
    ] },
    { key: 'release', name: 'Release Preparation', order: 9, tasks: [
      { key: 'release-build', title: 'Build release candidate place', type: 'command', dependsOn: ['optimization'], artifacts: ['builds/release-candidate.rbxlx'],
        params: { command: 'rojo', args: ['build', 'default.project.json', '--output', '../builds/release-candidate.rbxlx'], cwd: 'game', recordBuild: { label: 'release-candidate', file: 'builds/release-candidate.rbxlx', status: 'release_candidate' } } },
      { key: 'release-docs', title: 'Release notes, validation, inventory', type: 'agent', agent: 'build-engineer', dependsOn: ['release-build'], timeoutMs: 15 * MIN,
        artifacts: ['reports/release/VALIDATION.md', 'reports/release/CHANGELOG.md', 'reports/release/DESCRIPTION.md', 'reports/release/ASSET_INVENTORY.md'],
        params: { prompt: 'Prepare the release candidate documents following your instructions.' } },
      { key: 'publish-approval', title: 'Owner approval to publish', type: 'approval', dependsOn: ['release-docs'],
        params: { kind: 'publish', summary: 'Release candidate ready. Approve to mark it for publishing.' } },
    ] },
  ],
};

export const BUILTIN_WORKFLOWS = [ROBLOX_DEFAULT];

export async function seedWorkflows() {
  for (const wf of BUILTIN_WORKFLOWS) {
    // eslint-disable-next-line no-await-in-loop
    await WorkflowDefinition.updateOne({ key: wf.key, version: wf.version }, { $setOnInsert: wf }, { upsert: true });
  }
}

export async function getWorkflow(key, version) {
  const q = WorkflowDefinition.findOne(version ? { key, version } : { key }).sort({ version: -1 });
  return q.lean();
}
