import { describe, it, expect } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import { resolveInside, slugify } from '../src/lib/paths.js';
import { assertAllowed, CommandNotAllowedError } from '../src/lib/safeSpawn.js';
import { assertAcyclic, backoffMs } from '../src/workflow/engine.js';
import { applyStreamEvent, buildClaudeArgs } from '../src/runtime/claudeRunner.js';
import { parseMcpList } from '../src/services/integrations/detectors.js';
import { parseSemivraTests, parseDiagnostics, renderPrompt } from '../src/workflow/executors/index.js';
import { stableStringify, fingerprintOf } from '../src/services/assetService.js';
import { ProjectCreate, AssetGenerate } from '../src/lib/validation.js';

describe('resolveInside', () => {
  const root = path.join(os.tmpdir(), 'root');
  it('resolves nested paths', () => expect(resolveInside(root, 'a/b.txt')).toBe(path.join(root, 'a', 'b.txt')));
  it.each(['../x', 'a/../../x', '/etc/passwd', 'C:\\Windows', 'a\0b'])('rejects %s', (p) => expect(() => resolveInside(root, p)).toThrow());
});

describe('slugify', () => {
  it('normalizes names', () => expect(slugify('  Zombie Tycoon!! 2 ')).toBe('zombie-tycoon-2'));
  it('never returns empty', () => expect(slugify('!!!')).toBe('project'));
});

describe('command allowlist', () => {
  it('allows known safe invocations', () => {
    expect(assertAllowed('rojo', ['build', 'default.project.json', '--output', '../builds/a.rbxlx'])).toBe('rojo');
    expect(assertAllowed('C:\\tools\\selene.exe', ['src'])).toBe('selene');
    expect(assertAllowed('lune', ['run', 'tests/run'])).toBe('lune');
  });
  it.each([
    ['rm', ['-rf', '/']],
    ['powershell', ['-c', 'x']],
    ['rojo', ['serve;calc']],
    ['git', ['config', 'core.hooksPath', 'x']],
    ['lune', ['run', 'evil.luau']],
    ['python3', ['-c', 'import os']],
  ])('rejects %s %j', (cmd, args) => expect(() => assertAllowed(cmd, args)).toThrow(CommandNotAllowedError));
});

describe('assertAcyclic', () => {
  it('accepts a DAG and rejects cycles', () => {
    expect(() => assertAcyclic([{ _id: 'a', dependsOn: [] }, { _id: 'b', dependsOn: ['a'] }])).not.toThrow();
    expect(() => assertAcyclic([{ _id: 'a', dependsOn: ['b'] }, { _id: 'b', dependsOn: ['a'] }])).toThrow(/cycle/);
  });
  it('bounds backoff', () => { expect(backoffMs(1)).toBe(2000); expect(backoffMs(20)).toBe(60_000); });
});

describe('claude stream parsing', () => {
  it('tracks session, result and errors', () => {
    const s = { toolCalls: 0 };
    applyStreamEvent(s, { type: 'system', subtype: 'init', session_id: 'abc' });
    applyStreamEvent(s, { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write' }, { type: 'text', text: 'hi' }] } });
    applyStreamEvent(s, { type: 'result', subtype: 'error_max_turns', is_error: false, result: 'x', total_cost_usd: 0.1, num_turns: 3 });
    expect(s).toMatchObject({ sessionId: 'abc', toolCalls: 1, lastText: 'hi', isError: true, costUsd: 0.1, gotResult: true });
  });
  it('builds args without shell interpolation and with role tools', () => {
    const a = buildClaudeArgs({ prompt: 'p; rm -rf /', agent: 'qa-engineer' });
    expect(a.slice(0, 2)).toEqual(['-p', 'p; rm -rf /']);
    expect(a[a.indexOf('--allowedTools') + 1]).toMatch(/Bash\(selene\*\)/);
    expect(a).toContain('--agent');
  });
});

describe('parsers', () => {
  it('parses claude mcp list', () => {
    const out = parseMcpList('Checking MCP server health...\n\nblender: uvx blender-mcp - ✓ Connected\nRoblox_Studio: C:\\rbx\\mcp.exe --stdio - ✗ Failed to connect\n');
    expect(out).toEqual([
      { name: 'blender', target: 'uvx blender-mcp', healthy: true, state: 'Connected' },
      { name: 'Roblox_Studio', target: 'C:\\rbx\\mcp.exe --stdio', healthy: false, state: 'Failed to connect' },
    ]);
  });
  it('parses lune spec output', () => {
    const r = parseSemivraTests('1 passed\nSEMIVRA_TESTS {"passed":1,"failed":1,"failures":[{"name":"a > b","message":"expected 4, got 6"}]}');
    expect(r).toEqual({ passed: 1, failed: 1, failures: [{ name: 'a > b', message: 'expected 4, got 6' }] });
    expect(parseSemivraTests('garbage')).toBeNull();
  });
  it('parses selene and stylua diagnostics', () => {
    const d = parseDiagnostics('error[undefined_variable]: `foo` is not defined\n   ┌─ src/a.luau:3:5\n\nDiff in src/b.luau:\n');
    expect(d).toEqual([{ name: 'undefined_variable', message: '`foo` is not defined', file: 'src/a.luau', line: 3 }, { name: 'format', message: 'File is not formatted', file: 'src/b.luau' }]);
  });
  it('renders prompt variables only', () => expect(renderPrompt('a {{brief}} {{nope}}', { brief: 'B' })).toBe('a B '));
});

describe('asset fingerprints', () => {
  it('is key-order independent', () => {
    expect(stableStringify({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe('{"a":[1,{"c":3,"d":2}],"b":1}');
    expect(fingerprintOf('tree', { a: 1, b: 2 })).toBe(fingerprintOf('tree', { b: 2, a: 1 }));
    expect(fingerprintOf('tree', { a: 1 })).not.toBe(fingerprintOf('rock', { a: 1 }));
  });
});

describe('validation schemas', () => {
  it('rejects unknown fields and short concepts', () => {
    expect(ProjectCreate.safeParse({ name: 'x', concept: 'short' }).success).toBe(false);
    expect(ProjectCreate.safeParse({ name: 'x', concept: 'a long enough concept', directory: '/etc' }).success).toBe(false);
  });
  it('restricts generator params', () => {
    expect(AssetGenerate.safeParse({ generator: 'tree', name: 't', params: { size: 2 } }).success).toBe(true);
    expect(AssetGenerate.safeParse({ generator: 'nuke', name: 't' }).success).toBe(false);
    expect(AssetGenerate.safeParse({ generator: 'tree', name: 't', params: { x: { y: { z: 1 } } } }).success).toBe(false);
  });
});

describe('agent model/effort', async () => {
  const { resolveAgentOptions, ModelId } = await import('../src/lib/agentOptions.js');
  it('resolves project > global > role, ignoring blanks', () => {
    const roles = { 'qa-engineer': { model: 'haiku', effort: 'low' } };
    // Global applies to every role, over the role's own setting.
    const agents = { model: 'sonnet', effort: 'medium', roles };
    expect(resolveAgentOptions({ role: 'qa-engineer', agents })).toEqual({ model: 'sonnet', effort: 'medium' });
    expect(resolveAgentOptions({ role: 'qa-engineer', project: { production: { agentEffort: 'high' } }, agents })).toEqual({ model: 'sonnet', effort: 'high' });
    expect(resolveAgentOptions({ role: 'qa-engineer', project: { production: { agentModel: 'opus', agentEffort: '' } }, agents })).toEqual({ model: 'opus', effort: 'medium' });
    // Blank global fields fall through to the role.
    expect(resolveAgentOptions({ role: 'qa-engineer', agents: { model: '', effort: 'high', roles } })).toEqual({ model: 'haiku', effort: 'high' });
    expect(resolveAgentOptions({ role: 'ui-designer', agents: {} })).toEqual({ model: undefined, effort: undefined });
  });
  it('passes --model/--effort only when set', () => {
    const a = buildClaudeArgs({ prompt: 'p', agent: 'ui-designer', model: 'haiku', effort: 'low' });
    expect(a.slice(a.indexOf('--model'), a.indexOf('--model') + 2)).toEqual(['--model', 'haiku']);
    expect(a.slice(a.indexOf('--effort'), a.indexOf('--effort') + 2)).toEqual(['--effort', 'low']);
    expect(buildClaudeArgs({ prompt: 'p' })).not.toContain('--effort');
  });
  it('rejects flag-like or malformed model ids', () => {
    expect(ModelId.safeParse('--dangerously-skip-permissions').success).toBe(false);
    expect(ModelId.safeParse('opus; rm').success).toBe(false);
    expect(ModelId.safeParse('claude-sonnet-5-5').success).toBe(true);
  });
});

describe('settings defaults', () => {
  it('ships the per-role model/effort split', async () => {
    const { SettingsSchema } = await import('../src/services/settings.js');
    const s = SettingsSchema.parse({});
    expect(s.agents.roles['game-director']).toEqual({ model: 'opus', effort: 'medium' });
    expect(s.agents.roles['build-engineer']).toEqual({ model: 'haiku', effort: 'low' });
    expect(Object.keys(s.agents.roles)).toHaveLength(8);
  });
});

describe('usage', async () => {
  const { usageFromResult, totalTokens, estimateProject, BASELINE_PER_TASK } = await import('../src/lib/usage.js');
  const { ROBLOX_DEFAULT } = await import('../src/workflow/definitions.js');
  it('reads token usage from a result event', () => {
    const u = usageFromResult({ input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100 });
    expect(u).toEqual({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 100, cacheCreationTokens: 0 });
    expect(totalTokens(u)).toBe(115);
    expect(usageFromResult(undefined)).toBeUndefined();
    const s = applyStreamEvent({}, { type: 'result', subtype: 'success', usage: { input_tokens: 1, output_tokens: 2 } });
    expect(s.usage.outputTokens).toBe(2);
  });
  it('estimates from baselines scaled by effort, then from history', () => {
    const agents = { roles: {} };
    const med = estimateProject({ definition: ROBLOX_DEFAULT, project: { production: { agentEffort: 'medium' } }, agents });
    expect(med.basis).toBe('baseline');
    expect(med.agentRuns).toBe(med.tasks.length);
    expect(med.tasks.find((t) => t.agent === 'game-director').totalTokens).toBe(BASELINE_PER_TASK['game-director'].totalTokens);
    const low = estimateProject({ definition: ROBLOX_DEFAULT, project: { production: { agentEffort: 'low' } }, agents });
    expect(low.totals.totalTokens).toBeLessThan(med.totals.totalTokens);
    expect(med.repairs.maxRuns).toBeGreaterThan(0);
    expect(med.low.totalTokens).toBeLessThan(med.totals.totalTokens);
    expect(med.high.totalTokens).toBeGreaterThan(med.totals.totalTokens);
    const hist = estimateProject({ definition: ROBLOX_DEFAULT, project: {}, agents, history: { 'game-director': { runs: 3, avgTotalTokens: 1234, avgOutputTokens: 50, avgCostUsd: 0.1 } } });
    const gd = hist.tasks.find((t) => t.agent === 'game-director');
    expect(gd).toMatchObject({ source: 'history', basedOnRuns: 3, totalTokens: 1234, costUsd: 0.1 });
    expect(hist.basis).toBe('mixed');
  });
});
