import { faceNormal } from './mesh.js';

/**
 * Bakes lighting-independent shading into per-vertex colours (`face.vc`), the way hand-made
 * low-poly assets are painted:
 *  - ambient occlusion: hemisphere rays from each face corner against the whole asset, so creases,
 *    joints between parts and undersides darken;
 *  - a gentle top-to-bottom gradient;
 *  - a tiny per-face tint variation so large flat areas do not look synthetic.
 * Deterministic (fixed ray set, hashed tints). ~20-120 ms for typical assets.
 */
const RAYS = (() => {
  // Cosine-weighted Fibonacci hemisphere around +Z.
  const n = 24; const out = [];
  for (let i = 0; i < n; i += 1) {
    const u = (i + 0.5) / n; const r = Math.sqrt(u); const a = i * 2.399963229728653;
    out.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]);
  }
  return out;
})();

function basis(n) {
  const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  const l = Math.hypot(...u); u = u.map((x) => x / l);
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  return [u, v];
}

function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }

export function bakeColors(faces, bounds, { strength = 0.6, gradient = 0.14, tint = 0.035 } = {}) {
  // Flatten triangles for fast ray tests: v0, edge1, edge2 and a bounding sphere.
  const tris = [];
  for (const f of faces) for (let i = 1; i + 1 < f.v.length; i += 1) tris.push([f.v[0], f.v[i], f.v[i + 1]]);
  const T = tris.length;
  const data = new Float64Array(T * 13);
  tris.forEach(([a, b, c], k) => {
    const o = k * 13;
    data.set([a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]], o);
    const cx = (a[0] + b[0] + c[0]) / 3; const cy = (a[1] + b[1] + c[1]) / 3; const cz = (a[2] + b[2] + c[2]) / 3;
    data[o + 9] = cx; data[o + 10] = cy; data[o + 11] = cz;
    data[o + 12] = Math.max(...[a, b, c].map((p) => Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz)));
  });
  const diag = Math.hypot(...bounds.size);
  const maxDist = Math.max(0.3, diag * 0.35);
  // Fewer rays on big meshes keeps the bake bounded.
  const rays = T > 1500 ? RAYS.filter((_, i) => i % 3 === 0) : T > 600 ? RAYS.filter((_, i) => i % 2 === 0) : RAYS;

  const hit = (o, d) => {
    for (let k = 0; k < T; k += 1) {
      const b = k * 13;
      // Sphere reject: distance from the ray to the triangle's centre.
      const wx = data[b + 9] - o[0]; const wy = data[b + 10] - o[1]; const wz = data[b + 11] - o[2];
      const t0 = wx * d[0] + wy * d[1] + wz * d[2]; const rad = data[b + 12];
      if (t0 < -rad || t0 > maxDist + rad) continue;
      const px = wx - d[0] * t0; const py = wy - d[1] * t0; const pz = wz - d[2] * t0;
      if (px * px + py * py + pz * pz > rad * rad) continue;
      // Möller–Trumbore.
      const e1x = data[b + 3]; const e1y = data[b + 4]; const e1z = data[b + 5]; const e2x = data[b + 6]; const e2y = data[b + 7]; const e2z = data[b + 8];
      const hx = d[1] * e2z - d[2] * e2y; const hy = d[2] * e2x - d[0] * e2z; const hz = d[0] * e2y - d[1] * e2x;
      const det = e1x * hx + e1y * hy + e1z * hz;
      if (det > -1e-9 && det < 1e-9) continue;
      const inv = 1 / det; const sx = o[0] - data[b]; const sy = o[1] - data[b + 1]; const sz = o[2] - data[b + 2];
      const u = (sx * hx + sy * hy + sz * hz) * inv; if (u < 0 || u > 1) continue;
      const qx = sy * e1z - sz * e1y; const qy = sz * e1x - sx * e1z; const qz = sx * e1y - sy * e1x;
      const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv; if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t > 1e-4 && t < maxDist) return true;
    }
    return false;
  };

  const H = Math.max(1e-6, bounds.size[1]);
  const cache = new Map();
  const eps = Math.max(1e-3, diag * 2e-4);
  for (const f of faces) {
    const n = faceNormal(f.v);
    const [u, v] = basis(n);
    const cen = f.v.reduce((s, p) => [s[0] + p[0] / f.v.length, s[1] + p[1] / f.v.length, s[2] + p[2] / f.v.length], [0, 0, 0]);
    const t = 1 + (hash(`${cen[0].toFixed(3)},${cen[1].toFixed(3)},${cen[2].toFixed(3)}`) * 2 - 1) * tint;
    f.vc = f.v.map((p) => {
      const key = `${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)}|${n[0].toFixed(2)},${n[1].toFixed(2)},${n[2].toFixed(2)}`;
      let ao = cache.get(key);
      if (ao === undefined) {
        // Start slightly inside the face toward its centre so rays do not graze neighbouring edges.
        const o = [p[0] + (cen[0] - p[0]) * 0.02 + n[0] * eps, p[1] + (cen[1] - p[1]) * 0.02 + n[1] * eps, p[2] + (cen[2] - p[2]) * 0.02 + n[2] * eps];
        let occluded = 0;
        for (const r of rays) {
          const d = [u[0] * r[0] + v[0] * r[1] + n[0] * r[2], u[1] * r[0] + v[1] * r[1] + n[1] * r[2], u[2] * r[0] + v[2] * r[1] + n[2] * r[2]];
          if (hit(o, d)) occluded += 1;
        }
        ao = 1 - strength * (occluded / rays.length);
        cache.set(key, ao);
      }
      const g = 1 - gradient + gradient * Math.min(1, Math.max(0, p[1] / H));
      return f.c.map((c) => Math.min(1, c * ao * g * t));
    });
  }
  return { rays: rays.length, triangles: T };
}
