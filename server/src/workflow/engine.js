import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { Project, PipelineStage, Task, Lock, Approval } from '../models/index.js';
import { AppError } from '../lib/errors.js';
import { logActivity, emitTaskUpdate, bus } from '../services/events.js';
import { gitCheckpoint } from '../services/git.js';
import { verifyArtifacts } from './artifacts.js';

const DONE = ['succeeded', 'skipped'];
const WRITE_TYPES = new Set(['agent', 'blender', 'command']);
export const backoffMs = (attempt) => Math.min(60_000, 2000 * 2 ** Math.max(0, attempt - 1));

export function createEngine({ config, settings, executors }) {
  const running = new Map(); // taskId -> { controller, projectId }
  let timer = null;
  let ticking = false;
  const me = config.instanceId;

  // ---------- locks ----------
  async function acquireLock(key, taskId) {
    const expiresAt = new Date(Date.now() + config.engine.leaseMs);
    try {
      const res = await Lock.findOneAndUpdate(
        { key, $or: [{ expiresAt: { $lt: new Date() } }, { owner: me, task: taskId }] },
        { key, owner: me, task: taskId, expiresAt },
        { upsert: true, returnDocument: 'after' },
      );
      return Boolean(res);
    } catch (err) {
      if (err.code === 11000) return false; // held by someone else
      throw err;
    }
  }
  const releaseLock = (key, taskId) => Lock.deleteOne({ key, owner: me, task: taskId });
  // 'blender' tasks also write into the project, so they take the project lock; exclusive access to
  // Blender itself is enforced by the asset service around every Blender invocation.
  const lockKeyFor = (task) => (task.lock === 'none' ? null : `project:${task.project}:write`);

  // ---------- pipeline lifecycle ----------
  async function initPipeline(project, definition) {
    if (await Task.exists({ project: project._id })) throw AppError.conflict('Pipeline already initialized for this project');
    // Standalone MongoDB (the common local install) has no transactions: build everything in
    // memory, validate, then insert; on failure remove what was written.
    const keyToId = new Map();
    const stageDocs = [];
    const pending = [];
    for (const stageDef of [...definition.stages].sort((a, b) => a.order - b.order)) {
      const stageId = new mongoose.Types.ObjectId();
      stageDocs.push({ _id: stageId, project: project._id, key: stageDef.key, name: stageDef.name, order: stageDef.order });
      for (const t of stageDef.tasks) {
        if (keyToId.has(t.key)) throw AppError.badRequest(`Duplicate task key ${t.key}`);
        const _id = new mongoose.Types.ObjectId();
        keyToId.set(t.key, _id);
        pending.push({ _id, def: t, stage: stageId });
      }
    }
    const docs = pending.map(({ _id, def, stage }, seq) => {
      const deps = (def.dependsOn ?? []).map((k) => {
        if (!keyToId.has(k)) throw AppError.badRequest(`Task ${def.key} depends on unknown task ${k}`);
        return keyToId.get(k);
      });
      const initial = deps.length ? 'blocked' : 'queued';
      return {
        _id, project: project._id, stage, key: def.key, seq, title: def.title, type: def.type, agent: def.agent,
        dependsOn: deps, artifacts: def.artifacts ?? [], lock: def.lock ?? (def.type === 'verify' || def.type === 'approval' ? 'none' : 'project'),
        params: def.params ?? {}, maxAttempts: def.maxAttempts ?? project.production?.maxTaskAttempts ?? 2,
        timeoutMs: def.timeoutMs ?? config.claude.defaultTimeoutMs, status: initial,
        history: [{ at: new Date(), status: initial, attempt: 0, message: 'created' }],
      };
    });
    assertAcyclic(docs);
    try {
      await PipelineStage.insertMany(stageDocs);
      await Task.insertMany(docs);
      await Project.updateOne({ _id: project._id }, { workflow: { key: definition.key, version: definition.version }, status: 'planning', pipelineStatus: 'idle' });
    } catch (err) {
      await Task.deleteMany({ project: project._id });
      await PipelineStage.deleteMany({ project: project._id });
      throw err;
    }
    await logActivity({ project: project._id, source: 'engine', message: `Pipeline initialized from workflow ${definition.key}@${definition.version}` });
  }

  async function setPipeline(projectId, pipelineStatus, extra = {}) {
    const p = await Project.findByIdAndUpdate(projectId, { pipelineStatus, ...extra }, { returnDocument: 'after' });
    if (!p) throw AppError.notFound('Project');
    bus.emit('pipeline', { project: p._id, pipelineStatus, status: p.status });
    return p;
  }

  async function start(projectId) {
    const p = await Project.findById(projectId);
    if (!p) throw AppError.notFound('Project');
    if (p.status === 'archived') throw AppError.conflict('Project is archived');
    if (!(await Task.exists({ project: p._id }))) throw AppError.conflict('Pipeline not initialized');
    await setPipeline(p._id, 'running', { status: p.status === 'draft' || p.status === 'planning' ? 'in_production' : p.status });
    await logActivity({ project: p._id, source: 'engine', message: 'Pipeline started' });
    queueMicrotask(() => tick().catch((e) => console.error('tick', e)));
  }

  async function pause(projectId) {
    await setPipeline(projectId, 'paused');
    await logActivity({ project: projectId, source: 'engine', message: 'Pipeline paused (running tasks finish; no new tasks start)' });
  }

  async function cancel(projectId) {
    for (const [taskId, r] of running) if (String(r.projectId) === String(projectId)) r.controller.abort();
    await Task.updateMany({ project: projectId, status: { $in: ['queued', 'blocked', 'waiting_approval'] } }, { status: 'cancelled', $push: { history: { at: new Date(), status: 'cancelled', message: 'pipeline cancelled' } } });
    await setPipeline(projectId, 'cancelled', { status: 'blocked' });
    await logActivity({ project: projectId, level: 'warn', source: 'engine', message: 'Pipeline cancelled' });
  }

  /** Re-queues failed/cancelled tasks (resetting attempts) and resumes the pipeline. */
  async function resume(projectId) {
    const now = new Date();
    await Task.updateMany({ project: projectId, status: { $in: ['failed', 'cancelled'] } }, { status: 'blocked', attempts: 0, $unset: { error: 1, nextRunAt: 1 }, $push: { history: { at: now, status: 'blocked', message: 'resumed' } } });
    await PipelineStage.updateMany({ project: projectId, status: { $in: ['failed', 'cancelled'] } }, { status: 'pending', $unset: { error: 1 } });
    await start(projectId);
  }

  async function retryTask(taskId) {
    const t = await Task.findOneAndUpdate({ _id: taskId, status: { $in: ['failed', 'cancelled'] } }, { status: 'blocked', attempts: 0, $unset: { error: 1 }, $push: { history: { at: new Date(), status: 'blocked', message: 'manual retry' } } }, { returnDocument: 'after' });
    if (!t) throw AppError.conflict('Only failed or cancelled tasks can be retried');
    await PipelineStage.updateOne({ _id: t.stage, status: 'failed' }, { status: 'running', $unset: { error: 1 } });
    emitTaskUpdate(t);
    return t;
  }

  /** Re-runs every task of `stageKey` and everything transitively downstream of them. */
  async function rerunFrom(projectId, stageKey) {
    const stage = await PipelineStage.findOne({ project: projectId, key: stageKey });
    if (!stage) throw AppError.notFound('Stage');
    const tasks = await Task.find({ project: projectId }, { dependsOn: 1, stage: 1, status: 1 }).lean();
    const affected = new Set(tasks.filter((t) => String(t.stage) === String(stage._id)).map((t) => String(t._id)));
    for (let grew = true; grew;) {
      grew = false;
      for (const t of tasks) {
        if (!affected.has(String(t._id)) && t.dependsOn.some((d) => affected.has(String(d)))) { affected.add(String(t._id)); grew = true; }
      }
    }
    const ids = [...affected];
    if (tasks.some((t) => affected.has(String(t._id)) && t.status === 'running')) throw AppError.conflict('A task in the affected range is running; pause and wait for it first');
    const now = new Date();
    await Task.updateMany({ _id: { $in: ids } }, { status: 'blocked', attempts: 0, $unset: { error: 1, nextRunAt: 1, result: 1, completedAt: 1 }, verifiedArtifacts: [], $push: { history: { at: now, status: 'blocked', message: `re-run requested from stage ${stageKey}` } } });
    await Approval.updateMany({ task: { $in: ids }, status: 'pending' }, { status: 'rejected', decidedAt: now, note: 'superseded by re-run' });
    const stageIds = [...new Set(tasks.filter((t) => affected.has(String(t._id))).map((t) => String(t.stage)))];
    await PipelineStage.updateMany({ _id: { $in: stageIds } }, { status: 'pending', $unset: { error: 1, completedAt: 1 } });
    await logActivity({ project: projectId, source: 'engine', message: `Re-running stage "${stage.name}" and ${ids.length} downstream task(s)` });
    await setPipeline(projectId, 'running', { status: 'in_production' });
    queueMicrotask(() => tick().catch(() => {}));
    return { tasks: ids.length, stages: stageIds.length };
  }

  async function decideApproval(approvalId, approved, note) {
    const a = await Approval.findOneAndUpdate({ _id: approvalId, status: 'pending' }, { status: approved ? 'approved' : 'rejected', decidedAt: new Date(), note }, { returnDocument: 'after' });
    if (!a) throw AppError.conflict('Approval is not pending');
    if (a.task) {
      const t = await Task.findById(a.task);
      if (t?.status === 'waiting_approval') {
        if (approved) await completeTask(t, { result: { approval: a._id, note } });
        else await failTask(t, new Error(`Rejected by owner${note ? `: ${note}` : ''}`), { final: true });
      }
    }
    await logActivity({ project: a.project, source: 'approvals', level: approved ? 'info' : 'warn', message: `Approval "${a.summary}" ${a.status}` });
    bus.emit('approval', a.toObject());
    return a;
  }

  // ---------- scheduling ----------
  async function promoteBlocked() {
    const projects = await Project.find({ pipelineStatus: 'running' }, { _id: 1 }).lean();
    for (const { _id } of projects) {
      const tasks = await Task.find({ project: _id }, { status: 1, dependsOn: 1, stage: 1 }).lean();
      const byId = new Map(tasks.map((t) => [String(t._id), t]));
      const ready = tasks.filter((t) => t.status === 'blocked' && t.dependsOn.every((d) => DONE.includes(byId.get(String(d))?.status)));
      if (ready.length) {
        await Task.updateMany({ _id: { $in: ready.map((t) => t._id) }, status: 'blocked' }, { status: 'queued', $push: { history: { at: new Date(), status: 'queued', message: 'dependencies satisfied' } } });
      }
      await refreshStages(_id, tasks.map((t) => (ready.some((r) => r._id.equals(t._id)) ? { ...t, status: 'queued' } : t)));
    }
  }

  async function refreshStages(projectId, tasks) {
    const stages = await PipelineStage.find({ project: projectId }).sort({ order: 1 });
    for (const s of stages) {
      const st = tasks.filter((t) => String(t.stage) === String(s._id));
      let next = s.status;
      if (st.length && st.every((t) => DONE.includes(t.status))) next = 'completed';
      else if (st.some((t) => t.status === 'failed')) next = 'failed';
      else if (st.some((t) => ['running', 'queued', 'waiting_approval'].includes(t.status))) next = 'running';
      else if (st.every((t) => ['cancelled', ...DONE].includes(t.status)) && st.some((t) => t.status === 'cancelled')) next = 'cancelled';
      if (next !== s.status) {
        s.status = next;
        if (next === 'running' && !s.startedAt) s.startedAt = new Date();
        if (next === 'completed') s.completedAt = new Date();
        await s.save();
        bus.emit('stage', s.toObject());
        if (next === 'completed') await logActivity({ project: projectId, source: 'engine', message: `Stage "${s.name}" completed` });
      }
    }
    if (stages.length && stages.every((s) => s.status === 'completed')) {
      const p = await Project.findOneAndUpdate({ _id: projectId, pipelineStatus: 'running' }, { pipelineStatus: 'completed', status: 'release_candidate' }, { returnDocument: 'after' });
      if (p) { bus.emit('pipeline', { project: p._id, pipelineStatus: 'completed', status: p.status }); await logActivity({ project: p._id, source: 'engine', message: 'All stages complete: release candidate ready (publishing requires approval)' }); }
    }
  }

  async function claimNext() {
    const runningProjects = (await Project.find({ pipelineStatus: 'running' }, { _id: 1 }).lean()).map((p) => p._id);
    if (!runningProjects.length) return null;
    const candidates = await Task.find({ project: { $in: runningProjects }, status: 'queued', $or: [{ nextRunAt: null }, { nextRunAt: { $lte: new Date() } }] }).sort({ createdAt: 1, seq: 1 }).limit(20);
    for (const c of candidates) {
      if (running.has(String(c._id))) continue;
      const lockKey = lockKeyFor(c);
      if (lockKey && !(await acquireLock(lockKey, c._id))) continue;
      const now = new Date();
      const claimed = await Task.findOneAndUpdate(
        { _id: c._id, status: 'queued' },
        { status: 'running', startedAt: now, $inc: { attempts: 1 }, lease: { owner: me, expiresAt: new Date(now.getTime() + config.engine.leaseMs) } },
        { returnDocument: 'after' },
      );
      if (claimed) return { task: claimed, lockKey };
      if (lockKey) await releaseLock(lockKey, c._id);
    }
    return null;
  }

  async function tick() {
    if (ticking || settings.get('engine.paused')) return;
    ticking = true;
    try {
      await promoteBlocked();
      while (running.size < config.engine.maxConcurrentTasks) {
        const claim = await claimNext();
        if (!claim) break;
        const controller = new AbortController();
        running.set(String(claim.task._id), { controller, projectId: claim.task.project });
        execute(claim.task, claim.lockKey, controller).catch((err) => console.error('execute', err)).finally(() => {
          running.delete(String(claim.task._id));
          queueMicrotask(() => tick().catch(() => {}));
        });
      }
    } finally {
      ticking = false;
    }
  }

  // ---------- execution ----------
  async function execute(task, lockKey, controller) {
    const project = await Project.findById(task.project);
    emitTaskUpdate(task);
    await logActivity({ project: project._id, task: task._id, source: task.agent ?? 'engine', message: `Task "${task.title}" started (attempt ${task.attempts}/${task.maxAttempts})` });
    const timeout = setTimeout(() => controller.abort(new Error('timeout')), task.timeoutMs);
    const lease = setInterval(() => {
      const expiresAt = new Date(Date.now() + config.engine.leaseMs);
      Task.updateOne({ _id: task._id, 'lease.owner': me }, { 'lease.expiresAt': expiresAt }).catch(() => {});
      if (lockKey) Lock.updateOne({ key: lockKey, owner: me }, { expiresAt }).catch(() => {});
    }, Math.max(1000, config.engine.leaseMs / 3));
    try {
      if (WRITE_TYPES.has(task.type)) await gitCheckpoint(project.directory, `checkpoint: before ${task.key} (attempt ${task.attempts})`).catch(() => null);
      // A cancel that landed during the checkpoint must not start the task.
      if (controller.signal.aborted) throw controller.signal.reason ?? new Error('Cancelled');
      const exec = executors[task.type];
      if (!exec) throw new Error(`No executor for task type ${task.type}`);
      const out = (await exec({ task, project, signal: controller.signal, engine: api })) ?? {};
      if (controller.signal.aborted) throw controller.signal.reason ?? new Error('Cancelled');
      if (out.waiting) {
        await Task.updateOne({ _id: task._id }, { status: 'waiting_approval', $push: { history: { at: new Date(), status: 'waiting_approval', attempt: task.attempts } } });
        emitTaskUpdate({ ...task.toObject(), status: 'waiting_approval' });
        return;
      }
      if (out.skipped) {
        const updated = await Task.findByIdAndUpdate(task._id, { status: 'skipped', completedAt: new Date(), result: { skipped: true, reason: out.reason }, $unset: { lease: 1 }, $push: { history: { at: new Date(), status: 'skipped', attempt: task.attempts, message: out.reason } } }, { returnDocument: 'after' });
        emitTaskUpdate(updated);
        await logActivity({ project: task.project, task: task._id, level: 'warn', source: 'engine', message: `Task "${task.title}" NOT RUN: ${out.reason}` });
        await promoteBlocked();
        return;
      }
      await completeTask(task, out);
    } catch (err) {
      const cancelled = controller.signal.aborted && controller.signal.reason?.message !== 'timeout';
      await failTask(task, err, { final: cancelled, cancelled });
    } finally {
      clearTimeout(timeout);
      clearInterval(lease);
      if (lockKey) await releaseLock(lockKey, task._id).catch(() => {});
    }
  }

  async function completeTask(task, out = {}) {
    const project = await Project.findById(task.project);
    const check = await verifyArtifacts(project.directory, task.artifacts);
    if (!check.ok) {
      await failTask(task, Object.assign(new Error(`Missing or empty artifacts: ${check.missing.join(', ')}`), { code: 'ARTIFACTS_MISSING' }));
      return;
    }
    const commit = await gitCheckpoint(project.directory, `${task.key}: ${task.title}`).catch(() => null);
    const updated = await Task.findByIdAndUpdate(task._id, {
      status: 'succeeded', completedAt: new Date(), result: { ...(out.result ?? {}), commit }, verifiedArtifacts: check.found,
      $unset: { error: 1, lease: 1 }, $push: { history: { at: new Date(), status: 'succeeded', attempt: task.attempts, message: `${check.found.length} artifact(s) verified` } },
    }, { returnDocument: 'after' });
    emitTaskUpdate(updated);
    await logActivity({ project: task.project, task: task._id, source: task.agent ?? 'engine', message: `Task "${task.title}" succeeded (${check.found.length} artifact(s) verified)` });
    await promoteBlocked();
  }

  async function failTask(task, err, { final = false, cancelled = false } = {}) {
    const attempts = task.attempts;
    const retry = !final && attempts < task.maxAttempts;
    const status = cancelled ? 'cancelled' : retry ? 'queued' : 'failed';
    const error = { message: String(err?.message ?? err).slice(0, 4000), code: err?.code ?? (cancelled ? 'CANCELLED' : 'TASK_FAILED'), at: new Date() };
    const updated = await Task.findByIdAndUpdate(task._id, {
      status, error, ...(retry ? { nextRunAt: new Date(Date.now() + backoffMs(attempts)) } : {}),
      $unset: { lease: 1 }, $push: { history: { at: new Date(), status, attempt: attempts, message: error.message.slice(0, 500) } },
    }, { returnDocument: 'after' });
    emitTaskUpdate(updated);
    await logActivity({ project: task.project, task: task._id, level: retry ? 'warn' : 'error', source: task.agent ?? 'engine', message: `Task "${task.title}" ${retry ? `failed, retrying (attempt ${attempts}/${task.maxAttempts})` : status}: ${error.message.slice(0, 300)}` });
    if (status === 'failed') {
      const project = await Project.findById(task.project);
      const report = `# Failure report: ${task.key}\n\n- Task: ${task.title}\n- Type: ${task.type}${task.agent ? ` (${task.agent})` : ''}\n- Attempts: ${attempts}/${task.maxAttempts}\n- Time: ${new Date().toISOString()}\n- Error code: ${error.code}\n\n## Error\n\n\`\`\`\n${error.message}\n\`\`\`\n`;
      await fs.writeFile(path.join(project.directory, 'reports', `${task.key}.failure.md`), report).catch(() => {});
      await setPipeline(task.project, 'blocked', { status: 'blocked' });
      await refreshStages(task.project, await Task.find({ project: task.project }, { status: 1, stage: 1 }).lean());
    }
  }

  /** After a restart: requeue tasks whose lease belongs to a dead instance. */
  async function recover() {
    const stale = await Task.find({ status: 'running', $or: [{ 'lease.owner': { $ne: me } }, { 'lease.expiresAt': { $lt: new Date() } }] });
    for (const t of stale) {
      const final = t.attempts >= t.maxAttempts;
      await Task.updateOne({ _id: t._id }, { status: final ? 'failed' : 'queued', $unset: { lease: 1 }, error: { message: 'Interrupted by studio restart', code: 'INTERRUPTED', at: new Date() }, $push: { history: { at: new Date(), status: final ? 'failed' : 'queued', attempt: t.attempts, message: 'interrupted; recovered on startup' } } });
      await logActivity({ project: t.project, task: t._id, level: 'warn', source: 'engine', message: `Recovered interrupted task "${t.title}" -> ${final ? 'failed' : 'queued'}` });
    }
    await Lock.deleteMany({ owner: { $ne: me } });
    return stale.length;
  }

  const api = {
    initPipeline, start, pause, cancel, resume, retryTask, rerunFrom, decideApproval, tick, recover,
    runningCount: () => running.size,
    startLoop() { if (!timer) timer = setInterval(() => tick().catch((e) => console.error('tick', e)), config.engine.tickMs); },
    async stopLoop() { clearInterval(timer); timer = null; for (const r of running.values()) r.controller.abort(); },
    async waitIdle(timeoutMs = 30_000) {
      const end = Date.now() + timeoutMs;
      while (Date.now() < end) {
        // eslint-disable-next-line no-await-in-loop
        await tick();
        // eslint-disable-next-line no-await-in-loop
        const pending = await Task.countDocuments({ status: { $in: ['queued', 'running', 'blocked'] }, project: { $in: (await Project.find({ pipelineStatus: 'running' }, { _id: 1 }).lean()).map((p) => p._id) } });
        if (!pending && running.size === 0) return true;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => setTimeout(r, 50));
      }
      return false;
    },
  };
  return api;
}

export function assertAcyclic(tasks) {
  const deps = new Map(tasks.map((t) => [String(t._id), t.dependsOn.map(String)]));
  const state = new Map();
  const visit = (id, trail) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) throw AppError.badRequest(`Dependency cycle detected: ${[...trail, id].join(' -> ')}`);
    state.set(id, 1);
    for (const d of deps.get(id) ?? []) visit(d, [...trail, id]);
    state.set(id, 2);
  };
  for (const id of deps.keys()) visit(id, []);
}
