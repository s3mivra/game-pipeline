/**
 * Kit recipe language: a compact, safe description of a low-poly asset.
 *
 *   asset    := part ( "+" part )*
 *   part     := shape "(" args ")" ( "|" modifier )*
 *   modifier := name [ "(" args ")" ]
 *   arg      := number | slot name | #rrggbb | x | y | z
 *   // line comments
 *
 * Example (a coin):
 *   cyl(1, .25, 20) | bevel(.06) | rot(90,0,0) | color(gold)
 *   + star(5, .55, .25, .08) | rot(90,0,0) | move(0,0,.13) | color(white)
 *
 * Units are studs, Y is up, each shape is built centred on the origin.
 * Nothing is evaluated: the parser only accepts the shapes and modifiers below, with bounded numbers.
 */

/** name: [min args, max args, description] */
export const SHAPES = Object.freeze({
  box: [3, 3, 'box(w, h, d)'],
  cyl: [2, 3, 'cyl(r, h, segments=16)'],
  cone: [3, 4, 'cone(rBottom, rTop, h, segments=16)'],
  prism: [3, 3, 'prism(sides, r, h)'],
  sphere: [1, 2, 'sphere(r, detail=1)'],
  torus: [2, 4, 'torus(R, r, segments=16, tube=8)'],
  wedge: [3, 3, 'wedge(w, h, d): ramp rising toward -z'],
  star: [4, 4, 'star(points, rOuter, rInner, h)'],
  lathe: [5, 41, 'lathe(segments, r0,y0, r1,y1, ...): profile spun around Y, listed bottom to top'],
  capsule: [2, 3, 'capsule(r, h, segments=12)'],
});

export const MODIFIERS = Object.freeze({
  move: [3, 3, 'move(x, y, z)'],
  rot: [3, 3, 'rot(x, y, z) in degrees, applied X then Y then Z'],
  scale: [1, 3, 'scale(s) or scale(x, y, z)'],
  color: [1, 1, 'color(slot) or color(#rrggbb)'],
  bevel: [1, 1, 'bevel(size): chamfered edges (box, cyl, prism)'],
  array: [4, 4, 'array(count, dx, dy, dz): copies in a row'],
  ring: [2, 2, 'ring(count, radius): copies around the Y axis'],
  mirror: [1, 1, 'mirror(x|y|z): adds a mirrored copy'],
  jitter: [1, 2, 'jitter(amount, seed=1): organic wobble, keeps the mesh closed'],
});

import { PREFABS } from './prefabs.js';

export const LIMITS = Object.freeze({ chars: 6000, parts: 120, copies: 64, value: 2048, segments: 64, detail: 3 });

export class KitError extends Error {
  constructor(message, pos) { super(pos == null ? message : `${message} (at character ${pos + 1})`); this.code = 'KIT_SYNTAX'; }
}

function tokenize(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
    if ('()+|,='.includes(ch)) { out.push({ t: ch, pos: i }); i += 1; continue; }
    const num = /^-?(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
    if (num) { out.push({ t: 'num', v: Number(num[0]), pos: i }); i += num[0].length; continue; }
    const hex = /^#[0-9a-fA-F]{6}\b/.exec(src.slice(i));
    if (hex) { out.push({ t: 'hex', v: hex[0].toLowerCase(), pos: i }); i += 7; continue; }
    const id = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(src.slice(i));
    if (id) { out.push({ t: 'id', v: id[0], pos: i }); i += id[0].length; continue; }
    throw new KitError(`Unexpected character "${ch}"`, i);
  }
  return out;
}

/** @returns {{ parts: { shape, args, mods: { name, args }[] }[] }} */
export function parseKit(src, depth = 0) {
  if (typeof src !== 'string' || !src.trim()) throw new KitError('Recipe is empty');
  if (src.length > LIMITS.chars) throw new KitError(`Recipe is longer than ${LIMITS.chars} characters`);
  const toks = tokenize(src);
  let k = 0;
  const peek = () => toks[k];
  const expect = (t) => {
    const tok = toks[k];
    if (!tok || tok.t !== t) throw new KitError(`Expected "${t}"${tok ? ` but found "${tok.v ?? tok.t}"` : ' at end'}`, tok?.pos);
    k += 1;
    return tok;
  };
  const args = () => {
    const list = [];
    expect('(');
    if (peek()?.t !== ')') {
      for (;;) {
        // Named value (`height=8`): models often copy the signatures from the guide, so accept them.
        let named = null;
        if (toks[k]?.t === 'id' && toks[k + 1]?.t === '=') { named = toks[k].v; k += 2; }
        const tok = toks[k];
        if (!tok || !['num', 'id', 'hex'].includes(tok.t)) throw new KitError('Expected a value', tok?.pos);
        if (tok.t === 'num' && Math.abs(tok.v) > LIMITS.value) throw new KitError(`Number ${tok.v} is out of range (±${LIMITS.value})`, tok.pos);
        if (named) { list.named ??= {}; list.named[named] = { v: tok.v, pos: tok.pos }; } else if (list.named) throw new KitError('Positional values must come before named ones', tok.pos);
        else list.push(tok.v);
        k += 1;
        if (peek()?.t === ',') { k += 1; continue; }
        break;
      }
    }
    expect(')');
    return list;
  };
  const arity = (table, name, list, pos, kind) => {
    const [min, max, usage] = table[name];
    if (list.length < min || list.length > max) throw new KitError(`${kind} ${usage} takes ${min === max ? min : `${min}-${max}`} values, got ${list.length}`, pos);
  };

  const parts = [];
  for (;;) {
    const s = expect('id');
    const prefab = PREFABS[s.v];
    if (!SHAPES[s.v] && !prefab) throw new KitError(`Unknown shape or prefab "${s.v}"; shapes: ${Object.keys(SHAPES).join(', ')}; prefabs: ${Object.keys(PREFABS).join(', ')}`, s.pos);
    const a = peek()?.t === '(' || !prefab ? args() : [];
    if (a.named) {
      if (!prefab) throw new KitError(`Shape ${s.v} takes positional values only, e.g. ${SHAPES[s.v][2]}`, s.pos);
      const names = [...prefab[0].matchAll(/(\w+)=/g)].map((m) => m[1]);
      for (const [name, { v, pos }] of Object.entries(a.named)) {
        const i = names.indexOf(name);
        if (i < 0) throw new KitError(`Prefab ${prefab[0]} has no value "${name}"`, pos);
        while (a.length < i) a.push(prefab[1][a.length]);
        a[i] = v;
      }
      delete a.named;
    }
    if (prefab) {
      const [usage, defaults] = prefab;
      if (a.length > defaults.length) throw new KitError(`Prefab ${usage} takes up to ${defaults.length} values, got ${a.length}`, s.pos);
    } else {
      arity(SHAPES, s.v, a, s.pos, 'Shape');
    }
    if (a.some((x) => typeof x !== 'number')) throw new KitError(`${prefab ? 'Prefab' : 'Shape'} ${s.v} takes numbers only`, s.pos);
    if (prefab && a.some((x) => x <= 0)) throw new KitError(`Prefab ${prefab[0]} takes positive sizes`, s.pos);
    const mods = [];
    while (peek()?.t === '|') {
      k += 1;
      const m = expect('id');
      if (!MODIFIERS[m.v]) throw new KitError(`Unknown modifier "${m.v}"; use one of: ${Object.keys(MODIFIERS).join(', ')}`, m.pos);
      const ma = peek()?.t === '(' ? args() : [];
      arity(MODIFIERS, m.v, ma, m.pos, 'Modifier');
      mods.push({ name: m.v, args: ma, pos: m.pos });
    }
    if (prefab) {
      if (depth > 0) throw new KitError('Prefabs cannot nest', s.pos);
      const [, defaults, make] = prefab;
      const full = defaults.map((d, i) => a[i] ?? d);
      for (const inner of parseKit(make(...full), depth + 1).parts) parts.push({ ...inner, mods: [...inner.mods, ...mods], pos: s.pos, prefab: s.v });
    } else {
      parts.push({ shape: s.v, args: a, mods, pos: s.pos });
    }
    if (parts.length > LIMITS.parts) throw new KitError(`More than ${LIMITS.parts} parts`);
    if (!peek()) break;
    expect('+');
  }
  return { parts };
}
