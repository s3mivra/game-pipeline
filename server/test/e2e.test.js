import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import request from 'supertest';
import { mongoAvailable, startStudio, brief } from './helpers.js';
import { Task, TestResult, Asset, Build, Approval, AgentRun } from '../src/models/index.js';

const has = (bin) => { try { execFileSync(bin, ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } };
const BPY = process.env.SEMIVRA_TEST_BLENDER_PYTHON;
// Either a bpy-enabled Python or a Blender executable can generate assets.
const BLENDER = process.env.SEMIVRA_TEST_BLENDER;
const ready = (await mongoAvailable()) && Boolean(BPY || BLENDER) && ['rojo', 'selene', 'stylua', 'lune'].every(has);
const d = ready ? describe : describe.skip;

d('end-to-end: concept to release candidate through the HTTP API', () => {
  let s;
  let api;
  beforeAll(async () => {
    s = await startStudio({ settings: { paths: BPY ? { blenderPython: BPY } : { blender: BLENDER } } });
    await s.integrations.check('claude-code');
    const host = `127.0.0.1:${s.config.port}`;
    api = (method, url) => request(s.app)[method](url).set('Host', host).set('Authorization', 'Bearer test-token');
  });
  afterAll(async () => { await s?.stop(); });

  it('rejects unauthenticated and foreign-host requests', async () => {
    await request(s.app).get('/api/overview').set('Host', `127.0.0.1:${s.config.port}`).expect(401);
    await request(s.app).get('/api/overview').set('Host', 'evil.example:80').set('Authorization', 'Bearer test-token').expect(403);
    await api('get', '/api/projects/not-an-id').expect(400);
    await api('post', '/api/projects').send({ name: 'x' }).expect(400);
  });

  it('runs all nine stages, repairs a deliberately failing test, and gates publishing', async () => {
    const created = await api('post', '/api/projects').send({ ...brief('Village Demo'), startPipeline: true }).expect(201);
    const id = created.body._id;

    const deadline = Date.now() + 240_000;
    let approval;
    while (Date.now() < deadline) {
      // eslint-disable-next-line no-await-in-loop
      await s.engine.waitIdle(5000);
      // eslint-disable-next-line no-await-in-loop
      const pipe = (await api('get', `/api/projects/${id}/pipeline`)).body;
      const failed = pipe.stages.flatMap((st) => st.tasks).filter((t) => t.status === 'failed');
      if (failed.length) throw new Error(`Task failed: ${failed.map((t) => `${t.key}: ${t.error?.message}`).join('\n')}`);
      // eslint-disable-next-line no-await-in-loop
      approval = (await api('get', '/api/approvals?status=pending').expect(200)).body.find((a) => a.kind === 'publish');
      if (approval) break;
      // fast-forward any retry backoff
      // eslint-disable-next-line no-await-in-loop
      await Task.updateMany({ status: 'queued' }, { nextRunAt: new Date() });
    }
    expect(approval).toBeTruthy();

    const pipe = (await api('get', `/api/projects/${id}/pipeline`)).body;
    expect(pipe.stages.map((st) => st.status)).toEqual([...Array(8).fill('completed'), 'running']);
    const byKey = Object.fromEntries(pipe.stages.flatMap((st) => st.tasks).map((t) => [t.key, t]));
    expect(byKey.playtest.status).toBe('skipped'); // run-in-roblox / Studio not available here: reported, not faked
    for (const k of ['gdd', 'gdd-verify', 'architecture', 'generate-assets', 'asset-review', 'rebuild-assets', 'environment', 'gameplay', 'ui', 'rojo-build', 'lint', 'format', 'unit-tests', 'qa-report', 'optimization', 'release-build', 'release-docs']) {
      expect(byKey[k].status, k).toBe('succeeded');
    }

    // Asset stage: a kit recipe built in-process, real Blender output for presets, reuse of the duplicate manifest entry.
    const project = (await api('get', `/api/projects/${id}`)).body;
    const registry = JSON.parse(await fs.readFile(path.join(project.directory, 'assets', 'registry.json'), 'utf8'));
    expect(registry.assets.map((a) => a.name)).toEqual(['Coin', 'Cottage', 'Pine', 'Pine']);
    expect(await Asset.countDocuments()).toBe(3);
    const coin = registry.assets[0];
    expect(coin.dimensions).toEqual({ x: 2, y: 0.4, z: 2 });
    expect(coin.files.map((f) => path.extname(f)).sort()).toEqual(['.glb', '.mtl', '.obj', '.png']);
    // Contact sheet for the review step: one numbered image + index, rebuilt after review (assets reused, not regenerated).
    const sheet = await fs.readFile(path.join(project.directory, 'assets/preview/contact-sheet.png'));
    expect(sheet.subarray(1, 4).toString()).toBe('PNG');
    expect(await fs.readFile(path.join(project.directory, 'assets/preview/CONTACT_SHEET.md'), 'utf8')).toMatch(/\| 1 \| Coin \|/);
    expect(registry.task).toBe('rebuild-assets');
    expect(registry.assets.every((a) => a.reused)).toBe(true);
    expect(await fs.readFile(path.join(project.directory, 'reports/asset-review.md'), 'utf8')).toMatch(/No changes/);
    const coinAsset = await Asset.findOne({ name: 'Coin' }).lean();
    expect(coinAsset.generator.params.palette).toEqual({ accent: '#ffd23f' });
    const lib = (await api('get', '/api/assets')).body;
    expect(lib[0].current.triCount).toBeGreaterThan(10);
    expect(lib[0].current.validation.passed).toBe(true);
    const png = await api('get', `/api/library-file?path=${encodeURIComponent(lib[0].current.previewFile)}`).expect(200);
    expect(png.body.subarray(1, 4).toString()).toBe('PNG');

    // QA: deliberately introduced failure recorded, fixed by the repair agent, re-run and recorded as passing.
    const unit = await TestResult.find({ kind: 'unit' }).sort({ createdAt: 1 }).lean();
    expect(unit.map((u) => [u.suite, u.status, u.passed, u.failed])).toEqual([['lune specs', 'failed', 7, 1], ['lune specs (after fix)', 'passed', 8, 0]]);
    expect(unit[0].failures[0].message).toMatch(/expected 4, got 6/);
    expect(await fs.readFile(path.join(project.directory, 'game/src/shared/Rewards.luau'), 'utf8')).toMatch(/level \+ 1/);
    expect(await AgentRun.countDocuments({ agent: 'gameplay-programmer', status: 'succeeded' })).toBe(2);
    const skippedNote = await api('get', `/api/projects/${id}/file?path=reports/playtest.skipped.md`).expect(200);
    expect(skippedNote.text).toMatch(/not run/);

    // Usage: every agent run reported tokens, and estimates now come from this history.
    const usage = (await api('get', '/api/usage').expect(200)).body;
    expect(usage.totals.measuredRuns).toBe(usage.totals.runs);
    expect(usage.totals.totalTokens).toBe(usage.totals.runs * 6500);
    expect(usage.byProject.find((x) => x.project === id).name).toBeTruthy();
    const pu = (await api('get', `/api/projects/${id}/usage`).expect(200)).body;
    expect(pu.actual.runs).toBeGreaterThan(0);
    expect(pu.estimate.tasks.find((t) => t.agent === 'game-director').source).toBe('history');
    const est = (await api('get', '/api/usage/estimate?model=haiku&effort=low').expect(200)).body;
    expect(est.tasks.every((t) => t.model === 'haiku' && t.effort === 'low')).toBe(true);
    expect(est.limits.fiveHour.estimatedPct).toBeGreaterThan(0);
    const bigger = (await api('get', '/api/usage/estimate?model=haiku&effort=low&mechanics=10&references=4&maxAttempts=3').expect(200)).body;
    expect(bigger.totals.totalTokens).toBeGreaterThan(est.totals.totalTokens);
    expect(bigger.worstCase.attempts).toBe(3);
    const limits = (await api('get', '/api/usage/limits').expect(200)).body;
    expect(limits.current.fiveHour.utilization).toBeGreaterThan(0);
    await api('get', '/api/usage/estimate?model=--evil').expect(400);

    // Builds recorded from real Rojo output.
    const builds = await Build.find().sort({ createdAt: 1 }).lean();
    expect(builds.map((b) => [b.label, b.status])).toEqual([['integration', 'succeeded'], ['release-candidate', 'release_candidate']]);
    expect(builds[1].bytes).toBeGreaterThan(1000);

    // Publishing requires the owner.
    await api('post', `/api/approvals/${approval._id}/decision`).send({ approved: true, note: 'ship' }).expect(200);
    await s.engine.waitIdle(5000);
    const final = (await api('get', `/api/projects/${id}`)).body;
    expect(final.status).toBe('release_candidate');
    expect(final.progress.percent).toBe(100);
    expect((await Build.findOne({ label: 'release-candidate' })).approval).toBeTruthy();

    const overview = (await api('get', '/api/overview')).body;
    expect(overview).toMatchObject({ assets: 3, progress: 100, tasks: { failed: 0 } });
    // Git history holds a checkpoint per task.
    const log = execFileSync('git', ['log', '--oneline'], { cwd: project.directory }).toString();
    expect(log).toMatch(/unit-tests: Unit tests/);
  }, 300_000);

  it('blocks path traversal and requires approval to delete shared assets', async () => {
    const [p] = (await api('get', '/api/projects')).body;
    await api('get', `/api/projects/${p._id}/file?path=../../etc/passwd`).expect(403);
    await api('get', `/api/projects/${p._id}/file?path=.git/config`).expect(403);
    await api('get', '/api/library-file?path=../settings.json').expect(403);
    const [a] = (await api('get', '/api/assets')).body;
    const del = await api('delete', `/api/assets/${a.assetId}`).expect(202);
    expect((await Asset.findOne({ assetId: a.assetId })).deletedAt).toBeFalsy();
    await api('post', `/api/approvals/${del.body.approval._id}/decision`).send({ approved: true }).expect(200);
    expect((await Asset.findOne({ assetId: a.assetId })).deletedAt).toBeTruthy();
    expect(await Approval.countDocuments({ kind: 'delete_shared_asset', status: 'approved' })).toBe(1);
  });
});
