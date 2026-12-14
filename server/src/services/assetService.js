import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { Asset, AssetVersion, Lock } from '../models/index.js';
import { ASSET_CATEGORIES } from '../models/enums.js';
import { runCommand } from '../lib/safeSpawn.js';
import { AppError } from '../lib/errors.js';
import { slugify, resolveInside } from '../lib/paths.js';
import { logActivity } from './events.js';
import { generateKit, parseKit } from '../lib/kit/index.js';
import { contactSheet } from '../lib/kit/sheet.js';

export const GENERATOR_CATEGORY = {
  building: 'buildings', tree: 'nature', rock: 'nature', bush: 'nature', table: 'furniture', chair: 'furniture',
  sword: 'weapons', barrel: 'props', crate: 'props', fence: 'environment', lamp: 'decorations', character: 'characters',
  kit: 'props',
};

/**
 * Normalises a manifest entry. A kit asset can be written `{ name, kit: "<recipe>", category, palette }`
 * or `{ name, generator: "kit", params: { recipe, palette } }`. A manifest-wide palette fills slots the asset leaves out.
 */
export function normalizeSpec(spec, sharedPalette = {}) {
  if (typeof spec?.kit === 'string') {
    const { kit, palette, ...rest } = spec;
    return normalizeSpec({ ...rest, generator: 'kit', params: { recipe: kit, ...(palette ? { palette } : {}) } }, sharedPalette);
  }
  if (spec?.generator === 'kit') {
    const palette = { ...sharedPalette, ...(spec.params?.palette ?? {}) };
    return { ...spec, params: { recipe: String(spec.params?.recipe ?? ''), ...(Object.keys(palette).length ? { palette } : {}) } };
  }
  return spec;
}

export function stableStringify(v) {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`).join(',')}}`;
  return JSON.stringify(v);
}
export const fingerprintOf = (generator, params) => crypto.createHash('sha256').update(`${generator}:${stableStringify(params ?? {})}`).digest('hex');

/** One numbered image of every asset plus an index, for the look-review step. */
async function writeContactSheet(dir, entries) {
  const previews = await Promise.all(entries.map(async (e) => {
    const png = e.files.find((f) => f.endsWith('.png'));
    return png ? fs.readFile(path.join(dir, png)).catch(() => null) : null;
  }));
  await fs.writeFile(path.join(dir, 'assets', 'preview', 'contact-sheet.png'), contactSheet(previews));
  const d = (e) => (e.dimensions ? `${e.dimensions.x} x ${e.dimensions.y} x ${e.dimensions.z}` : '?');
  const lines = [
    '# Asset contact sheet',
    '',
    'Image: `assets/preview/contact-sheet.png`. Tiles are numbered left to right, top to bottom. Each tile shows the asset',
    'next to a grey 5-stud player figure on a stud grid (1-stud lines, or 4-stud lines for big assets), so size can be judged.',
    'Dimensions are width x depth x height in studs (kit assets) or metres (Blender presets).',
    '',
    '| # | Asset | Triangles | Size | Reused |',
    '|---|---|---|---|---|',
    ...entries.map((e, i) => `| ${i + 1} | ${e.name} | ${e.triCount} | ${d(e)} | ${e.reused ? 'yes' : 'no'} |`),
    '',
  ];
  await fs.writeFile(path.join(dir, 'assets', 'preview', 'CONTACT_SHEET.md'), lines.join('\n'));
}

export function createAssetService(config, settings) {
  const script = path.join(config.studioRoot, 'blender', 'semivra_generate.py');

  function blenderInvocation(extra) {
    const py = settings.get('paths.blenderPython');
    if (py) return { bin: py, allowAs: 'python', args: [script, ...extra] };
    const bin = settings.get('paths.blender') || 'blender';
    return { bin, allowAs: 'blender', args: ['--background', '--factory-startup', '--python', script, '--', ...extra] };
  }

  async function withBlenderLock(owner, fn) {
    const key = 'blender:scene';
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    try {
      const got = await Lock.findOneAndUpdate({ key, $or: [{ expiresAt: { $lt: new Date() } }, { owner }] }, { key, owner, expiresAt }, { upsert: true, returnDocument: 'after' });
      if (!got) throw new Error('lock');
    } catch {
      throw AppError.conflict('Blender is busy with another job; try again shortly');
    }
    try { return await fn(); } finally { await Lock.deleteOne({ key, owner }); }
  }

  async function runGenerator({ generator, params, outDir, name, maxTris, signal }) {
    if (generator === 'kit') {
      signal?.throwIfAborted();
      try {
        return await generateKit({ recipe: params.recipe, palette: params.palette, outDir, name, maxTris });
      } catch (err) {
        if (err.code === 'KIT_SYNTAX') throw Object.assign(new Error(`Kit recipe for ${name}: ${err.message}`), { code: 'ASSET_INVALID' });
        throw err;
      }
    }
    await fs.mkdir(path.dirname(outDir), { recursive: true });
    const paramsFile = `${outDir}.params.json`;
    await fs.writeFile(paramsFile, JSON.stringify(params ?? {}));
    const { bin, args, allowAs } = blenderInvocation(['--generator', generator, '--params', paramsFile, '--out', outDir, '--name', name, '--max-tris', String(maxTris), '--preview']);
    try {
      const r = await runCommand(bin, args, { allowAs, timeoutMs: 5 * 60_000, signal });
      if (r.notFound) throw Object.assign(new Error('Missing dependency: Blender (set Blender or a bpy-enabled Python in Settings)'), { code: 'MISSING_DEPENDENCY' });
      const line = r.stdout.split(/\r?\n/).find((l) => l.startsWith('SEMIVRA_REPORT '));
      if (!line) throw Object.assign(new Error(`Blender generator produced no report (exit ${r.code}): ${r.stderr.slice(-1500)}`), { code: 'BLENDER_FAILED' });
      return JSON.parse(line.slice('SEMIVRA_REPORT '.length));
    } finally {
      await fs.rm(paramsFile, { force: true });
    }
  }

  async function createVersion(asset, report, versionNo, notes) {
    const rel = (p) => (p ? path.relative(config.assetLibraryRoot, path.resolve(p)).split(path.sep).join('/') : null);
    return AssetVersion.create({
      asset: asset._id, version: versionNo, sourceFile: rel(report.sourceFile), previewFile: rel(report.previewFile), collisionFile: rel(report.collisionFile),
      exportFiles: report.exportFiles.map((f) => ({ format: f.format, bytes: f.bytes, path: rel(f.path) })),
      blenderVersion: report.blenderVersion, dimensions: report.dimensions, polyCount: report.polyCount, triCount: report.triCount,
      materials: report.materials, validation: report.validation, stats: report.stats, notes,
    });
  }

  const service = {
    async list({ q, category, tag, projectId, limit = 100 } = {}) {
      const filter = { deletedAt: null };
      if (category) filter.category = category;
      if (tag) filter.tags = tag;
      if (projectId) filter.projects = projectId;
      if (q) filter.$text = { $search: String(q).slice(0, 200) };
      const assets = await Asset.find(filter).sort({ updatedAt: -1 }).limit(Math.min(500, limit)).lean();
      const versions = await AssetVersion.find({ $or: assets.map((a) => ({ asset: a._id, version: a.currentVersion })) }).lean();
      const byAsset = new Map(versions.map((v) => [String(v.asset), v]));
      return assets.map((a) => ({ ...a, current: byAsset.get(String(a._id)) ?? null }));
    },

    async get(assetId) {
      const asset = await Asset.findOne({ assetId }).lean();
      if (!asset) throw AppError.notFound('Asset');
      const versions = await AssetVersion.find({ asset: asset._id }).sort({ version: -1 }).lean();
      return { ...asset, versions };
    },

    /** Returns an existing (non-deleted) asset built from the same generator + params, if any. */
    async findDuplicate(generator, params) {
      return Asset.findOne({ fingerprint: fingerprintOf(generator, params), deletedAt: null });
    },

    async generate({ generator, name, params = {}, tags = [], description, category, maxTris = 2000, signal, projectId }) {
      if (!GENERATOR_CATEGORY[generator]) throw AppError.badRequest(`Unknown generator ${generator}`);
      const cat = category ?? GENERATOR_CATEGORY[generator];
      if (!ASSET_CATEGORIES.includes(cat)) throw AppError.badRequest('Invalid category');
      if (generator === 'kit') {
        try { parseKit(params.recipe); } catch (err) { throw AppError.badRequest(`Kit recipe: ${err.message}`); }
      }
      const dup = await this.findDuplicate(generator, params);
      if (dup) {
        if (projectId) await Asset.updateOne({ _id: dup._id }, { $addToSet: { projects: projectId } });
        return { asset: dup, reused: true };
      }
      const fingerprint = fingerprintOf(generator, params);
      const assetId = `${slugify(name)}-${fingerprint.slice(0, 8)}`;
      const outDir = resolveInside(config.assetLibraryRoot, path.join(assetId, 'v1'));
      const run = () => runGenerator({ generator, params, outDir, name: slugify(name), maxTris, signal });
      const report = generator === 'kit' ? await run() : await withBlenderLock(`gen:${assetId}`, run);
      if (!report.validation.passed) throw Object.assign(new Error(`Asset failed validation: ${report.validation.issues.join('; ')}`), { code: 'ASSET_INVALID' });
      const asset = await Asset.create({ assetId, name, category: cat, description, tags, generator: { name: generator, params }, fingerprint, currentVersion: 1, projects: projectId ? [projectId] : [] });
      await createVersion(asset, report, 1, 'generated');
      await logActivity({ project: projectId, source: '3d-asset-artist', message: `Asset ${assetId} generated (${report.triCount} tris, ${report.dimensions.x}x${report.dimensions.y}x${report.dimensions.z})` });
      return { asset, reused: false, report };
    },

    /** Adds a new version; previous versions are kept (never silently overwritten). */
    async newVersion(assetId, { params, notes, maxTris = 2000 }) {
      const asset = await Asset.findOne({ assetId, deletedAt: null });
      if (!asset) throw AppError.notFound('Asset');
      const next = asset.currentVersion + 1;
      const merged = { ...(asset.generator?.params ?? {}), ...(params ?? {}) };
      const outDir = resolveInside(config.assetLibraryRoot, path.join(assetId, `v${next}`));
      const run = () => runGenerator({ generator: asset.generator.name, params: merged, outDir, name: slugify(asset.name), maxTris });
      const report = asset.generator.name === 'kit' ? await run() : await withBlenderLock(`ver:${assetId}`, run);
      if (!report.validation.passed) throw AppError.badRequest(`New version failed validation: ${report.validation.issues.join('; ')}`);
      await createVersion(asset, report, next, notes);
      asset.currentVersion = next;
      asset.generator = { name: asset.generator.name, params: merged };
      asset.fingerprint = fingerprintOf(asset.generator.name, merged);
      await asset.save();
      return this.get(assetId);
    },

    async softDelete(assetId) {
      const asset = await Asset.findOneAndUpdate({ assetId, deletedAt: null }, { deletedAt: new Date() }, { returnDocument: 'after' });
      if (!asset) throw AppError.notFound('Asset');
      await logActivity({ source: 'assets', level: 'warn', message: `Shared asset ${assetId} deleted (files retained on disk)` });
      return asset;
    },

    libraryFile(rel) { return resolveInside(config.assetLibraryRoot, rel); },

    /** Pipeline entry point: reuse-first generation + copy exports into the project workspace. */
    async generateForProject({ project, task, signal, specs }) {
      if (!specs.length) {
        const manifest = JSON.parse(await fs.readFile(path.join(project.directory, 'docs', 'asset-manifest.json'), 'utf8'));
        specs = (manifest.assets ?? []).map((a) => normalizeSpec(a, manifest.palette)).filter((a) => GENERATOR_CATEGORY[a.generator]);
      } else {
        specs = specs.map((s) => normalizeSpec(s));
      }
      if (!specs.length) throw Object.assign(new Error('Asset manifest contains no generatable assets'), { code: 'NO_ASSETS' });
      const entries = [];
      for (const spec of specs.slice(0, 40)) {
        // eslint-disable-next-line no-await-in-loop
        const { asset, reused } = await this.generate({ ...spec, maxTris: project.assetSettings?.maxTriangles ?? 2000, signal, projectId: project._id });
        // eslint-disable-next-line no-await-in-loop
        const v = await AssetVersion.findOne({ asset: asset._id, version: asset.currentVersion }).lean();
        const copied = [];
        for (const f of [...v.exportFiles, { format: 'png', path: v.previewFile }].filter((x) => x.path)) {
          const dest = path.join(project.directory, f.format === 'png' ? 'assets/preview' : 'assets/export', path.basename(f.path));
          // eslint-disable-next-line no-await-in-loop
          await fs.copyFile(this.libraryFile(f.path), dest);
          copied.push(path.relative(project.directory, dest).split(path.sep).join('/'));
        }
        entries.push({ assetId: asset.assetId, name: asset.name, version: asset.currentVersion, reused, triCount: v.triCount, dimensions: v.dimensions, files: copied });
      }
      await fs.writeFile(path.join(project.directory, 'assets', 'registry.json'), JSON.stringify({ generatedAt: new Date().toISOString(), task: task?.key, assets: entries }, null, 2));
      await writeContactSheet(project.directory, entries);
      return { result: { generated: entries.filter((e) => !e.reused).length, reused: entries.filter((e) => e.reused).length } };
    },
  };
  return service;
}
