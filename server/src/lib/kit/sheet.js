import zlib from 'node:zlib';
import { encodePng } from './render.js';

/**
 * Contact sheet: one image with every asset preview in a numbered grid, for a single cheap
 * "does this set look right for the game?" review by an agent.
 */

/** Decodes 8-bit RGB / RGBA (and grey) non-interlaced PNGs, which covers our previews and Blender's. */
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let o = 8; let w = 0; let h = 0; let depth = 0; let type = 0; let interlace = 0; const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o); const t = buf.toString('ascii', o + 4, o + 8); const d = buf.subarray(o + 8, o + 8 + len);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; interlace = d[12]; }
    if (t === 'IDAT') idat.push(d);
    if (t === 'IEND') break;
    o += 12 + len;
  }
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[type];
  if (depth !== 8 || !ch || interlace) throw new Error(`unsupported PNG (depth ${depth}, type ${type}, interlace ${interlace})`);
  const raw = zlib.inflateSync(Buffer.concat(idat)); const stride = w * ch;
  const px = Buffer.alloc(stride * h); const rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y += 1) {
    const f = raw[y * (stride + 1)]; const src = y * (stride + 1) + 1; const row = y * stride; const prev = row - stride;
    for (let x = 0; x < stride; x += 1) {
      const a = x >= ch ? px[row + x - ch] : 0; const b = y ? px[prev + x] : 0; const c = x >= ch && y ? px[prev + x - ch] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + x] = v & 255;
    }
    for (let x = 0; x < w; x += 1) {
      const s = row + x * ch; const q = (y * w + x) * 3;
      if (ch >= 3) {
        const al = ch === 4 ? px[s + 3] / 255 : 1; const bg = 40;
        rgb[q] = px[s] * al + bg * (1 - al); rgb[q + 1] = px[s + 1] * al + bg * (1 - al); rgb[q + 2] = px[s + 2] * al + bg * (1 - al);
      } else { rgb[q] = rgb[q + 1] = rgb[q + 2] = px[s]; }
    }
  }
  return { w, h, rgb };
}

// 3x5 digit glyphs, drawn scaled for tile numbers.
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

function drawNumber(img, W, x0, y0, n, px = 4) {
  const s = String(n);
  const bw = s.length * 4 * px + px; const bh = 7 * px;
  for (let y = 0; y < bh; y += 1) for (let x = 0; x < bw; x += 1) { const o = ((y0 + y) * W + x0 + x) * 3; img[o] = 18; img[o + 1] = 20; img[o + 2] = 26; }
  [...s].forEach((d, i) => {
    const g = DIGITS[Number(d)];
    for (let gy = 0; gy < 5; gy += 1) for (let gx = 0; gx < 3; gx += 1) if (g[gy * 3 + gx] === '1') {
      for (let yy = 0; yy < px; yy += 1) for (let xx = 0; xx < px; xx += 1) {
        const o = ((y0 + px + gy * px + yy) * W + x0 + px + i * 4 * px + gx * px + xx) * 3; img[o] = 240; img[o + 1] = 240; img[o + 2] = 240;
      }
    }
  });
}

/** @param images Buffer[] of PNGs (unreadable ones become blank tiles). Returns a PNG buffer. */
export function contactSheet(images, { tile = 256, cols = 4 } = {}) {
  const rows = Math.max(1, Math.ceil(images.length / cols));
  const W = cols * tile; const H = rows * tile; const img = Buffer.alloc(W * H * 3, 30);
  images.forEach((buf, i) => {
    const x0 = (i % cols) * tile; const y0 = Math.floor(i / cols) * tile;
    let src = null;
    try { src = buf ? decodePng(buf) : null; } catch { src = null; }
    if (src) {
      // Box-filter resize into the tile.
      for (let y = 0; y < tile; y += 1) for (let x = 0; x < tile; x += 1) {
        const sx0 = Math.floor((x * src.w) / tile); const sx1 = Math.max(sx0 + 1, Math.floor(((x + 1) * src.w) / tile));
        const sy0 = Math.floor((y * src.h) / tile); const sy1 = Math.max(sy0 + 1, Math.floor(((y + 1) * src.h) / tile));
        let r = 0; let g = 0; let b = 0; let n = 0;
        for (let sy = sy0; sy < sy1; sy += 1) for (let sx = sx0; sx < sx1; sx += 1) { const q = (sy * src.w + sx) * 3; r += src.rgb[q]; g += src.rgb[q + 1]; b += src.rgb[q + 2]; n += 1; }
        const o = ((y0 + y) * W + x0 + x) * 3; img[o] = r / n; img[o + 1] = g / n; img[o + 2] = b / n;
      }
    }
    drawNumber(img, W, x0 + 6, y0 + 6, i + 1);
  });
  return encodePng(W, H, img);
}
