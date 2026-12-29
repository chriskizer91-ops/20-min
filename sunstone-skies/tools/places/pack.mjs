// pack.mjs: packs the landmark models that dump.cjs took out of the 3D Aethermoor page into one small file,
// assets/places/models.bin: for each, its corners (16 bits a side), its triangles, and which colour and stuff each has.
//   node tools/places/pack.mjs <folder from dump.cjs>
// The game puts them where they stand in Aethermoor, larger than life (src/look/places-marks.js).
import fs from 'node:fs'; import zlib from 'node:zlib';
const from = process.argv[2], root = new URL('../..', import.meta.url).pathname;
// which ones, by their number in the page's own list; `near` for those worth their finer make, `no`: colours to leave out (its trees: ours are better)
const WANT = { 0: 'moonstair', 1: 'windneedle', 6: 'drift', 11: 'skygarden', 12: 'library', 13: 'elderhollow', 16: 'observatory', 17: 'beacon', 29: 'altar-home', 31: 'altar-mirrormere', 40: '', 42: 'stilts', 50: 'altar-heartwood', 51: 'oak', 53: 'ruins', 55: 'chapel', 57: 'treering', 59: 'hollowgiant', 60: 'rootbridge', 64: 'altar-northwood', 67: 'sawmill',
  72: 'altar-harvest', 79: 'altar-stormwall', 80: 'lighthouse', 84: 'wreck', 89: 'altar-frostcrown', 97: 'altar-mesas', 99: 'canyon', 102: 'altar-glass' };
const list = JSON.parse(fs.readFileSync(from + '/models.json')), head = [], blobs = []; let at = 0;
const put = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = Buffer.alloc((4 - b.length % 4) % 4); blobs.push(b, pad); const o = at; at += b.length + pad.length; return o; };
for (const [i, name] of Object.entries(WANT)) {
  if (!name) continue;
  const m = list.find((q) => q.i === +i && !q.near && !q.j); if (!m) { console.log('missing', i, name); continue; }
  const b = fs.readFileSync(`${from}/${m.file}.bin`), n = m.tris * 3, buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
  const P = new Float32Array(buf, 0, n * 3), C = new Float32Array(buf, n * 12, n * 3), KIND = new Uint8Array(buf, n * 24, n);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let k = 0; k < n * 3; k++) { lo[k % 3] = Math.min(lo[k % 3], P[k]); hi[k % 3] = Math.max(hi[k % 3], P[k]); }
  const q = (k, a) => Math.round((P[k * 3 + a] - lo[a]) / (hi[a] - lo[a] || 1) * 65535), verts = [], seen = new Map(), idx = [], ink = [], pal = [], pals = new Map();
  for (let t = 0; t < n; t += 3) {
    const ids = [0, 1, 2].map((d) => { const v = [0, 1, 2].map((a) => q(t + d, a)), key = v.join(); if (!seen.has(key)) { seen.set(key, verts.length / 3); verts.push(...v); } return seen.get(key); });
    if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) continue;
    const c = [0, 1, 2].map((a) => Math.round(Math.sqrt(Math.min(1, C[t * 3 + a])) * 63) * 4), key = [...c, KIND[t]].join(); if (!pals.has(key)) { pals.set(key, pal.length / 4); pal.push(...c, KIND[t]); }
    idx.push(...ids); ink.push(pals.get(key));
  }
  if (pal.length / 4 > 65535 || verts.length / 3 > 65535) throw new Error(name + ' is too big');
  head.push({ name, id: m.id, x: m.x, z: m.z, lo: lo.map((v) => +v.toFixed(3)), hi: hi.map((v) => +v.toFixed(3)), nv: verts.length / 3, nt: idx.length / 3, np: pal.length / 4, v: put(Uint16Array.from(verts)), i: put(Uint16Array.from(idx)), c: put(Uint16Array.from(ink)), p: put(Uint8Array.from(pal)) });
  console.log(name.padEnd(18), `${idx.length / 3} triangles, ${verts.length / 3} corners, ${pal.length / 4} colours`, 'top', hi[1].toFixed(1), 'foot', lo[1].toFixed(1), 'kinds', [...new Set(KIND)].join());
}
const h = Buffer.from(JSON.stringify(head)); const H = Buffer.concat([h, Buffer.alloc((4 - h.length % 4) % 4, 32)]), len = Buffer.alloc(4); len.writeUInt32LE(H.length);
fs.mkdirSync(root + 'assets/places', { recursive: true }); const out = zlib.gzipSync(Buffer.concat([len, H, ...blobs]), { level: 9 }); fs.writeFileSync(root + 'assets/places/models.bin', out);
console.log((out.length / 1024).toFixed(0) + ' KB');
