import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { AgentRun } from '../models/index.js';
import { bus } from '../services/events.js';
import { resolveAgentOptions } from '../lib/agentOptions.js';
import { launchSpec } from '../lib/safeSpawn.js';
import { usageFromResult, limitsFromEvent } from '../lib/usage.js';

export const AGENT_TOOLSETS = {
  base: ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'TodoWrite', 'Bash(git status*)', 'Bash(git diff*)', 'Bash(ls*)'],
  'game-director': [],
  'technical-architect': [],
  '3d-asset-artist': ['Bash(blender --background*)', 'mcp__blender'],
  'environment-designer': ['Bash(blender --background*)', 'mcp__blender', 'mcp__roblox-studio'],
  'gameplay-programmer': ['Bash(selene*)', 'Bash(stylua*)', 'Bash(rojo build*)', 'Bash(rojo sourcemap*)'],
  'ui-designer': ['Bash(selene*)', 'Bash(stylua*)'],
  'qa-engineer': ['Bash(selene*)', 'Bash(stylua*)', 'Bash(rojo build*)', 'Bash(run-in-roblox*)', 'mcp__roblox-studio'],
  'build-engineer': ['Bash(rojo build*)', 'Bash(git log*)', 'Bash(git rev-parse*)'],
};

export function buildClaudeArgs({ prompt, agent, permissionMode = 'acceptEdits', model, effort, resumeSessionId, mcpConfigPath }) {
  const tools = [...AGENT_TOOLSETS.base, ...(AGENT_TOOLSETS[agent] ?? [])];
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--permission-mode', permissionMode, '--allowedTools', tools.join(',')];
  if (agent) args.push('--agent', agent);
  if (model) args.push('--model', model);
  if (effort) args.push('--effort', effort);
  if (resumeSessionId) args.push('--resume', resumeSessionId);
  if (mcpConfigPath) args.push('--mcp-config', mcpConfigPath);
  return args;
}

/** Interprets one stream-json line, mutating the run summary. Exported for tests. */
export function applyStreamEvent(summary, evt) {
  if (evt.session_id) summary.sessionId = evt.session_id;
  if (evt.type === 'rate_limit_event') {
    const l = limitsFromEvent(evt);
    if (l) { summary.limits ??= { start: l }; summary.limits.end = l; }
  }
  if (evt.type === 'result') {
    summary.isError = Boolean(evt.is_error) || (evt.subtype && evt.subtype !== 'success');
    summary.resultText = typeof evt.result === 'string' ? evt.result : summary.resultText;
    summary.costUsd = evt.total_cost_usd ?? evt.cost_usd ?? summary.costUsd;
    summary.numTurns = evt.num_turns ?? summary.numTurns;
    summary.usage = usageFromResult(evt.usage) ?? summary.usage;
    summary.gotResult = true;
  }
  if (evt.type === 'assistant' && Array.isArray(evt.message?.content)) {
    for (const c of evt.message.content) {
      if (c.type === 'text') summary.lastText = c.text;
      if (c.type === 'tool_use') summary.toolCalls += 1;
    }
  }
  return summary;
}

function describe(evt) {
  if (evt.type === 'system' && evt.subtype === 'init') return `session ${evt.session_id} started (${(evt.tools ?? []).length} tools, mcp: ${(evt.mcp_servers ?? []).map((s) => `${s.name}:${s.status}`).join(', ') || 'none'})`;
  if (evt.type === 'assistant') {
    return (evt.message?.content ?? []).map((c) => (c.type === 'text' ? c.text.slice(0, 400) : c.type === 'tool_use' ? `→ ${c.name}` : '')).filter(Boolean).join(' | ');
  }
  if (evt.type === 'result') return `result: ${evt.subtype}${evt.is_error ? ' (error)' : ''}`;
  return null;
}

/**
 * Runs one headless Claude Code session. Health is judged by stream activity + exit status,
 * never by mere process existence.
 */
export function createClaudeRunner(config, settings, { onLimits } = {}) {
  const active = new Map(); // runId -> child

  async function run({ project, task, agent, prompt, attempt, signal, timeoutMs, resumeSessionId }) {
    const logDir = path.join(project.directory, 'logs', 'agents');
    await fs.promises.mkdir(logDir, { recursive: true });
    const opts = resolveAgentOptions({ role: agent, project, agents: settings.get('agents') });
    const args = buildClaudeArgs({
      prompt, agent, resumeSessionId,
      permissionMode: settings.get('agents.permissionMode') ?? 'acceptEdits',
      ...opts,
    });
    const runDoc = await AgentRun.create({
      project: project._id, task: task?._id, agent, attempt, status: 'starting', startedAt: new Date(), model: opts.model, effort: opts.effort,
      args: args.map((a, i) => (args[i - 1] === '-p' ? `<prompt ${a.length} chars>` : a)),
    });
    const logFile = path.join(logDir, `${runDoc._id}.jsonl`);
    runDoc.logFile = logFile;
    const log = fs.createWriteStream(logFile, { flags: 'a' });
    const summary = { sessionId: null, isError: false, resultText: '', lastText: '', costUsd: null, numTurns: null, toolCalls: 0, gotResult: false };

    const [cmd, argv] = launchSpec(config.claude.bin, args);
    const child = spawn(cmd, argv, { cwd: project.directory, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CLAUDE_CODE_ENTRYPOINT: 'semivra-studio' } });
    active.set(String(runDoc._id), child);
    runDoc.pid = child.pid;
    runDoc.status = 'running';
    await runDoc.save();
    bus.emit('agentRun', { _id: runDoc._id, project: project._id, task: task?._id, agent, status: 'running' });

    let stderr = '';
    let timedOut = false;
    let lastHeartbeatWrite = 0;
    const killTree = () => {
      if (child.exitCode !== null) return;
      child.kill('SIGTERM');
      setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL'); }, 5000).unref();
    };
    const timer = setTimeout(() => { timedOut = true; killTree(); }, timeoutMs ?? config.claude.defaultTimeoutMs);
    const onAbort = () => killTree();
    signal?.addEventListener('abort', onAbort, { once: true });

    const rl = readline.createInterface({ input: child.stdout });
    rl.on('line', (line) => {
      let evt;
      try { evt = JSON.parse(line); } catch { log.write(`${line}\n`); return; }
      // Partial-token deltas duplicate the complete `assistant` messages; keep logs compact.
      if (evt.type !== 'stream_event') log.write(`${line}\n`);
      applyStreamEvent(summary, evt);
      if (evt.type === 'rate_limit_event') onLimits?.(summary.limits.end);
      const text = describe(evt);
      if (text) bus.emit('agentOutput', { run: runDoc._id, project: project._id, task: task?._id, agent, text });
      const now = Date.now();
      if (now - lastHeartbeatWrite > 5000) {
        lastHeartbeatWrite = now;
        AgentRun.updateOne({ _id: runDoc._id }, { lastHeartbeatAt: new Date(now), sessionId: summary.sessionId }).catch(() => {});
      }
    });
    child.stderr.on('data', (b) => { stderr = (stderr + b.toString()).slice(-20_000); });

    const exit = await new Promise((resolve) => {
      child.on('error', (err) => resolve({ code: null, error: err }));
      child.on('close', (code) => resolve({ code }));
    });
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    active.delete(String(runDoc._id));
    await new Promise((r) => log.end(r));

    let status = 'succeeded';
    let error;
    if (exit.error) { status = 'failed'; error = { message: exit.error.code === 'ENOENT' ? 'Claude Code CLI not found' : exit.error.message, code: exit.error.code }; }
    else if (timedOut) { status = 'timed_out'; error = { message: `Agent exceeded timeout of ${timeoutMs} ms`, code: 'TIMEOUT' }; }
    else if (signal?.aborted) { status = 'cancelled'; error = { message: 'Cancelled', code: 'CANCELLED' }; }
    else if (exit.code !== 0 || summary.isError || !summary.gotResult) {
      status = 'failed';
      error = { message: summary.isError ? `Agent reported error: ${summary.resultText.slice(0, 1000)}` : `claude exited with code ${exit.code}: ${stderr.slice(-1000)}`, code: 'AGENT_FAILED' };
    }
    Object.assign(runDoc, {
      status, endedAt: new Date(), exitCode: exit.code, sessionId: summary.sessionId, resultText: (summary.resultText || summary.lastText).slice(0, 20_000),
      costUsd: summary.costUsd, numTurns: summary.numTurns, usage: summary.usage, limits: summary.limits, error: error ? { ...error, at: new Date() } : undefined,
    });
    await runDoc.save();
    bus.emit('agentRun', { _id: runDoc._id, project: project._id, task: task?._id, agent, status });
    return { run: runDoc, status, error, summary };
  }

  return {
    run,
    activeCount: () => active.size,
    stop(runId) { const c = active.get(String(runId)); if (!c) return false; c.kill('SIGTERM'); return true; },
    /** Marks runs left 'running' by a previous process as interrupted. */
    async recover() {
      return AgentRun.updateMany({ status: { $in: ['starting', 'running'] } }, { status: 'interrupted', endedAt: new Date(), error: { message: 'Studio process restarted during run', code: 'INTERRUPTED', at: new Date() } });
    },
  };
}
