import zlib from 'node:zlib';
import { faceNormal } from './mesh.js';

/**
 * Writers for kit meshes: OBJ + MTL (one material per colour), binary glTF with vertex colours
 * (one material, one draw call), an axis-aligned collision box, and a PNG preview from a small
 * software rasteriser. No Blender or GPU involved.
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
    const n = faceNormal(f.v); const c = f.c.map(srgbToLinear);
    for (let i = 1; i + 1 < f.v.length; i += 1) for (const p of [f.v[0], f.v[i], f.v[i + 1]]) { pos.push(...p); nor.push(...n); col.push(...c); }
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

// ---------- PNG preview ----------
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function encodePng(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y += 1) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * Three-quarter view, orthographic, flat Lambert shading with a soft fill and dark edge lines,
 * rendered at 2x and downsampled. ~10-40 ms for typical assets.
 */
export function renderPreview(faces, bounds, { size = 320 } = {}) {
  const S = size * 2;
  const yaw = (-35 * Math.PI) / 180; const pitch = (28 * Math.PI) / 180;
  const cy = Math.cos(yaw); const sy = Math.sin(yaw); const cp = Math.cos(pitch); const sp = Math.sin(pitch);
  const centre = [0, bounds.size[1] / 2, 0];
  const view = (p) => {
    const x = p[0] - centre[0]; const y = p[1] - centre[1]; const z = p[2] - centre[2];
    const x1 = x * cy + z * sy; const z1 = -x * sy + z * cy;
    return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
  };
  const radius = Math.max(1e-6, Math.hypot(...bounds.size) / 2);
  const scale = (S * 0.42) / radius;
  // The camera sits on the +z side of view space: depth grows away from it.
  const toScreen = (q) => [S / 2 + q[0] * scale, S / 2 - q[1] * scale, -q[2]];
  const light = (() => { const l = [-0.45, 0.8, 0.4]; const n = Math.hypot(...l); return l.map((x) => x / n); })();
  const zbuf = new Float32Array(S * S).fill(Infinity);
  const img = Buffer.alloc(S * S * 3);
  for (let i = 0; i < S * S; i += 1) { const t = Math.floor(i / S) / S; img[i * 3] = 52 - t * 14; img[i * 3 + 1] = 55 - t * 14; img[i * 3 + 2] = 62 - t * 14; }
  const edgePx = [];
  for (const f of faces) {
    const n = faceNormal(f.v);
    const vn = view([n[0] + centre[0], n[1] + centre[1], n[2] + centre[2]]);
    if (vn[2] < 0.01) continue; // facing away from the camera
    const shade = 0.42 + 0.58 * Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
    const rgb = f.c.map((c) => Math.min(255, Math.round(c * 255 * shade)));
    const pts = f.v.map((p) => toScreen(view(p)));
    for (let i = 1; i + 1 < pts.length; i += 1) rasterTri(pts[0], pts[i], pts[i + 1], rgb, S, zbuf, img);
    for (let i = 0; i < pts.length; i += 1) edgePx.push([pts[i], pts[(i + 1) % pts.length]]);
  }
  // Dark outline where an edge is in front (depth test with a small bias).
  for (const [a, b] of edgePx) {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (let s = 0; s <= steps; s += 1) {
      const t = steps ? s / steps : 0; const x = Math.round(a[0] + (b[0] - a[0]) * t); const y = Math.round(a[1] + (b[1] - a[1]) * t); const z = a[2] + (b[2] - a[2]) * t;
      if (x < 0 || y < 0 || x >= S || y >= S) continue;
      const i = y * S + x;
      if (z <= zbuf[i] + 0.02 * radius) { img[i * 3] *= 0.72; img[i * 3 + 1] *= 0.72; img[i * 3 + 2] *= 0.72; }
    }
  }
  const out = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) for (let c = 0; c < 3; c += 1) {
    const i = (yy, xx) => ((y * 2 + yy) * S + (x * 2 + xx)) * 3 + c;
    out[(y * size + x) * 3 + c] = (img[i(0, 0)] + img[i(0, 1)] + img[i(1, 0)] + img[i(1, 1)]) >> 2;
  }
  return encodePng(size, size, out);
}

function rasterTri(a, b, c, rgb, S, zbuf, img) {
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); const maxX = Math.min(S - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); const maxY = Math.min(S - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(area) < 1e-9) return;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const px = x + 0.5; const py = y + 0.5;
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
      const i = y * S + x;
      if (z < zbuf[i]) { zbuf[i] = z; img[i * 3] = rgb[0]; img[i * 3 + 1] = rgb[1]; img[i * 3 + 2] = rgb[2]; }
    }
  }
}
