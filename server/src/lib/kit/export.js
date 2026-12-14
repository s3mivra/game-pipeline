import { faceNormal } from './mesh.js';

/**
 * Writers for kit meshes: OBJ + MTL (one material per colour), binary glTF with vertex colours
 * with baked AO (one material, one draw call), an axis-aligned collision box, and a studio-lit PNG
 * preview (render.js). No Blender or GPU involved.
 */

const fmt = (x) => (Math.abs(x) < 5e-7 ? '0' : Number(x.toFixed(5)).toString());
const hex = (c) => c.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');

/** OBJ keeps polygons (not triangles), shares vertices, and groups faces by colour. */
export function toObj(faces, { name, mtlFile }) {
  const vIndex = new Map(); const verts = [];
  const nIndex = new Map(); const norms = [];
  const idx = (map, list, p) => { const k = `${fmt(p[0])} ${fmt(p[1])} ${fmt(p[2])}`; if (!map.has(k)) { list.push(k); map.set(k, list.length); } return map.get(k); };
  const byColor = new Map();
  for (const f of faces) {
    const n = idx(nIndex, norms, faceNormal(f.v));
    const line = `f ${f.v.map((p) => `${idx(vIndex, verts, p)}//${n}`).join(' ')}`;
    const key = hex(f.c);
    (byColor.get(key) ?? byColor.set(key, { c: f.c, lines: [] }).get(key)).lines.push(line);
  }
  const obj = [`# Semivra kit asset ${name}: units are studs, +Y up, pivot at the bottom centre`, `mtllib ${mtlFile}`, `o ${name}`, ...verts.map((v) => `v ${v}`), ...norms.map((v) => `vn ${v}`), 's off'];
  const mtl = ['# Semivra kit materials'];
  for (const [key, g] of byColor) {
    obj.push(`usemtl kit_${key}`, ...g.lines);
    mtl.push(`newmtl kit_${key}`, `Kd ${g.c.map((x) => x.toFixed(4)).join(' ')}`, 'Ka 0 0 0', 'Ks 0 0 0', 'd 1', 'illum 1', '');
  }
  return { obj: `${obj.join('\n')}\n`, mtl: `${mtl.join('\n')}\n`, materials: byColor.size, vertices: verts.length };
}

/** Collision: the bounding box, as a closed OBJ. */
export function collisionObj(bounds, name) {
  const [x0, y0, z0] = bounds.min; const [x1, y1, z1] = bounds.max;
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  const f = [[1, 2, 3, 4], [5, 8, 7, 6], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 8, 4], [4, 8, 5, 1]];
  return `# collision box\no UCX_${name}\n${v.map((p) => `v ${p.map(fmt).join(' ')}`).join('\n')}\n${f.map((q) => `f ${q.join(' ')}`).join('\n')}\n`;
}

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Binary glTF 2.0: one mesh, flat normals, linear vertex colours, a single unlit-friendly material. */
export function toGlb(faces, { name }) {
  const pos = []; const nor = []; const col = [];
  for (const f of faces) {
    const n = faceNormal(f.v);
    const vc = (f.vc ?? f.v.map(() => f.c)).map((c) => c.map(srgbToLinear));
    for (let i = 1; i + 1 < f.v.length; i += 1) for (const k of [0, i, i + 1]) { pos.push(...f.v[k]); nor.push(...n); col.push(...vc[k]); }
  }
  const count = pos.length / 3;
  const P = new Float32Array(pos); const N = new Float32Array(nor); const C = new Float32Array(col);
  const min = [0, 1, 2].map((a) => Math.min(...P.filter((_, i) => i % 3 === a)));
  const max = [0, 1, 2].map((a) => Math.max(...P.filter((_, i) => i % 3 === a)));
  const bin = Buffer.concat([Buffer.from(P.buffer), Buffer.from(N.buffer), Buffer.from(C.buffer)]);
  const views = [P, N, C].map((arr, i) => ({ buffer: 0, byteOffset: i * arr.byteLength, byteLength: arr.byteLength, target: 34962 }));
  const gltf = {
    asset: { version: '2.0', generator: 'Semivra kit' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, material: 0 }] }],
    materials: [{ name: 'kit_vertex_color', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count, type: 'VEC3' },
    ],
    bufferViews: views, buffers: [{ byteLength: bin.length }],
  };
  const pad = (buf, fill) => (buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4), fill)]) : buf);
  const json = pad(Buffer.from(JSON.stringify(gltf)), 0x20);
  const body = pad(bin, 0);
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + body.length, 8);
  const chunk = (buf, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(buf.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, buf]); };
  return Buffer.concat([header, chunk(json, 0x4e4f534a), chunk(body, 0x004e4942)]);
}

export { renderPreview } from './render.js';
