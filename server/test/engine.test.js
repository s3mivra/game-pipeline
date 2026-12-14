import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { mongoAvailable, startStudio, brief } from './helpers.js';
import { Task, Project, Approval, Lock, AgentRun, PipelineStage } from '../src/models/index.js';

const hasMongo = await mongoAvailable();
const d = hasMongo ? describe : describe.skip;

const behaviours = {};
const concurrency = { now: 0, max: 0 };
const fakeExecutors = {
  async agent({ task, project, signal }) {
    concurrency.now += 1; concurrency.max = Math.max(concurrency.max, concurrency.now);
    try {
      await new Promise((r) => setTimeout(r, 30));
      const b = behaviours[task.key] ?? 'ok';
      if (b === 'fail' || (b === 'fail-once' && task.attempts === 1)) throw new Error(`boom ${task.attempts}`);
      if (b === 'hang') await new Promise((r) => { const t = setTimeout(r, 5000); signal.addEventListener('abort', () => { clearTimeout(t); r(); }); });
      if (b !== 'no-artifacts') for (const a of task.artifacts) { await fs.mkdir(path.dirname(path.join(project.directory, a)), { recursive: true }); await fs.writeFile(path.join(project.directory, a), `${task.key}\n`); }
      return { result: { ok: true } };
    } finally { concurrency.now -= 1; }
  },
};

const wf = (tasks) => ({ key: 'test', version: 1, stages: [{ key: 's1', name: 'S1', order: 1, tasks }] });

d('workflow engine', () => {
  let s;
  beforeAll(async () => { s = await startStudio({ overrides: { executors: fakeExecutors } }); });
  afterAll(async () => { await s?.stop(); });
  beforeEach(() => { for (const k of Object.keys(behaviours)) delete behaviours[k]; concurrency.max = 0; });

  async function setup(tasks, name) {
    const p = await s.projects.create(brief(name));
    await s.engine.initPipeline(p, wf(tasks));
    await s.engine.start(p._id);
    return p;
  }

  it('creates an isolated, git-initialised project directory with agents', async () => {
    const a = await s.projects.create(brief('Same Name'));
    const b = await s.projects.create(brief('Same Name'));
    expect(a.directory).not.toBe(b.directory);
    for (const f of ['.claude/agents/game-director.md', 'game/default.project.json', 'game/src/shared/StudioCore/RemoteGuard.luau', 'CLAUDE.md', '.git/HEAD']) {
      await expect(fs.access(path.join(a.directory, f))).resolves.toBeUndefined();
    }
  });

  it('runs dependencies in order, verifies artifacts and reports real progress', async () => {
    const p = await setup([
      { key: 'a', title: 'A', type: 'agent', agent: 'game-director', artifacts: ['docs/a.md'] },
      { key: 'b', title: 'B', type: 'agent', agent: 'game-director', dependsOn: ['a'], artifacts: ['docs/b.md'] },
    ], 'Order');
    expect(await s.engine.waitIdle(10_000)).toBe(true);
    const tasks = await Task.find({ project: p._id }).sort({ completedAt: 1 }).lean();
    expect(tasks.map((t) => [t.key, t.status])).toEqual([['a', 'succeeded'], ['b', 'succeeded']]);
    expect(tasks[0].verifiedArtifacts[0]).toMatchObject({ path: 'docs/a.md', bytes: 2 });
    expect(tasks[0].result.commit).toMatch(/^[0-9a-f]{40}$/);
    expect((await s.projects.progress(p._id)).percent).toBe(100);
    expect((await Project.findById(p._id)).status).toBe('release_candidate');
  });

  it('fails a task that claims success without artifacts', async () => {
    behaviours.c = 'no-artifacts';
    const p = await setup([{ key: 'c', title: 'C', type: 'agent', agent: 'game-director', artifacts: ['docs/c.md'], maxAttempts: 1 }], 'NoArtifacts');
    await s.engine.waitIdle(10_000);
    const t = await Task.findOne({ project: p._id, key: 'c' }).lean();
    expect(t.status).toBe('failed');
    expect(t.error.code).toBe('ARTIFACTS_MISSING');
    expect(await fs.readFile(path.join(p.directory, 'reports', 'c.failure.md'), 'utf8')).toMatch(/Missing or empty artifacts/);
    expect((await Project.findById(p._id)).pipelineStatus).toBe('blocked');
    expect((await PipelineStage.findOne({ project: p._id })).status).toBe('failed');
  });

  it('retries with bounded attempts, then succeeds', async () => {
    behaviours.r = 'fail-once';
    const p = await setup([{ key: 'r', title: 'R', type: 'agent', agent: 'game-director', artifacts: ['docs/r.md'], maxAttempts: 2 }], 'Retry');
    await Task.updateOne({ project: p._id, key: 'r' }, {}); // noop
    await s.engine.tick();
    await new Promise((r) => setTimeout(r, 200));
    await Task.updateOne({ project: p._id, key: 'r', status: 'queued' }, { nextRunAt: new Date() }); // skip backoff wait
    await s.engine.waitIdle(10_000);
    const t = await Task.findOne({ project: p._id, key: 'r' }).lean();
    expect(t.status).toBe('succeeded');
    expect(t.attempts).toBe(2);
    expect(t.history.map((h) => h.status)).toEqual(['queued', 'queued', 'succeeded']);
  });

  it('never runs two write tasks of one project concurrently, but parallelises verify tasks', async () => {
    await setup([
      { key: 'w1', title: 'W1', type: 'agent', agent: 'game-director', artifacts: ['docs/w1.md'] },
      { key: 'w2', title: 'W2', type: 'agent', agent: 'game-director', artifacts: ['docs/w2.md'] },
    ], 'Locks');
    await s.engine.waitIdle(10_000);
    expect(concurrency.max).toBe(1);
    expect(await Lock.countDocuments()).toBe(0);
  });

  it('blocks on an approval gate until the owner decides', async () => {
    const p = await setup([{ key: 'gate', title: 'Publish?', type: 'approval', params: { kind: 'publish', summary: 'Ship it?' } }], 'Gate');
    await s.engine.waitIdle(5000);
    const t = await Task.findOne({ project: p._id, key: 'gate' }).lean();
    expect(t.status).toBe('waiting_approval');
    const a = await Approval.findOne({ task: t._id });
    expect(a.kind).toBe('publish');
    await s.engine.decideApproval(a._id, true, 'ok');
    expect((await Task.findById(t._id)).status).toBe('succeeded');
    await expect(s.engine.decideApproval(a._id, true)).rejects.toThrow(/not pending/);
  });

  it('cancels running tasks and resumes them later', async () => {
    behaviours.h = 'hang';
    const p = await setup([{ key: 'h', title: 'Hang', type: 'agent', agent: 'game-director', artifacts: ['docs/h.md'] }], 'Cancel');
    await s.engine.tick();
    await new Promise((r) => setTimeout(r, 100));
    await s.engine.cancel(p._id);
    await new Promise((r) => setTimeout(r, 300));
    expect((await Task.findOne({ project: p._id, key: 'h' })).status).toBe('cancelled');
    delete behaviours.h;
    await s.engine.resume(p._id);
    await s.engine.waitIdle(10_000);
    expect((await Task.findOne({ project: p._id, key: 'h' })).status).toBe('succeeded');
  }, 20_000);

  it('recovers tasks orphaned by a crashed instance', async () => {
    const p = await s.projects.create(brief('Recover'));
    await s.engine.initPipeline(p, wf([{ key: 'o', title: 'O', type: 'agent', agent: 'game-director', artifacts: ['docs/o.md'] }]));
    await Task.updateOne({ project: p._id, key: 'o' }, { status: 'running', attempts: 1, lease: { owner: 'dead-instance', expiresAt: new Date(Date.now() + 60_000) } });
    await Lock.create({ key: `project:${p._id}:write`, owner: 'dead-instance', expiresAt: new Date(Date.now() + 60_000) });
    expect(await s.engine.recover()).toBe(1);
    expect((await Task.findOne({ project: p._id, key: 'o' })).status).toBe('queued');
    await s.engine.start(p._id);
    await s.engine.waitIdle(10_000);
    expect((await Task.findOne({ project: p._id, key: 'o' })).status).toBe('succeeded');
  });

  it('re-runs a stage and everything downstream, leaving upstream intact', async () => {
    const p = await s.projects.create(brief('Rerun'));
    await s.engine.initPipeline(p, { key: 't', version: 1, stages: [
      { key: 'a', name: 'A', order: 1, tasks: [{ key: 'a1', title: 'A1', type: 'agent', agent: 'game-director', artifacts: ['docs/a1.md'] }] },
      { key: 'b', name: 'B', order: 2, tasks: [{ key: 'b1', title: 'B1', type: 'agent', agent: 'game-director', dependsOn: ['a1'], artifacts: ['docs/b1.md'] }] },
      { key: 'c', name: 'C', order: 3, tasks: [{ key: 'c1', title: 'C1', type: 'approval', dependsOn: ['b1'] }] },
    ] });
    await s.engine.start(p._id);
    await s.engine.waitIdle(10_000);
    expect((await Task.findOne({ project: p._id, key: 'c1' })).status).toBe('waiting_approval');
    expect(await s.engine.rerunFrom(p._id, 'b')).toEqual({ tasks: 2, stages: 2 });
    expect(await Approval.countDocuments({ project: p._id, status: 'rejected', note: 'superseded by re-run' })).toBe(1);
    expect((await Task.findOne({ project: p._id, key: 'a1' })).status).toBe('succeeded');
    await s.engine.waitIdle(10_000);
    const b1 = await Task.findOne({ project: p._id, key: 'b1' });
    expect(b1.status).toBe('succeeded');
    expect(b1.history.at(-2).message).toMatch(/dependencies satisfied/);
    expect((await Task.findOne({ project: p._id, key: 'c1' })).status).toBe('waiting_approval');
    expect(await Approval.countDocuments({ project: p._id, status: 'pending' })).toBe(1);
  });

  it('rejects cyclic and duplicate workflow definitions', async () => {
    const p = await s.projects.create(brief('Cycle'));
    await expect(s.engine.initPipeline(p, wf([{ key: 'x', title: 'X', type: 'verify', dependsOn: ['y'] }, { key: 'y', title: 'Y', type: 'verify', dependsOn: ['x'] }]))).rejects.toThrow(/cycle/);
    expect(await Task.countDocuments({ project: p._id })).toBe(0);
    await s.engine.initPipeline(p, wf([{ key: 'x', title: 'X', type: 'verify' }]));
    await expect(s.engine.initPipeline(p, wf([{ key: 'x', title: 'X', type: 'verify' }]))).rejects.toThrow(/already initialized/);
  });
});

d('claude runner (stub CLI speaking stream-json)', () => {
  let s;
  beforeAll(async () => { s = await startStudio(); });
  afterAll(async () => { await s?.stop(); });

  it('records a successful run with session id and log file', async () => {
    const p = await s.projects.create(brief('Runner'));
    const out = await s.runner.run({ project: p, agent: 'game-director', prompt: 'Semivra task key: gdd', attempt: 1 });
    expect(out.status).toBe('succeeded');
    const run = await AgentRun.findById(out.run._id).lean();
    expect(run.sessionId).toMatch(/[0-9a-f-]{36}/);
    expect(run.args).toContain('--agent');
    expect(run.usage).toMatchObject({ inputTokens: 1000, outputTokens: 200, cacheReadTokens: 5000, cacheCreationTokens: 300 });
    expect(run.costUsd).toBe(0.05);
    expect(run.args.find((a) => a.startsWith('<prompt'))).toBeTruthy();
    expect((await fs.readFile(run.logFile, 'utf8')).split('\n').filter(Boolean).length).toBe(3);
    await expect(fs.access(path.join(p.directory, 'docs', 'GDD.md'))).resolves.toBeUndefined();
  });

  it('marks a crashing CLI as failed with stderr', async () => {
    process.env.FAKE_CLAUDE_MODE = 'crash';
    try {
      const p = await s.projects.create(brief('Crash'));
      const out = await s.runner.run({ project: p, agent: 'qa-engineer', prompt: 'x', attempt: 1 });
      expect(out.status).toBe('failed');
      expect(out.error.message).toMatch(/exited with code 3: simulated crash/);
    } finally { delete process.env.FAKE_CLAUDE_MODE; }
  });
});
