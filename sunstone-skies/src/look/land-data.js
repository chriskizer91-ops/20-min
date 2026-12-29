// land-data.js: the land's own numbers, as tools/land/bake.py leaves them in assets/land/, and the questions the game
// asks about them. A square every 8 m, a little past the map's edges; past those it's open sea.
//   height.webp  each square's height as its difference from a guess by its neighbours (green, and red for the rare big ones)
//   kinds.webp   the kind of ground (KINDS)                 water.webp   the level of the water, every 16 m, in sixteenths of a metre
//   traces.webp  three pictures under each other, every 16 m: where water runs, where scree has slid, how far the shore is
import heightUrl from '../../assets/land/height.webp';
import kindsUrl from '../../assets/land/kinds.webp';
import waterUrl from '../../assets/land/water.webp';
import tracesUrl from '../../assets/land/traces.webp';

export const MAP = { w: 23040, h: 15360 }; // metres; x runs east, z runs south, the map's centre at the origin
export const KINDS = ['sea', 'river', 'lake', 'pine', 'leafy', 'grass', 'farm', 'fen', 'beach', 'desert', 'mesa', 'crag', 'snow'];
export const GRID = { cell: 8, w: 3072, h: 2304, x0: -12288, z0: -9216, deep: -120 }; // deep: the sea bed past the edges
const { cell, w: GW, h: GH, x0: X0, z0: Z0, deep: DEEP } = GRID, WW = GW / 2, WH = GH / 2;
const STEP = [4, 1, 2, 2, 2, 1, 1, 1, 1, 2, 4, 5, 5]; // the sixteenths of a metre each kind's heights are kept to (as in bake.py)
let H = null, K = null, L = null; // heights and water levels in sixteenths of a metre, kinds

const breath = () => new Promise((r) => setTimeout(r)); // let the page draw between the longer steps
async function pixels(url) {
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, im.width, im.height).data; c.width = 0;
  return d;
}

export async function loadLand() {
  const k = await pixels(kindsUrl), kinds = new Uint8Array(GW * GH);
  for (let i = 0; i < kinds.length; i++) kinds[i] = k[i * 4 + 1];
  await breath();
  const p = await pixels(heightUrl), h = new Int16Array(GW * GH);
  await breath();
  for (let y = 0, i = 0; y < GH; y++) {
    if (y % 384 === 383) await breath();
    for (let x = 0; x < GW; x++, i++) {
      const s = STEP[kinds[i]], z = p[i * 4] * 256 + p[i * 4 + 1], d = z & 1 ? -((z + 1) >> 1) : z >> 1;
      let a = 0, b = 0, c = 0;
      if (y) { b = h[i - GW]; if (x) { a = h[i - 1]; c = h[i - GW - 1]; } else a = c = b; } else if (x) a = b = c = h[i - 1];
      const lo = a < b ? a : b, hi = a < b ? b : a, g = c >= hi ? lo : c <= lo ? hi : a + b - c;
      h[i] = (Math.floor(g / s + 0.5) + d) * s;
    }
  }
  const q = await pixels(waterUrl), l = new Int16Array(WW * WH);
  for (let i = 0; i < l.length; i++) l[i] = q[i * 4] * 256 + q[i * 4 + 1];
  const t = await pixels(tracesUrl), traces = new Uint8Array(WW * WH * 4);
  for (let i = 0, n = WW * WH; i < n; i++) { traces[i * 4] = t[i * 4 + 1]; traces[i * 4 + 1] = t[(i + n) * 4 + 1]; traces[i * 4 + 2] = t[(i + 2 * n) * 4 + 1]; }
  H = h; K = kinds; L = l;
  return { heights: h, kinds, levels: l, traces };
}

// metres above the sea of the ground itself, under any water (below the sea: negative)
export function groundAt(x, z) {
  if (!H) return -40;
  const u = (x - X0) / cell, v = (z - Z0) / cell;
  if (!(u >= 0 && v >= 0 && u < GW - 1 && v < GH - 1)) return DEEP;
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * GW + i;
  // the same two triangles a square as the drawn ground, split from its left bottom to its right top
  const A = H[o + 1], B = H[o + GW];
  return (a + b < 1 ? H[o] + (A - H[o]) * a + (B - H[o]) * b : H[o + GW + 1] + (B - H[o + GW + 1]) * (1 - a) + (A - H[o + GW + 1]) * (1 - b)) / 16;
}
// the level water would stand at, whether or not the ground is above it (0 but near lakes and rivers)
function levelAt(x, z) {
  const u = (x - X0) / 16, v = (z - Z0) / 16;
  if (!(u >= 0 && v >= 0 && u < WW - 1 && v < WH - 1)) return 0;
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * WW + i;
  return ((L[o] * (1 - a) + L[o + 1] * a) * (1 - b) + (L[o + WW] * (1 - a) + L[o + WW + 1] * a) * b) / 16;
}
// the level of the water at a point if there is any (the sea is 0), or null on dry ground
export function waterAt(x, z) { if (!H) return 0; const w = levelAt(x, z); return groundAt(x, z) < w ? w : null; }
// metres above the sea of what you'd land on: the ground, or a river's or lake's water. In the sea: its bed, negative.
// The flying asks this many times a step, so it only reads a few numbers
export function heightAt(x, z) { const g = groundAt(x, z), w = H ? levelAt(x, z) : 0; return w > 0 && w > g ? w : g; }
export function kindAt(x, z) {
  const i = Math.round((x - X0) / cell), j = Math.round((z - Z0) / cell);
  return !K || i < 0 || j < 0 || i >= GW || j >= GH ? 0 : K[j * GW + i];
}
// the lowest and highest drawn surface in squares of n cells, for leaving out what isn't in view
export function bounds(n) {
  const w = Math.ceil(GW / n), h = Math.ceil(GH / n), lo = new Float32Array(w * h).fill(1e9), hi = new Float32Array(w * h).fill(-1e9);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const v = Math.max(H[y * GW + x], L[(y >> 1) * WW + (x >> 1)]) / 16;
    // a square on the border belongs to both sides
    const cx = (x / n) | 0, cy = (y / n) | 0, X = x % n === 0 && x ? cx - 1 : cx, Y = y % n === 0 && y ? cy - 1 : cy;
    for (let j = Y; j <= cy; j++) for (let i = X; i <= cx; i++) { const o = j * w + i; if (v < lo[o]) lo[o] = v; if (v > hi[o]) hi[o] = v; }
  }
  return { w, h, lo, hi };
}
