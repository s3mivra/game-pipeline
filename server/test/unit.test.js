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
  const { usageFromResult, totalTokens, estimateProject, BASELINE_PER_TASK, limitsFromEvent, calibrate, costOf, familyOf, DEFAULT_PCT_PER_USD } = await import('../src/lib/usage.js');
  const { ROBLOX_DEFAULT } = await import('../src/workflow/definitions.js');
  const est = (o = {}) => estimateProject({ definition: ROBLOX_DEFAULT, agents: { roles: {} }, ...o });
  const prod = (model, effort) => ({ production: { agentModel: model ?? '', agentEffort: effort ?? '' } });

  it('reads token usage and plan windows from stream events', () => {
    const u = usageFromResult({ input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 100 });
    expect(u).toEqual({ inputTokens: 10, outputTokens: 5, cacheReadTokens: 100, cacheCreationTokens: 0 });
    expect(totalTokens(u)).toBe(115);
    expect(usageFromResult(undefined)).toBeUndefined();
    const s = applyStreamEvent({}, { type: 'result', subtype: 'success', usage: { input_tokens: 1, output_tokens: 2 } });
    expect(s.usage.outputTokens).toBe(2);
    const evt = { type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.81, resetsAt: 1797227400, status: 'allowed' }, seven_day: { utilization: 0.48, resetsAt: 1797508800 } } } };
    expect(limitsFromEvent(evt).fiveHour.utilization).toBe(0.81);
    const r = applyStreamEvent({}, evt);
    applyStreamEvent(r, { ...evt, rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.83, resetsAt: 1797227400 } } } });
    expect([r.limits.start.fiveHour.utilization, r.limits.end.fiveHour.utilization]).toEqual([0.81, 0.83]);
  });

  it('prices by model family', () => {
    expect(familyOf('claude-opus-5-5')).toBe('opus');
    expect(familyOf(undefined)).toBe('sonnet');
    const t = { totalTokens: 1_000_000, outputTokens: 20_000 };
    expect(costOf('haiku', t)).toBeLessThan(costOf('sonnet', t));
    expect(costOf('opus', t)).toBeCloseTo(costOf('sonnet', t) * 2, 5);
  });

  it('follows every Create Game option', () => {
    const med = est({ project: prod('sonnet', 'medium') });
    expect(med.basis).toBe('baseline');
    expect(med.tasks.find((t) => t.agent === 'game-director').totalTokens).toBe(BASELINE_PER_TASK['game-director'].totalTokens);
    expect(est({ project: prod('sonnet', 'low') }).totals.totalTokens).toBeLessThan(med.totals.totalTokens);
    expect(est({ project: prod('sonnet', 'high') }).totals.totalTokens).toBeGreaterThan(med.totals.totalTokens);
    // Model changes price, not size.
    const haiku = est({ project: prod('haiku', 'medium') });
    expect(haiku.totals.totalTokens).toBe(med.totals.totalTokens);
    expect(haiku.totals.costUsd).toBeLessThan(med.totals.costUsd / 10);
    expect(est({ project: prod('sonnet', 'medium'), scope: { mechanics: 8 } }).totals.totalTokens).toBeGreaterThan(med.totals.totalTokens);
    expect(est({ project: prod('sonnet', 'medium'), scope: { mechanics: 2 } }).totals.totalTokens).toBeLessThan(med.totals.totalTokens);
    expect(est({ project: prod('sonnet', 'medium'), scope: { references: 3 } }).totals.totalTokens).toBeGreaterThan(med.totals.totalTokens);
    expect(est({ project: prod('sonnet', 'medium'), scope: { maxAttempts: 3 } }).worstCase.totalTokens).toBe(3 * (med.totals.totalTokens + med.repairs.totalTokens));
    expect(med.repairs.maxRuns).toBeGreaterThan(0);
    expect(med.low.totalTokens).toBeLessThan(med.totals.totalTokens);
    expect(med.high.totalTokens).toBeGreaterThan(med.totals.totalTokens);
  });

  it('uses measured history for the same model, and rescales another model by price', () => {
    const history = { 'game-director': { opus: { runs: 3, avgTotalTokens: 1234, avgOutputTokens: 50, avgCostUsd: 0.1 } } };
    const same = est({ project: prod('opus', 'medium'), history }).tasks.find((t) => t.agent === 'game-director');
    expect(same).toMatchObject({ source: 'history', basedOnRuns: 3, totalTokens: 1234, costUsd: 0.1 });
    const other = est({ project: prod('haiku', 'medium'), history }).tasks.find((t) => t.agent === 'game-director');
    expect(other).toMatchObject({ source: 'history-other-model', totalTokens: 1234 });
    expect(other.costUsd).toBeLessThan(0.1);
  });

  it('turns cost into session and weekly percentages', () => {
    const limits = { plan: 'pro', pctPerUsd: DEFAULT_PCT_PER_USD.pro, current: { fiveHour: { utilization: 0.81, resetsAt: new Date() }, sevenDay: { utilization: 0.48 } } };
    const e = est({ project: prod('sonnet', 'medium'), limits });
    expect(e.limits.fiveHour.estimatedPct).toBeCloseTo(e.totals.costUsd * 20, 5);
    expect(e.limits.fiveHour.usedNowPct).toBeCloseTo(81, 5);
    expect(e.limits.fiveHour.fitsNow).toBe(e.limits.fiveHour.estimatedPct <= 19);
    expect(e.limits.fiveHour.windowsNeeded).toBe(Math.max(1, Math.ceil(e.limits.fiveHour.estimatedPct / 100)));
    expect(est({ project: prod('sonnet', 'medium') }).limits).toBeUndefined();
  });

  it('calibrates % per dollar from runs within one window', () => {
    const w = (u, r = 1) => ({ fiveHour: { utilization: u, resetsAt: r }, sevenDay: { utilization: u / 10, resetsAt: 9 } });
    const runs = [{ costUsd: 1, limits: { start: w(0.1), end: w(0.2) } }, { costUsd: 1.5, limits: { start: w(0.2), end: w(0.35) } }, { costUsd: 5, limits: { start: w(0.9, 1), end: w(0.05, 2) } }];
    const c = calibrate(runs, DEFAULT_PCT_PER_USD.pro);
    expect(c.calibrated).toBe(true);
    expect(c.fiveHour).toBeCloseTo(25 / 2.5, 5);
    expect(calibrate([], DEFAULT_PCT_PER_USD.pro)).toMatchObject({ fiveHour: 20, calibrated: false });
  });
});

describe('project brief', async () => {
  const { ProjectCreate } = await import('../src/lib/validation.js');
  it('forces single player to one player', () => {
    const base = { name: 'Solo', concept: 'A single player puzzle adventure on floating islands.' };
    expect(ProjectCreate.parse({ ...base, multiplayer: { mode: 'single', maxPlayers: 12 } }).multiplayer).toEqual({ mode: 'single', maxPlayers: 1 });
    expect(ProjectCreate.parse({ ...base, multiplayer: { mode: 'coop', maxPlayers: 12 } }).multiplayer.maxPlayers).toBe(12);
  });
});
