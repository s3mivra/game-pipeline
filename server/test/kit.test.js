import { describe, it, expect } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseKit, buildKit, generateKit, KitError } from '../src/lib/kit/index.js';
import { toGlb } from '../src/lib/kit/export.js';
import { normalizeSpec } from '../src/services/assetService.js';

/** Every edge must be shared by exactly two faces, in opposite directions: a closed, consistently wound mesh. */
function openEdges(faces) {
  const k = (p) => p.map((x) => x.toFixed(4)).join(',');
  const edges = new Map();
  for (const f of faces) for (let i = 0; i < f.v.length; i += 1) {
    const a = k(f.v[i]); const b = k(f.v[(i + 1) % f.v.length]);
    edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
  }
  let bad = 0;
  for (const [e, n] of edges) { const [a, b] = e.split('>'); if (n !== 1 || edges.get(`${b}>${a}`) !== 1) bad += 1; }
  return bad;
}
/** Signed volume (divergence theorem): positive when faces point outward. */
function volume(faces) {
  let v = 0;
  for (const f of faces) for (let i = 1; i + 1 < f.v.length; i += 1) {
    const [a, b, c] = [f.v[0], f.v[i], f.v[i + 1]];
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return v;
}

describe('kit recipe parser', () => {
  it('parses parts, modifiers and comments', () => {
    const { parts } = parseKit('// coin\ncyl(1, .25, 20) | bevel(.06) | color(gold)\n+ box(1,2,3) | move(0,-1,0) | color(#ff0000) | mirror(x)');
    expect(parts.map((p) => [p.shape, p.args, p.mods.map((m) => m.name)])).toEqual([
      ['cyl', [1, 0.25, 20], ['bevel', 'color']],
      ['box', [1, 2, 3], ['move', 'color', 'mirror']],
    ]);
    expect(parts[1].mods[1].args).toEqual(['#ff0000']);
  });

  it.each([
    ['', /empty/],
    ['blob(1)', /Unknown shape "blob"/],
    ['box(1,2)', /takes 3 values, got 2/],
    ['box(1,1,1) | explode', /Unknown modifier "explode"/],
    ['box(1,1,1) box(1,1,1)', /Expected "\+"/],
    ['box(1,1,9999)', /out of range/],
    ['box(1,1,1); rm', /Unexpected character ";"/],
    ['box(1,1,gold)', /numbers only/],
  ])('rejects %j', (src, msg) => {
    expect(() => parseKit(src)).toThrow(KitError);
    expect(() => parseKit(src)).toThrow(msg);
  });

  it('caps array/ring copies and recipe size', () => {
    expect(() => buildKit('box(1,1,1) | array(500,1,0,0)')).toThrow(/array count must be between 1 and 64/);
    expect(() => parseKit(`box(1,1,1)${' + box(1,1,1)'.repeat(600)}`)).toThrow(/longer than|More than/);
  });
});

describe('kit mesh builder', () => {
  it.each([
    ['box(2,1,3)', 12],
    ['box(2,1,3) | bevel(.2)', 60],
    ['cyl(1,2,8)', 28],
    ['cyl(1,2,8) | bevel(.1)', 60],
    ['cone(1,0,2,6)', 10],
    ['cone(1,.5,2,6)', 20],
    ['prism(6,1,1)', 20],
    ['sphere(1,1)', 80],
    ['torus(2,.5,12,6)', 144],
    ['wedge(2,1,2)', 8],
    ['star(5,1,.4,.2)', 40],
    ['sphere(1,1) | jitter(.2,3)', 80],
  ])('%s is closed, outward-facing and %i triangles', (recipe, tris) => {
    const m = buildKit(recipe);
    expect(m.tris).toBe(tris);
    expect(openEdges(m.faces)).toBe(0);
    expect(volume(m.faces)).toBeGreaterThan(0);
  });

  it('puts the pivot at the bottom centre and keeps exact sizes', () => {
    const m = buildKit('box(4,2,6) | move(10,5,-3)');
    expect(m.bounds.size).toEqual([4, 2, 6]);
    expect(m.bounds.min).toEqual([-2, 0, -3]);
  });

  it('mirrors and scales without turning faces inside out', () => {
    for (const r of ['wedge(2,1,2) | move(2,0,0) | mirror(x)', 'wedge(2,1,2) | scale(-1,1,1)', 'box(1,1,1) | ring(6,3)', 'box(1,1,1) | array(3,2,0,0)']) {
      const m = buildKit(r);
      expect(openEdges(m.faces), r).toBe(0);
      expect(volume(m.faces), r).toBeGreaterThan(0);
    }
  });

  it('removes faces hidden where two parts touch', () => {
    const m = buildKit('box(1,1,1) + box(1,1,1) | move(1,0,0)');
    expect(m.stats.culledFaces).toBe(2);
    expect(m.tris).toBe(20);
    expect(openEdges(m.faces)).toBe(0);
  });

  it('uses the game palette and reports unknown or bad slots', () => {
    const m = buildKit('box(1,1,1) | color(accent)', { palette: { accent: '#ff0000', 'bad slot': '#000000', grass: 'green' } });
    expect(m.faces[0].c).toEqual([1, 0, 0]);
    expect(m.warnings).toEqual(['palette slot "bad slot" ignored: invalid name', 'palette slot "grass" ignored: use "#rrggbb"']);
    expect(() => buildKit('box(1,1,1) | color(nope)')).toThrow(/Unknown color slot "nope"/);
    expect(buildKit('box(1,1,1) | color(c)', { palette: { c: [0, 1, 0] } }).faces[0].c).toEqual([0, 1, 0]);
  });

  it('is deterministic', () => {
    const r = 'sphere(1,1) | jitter(.3,5) + cyl(.2,1,6) | move(0,-1,0)';
    expect(JSON.stringify(buildKit(r).faces)).toBe(JSON.stringify(buildKit(r).faces));
  });
});

describe('kit export', () => {
  it('writes OBJ, MTL, GLB, collision and a PNG preview with a Blender-shaped report', async () => {
    const dir = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'kit-')), 'out');
    const r = await generateKit({ recipe: 'box(4,1,4) | bevel(.2) | color(grass) + cyl(.5,2,8) | move(0,1.5,0) | color(gold)', outDir: dir, name: 'pad', maxTris: 500 });
    expect(r.validation).toEqual({ passed: true, issues: [], warnings: [] });
    expect(r.dimensions).toEqual({ x: 4, y: 4, z: 3 });
    expect(r.materials).toHaveLength(2);
    expect(r.exportFiles.map((f) => f.format)).toEqual(['obj', 'mtl', 'glb']);
    const obj = await fs.readFile(path.join(dir, 'pad.obj'), 'utf8');
    expect(obj).toMatch(/^mtllib pad\.mtl$/m);
    expect((await fs.readFile(path.join(dir, 'pad.png'))).subarray(1, 4).toString()).toBe('PNG');
    const glb = await fs.readFile(path.join(dir, 'pad.glb'));
    expect(glb.readUInt32LE(0)).toBe(0x46546c67);
    expect(glb.readUInt32LE(8)).toBe(glb.length);
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    expect(json.accessors[0].count).toBe(r.triCount * 3);
    expect(json.materials).toHaveLength(1);
    await expect(generateKit({ recipe: 'box(1,1,1)', outDir: dir, name: 'pad' })).rejects.toThrow(/non-empty/);
  });

  it('fails validation over the triangle budget', async () => {
    const dir = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'kit-')), 'out');
    const r = await generateKit({ recipe: 'sphere(1,3)', outDir: dir, name: 'ball', maxTris: 200, preview: false });
    expect(r.validation.passed).toBe(false);
    expect(r.validation.issues[0]).toMatch(/1280 triangles exceeds the budget of 200/);
  });

  it('GLB header is valid for a single triangle fan', () => {
    const glb = toGlb(buildKit('cone(1,0,1,3)').faces, { name: 't' });
    expect(glb.length % 4).toBe(0);
  });
});

describe('kit manifest entries', () => {
  it('normalises the short form and merges the game palette', () => {
    expect(normalizeSpec({ name: 'Coin', kit: 'cyl(1,1)', category: 'props', palette: { a: '#000000' } }, { a: '#ffffff', b: '#111111' }))
      .toEqual({ name: 'Coin', category: 'props', generator: 'kit', params: { recipe: 'cyl(1,1)', palette: { a: '#000000', b: '#111111' } } });
    expect(normalizeSpec({ name: 'Pine', generator: 'tree', params: { seed: 1 } }, { a: '#ffffff' })).toEqual({ name: 'Pine', generator: 'tree', params: { seed: 1 } });
  });
});
