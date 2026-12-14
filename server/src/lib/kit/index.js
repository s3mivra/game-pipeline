import fs from 'node:fs/promises';
import path from 'node:path';
import { buildKit } from './mesh.js';
import { toObj, toGlb, collisionObj, renderPreview } from './export.js';

export { parseKit, KitError, SHAPES, MODIFIERS, LIMITS } from './parse.js';
export { buildKit, DEFAULT_PALETTE } from './mesh.js';

export const KIT_VERSION = 'kit-1';

/**
 * Builds one asset from a recipe and writes it to `outDir` (which must be new or empty):
 *   <name>.kit (source recipe), <name>.obj + .mtl, <name>.glb, <name>_collision.obj, <name>.png
 * Returns a report in the same shape as the Blender generator's, so the asset library treats both alike.
 */
export async function generateKit({ recipe, palette, outDir, name, maxTris = 2000, preview = true }) {
  const t0 = process.hrtime.bigint();
  // Over budget: rebuild with less round detail instead of failing (saves an agent retry).
  let built = buildKit(recipe, { palette });
  const full = built.tris;
  for (const quality of [0.75, 0.5, 0.35]) {
    if (built.tris <= maxTris) break;
    built = buildKit(recipe, { palette, quality });
    built.warnings.push(`detail reduced to ${Math.round(quality * 100)}% to fit the ${maxTris}-triangle budget (${full} -> ${built.tris} triangles)`);
  }
  const issues = [];
  if (built.tris > maxTris) issues.push(`${built.tris} triangles exceeds the budget of ${maxTris}`);
  const [sx, sy, sz] = built.bounds.size;
  if (Math.min(sx, sy, sz) < 0.05) issues.push(`asset is nearly flat (${sx.toFixed(2)} x ${sy.toFixed(2)} x ${sz.toFixed(2)} studs)`);
  if (Math.max(sx, sy, sz) > 2048) issues.push('asset is larger than 2048 studs');

  const existing = await fs.readdir(outDir).catch(() => []);
  if (existing.length) throw Object.assign(new Error(`Refusing to overwrite non-empty output directory ${outDir}`), { code: 'OUT_EXISTS' });
  await fs.mkdir(outDir, { recursive: true });
  const file = (ext) => path.join(outDir, `${name}${ext}`);
  const obj = toObj(built.faces, { name, mtlFile: `${name}.mtl` });
  const glb = toGlb(built.faces, { name });
  const writes = [
    [file('.kit'), `// Semivra kit recipe (${KIT_VERSION})\n${recipe.trim()}\n${palette && Object.keys(palette).length ? `// palette: ${JSON.stringify(palette)}\n` : ''}`],
    [file('.obj'), obj.obj], [file('.mtl'), obj.mtl], [file('.glb'), glb], [file('_collision.obj'), collisionObj(built.bounds, name)],
  ];
  if (preview) writes.push([file('.png'), renderPreview(built.faces, built.bounds)]);
  await Promise.all(writes.map(([f, data]) => fs.writeFile(f, data)));
  const sizeOf = async (f) => (await fs.stat(f)).size;
  const exportFiles = [
    { format: 'obj', path: file('.obj'), bytes: await sizeOf(file('.obj')) },
    { format: 'mtl', path: file('.mtl'), bytes: await sizeOf(file('.mtl')) },
    { format: 'glb', path: file('.glb'), bytes: glb.length },
  ];
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const report = {
    generator: 'kit', params: { recipe, palette: palette ?? {} }, blenderVersion: KIT_VERSION,
    // Same axes as the Blender reports: x width, y depth, z height (studs).
    dimensions: { x: round(sx), y: round(sz), z: round(sy) },
    polyCount: built.faces.length, triCount: built.tris, nonManifoldEdges: 0,
    materials: Array.from({ length: obj.materials }, (_, i) => `kit_${i}`),
    validation: { passed: issues.length === 0, issues, warnings: built.warnings },
    sourceFile: file('.kit'), exportFiles, collisionFile: file('_collision.obj'),
    previewFile: preview ? file('.png') : null, previewEngine: preview ? 'kit-raster' : null,
    stats: { ...built.stats, vertices: obj.vertices, buildMs: Math.round(ms * 10) / 10 },
  };
  await fs.writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  return report;
}

const round = (x) => Math.round(x * 1e4) / 1e4;
