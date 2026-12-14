import zlib from 'node:zlib';
import { faceNormal, buildKit } from './mesh.js';

/**
 * Studio-lit software renderer for asset previews:
 * three-quarter orthographic view, warm key light with a PCF shadow map, cool fill, rim light,
 * sky/ground ambient multiplied by the baked vertex colours (AO), a fading ground disc that
 * catches the shadow, crease outlines, and 3x supersampling.
 */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
export function encodePng(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y += 1) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const KEY = norm([-0.5, 0.95, 0.45]); const KEY_COL = [1.0, 0.95, 0.86]; const KEY_I = 0.78;
const FILL = norm([0.7, 0.35, 0.3]); const FILL_COL = [0.62, 0.72, 0.95]; const FILL_I = 0.26;
const SKY = [0.62, 0.68, 0.8]; const GROUND = [0.42, 0.38, 0.34]; const AMB_I = 0.5;
const BG_TOP = [0.215, 0.23, 0.27]; const BG_BOT = [0.13, 0.135, 0.155];

/** A 5-stud player stand-in, so previews show real size. Built once. */
let FIGURE = null;
const figure = () => (FIGURE ??= buildKit(`box(.9,2,.9) | move(.48,1,0) | color(#6f7f99) | mirror(x)
  + box(2,2,1) | bevel(.08) | move(0,3,0) | color(#8796b3)
  + box(.8,1.9,.8) | move(1.45,3.05,0) | color(#6f7f99) | mirror(x)
  + cyl(.62,1,12) | bevel(.12) | move(0,4.5,0) | color(#a7b3c9)`));

export function renderPreview(assetFaces, assetBounds, { size = 320, ss = 3, reference = true } = {}) {
  let faces = assetFaces; let bounds = assetBounds;
  if (reference) {
    // Stand the figure beside the asset, facing the camera side.
    const fig = figure(); const dx = assetBounds.max[0] + 0.8 - fig.bounds.min[0]; const dz = 0;
    faces = [...assetFaces, ...fig.faces.map((f) => ({ ...f, v: f.v.map((p) => [p[0] + dx, p[1], p[2] + dz]) }))];
    const min = [Math.min(assetBounds.min[0], fig.bounds.min[0] + dx), 0, Math.min(assetBounds.min[2], fig.bounds.min[2] + dz)];
    const max = [Math.max(assetBounds.max[0], fig.bounds.max[0] + dx), Math.max(assetBounds.max[1], fig.bounds.max[1]), Math.max(assetBounds.max[2], fig.bounds.max[2] + dz)];
    bounds = { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
  }
  const S = size * ss;
  const yaw = (-38 * Math.PI) / 180; const pitch = (26 * Math.PI) / 180;
  const cy = Math.cos(yaw); const sy = Math.sin(yaw); const cp = Math.cos(pitch); const sp = Math.sin(pitch);
  const centre = [(bounds.min[0] + bounds.max[0]) / 2, bounds.size[1] * 0.45, (bounds.min[2] + bounds.max[2]) / 2];
  const view = (p) => {
    const x = p[0] - centre[0]; const y = p[1] - centre[1]; const z = p[2] - centre[2];
    const x1 = x * cy + z * sy; const z1 = -x * sy + z * cy;
    return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
  };
  // World direction toward the camera (inverse of the view rotation applied to +z).
  const camDir = (() => { const z1 = cp; const y = sp; return norm([-z1 * sy, y, z1 * cy]); })();
  const radius = Math.max(1e-6, Math.hypot(...bounds.size) / 2);
  const scale = (S * 0.4) / radius;
  const toScreen = (q) => [S / 2 + q[0] * scale, S * 0.53 - q[1] * scale, -q[2]];

  // ---------- shadow map from the key light ----------
  const SM = 768;
  const up = Math.abs(KEY[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  const lu = norm(cross(up, KEY)); const lv = cross(KEY, lu);
  const extent = radius * 2.6; const smScale = SM / (2 * extent);
  const lightUV = (p) => { const q = [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]]; return [SM / 2 + dot(q, lu) * smScale, SM / 2 - dot(q, lv) * smScale, dot(q, KEY)]; };
  const smap = new Float32Array(SM * SM).fill(-Infinity);
  const tris = [];
  for (const f of faces) for (let i = 1; i + 1 < f.v.length; i += 1) tris.push([f, 0, i, i + 1]);
  for (const [f, a, b, c] of tris) {
    const A = lightUV(f.v[a]); const B = lightUV(f.v[b]); const C = lightUV(f.v[c]);
    raster(A, B, C, SM, (x, y, w0, w1, w2) => { const d = w0 * A[2] + w1 * B[2] + w2 * C[2]; const i = y * SM + x; if (d > smap[i]) smap[i] = d; });
  }
  const texel = 1 / smScale;
  const cx0 = centre[0]; const cy0 = centre[1]; const cz0 = centre[2];
  const shadowXYZ = (px, py, pz, bias) => {
    const qx = px - cx0; const qy = py - cy0; const qz = pz - cz0;
    const u = SM / 2 + (qx * lu[0] + qy * lu[1] + qz * lu[2]) * smScale;
    const v = SM / 2 - (qx * lv[0] + qy * lv[1] + qz * lv[2]) * smScale;
    const d = qx * KEY[0] + qy * KEY[1] + qz * KEY[2];
    let lit = 0;
    for (let oy = -1; oy <= 1; oy += 1) for (let ox = -1; ox <= 1; ox += 1) {
      const x = Math.round(u) + ox; const y = Math.round(v) + oy;
      if (x < 0 || y < 0 || x >= SM || y >= SM) { lit += 1; continue; }
      lit += d >= smap[y * SM + x] - bias ? 1 : 0;
    }
    return lit / 9;
  };

  // ---------- background and ground disc (smooth, so computed at final resolution and expanded) ----------
  const img = new Float32Array(S * S * 3);
  const zbuf = new Float32Array(S * S).fill(Infinity);
  const groundR = radius * 1.35;
  // Stud grid: 1-stud lines for small scenes, 4-stud lines for big ones.
  const step = radius < 10 ? 1 : 4;
  const linePx = scale / ss; // final-resolution pixels per stud
  for (let gy = 0; gy < size; gy += 1) {
    const t = (gy + 0.5) / size;
    const bg0 = BG_TOP[0] + (BG_BOT[0] - BG_TOP[0]) * t; const bg1 = BG_TOP[1] + (BG_BOT[1] - BG_TOP[1]) * t; const bg2 = BG_TOP[2] + (BG_BOT[2] - BG_TOP[2]) * t;
    const vy = (S * 0.53 - (gy + 0.5) * ss) / scale;
    const vz = (-centre[1] - vy * cp) / sp;
    const z1 = -vy * sp + vz * cp;
    for (let gx = 0; gx < size; gx += 1) {
      let c0 = bg0; let c1 = bg1; let c2 = bg2;
      const vx = ((gx + 0.5) * ss - S / 2) / scale;
      const wx = vx * cy - z1 * sy + centre[0]; const wz = vx * sy + z1 * cy + centre[2];
      const r = Math.hypot(wx - centre[0], wz - centre[2]) / groundR;
      if (r < 1) {
        const fade = (1 - r * r) ** 1.5 * 0.85;
        const lit = shadowXYZ(wx, 0, wz, texel * 1.5);
        const gx2 = Math.abs(wx / step - Math.round(wx / step)) * step * linePx;
        const gz2 = Math.abs(wz / step - Math.round(wz / step)) * step * linePx;
        const line = Math.max(0, 1 - Math.min(gx2, gz2) / 0.8);
        const k = (0.55 + 0.45 * lit) * (1 + 0.22 * line);
        c0 += (0.3 * k - c0) * fade; c1 += (0.31 * k - c1) * fade; c2 += (0.34 * k - c2) * fade;
      }
      for (let yy = 0; yy < ss; yy += 1) for (let xx = 0; xx < ss; xx += 1) {
        const o = ((gy * ss + yy) * S + gx * ss + xx) * 3; img[o] = c0; img[o + 1] = c1; img[o + 2] = c2;
      }
    }
  }

  // ---------- mesh ----------
  const edgeNormals = new Map();
  const ek = (p) => `${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)}`;
  for (const f of faces) {
    const n = faceNormal(f.v);
    for (let i = 0; i < f.v.length; i += 1) {
      const a = ek(f.v[i]); const b = ek(f.v[(i + 1) % f.v.length]);
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      (edgeNormals.get(key) ?? edgeNormals.set(key, []).get(key)).push(n);
    }
  }
  const crease = (a, b) => {
    const ka = ek(a); const kb = ek(b);
    const ns = edgeNormals.get(ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`);
    return !ns || ns.length !== 2 || dot(ns[0], ns[1]) < 0.85;
  };
  const edges = [];
  for (const f of faces) {
    const n = faceNormal(f.v);
    if (dot(n, camDir) < -0.02) continue;
    const vc = f.vc ?? f.v.map(() => f.c);
    const amb = [0, 1, 2].map((k) => (GROUND[k] + (SKY[k] - GROUND[k]) * (n[1] * 0.5 + 0.5)) * AMB_I);
    const fill = Math.max(0, dot(n, FILL)) * FILL_I;
    const rim = (1 - Math.max(0, dot(n, camDir))) ** 3 * 0.22 * (n[1] * 0.5 + 0.5);
    const key = Math.max(0, dot(n, KEY)) * KEY_I;
    const base = [0, 1, 2].map((k) => amb[k] + fill * FILL_COL[k] + rim);
    const keyCol = KEY_COL.map((c) => c * key);
    const pts = f.v.map((p) => toScreen(view(p)));
    const bias = texel * (1.2 + 2 * (1 - Math.max(0, dot(n, KEY))));
    for (let i = 1; i + 1 < pts.length; i += 1) {
      const idx = [0, i, i + 1]; const P = idx.map((k) => pts[k]);
      const [W0, W1, W2] = idx.map((k) => f.v[k]); const [C0, C1, C2] = idx.map((k) => vc[k]);
      const [b0, b1, b2] = base; const [k0, k1, k2] = keyCol;
      raster(P[0], P[1], P[2], S, (x, y, w0, w1, w2) => {
        const z = w0 * P[0][2] + w1 * P[1][2] + w2 * P[2][2]; const o = y * S + x;
        if (z >= zbuf[o]) return;
        zbuf[o] = z;
        const sh = key > 0 ? shadowXYZ(w0 * W0[0] + w1 * W1[0] + w2 * W2[0], w0 * W0[1] + w1 * W1[1] + w2 * W2[1], w0 * W0[2] + w1 * W1[2] + w2 * W2[2], bias) : 0;
        img[o * 3] = (w0 * C0[0] + w1 * C1[0] + w2 * C2[0]) * (b0 + k0 * sh);
        img[o * 3 + 1] = (w0 * C0[1] + w1 * C1[1] + w2 * C2[1]) * (b1 + k1 * sh);
        img[o * 3 + 2] = (w0 * C0[2] + w1 * C1[2] + w2 * C2[2]) * (b2 + k2 * sh);
      });
    }
    for (let i = 0; i < pts.length; i += 1) if (crease(f.v[i], f.v[(i + 1) % f.v.length])) edges.push([pts[i], pts[(i + 1) % pts.length]]);
  }
  // Thin crease lines, depth-tested.
  for (const [a, b] of edges) {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (let s = 0; s <= steps; s += 1) {
      const t = steps ? s / steps : 0; const x = Math.round(a[0] + (b[0] - a[0]) * t); const y = Math.round(a[1] + (b[1] - a[1]) * t); const z = a[2] + (b[2] - a[2]) * t;
      if (x < 0 || y < 0 || x >= S || y >= S) continue;
      const o = y * S + x;
      if (z <= zbuf[o] + 0.015 * radius * scale) for (let k = 0; k < 3; k += 1) img[o * 3 + k] *= 0.78;
    }
  }
  // Tone map (soft shoulder) + downsample.
  const tone = (v) => { const x = Math.max(0, v); return Math.min(1, x < 0.8 ? x : 0.8 + 0.2 * (1 - Math.exp(-(x - 0.8) * 5))); };
  const out = Buffer.alloc(size * size * 3);
  const inv = 1 / (ss * ss);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    let r = 0; let g = 0; let b = 0;
    for (let yy = 0; yy < ss; yy += 1) {
      let o = ((y * ss + yy) * S + x * ss) * 3;
      for (let xx = 0; xx < ss; xx += 1, o += 3) { r += img[o]; g += img[o + 1]; b += img[o + 2]; }
    }
    const q = (y * size + x) * 3;
    out[q] = Math.round(tone(r * inv) * 255); out[q + 1] = Math.round(tone(g * inv) * 255); out[q + 2] = Math.round(tone(b * inv) * 255);
  }
  return encodePng(size, size, out);
}

function raster(a, b, c, S, plot) {
  const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); const maxX = Math.min(S - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); const maxY = Math.min(S - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(area) < 1e-9) return;
  for (let y = minY; y <= maxY; y += 1) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x += 1) {
      const px = x + 0.5;
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
      if (w0 < 0) continue;
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
      if (w1 < 0 || w0 + w1 > 1) continue;
      plot(x, y, w0, w1, 1 - w0 - w1);
    }
  }
}
