import { LIMITS as REF_LIMITS, ACCEPTED_EXTENSIONS, ReferenceLink, ReferenceUploadMeta } from '../services/referenceService.js';
import { resolveAgentOptions, ModelId, Effort } from '../lib/agentOptions.js';
import { estimateProject, calibrate, familyOf, DEFAULT_PCT_PER_USD } from '../lib/usage.js';
import { z } from 'zod';
import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import {
  Project, Task, PipelineStage, AgentRun, Asset, ActivityLog, Approval, Build, TestResult, WorkflowDefinition,
} from '../models/index.js';
import { AGENT_ROLES } from '../models/enums.js';
import { AppError } from '../lib/errors.js';
import { resolveInside } from '../lib/paths.js';
import { asyncH } from '../middleware/security.js';
import { parse, objectId, ProjectCreate, ProjectUpdate, AssetGenerate, AssetNewVersion, KitPreview, Decision } from '../lib/validation.js';
import { buildKit } from '../lib/kit/index.js';
import { renderPreview } from '../lib/kit/export.js';
import { getWorkflow, ROBLOX_DEFAULT } from '../workflow/definitions.js';
import { logActivity } from '../services/events.js';
import { dbState } from '../db/connect.js';

const READABLE_DIRS = ['docs', 'reports', 'assets', 'game', 'screenshots', 'builds', 'references'];
const TEXT_EXT = new Set(['.md', '.json', '.txt', '.luau', '.lua', '.toml', '.yml']);
const IMG_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const IMG_TYPE = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const oid = (v) => new mongoose.Types.ObjectId(parse(objectId, v));
const limitOf = (v, d = 50, max = 500) => Math.min(max, Math.max(1, Number.parseInt(v, 10) || d));

export function createApiRouter({ config, settings, projects, engine, integrations, assets, runner, references, planLimits }) {
  const r = express.Router();

  async function projectFile(projectId, rel, { allowDirs = READABLE_DIRS } = {}) {
    const p = await projects.get(projectId);
    const clean = String(rel ?? '').replace(/\\/g, '/');
    if (!allowDirs.includes(clean.split('/')[0])) throw AppError.forbidden('Path not readable');
    return { project: p, abs: resolveInside(p.directory, clean), rel: clean };
  }

  // ---------- overview ----------
  r.get('/overview', asyncH(async (_req, res) => {
    const [byStatus, taskByStatus, runsRunning, assetsCount, recent, totalTasks] = await Promise.all([
      Project.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
      Task.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
      AgentRun.countDocuments({ status: { $in: ['starting', 'running'] } }),
      Asset.countDocuments({ deletedAt: null }),
      ActivityLog.find().sort({ createdAt: -1 }).limit(25).lean(),
      Task.countDocuments(),
    ]);
    const ps = Object.fromEntries(byStatus.map((x) => [x._id, x.n]));
    const ts = Object.fromEntries(taskByStatus.map((x) => [x._id, x.n]));
    const done = (ts.succeeded ?? 0) + (ts.skipped ?? 0);
    res.json({
      projects: { total: Object.values(ps).reduce((a, b) => a + b, 0), active: (ps.planning ?? 0) + (ps.in_production ?? 0) + (ps.blocked ?? 0), completed: (ps.completed ?? 0) + (ps.release_candidate ?? 0), byStatus: ps },
      tasks: { total: totalTasks, pending: (ts.queued ?? 0) + (ts.blocked ?? 0) + (ts.waiting_approval ?? 0), running: ts.running ?? 0, failed: ts.failed ?? 0, byStatus: ts },
      agentsRunning: runsRunning, assets: assetsCount,
      progress: totalTasks ? Math.round((done / totalTasks) * 100) : 0,
      pendingApprovals: await Approval.countDocuments({ status: 'pending' }),
      recent,
    });
  }));

  r.get('/activity', asyncH(async (req, res) => {
    const q = {};
    if (req.query.project) q.project = oid(req.query.project);
    if (req.query.level) q.level = String(req.query.level);
    if (req.query.before) q.createdAt = { $lt: new Date(String(req.query.before)) };
    res.json(await ActivityLog.find(q).sort({ createdAt: -1 }).limit(limitOf(req.query.limit, 100)).lean());
  }));

  // ---------- projects ----------
  r.get('/projects', asyncH(async (req, res) => {
    const q = req.query.status ? { status: String(req.query.status) } : { status: { $ne: 'archived' } };
    if (req.query.includeArchived === '1') delete q.status;
    const list = await Project.find(q).sort({ updatedAt: -1 }).lean();
    const prog = await Task.aggregate([{ $match: { project: { $in: list.map((p) => p._id) } } }, { $group: { _id: '$project', total: { $sum: 1 }, done: { $sum: { $cond: [{ $in: ['$status', ['succeeded', 'skipped']] }, 1, 0] } }, failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } } } }]);
    const m = new Map(prog.map((x) => [String(x._id), x]));
    res.json(list.map((p) => { const x = m.get(String(p._id)); return { ...p, progress: x ? { total: x.total, done: x.done, failed: x.failed, percent: Math.round((x.done / x.total) * 100) } : { total: 0, done: 0, failed: 0, percent: 0 } }; }));
  }));

  r.post('/projects', asyncH(async (req, res) => {
    const { startPipeline, ...input } = parse(ProjectCreate, req.body);
    const project = await projects.create(input);
    const wf = await getWorkflow('roblox-default');
    await engine.initPipeline(project, wf);
    if (startPipeline) await engine.start(project._id);
    res.status(201).json(await Project.findById(project._id).lean());
  }));

  r.get('/projects/:id', asyncH(async (req, res) => {
    const p = await projects.get(oid(req.params.id));
    res.json({ ...p.toObject(), progress: await projects.progress(p._id) });
  }));
  r.patch('/projects/:id', asyncH(async (req, res) => res.json(await projects.update(oid(req.params.id), parse(ProjectUpdate, req.body)))));
  r.post('/projects/:id/archive', asyncH(async (req, res) => res.json(await projects.archive(oid(req.params.id)))));
  r.post('/projects/:id/duplicate', asyncH(async (req, res) => {
    const copy = await projects.duplicate(oid(req.params.id));
    await engine.initPipeline(copy, await getWorkflow('roblox-default'));
    res.status(201).json(copy);
  }));

  r.get('/projects/:id/files', asyncH(async (req, res) => {
    const { abs, rel } = await projectFile(req.params.id, req.query.path ?? 'docs');
    const entries = await fs.readdir(abs, { withFileTypes: true }).catch(() => []);
    const out = await Promise.all(entries.filter((e) => !e.name.startsWith('.')).map(async (e) => {
      const st = await fs.stat(path.join(abs, e.name)).catch(() => null);
      return { name: e.name, path: `${rel}/${e.name}`, dir: e.isDirectory(), bytes: st?.size ?? 0, mtime: st?.mtime };
    }));
    res.json(out.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
  }));

  r.get('/projects/:id/file', asyncH(async (req, res) => {
    const { abs } = await projectFile(req.params.id, req.query.path);
    const ext = path.extname(abs).toLowerCase();
    const st = await fs.stat(abs).catch(() => null);
    if (!st?.isFile()) throw AppError.notFound('File');
    if (IMG_EXT.has(ext)) { res.setHeader('Content-Type', IMG_TYPE[ext]); return res.send(await fs.readFile(abs)); }
    if (!TEXT_EXT.has(ext)) throw AppError.forbidden('File type not viewable');
    if (st.size > 1024 * 1024) throw AppError.badRequest('File too large to view');
    res.type('text/plain; charset=utf-8').send(await fs.readFile(abs, 'utf8'));
  }));

  // ---------- reference samples ----------
  r.get('/projects/:id/references', asyncH(async (req, res) => {
    const p = await projects.get(oid(req.params.id));
    res.json({ items: await references.list(p), accepted: ACCEPTED_EXTENSIONS, limits: REF_LIMITS });
  }));
  // Raw body, one file per request: no multipart parser, the size cap applies before buffering finishes.
  r.post('/projects/:id/references', express.raw({ type: 'application/octet-stream', limit: REF_LIMITS.fileBytes }), asyncH(async (req, res) => {
    const p = await projects.get(oid(req.params.id));
    const meta = parse(ReferenceUploadMeta, { name: req.query.name, note: req.query.note ?? '' });
    res.status(201).json(await references.addFile(p, meta, req.body));
  }));
  r.post('/projects/:id/references/link', asyncH(async (req, res) => {
    const p = await projects.get(oid(req.params.id));
    res.status(201).json(await references.addLink(p, parse(ReferenceLink, req.body)));
  }));
  r.delete('/projects/:id/references/:refId', asyncH(async (req, res) => {
    const p = await projects.get(oid(req.params.id));
    res.json(await references.remove(p, String(req.params.refId).slice(0, 64)));
  }));

  // ---------- pipeline ----------
  r.get('/projects/:id/pipeline', asyncH(async (req, res) => {
    const id = oid(req.params.id);
    const [project, stages, tasks] = await Promise.all([Project.findById(id, { name: 1, status: 1, pipelineStatus: 1, workflow: 1 }).lean(), PipelineStage.find({ project: id }).sort({ order: 1 }).lean(), Task.find({ project: id }).sort({ seq: 1, createdAt: 1 }).lean()]);
    if (!project) throw AppError.notFound('Project');
    res.json({ project, stages: stages.map((s) => ({ ...s, tasks: tasks.filter((t) => String(t.stage) === String(s._id)) })) });
  }));
  r.post('/projects/:id/pipeline/init', asyncH(async (req, res) => { const p = await projects.get(oid(req.params.id)); await engine.initPipeline(p, await getWorkflow('roblox-default')); res.status(201).json({ ok: true }); }));
  for (const action of ['start', 'pause', 'cancel', 'resume']) {
    r.post(`/projects/:id/pipeline/${action}`, asyncH(async (req, res) => { await engine[action](oid(req.params.id)); res.json({ ok: true }); }));
  }

  r.post('/projects/:id/stages/:key/rerun', asyncH(async (req, res) => res.json(await engine.rerunFrom(oid(req.params.id), String(req.params.key).slice(0, 40)))));

  r.get('/tasks', asyncH(async (req, res) => {
    const q = {};
    if (req.query.project) q.project = oid(req.query.project);
    if (req.query.status) q.status = { $in: String(req.query.status).split(',') };
    if (req.query.agent) q.agent = String(req.query.agent);
    res.json(await Task.find(q).sort({ updatedAt: -1 }).limit(limitOf(req.query.limit, 200)).populate('project', 'name slug').lean());
  }));
  r.post('/tasks/:id/retry', asyncH(async (req, res) => {
    const t = await engine.retryTask(oid(req.params.id));
    await Project.updateOne({ _id: t.project, pipelineStatus: { $in: ['blocked', 'failed'] } }, { pipelineStatus: 'running', status: 'in_production' });
    res.json(t);
  }));

  // ---------- usage ----------
  const TOKENS = { $add: [{ $ifNull: ['$usage.inputTokens', 0] }, { $ifNull: ['$usage.outputTokens', 0] }, { $ifNull: ['$usage.cacheReadTokens', 0] }, { $ifNull: ['$usage.cacheCreationTokens', 0] }] };
  const usageGroup = (id) => ({ $group: {
    _id: id, runs: { $sum: 1 }, measuredRuns: { $sum: { $cond: [{ $gt: ['$usage', null] }, 1, 0] } },
    totalTokens: { $sum: TOKENS }, outputTokens: { $sum: { $ifNull: ['$usage.outputTokens', 0] } },
    cacheReadTokens: { $sum: { $ifNull: ['$usage.cacheReadTokens', 0] } }, costUsd: { $sum: { $ifNull: ['$costUsd', 0] } }, turns: { $sum: { $ifNull: ['$numTurns', 0] } },
  } });
  const ENDED = { status: { $in: ['succeeded', 'failed', 'timed_out', 'cancelled'] } };

  /** Per role and model family, averages over successful runs that reported usage: the basis of estimates. */
  async function roleHistory() {
    const rows = await AgentRun.aggregate([{ $match: { status: 'succeeded', usage: { $ne: null } } }, usageGroup({ agent: '$agent', model: { $ifNull: ['$model', ''] } })]);
    const out = {};
    for (const r of rows) {
      const fam = familyOf(r._id.model);
      const cur = (out[r._id.agent] ??= {})[fam] ?? { runs: 0, total: 0, output: 0, cost: 0 };
      cur.runs += r.runs; cur.total += r.totalTokens; cur.output += r.outputTokens; cur.cost += r.costUsd;
      out[r._id.agent][fam] = cur;
    }
    for (const fams of Object.values(out)) {
      for (const [f, c] of Object.entries(fams)) fams[f] = { runs: c.runs, avgTotalTokens: c.total / c.runs, avgOutputTokens: c.output / c.runs, avgCostUsd: c.cost / c.runs };
    }
    return out;
  }

  /** Current plan windows plus % per API-equivalent dollar, calibrated from runs once there is enough data. */
  async function limitsContext() {
    const status = await planLimits?.get().catch(() => null);
    const plan = status?.plan ?? 'pro';
    const runs = await AgentRun.find({ 'limits.start': { $exists: true }, costUsd: { $gt: 0 } }, { limits: 1, costUsd: 1 }).sort({ startedAt: -1 }).limit(500).lean();
    return { plan, subscription: status?.subscription ?? null, current: status?.current ?? null, checkedAt: status?.checkedAt ?? null, pctPerUsd: calibrate(runs, DEFAULT_PCT_PER_USD[plan]) };
  }
  const ScopeQuery = z.object({
    model: ModelId.optional(), effort: Effort.optional(),
    mechanics: z.coerce.number().int().min(0).max(50).optional(),
    references: z.coerce.number().int().min(0).max(50).optional(),
    maxAttempts: z.coerce.number().int().min(1).max(5).optional(),
    multiplayer: z.enum(['single', 'coop', 'pvp', 'mmo']).optional(),
  });
  const workflowOf = async (p) => (await getWorkflow(p?.workflow?.key ?? 'roblox-default', p?.workflow?.version)) ?? ROBLOX_DEFAULT;

  r.get('/usage', asyncH(async (req, res) => {
    const days = Math.min(Math.max(Number(req.query.days) || 0, 0), 3650);
    const match = { ...ENDED, ...(days ? { startedAt: { $gte: new Date(Date.now() - days * 86_400_000) } } : {}) };
    const [totals, byProject, byRole, byModel, byDay] = await Promise.all([
      AgentRun.aggregate([{ $match: match }, usageGroup(null)]),
      AgentRun.aggregate([{ $match: match }, usageGroup('$project'), { $sort: { totalTokens: -1 } }]),
      AgentRun.aggregate([{ $match: match }, usageGroup('$agent'), { $sort: { totalTokens: -1 } }]),
      AgentRun.aggregate([{ $match: match }, usageGroup({ $ifNull: ['$model', 'default'] }), { $sort: { totalTokens: -1 } }]),
      AgentRun.aggregate([{ $match: { ...ENDED, startedAt: { $gte: new Date(Date.now() - 14 * 86_400_000) } } }, usageGroup({ $dateToString: { format: '%Y-%m-%d', date: '$startedAt' } }), { $sort: { _id: 1 } }]),
    ]);
    const names = Object.fromEntries((await Project.find({ _id: { $in: byProject.map((x) => x._id) } }, { name: 1 }).lean()).map((p) => [String(p._id), p.name]));
    const empty = { runs: 0, measuredRuns: 0, totalTokens: 0, outputTokens: 0, cacheReadTokens: 0, costUsd: 0, turns: 0 };
    res.json({
      days, totals: totals[0] ?? empty,
      byProject: byProject.map((x) => ({ ...x, project: x._id, name: names[String(x._id)] ?? '(deleted project)' })),
      byRole: byRole.map((x) => ({ ...x, role: x._id })), byModel: byModel.map((x) => ({ ...x, model: x._id })), byDay: byDay.map((x) => ({ ...x, day: x._id })),
    });
  }));

  r.get('/usage/limits', asyncH(async (_req, res) => res.json(await limitsContext())));
  // Spends one tiny Haiku request to read the plan's current windows.
  r.post('/usage/limits/check', asyncH(async (_req, res) => {
    try { await planLimits.check(); } catch (e) { throw AppError.badRequest(e.message); }
    res.json(await limitsContext());
  }));

  // Estimate for a game not created yet, with the model/effort it would get.
  r.get('/usage/estimate', asyncH(async (req, res) => {
    const q = parse(ScopeQuery, req.query);
    const project = { production: { agentModel: q.model ?? '', agentEffort: q.effort ?? '' } };
    const scope = { mechanics: q.mechanics, references: q.references, maxAttempts: q.maxAttempts, multiplayer: q.multiplayer };
    res.json(estimateProject({ definition: await workflowOf(null), project, agents: settings.get('agents'), history: await roleHistory(), scope, limits: await limitsContext() }));
  }));

  r.get('/projects/:id/usage', asyncH(async (req, res) => {
    const p = await projects.get(oid(req.params.id));
    const [actual, byRole] = await Promise.all([
      AgentRun.aggregate([{ $match: { project: p._id, ...ENDED } }, usageGroup(null)]),
      AgentRun.aggregate([{ $match: { project: p._id, ...ENDED } }, usageGroup('$agent'), { $sort: { totalTokens: -1 } }]),
    ]);
    const refs = (await references.list(p).catch(() => [])).length;
    const scope = { mechanics: p.mechanics?.length, references: refs, maxAttempts: p.production?.maxTaskAttempts, multiplayer: p.multiplayer?.mode };
    const estimate = estimateProject({ definition: await workflowOf(p), project: p, agents: settings.get('agents'), history: await roleHistory(), scope, limits: await limitsContext() });
    res.json({ actual: actual[0] ?? null, byRole: byRole.map((x) => ({ ...x, role: x._id })), estimate });
  }));

  // ---------- agents ----------
  r.get('/agents', asyncH(async (_req, res) => {
    const stats = await AgentRun.aggregate([{ $group: { _id: { agent: '$agent', status: '$status' }, n: { $sum: 1 }, cost: { $sum: { $ifNull: ['$costUsd', 0] } } } }]);
    const defs = await Promise.all(AGENT_ROLES.map(async (role) => {
      const raw = await fs.readFile(path.join(config.studioRoot, 'agents', `${role}.md`), 'utf8').catch(() => '');
      const fm = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      const meta = Object.fromEntries((fm?.[1] ?? '').split('\n').map((l) => l.split(/:\s(.+)/)).filter((x) => x[1]).map(([k, v]) => [k.trim(), v.trim()]));
      const s = stats.filter((x) => x._id.agent === role);
      return {
        role, description: meta.description ?? '', tools: (meta.tools ?? '').split(',').map((t) => t.trim()).filter(Boolean), instructions: fm?.[2]?.trim() ?? '',
        defaults: resolveAgentOptions({ role, agents: settings.get('agents') }),
        runs: Object.fromEntries(s.map((x) => [x._id.status, x.n])), costUsd: s.reduce((a, x) => a + x.cost, 0),
      };
    }));
    res.json({ agents: defs, active: runner.activeCount() });
  }));
  r.get('/agent-runs', asyncH(async (req, res) => {
    const q = {};
    if (req.query.project) q.project = oid(req.query.project);
    if (req.query.agent) q.agent = String(req.query.agent);
    if (req.query.status) q.status = { $in: String(req.query.status).split(',') };
    res.json(await AgentRun.find(q).sort({ createdAt: -1 }).limit(limitOf(req.query.limit, 100)).populate('project', 'name').populate('task', 'key title').lean());
  }));
  r.get('/agent-runs/:id/log', asyncH(async (req, res) => {
    const run = await AgentRun.findById(oid(req.params.id)).lean();
    if (!run?.logFile) throw AppError.notFound('Run log');
    const project = await Project.findById(run.project).lean();
    const abs = resolveInside(path.join(project.directory, 'logs'), path.relative(path.join(project.directory, 'logs'), run.logFile));
    const text = await fs.readFile(abs, 'utf8').catch(() => '');
    const lines = text.trim().split('\n').slice(-limitOf(req.query.limit, 300, 2000));
    const events = lines.map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean).map((e) => ({
      type: e.type, subtype: e.subtype,
      text: e.type === 'assistant' ? (e.message?.content ?? []).map((c) => (c.type === 'text' ? c.text : c.type === 'tool_use' ? `→ ${c.name} ${JSON.stringify(c.input).slice(0, 300)}` : '')).join('\n')
        : e.type === 'user' ? (e.message?.content ?? []).map((c) => (c.type === 'tool_result' ? `← ${String(typeof c.content === 'string' ? c.content : JSON.stringify(c.content)).slice(0, 300)}` : '')).join('\n')
          : e.type === 'result' ? e.result : e.type === 'system' ? `${e.subtype} ${e.model ?? ''}` : '',
    }));
    res.json({ run, events });
  }));
  r.post('/agent-runs/:id/stop', asyncH(async (req, res) => res.json({ stopped: runner.stop(req.params.id) })));

  // ---------- assets ----------
  r.get('/assets', asyncH(async (req, res) => res.json(await assets.list({ q: req.query.q, category: req.query.category, tag: req.query.tag, projectId: req.query.project ? oid(req.query.project) : undefined }))));
  r.post('/assets/generate', asyncH(async (req, res) => {
    const body = parse(AssetGenerate, req.body);
    const out = await assets.generate(body);
    res.status(out.reused ? 200 : 201).json({ reused: out.reused, asset: await assets.get(out.asset.assetId) });
  }));
  // Live preview of a kit recipe: nothing is written to disk.
  r.post('/assets/kit/preview', asyncH(async (req, res) => {
    const body = parse(KitPreview, req.body);
    let built;
    try { built = buildKit(body.recipe, { palette: body.palette }); } catch (err) {
      if (err.code === 'KIT_SYNTAX') return res.json({ ok: false, error: err.message });
      throw err;
    }
    const [x, z, y] = [built.bounds.size[0], built.bounds.size[1], built.bounds.size[2]];
    res.json({
      ok: true, tris: built.tris, dimensions: { x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2) }, warnings: built.warnings, stats: built.stats,
      png: `data:image/png;base64,${renderPreview(built.faces, built.bounds, { size: 256 }).toString('base64')}`,
    });
  }));
  r.get('/assets/:assetId', asyncH(async (req, res) => res.json(await assets.get(String(req.params.assetId)))));
  r.post('/assets/:assetId/versions', asyncH(async (req, res) => res.status(201).json(await assets.newVersion(String(req.params.assetId), parse(AssetNewVersion, req.body)))));
  r.delete('/assets/:assetId', asyncH(async (req, res) => {
    const a = await Asset.findOne({ assetId: String(req.params.assetId), deletedAt: null }).lean();
    if (!a) throw AppError.notFound('Asset');
    const approval = await Approval.create({ kind: 'delete_shared_asset', summary: `Delete shared asset ${a.assetId} (used by ${a.projects.length} project(s))`, payload: { assetId: a.assetId } });
    await logActivity({ source: 'assets', level: 'warn', message: `Deletion of ${a.assetId} requested; awaiting approval` });
    res.status(202).json({ approval });
  }));
  r.get('/library-file', asyncH(async (req, res) => {
    const abs = assets.libraryFile(String(req.query.path ?? ''));
    if (path.extname(abs).toLowerCase() !== '.png') throw AppError.forbidden('Only previews are served');
    res.setHeader('Content-Type', 'image/png');
    res.send(await fs.readFile(abs).catch(() => { throw AppError.notFound('Preview'); }));
  }));

  // ---------- approvals ----------
  r.get('/approvals', asyncH(async (req, res) => res.json(await Approval.find(req.query.status ? { status: String(req.query.status) } : {}).sort({ createdAt: -1 }).limit(200).populate('project', 'name').lean())));
  r.post('/approvals/:id/decision', asyncH(async (req, res) => {
    const { approved, note } = parse(Decision, req.body);
    const a = await engine.decideApproval(oid(req.params.id), approved, note);
    if (approved && a.kind === 'delete_shared_asset') await assets.softDelete(a.payload.assetId);
    if (approved && a.kind === 'publish' && a.project) await Build.updateMany({ project: a.project, status: 'release_candidate' }, { approval: a._id });
    res.json(a);
  }));

  // ---------- builds, tests ----------
  r.get('/builds', asyncH(async (req, res) => res.json(await Build.find(req.query.project ? { project: oid(req.query.project) } : {}).sort({ createdAt: -1 }).limit(200).populate('project', 'name').populate('approval', 'status decidedAt').lean())));
  r.get('/test-results', asyncH(async (req, res) => {
    const q = {};
    if (req.query.project) q.project = oid(req.query.project);
    if (req.query.kind) q.kind = String(req.query.kind);
    res.json(await TestResult.find(q, { output: req.query.full === '1' ? 1 : { $substrCP: ['$output', 0, 4000] }, suite: 1, kind: 1, status: 1, passed: 1, failed: 1, durationMs: 1, failures: 1, project: 1, task: 1, createdAt: 1, screenshots: 1 }).sort({ createdAt: -1 }).limit(limitOf(req.query.limit, 100)).populate('project', 'name').lean());
  }));

  // ---------- integrations, settings, engine ----------
  r.get('/integrations', asyncH(async (_req, res) => res.json(await integrations.list())));
  r.post('/integrations/check', asyncH(async (_req, res) => res.json(await integrations.checkAll())));
  r.post('/integrations/:key/check', asyncH(async (req, res) => {
    const d = await integrations.check(String(req.params.key));
    if (!d) throw AppError.notFound('Integration');
    res.json(d);
  }));
  r.get('/settings', (_req, res) => res.json(settings.all()));
  r.put('/settings', asyncH(async (req, res) => {
    let next;
    try { next = await settings.update(req.body ?? {}); } catch (e) { if (e.issues) throw AppError.badRequest('Invalid settings', e.issues); throw e; }
    res.json(next);
  }));
  r.get('/workflows', asyncH(async (_req, res) => res.json(await WorkflowDefinition.find().sort({ key: 1, version: -1 }).lean())));
  r.get('/engine', (_req, res) => res.json({ running: engine.runningCount(), paused: Boolean(settings.get('engine.paused')), db: dbState(), dataRoot: config.dataRoot, instanceId: config.instanceId }));
  r.post('/engine/:action(pause|resume)', asyncH(async (req, res) => res.json(await settings.update({ engine: { paused: req.params.action === 'pause' } }))));

  return r;
}
