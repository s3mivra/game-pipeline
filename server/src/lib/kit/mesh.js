import { parseKit, KitError, LIMITS } from './parse.js';
import { bakeColors } from './bake.js';

/**
 * Builds a parsed kit recipe into a list of flat-shaded polygon faces.
 * A face is { v: [[x,y,z], ...] (convex or star-shaped, counter-clockwise seen from outside), c: [r,g,b] (sRGB 0..1) }.
 */

export const DEFAULT_PALETTE = Object.freeze({
  white: '#f2f2ee', black: '#24262b', grey: '#8a8d93', stone: '#85878c', stone_dark: '#5f6166',
  wood: '#8a5a33', wood_dark: '#5b3a20', leaf: '#3f9a46', leaf_dark: '#2b6e35', grass: '#5cb85c', dirt: '#8b6b47',
  sand: '#e3cf98', water: '#3f8fd6', ice: '#bfe6f5', gold: '#f2c230', silver: '#c9ccd1', metal: '#9aa0a8',
  red: '#e0483e', orange: '#f08a2c', yellow: '#f5d73b', green: '#4bbf5a', blue: '#3b7fe0', purple: '#8e5ad6', pink: '#f07fb0',
  skin: '#f2c39b', cloth: '#2d64bd', light: '#fff0a8', glass: '#9cc7e6', roof: '#a0372c', wall: '#e8dcc0',
  // Semantic slots used by prefabs; a theme or the game palette sets these.
  primary: '#3b7fe0', secondary: '#e0483e', accent: '#f5d73b', trim: '#f2f2ee', base: '#5cb85c', under: '#8b6b47',
});

/** Whole-game looks. A theme sets the semantic slots and tints the materials; explicit slots still win. */
export const THEMES = Object.freeze({
  classic: {},
  candy: { primary: '#ff6fb5', secondary: '#7b5cff', accent: '#ffd84a', trim: '#fff4fb', base: '#ffb3d9', under: '#c98bff', leaf: '#7fe0a8', wood: '#d98c5f', stone: '#c9b6e8', metal: '#e6e0f5' },
  forest: { primary: '#4f8f3a', secondary: '#c0582f', accent: '#e8c547', trim: '#efe6cf', base: '#6aa84f', under: '#6b4a2b', leaf: '#3f7f3a', wood: '#7a4e2a', stone: '#7d8078' },
  desert: { primary: '#d9822b', secondary: '#a8452a', accent: '#3fb5a8', trim: '#f4e4c1', base: '#e8c98a', under: '#b9874f', leaf: '#8aa64a', wood: '#a0683b', stone: '#c7a27a' },
  snow: { primary: '#4aa3df', secondary: '#d64b5b', accent: '#ffd166', trim: '#ffffff', base: '#eef6fb', under: '#9bb7c9', leaf: '#2f6b55', wood: '#6e4b35', stone: '#a9b7c2', metal: '#c9d6df' },
  lava: { primary: '#ff6a1a', secondary: '#c41e1e', accent: '#ffcc33', trim: '#3a3433', base: '#4a403d', under: '#2a2322', stone: '#55504d', stone_dark: '#2f2b2a', metal: '#8a8480', leaf: '#5a6b3a' },
  scifi: { primary: '#22d3ee', secondary: '#a855f7', accent: '#f0f046', trim: '#e5e7eb', base: '#4b5563', under: '#1f2937', metal: '#9ca3af', stone: '#6b7280', light: '#a5f3fc', glass: '#67e8f9' },
  spooky: { primary: '#8b5cf6', secondary: '#f97316', accent: '#a3e635', trim: '#d6d3d1', base: '#3f4a3a', under: '#2b2523', leaf: '#3b4d2f', wood: '#4a3526', stone: '#5c5a63', light: '#d9f99d' },
  ocean: { primary: '#0ea5e9', secondary: '#f97362', accent: '#fde047', trim: '#f8fafc', base: '#f2d9a6', under: '#c7a46a', water: '#2a9bd6', leaf: '#2fae7d', stone: '#9db4bf' },
});

// ---------- colour helpers ----------
function toHsl([r, g, b]) {
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min; const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function fromHsl([h, s, l]) {
  if (!s) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s; const p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
const toHex = (rgb) => `#${rgb.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0')).join('')}`;
/** Darker shade: lower lightness, slightly richer, hue nudged toward blue for nicer shadows. */
const shade = (hex, dl) => { const [h, s, l] = toHsl(hexToRgb(hex)); return toHex(fromHsl([dl < 0 ? h + 0.015 : h - 0.01, Math.min(1, s * (dl < 0 ? 1.08 : 0.9)), Math.min(0.96, Math.max(0.05, l + dl))])); };

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const HEX = /^#[0-9a-f]{6}$/i;

export function resolvePalette(custom = {}) {
  const warnings = [];
  const { theme, ...slots } = custom ?? {};
  if (theme != null && !THEMES[theme]) warnings.push(`theme "${theme}" unknown; use one of: ${Object.keys(THEMES).join(', ')}`);
  const pal = { ...DEFAULT_PALETTE, ...(THEMES[theme] ?? {}) };
  for (const [k, v] of Object.entries(slots)) {
    if (!/^[a-z_][a-z0-9_]{0,31}$/i.test(k)) { warnings.push(`palette slot "${k}" ignored: invalid name`); continue; }
    if (typeof v === 'string' && HEX.test(v)) pal[k] = v.toLowerCase();
    else if (Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(x) && x >= 0 && x <= 1)) pal[k] = `#${v.map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
    else warnings.push(`palette slot "${k}" ignored: use "#rrggbb"`);
  }
  // Every slot gets matching _dark and _light shades unless set explicitly.
  for (const k of Object.keys(pal)) {
    if (/_(dark|light)$/.test(k)) continue;
    if (!slots[`${k}_dark`]) pal[`${k}_dark`] = slots[`${k}_dark`] ?? (k in DEFAULT_PALETTE && `${k}_dark` in DEFAULT_PALETTE && !(theme && THEMES[theme]?.[k]) && !slots[k] ? DEFAULT_PALETTE[`${k}_dark`] : shade(pal[k], -0.14));
    if (!slots[`${k}_light`]) pal[`${k}_light`] = shade(pal[k], 0.14);
  }
  return { palette: pal, warnings };
}

// ---------- vector helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
export function faceNormal(v) {
  // Newell's method: robust for any planar polygon.
  let n = [0, 0, 0];
  for (let i = 0; i < v.length; i += 1) {
    const a = v[i]; const b = v[(i + 1) % v.length];
    n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])];
  }
  const l = len(n);
  return l > 1e-12 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 1, 0];
}
export const faceArea = (v) => {
  let s = [0, 0, 0];
  for (let i = 1; i + 1 < v.length; i += 1) { const c = cross(sub(v[i], v[0]), sub(v[i + 1], v[0])); s = [s[0] + c[0], s[1] + c[1], s[2] + c[2]]; }
  return len(s) / 2;
};

// ---------- 2D profiles (XZ plane, counter-clockwise seen from +Y) ----------
const regular = (n, r, phase = 0) => Array.from({ length: n }, (_, i) => { const a = phase + (i / n) * Math.PI * 2; return [r * Math.cos(a), -r * Math.sin(a)]; });
const rect = (w, d) => [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]];

/** Cuts each corner of a convex polygon by `b` along both edges (a 2D chamfer). */
function chamferCorners(poly, b) {
  const out = [];
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i]; const prev = poly[(i + poly.length - 1) % poly.length]; const next = poly[(i + 1) % poly.length];
    const towards = (q) => { const dx = q[0] - p[0]; const dz = q[1] - p[1]; const l = Math.hypot(dx, dz); const t = Math.min(b, l / 2.01) / l; return [p[0] + dx * t, p[1] + dz * t]; };
    out.push(towards(prev), towards(next));
  }
  return out;
}

/** Moves every edge of a convex counter-clockwise polygon inward by `b`. */
function insetConvex(poly, b) {
  const n = poly.length;
  return poly.map((p, i) => {
    const prev = poly[(i + n - 1) % n]; const next = poly[(i + 1) % n];
    const e1 = [p[0] - prev[0], p[1] - prev[1]]; const e2 = [next[0] - p[0], next[1] - p[1]];
    // Inward normal of an edge (dx, dz) for these profiles is (dz, -dx).
    const n1 = norm2([e1[1], -e1[0]]); const n2 = norm2([e2[1], -e2[0]]);
    const bis = norm2([n1[0] + n2[0], n1[1] + n2[1]]);
    const cos = bis[0] * n1[0] + bis[1] * n1[1];
    const d = b / Math.max(cos, 0.2);
    return [p[0] + bis[0] * d, p[1] + bis[1] * d];
  });
}
function norm2(a) { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; }

/**
 * Extrudes a profile along Y. With a bevel, the top and bottom edges are chamfered.
 * `starCaps` fans the caps from the centre so star-shaped (non-convex) profiles stay correct.
 */
function extrude(profile, h, bevel = 0, { starCaps = false } = {}) {
  const at = (p, y) => [p[0], y, p[1]];
  const faces = [];
  const rings = [];
  const b = Math.min(bevel, h / 2.2);
  if (b > 0) {
    const inner = insetConvex(profile, b);
    rings.push(inner.map((p) => at(p, -h / 2)), profile.map((p) => at(p, -h / 2 + b)), profile.map((p) => at(p, h / 2 - b)), inner.map((p) => at(p, h / 2)));
  } else {
    rings.push(profile.map((p) => at(p, -h / 2)), profile.map((p) => at(p, h / 2)));
  }
  const n = profile.length;
  for (let r = 0; r + 1 < rings.length; r += 1) {
    const lo = rings[r]; const hi = rings[r + 1];
    for (let i = 0; i < n; i += 1) { const j = (i + 1) % n; faces.push([lo[i], lo[j], hi[j], hi[i]]); }
  }
  const bottom = rings[0]; const top = rings[rings.length - 1];
  if (starCaps) {
    const cb = [0, -h / 2, 0]; const ct = [0, h / 2, 0];
    for (let i = 0; i < n; i += 1) { const j = (i + 1) % n; faces.push([cb, bottom[j], bottom[i]], [ct, top[i], top[j]]); }
  } else {
    faces.push([...bottom].reverse(), top);
  }
  return faces;
}

function cone(r1, r2, h, seg) {
  const prof = regular(seg, 1);
  const lo = prof.map((p) => [p[0] * r1, -h / 2, p[1] * r1]);
  const faces = [];
  if (r2 <= 1e-6) {
    const apex = [0, h / 2, 0];
    for (let i = 0; i < seg; i += 1) { const j = (i + 1) % seg; faces.push([lo[i], lo[j], apex]); }
  } else {
    const hi = prof.map((p) => [p[0] * r2, h / 2, p[1] * r2]);
    for (let i = 0; i < seg; i += 1) { const j = (i + 1) % seg; faces.push([lo[i], lo[j], hi[j], hi[i]]); }
    faces.push(hi);
  }
  if (r1 > 1e-6) faces.push([...lo].reverse());
  return faces;
}

function icosphere(r, detail) {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]];
  let tris = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const unit = (v) => { const l = len(v); return [v[0] / l, v[1] / l, v[2] / l]; };
  verts = verts.map(unit);
  for (let d = 0; d < detail; d += 1) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (!cache.has(key)) { verts.push(unit([(verts[a][0] + verts[b][0]) / 2, (verts[a][1] + verts[b][1]) / 2, (verts[a][2] + verts[b][2]) / 2])); cache.set(key, verts.length - 1); }
      return cache.get(key);
    };
    tris = tris.flatMap(([a, b, c]) => { const ab = mid(a, b); const bc = mid(b, c); const ca = mid(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  }
  return tris.map((tri) => tri.map((i) => verts[i].map((x) => x * r)));
}

function torus(R, r, seg, tube) {
  const p = (i, j) => { const u = (i / seg) * Math.PI * 2; const v = (j / tube) * Math.PI * 2; const w = R + r * Math.cos(v); return [w * Math.cos(u), r * Math.sin(v), -w * Math.sin(u)]; };
  const faces = [];
  for (let i = 0; i < seg; i += 1) for (let j = 0; j < tube; j += 1) faces.push([p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j)].map((x) => x));
  // Winding: outward along the tube normal.
  return faces.map((f) => [f[0], f[3], f[2], f[1]]);
}

function wedge(w, h, d) {
  const x0 = -w / 2; const x1 = w / 2; const y0 = -h / 2; const y1 = h / 2; const zf = d / 2; const zb = -d / 2;
  const A = [x0, y0, zf]; const B = [x1, y0, zf]; const C = [x1, y0, zb]; const D = [x0, y0, zb]; const E = [x0, y1, zb]; const F = [x1, y1, zb];
  return [[A, D, C, B], [D, E, F, C], [A, B, F, E], [A, E, D], [B, C, F]];
}

/** Surface of revolution: rings at each (radius, y), apexes where radius is 0, caps at open ends. */
function lathe(seg, pts) {
  const prof = regular(seg, 1);
  const rings = pts.map(([r, y]) => (r <= 1e-6 ? { apex: [0, y, 0] } : prof.map((p) => [p[0] * r, y, p[1] * r])));
  const faces = [];
  for (let k = 0; k + 1 < rings.length; k += 1) {
    const A = rings[k]; const B = rings[k + 1];
    for (let i = 0; i < seg; i += 1) {
      const j = (i + 1) % seg;
      if (A.apex && B.apex) break;
      if (A.apex) faces.push([A.apex, B[j], B[i]]);
      else if (B.apex) faces.push([A[i], A[j], B.apex]);
      else faces.push([A[i], A[j], B[j], B[i]]);
    }
  }
  if (!rings[0].apex) faces.push([...rings[0]].reverse());
  if (!rings.at(-1).apex) faces.push(rings.at(-1));
  return faces;
}

function capsulePoints(r, h) {
  const pts = [];
  for (let i = 0; i <= 4; i += 1) { const a = (-90 + i * 22.5) * Math.PI / 180; pts.push([r * Math.cos(a), -h / 2 + r * Math.sin(a)]); }
  for (let i = 0; i <= 4; i += 1) { const a = (i * 22.5) * Math.PI / 180; pts.push([r * Math.cos(a), h / 2 + r * Math.sin(a)]); }
  return pts;
}

function starProfile(points, ro, ri) {
  const n = points * 2;
  return Array.from({ length: n }, (_, i) => { const a = Math.PI / 2 + (i / n) * Math.PI * 2; const r = i % 2 ? ri : ro; return [r * Math.cos(a), -r * Math.sin(a)]; });
}

const clampInt = (v, lo, hi, name) => {
  const n = Math.round(v);
  if (!(n >= lo && n <= hi)) throw new KitError(`${name} must be between ${lo} and ${hi}`);
  return n;
};
const positive = (v, name) => { if (!(v > 0)) throw new KitError(`${name} must be greater than 0`); return v; };

function buildShape(shape, a, bevel, quality = 1) {
  // Lower quality trims round detail (segments, sphere subdivision) but never below a readable minimum.
  const seg = (v, name) => { const s = clampInt(v, 3, LIMITS.segments, name); return quality >= 1 ? s : Math.max(Math.min(s, 6), Math.round(s * quality)); };
  const det = (v) => { const d = clampInt(v, 0, LIMITS.detail, 'detail'); return quality >= 1 ? d : Math.max(0, d - (quality < 0.6 ? 2 : 1)); };
  switch (shape) {
    case 'box': {
      const [w, h, d] = a.map((x, i) => positive(x, ['width', 'height', 'depth'][i]));
      const prof = bevel > 0 ? chamferCorners(rect(w, d), bevel) : rect(w, d);
      return extrude(prof, h, bevel);
    }
    case 'cyl': return extrude(regular(seg(a[2] ?? 16, 'segments'), positive(a[0], 'radius')), positive(a[1], 'height'), bevel);
    case 'prism': return extrude(regular(clampInt(a[0], 3, LIMITS.segments, 'sides'), positive(a[1], 'radius'), Math.PI / 2), positive(a[2], 'height'), bevel);
    case 'cone': if (a[0] < 0 || a[1] < 0 || (a[0] === 0 && a[1] === 0)) throw new KitError('cone radii must be >= 0 and not both 0'); return cone(a[0], a[1], positive(a[2], 'height'), seg(a[3] ?? 16, 'segments'));
    case 'sphere': return icosphere(positive(a[0], 'radius'), det(a[1] ?? 1));
    case 'torus': return torus(positive(a[0], 'ring radius'), positive(a[1], 'tube radius'), seg(a[2] ?? 16, 'segments'), Math.max(3, Math.round(clampInt(a[3] ?? 8, 3, LIMITS.segments, 'tube') * Math.min(1, quality + 0.2))));
    case 'wedge': return wedge(positive(a[0], 'width'), positive(a[1], 'height'), positive(a[2], 'depth'));
    case 'lathe': {
      if ((a.length - 1) % 2) throw new KitError('lathe takes segments followed by radius,y pairs');
      const pts = []; for (let i = 1; i < a.length; i += 2) { if (a[i] < 0) throw new KitError('lathe radii must be >= 0'); pts.push([a[i], a[i + 1]]); }
      return lathe(seg(a[0], 'segments'), pts);
    }
    case 'capsule': return lathe(seg(a[2] ?? 12, 'segments'), capsulePoints(positive(a[0], 'radius'), Math.max(0, a[1])));
    case 'star': return extrude(starProfile(clampInt(a[0], 3, 24, 'points'), positive(a[1], 'outer radius'), positive(a[2], 'inner radius')), positive(a[3], 'height'), 0, { starCaps: true });
    default: throw new KitError(`Unknown shape ${shape}`);
  }
}

// ---------- transforms ----------
const deg = (d) => (d * Math.PI) / 180;
function rotate(p, [rx, ry, rz]) {
  let [x, y, z] = p;
  if (rx) { const c = Math.cos(deg(rx)); const s = Math.sin(deg(rx)); [y, z] = [y * c - z * s, y * s + z * c]; }
  if (ry) { const c = Math.cos(deg(ry)); const s = Math.sin(deg(ry)); [x, z] = [x * c + z * s, -x * s + z * c]; }
  if (rz) { const c = Math.cos(deg(rz)); const s = Math.sin(deg(rz)); [x, y] = [x * c - y * s, x * s + y * c]; }
  return [x, y, z];
}
const mapFaces = (faces, fn) => faces.map((f) => ({ ...f, v: f.v.map(fn) }));
const AXES = { x: 0, y: 1, z: 2 };

/** Deterministic per-position noise, so shared vertices move together and the mesh stays closed. */
function noise(p, seed) {
  const key = `${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)},${seed}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  const r = (k) => { h = Math.imul(h ^ (h >>> 15), 2246822507 + k); return ((h >>> 0) / 4294967295) * 2 - 1; };
  return [r(1), r(2), r(3)];
}

function applyMods(faces, mods, palette) {
  let out = faces;
  for (const m of mods) {
    const a = m.args;
    switch (m.name) {
      case 'bevel': break; // consumed when building the shape
      case 'move': out = mapFaces(out, (p) => [p[0] + a[0], p[1] + a[1], p[2] + a[2]]); break;
      case 'rot': out = mapFaces(out, (p) => rotate(p, a)); break;
      case 'scale': {
        const s = a.length === 1 ? [a[0], a[0], a[0]] : a;
        if (s.some((x) => typeof x !== 'number' || x === 0)) throw new KitError('scale values must be non-zero numbers', m.pos);
        const flip = s[0] * s[1] * s[2] < 0;
        out = mapFaces(out, (p) => [p[0] * s[0], p[1] * s[1], p[2] * s[2]]);
        if (flip) out = out.map((f) => ({ ...f, v: [...f.v].reverse() }));
        break;
      }
      case 'color': {
        const c = a[0];
        const hex = typeof c === 'string' && c.startsWith('#') ? c : palette[c];
        if (!hex) throw new KitError(`Unknown color slot "${c}"; use a palette slot or #rrggbb`, m.pos);
        const rgb = hexToRgb(hex);
        out = out.map((f) => ({ ...f, c: rgb }));
        break;
      }
      case 'array': {
        const n = clampInt(a[0], 1, LIMITS.copies, 'array count');
        out = Array.from({ length: n }, (_, i) => mapFaces(out, (p) => [p[0] + a[1] * i, p[1] + a[2] * i, p[2] + a[3] * i])).flat();
        break;
      }
      case 'ring': {
        const n = clampInt(a[0], 1, LIMITS.copies, 'ring count');
        out = Array.from({ length: n }, (_, i) => mapFaces(out, (p) => rotate([p[0] + a[1], p[1], p[2]], [0, (360 * i) / n, 0]))).flat();
        break;
      }
      case 'mirror': {
        const ax = AXES[a[0]];
        if (ax == null) throw new KitError('mirror takes x, y or z', m.pos);
        const copy = out.map((f) => ({ ...f, v: f.v.map((p) => { const q = [...p]; q[ax] = -q[ax]; return q; }).reverse() }));
        out = [...out, ...copy];
        break;
      }
      case 'jitter': {
        const amt = a[0]; const seed = a[1] ?? 1;
        if (!(amt >= 0 && amt <= 10)) throw new KitError('jitter amount must be between 0 and 10', m.pos);
        out = mapFaces(out, (p) => { const n = noise(p, seed); return [p[0] + n[0] * amt, p[1] + n[1] * amt, p[2] + n[2] * amt]; });
        // Wobbled quads are no longer planar: split them so every face stays flat.
        out = out.flatMap((f) => (f.v.length === 3 ? [f] : f.v.slice(1, -1).map((_, i) => ({ ...f, v: [f.v[0], f.v[i + 1], f.v[i + 2]] }))));
        break;
      }
      default: throw new KitError(`Unknown modifier ${m.name}`, m.pos);
    }
  }
  return out;
}

const keyOf = (p) => `${p[0].toFixed(4)},${p[1].toFixed(4)},${p[2].toFixed(4)}`;

/**
 * Removes pairs of faces that sit exactly on top of each other facing opposite ways (parts that touch),
 * which are never visible. Returns the number removed.
 */
function cullTouching(faces) {
  const sig = (f) => f.v.map(keyOf).sort().join('|');
  const groups = new Map();
  faces.forEach((f, i) => { const s = sig(f); (groups.get(s) ?? groups.set(s, []).get(s)).push(i); });
  const drop = new Set();
  for (const idx of groups.values()) {
    for (let x = 0; x < idx.length; x += 1) {
      for (let y = x + 1; y < idx.length; y += 1) {
        if (drop.has(idx[x]) || drop.has(idx[y])) continue;
        const n1 = faceNormal(faces[idx[x]].v); const n2 = faceNormal(faces[idx[y]].v);
        if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] < -0.999) { drop.add(idx[x]); drop.add(idx[y]); }
      }
    }
  }
  return { faces: faces.filter((_, i) => !drop.has(i)), culled: drop.size };
}

export const triCount = (faces) => faces.reduce((a, f) => a + f.v.length - 2, 0);

/**
 * @returns {{ faces, bounds: {min,max,size}, tris, warnings: string[], stats }}
 *   The mesh is moved so its pivot is the bottom centre: x and z centred, lowest point at y = 0.
 */
export function buildKit(recipe, { palette: customPalette, quality = 1, bake = true } = {}) {
  const { palette, warnings } = resolvePalette(customPalette);
  const { parts } = parseKit(recipe);
  let faces = [];
  let copies = 0;
  const fallback = hexToRgb(palette.grey);
  for (const part of parts) {
    const bevelMod = part.mods.find((m) => m.name === 'bevel');
    const bevel = bevelMod ? bevelMod.args[0] : 0;
    if (bevel < 0) throw new KitError('bevel must be >= 0', bevelMod.pos);
    if (bevel > 0 && !['box', 'cyl', 'prism'].includes(part.shape)) warnings.push(`bevel ignored on ${part.shape} (box, cyl and prism only)`);
    const bevelled = ['box', 'cyl', 'prism'].includes(part.shape) && !(quality < 0.5 && part.shape !== 'box');
    const built = buildShape(part.shape, part.args, bevelled ? bevel : 0, quality).map((v) => ({ v, c: fallback }));
    const done = applyMods(built, part.mods, palette);
    copies += done.length / Math.max(1, built.length);
    faces.push(...done);
    if (copies > LIMITS.parts * 4) throw new KitError('Too many copies: reduce array/ring counts');
  }
  const before = faces.length;
  faces = faces.filter((f) => faceArea(f.v) > 1e-8);
  const degenerate = before - faces.length;
  const cull = cullTouching(faces);
  faces = cull.faces;
  if (!faces.length) throw new KitError('Recipe produced no visible geometry');

  const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
  for (const f of faces) for (const p of f.v) for (let i = 0; i < 3; i += 1) { if (p[i] < min[i]) min[i] = p[i]; if (p[i] > max[i]) max[i] = p[i]; }
  const off = [-(min[0] + max[0]) / 2, -min[1], -(min[2] + max[2]) / 2];
  faces = mapFaces(faces, (p) => [p[0] + off[0], p[1] + off[1], p[2] + off[2]]);
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const bounds = { min: [-size[0] / 2, 0, -size[2] / 2], max: [size[0] / 2, size[1], size[2] / 2], size };
  const t0 = performance.now();
  if (bake) bakeColors(faces, bounds);
  const bakeMs = Math.round((performance.now() - t0) * 10) / 10;
  return { faces, bounds, tris: triCount(faces), warnings, stats: { bakeMs, quality, parts: parts.length, culledFaces: cull.culled, degenerateFaces: degenerate, colors: new Set(faces.map((f) => f.c.join())).size } };
}
