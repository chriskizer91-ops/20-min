// places-marks.js: the great things on the land, each built into one shape: the castle of the Heartisle, the altars,
// town halls, walls, towers, lighthouses, harbours. Some have one of Chris's own models at their heart (MODELS, out of his
// 3D Aethermoor), made larger so an airship can see it. Metres; y = 0 is the ground in the middle.
import { mason, K, hash, dice } from './places-mason.js';
import packedModels from '../../assets/places/models.bin';

const TAU = Math.PI * 2, OAK = 0x4a3524, GOLD = 0xe2a33c;
export const MODELS = {};
export async function openModels() {
  const buf = await new Response(new Blob([packedModels]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), n = new DataView(buf).getUint32(0, true), at = 4 + n;
  for (const m of JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)))) MODELS[m.name] = { ...m, v: new Uint16Array(buf, at + m.v, m.nv * 3), i: new Uint16Array(buf, at + m.i, m.nt * 3), c: new Uint16Array(buf, at + m.c, m.nt), p: new Uint8Array(buf, at + m.p, m.np * 4) };
}

// the looks of a land's buildings: stone, a darker stone for feet, plaster, roof (colour and stuff), trim
export const STYLES = {
  heart: { stone: 0xa39a89, foot: 0x746b5e, roof: 0x35557c, kind: K.slate, walls: [0xd2c3a2, 0xc8b48c, 0xbfb29a, 0xd6cab0, 0xb89f78, 0xc09a80], roofs: [0x4a6178, 0x546e84, 0x3e5166, 0x566a76, 0x48586c, 0x58606a, 0x7a4c3a], snow: 0 },
  red: { stone: 0x9a8f7e, foot: 0x6e6458, roof: 0x8e4c34, kind: K.tile, walls: [0xd4c29c, 0xc8a87c, 0xd8cab0, 0xbf966e, 0xc8b696, 0xb8805e], roofs: [0x9c4e34, 0xac623f, 0x8a412c, 0xa06440, 0x7a4030, 0x92573a, 0x70463a, 0xb0703f], snow: 0 },
  thatch: { stone: 0x9a917f, foot: 0x6e675b, roof: 0xb4965e, kind: K.thatch, walls: [0xd2c5a6, 0xc8b68e, 0xbfaf8e, 0xd6ccb6], roofs: [0xbc9c62, 0xa88c58, 0xc8aa70, 0x9c8458, 0x8c5a40], snow: 0 },
  frost: { stone: 0x8e959f, foot: 0x646b76, roof: 0x3a5272, kind: K.slate, walls: [0xb0b0ae, 0xa3a7ae, 0xb9b1a4, 0x949aa4, 0xa8927a], roofs: [0x465c78, 0x3c4e66, 0x506a86, 0x46566c], snow: 0.8 },
  north: { stone: 0x8a9096, foot: 0x676d73, roof: 0x36566e, kind: K.slate, walls: [0xc0baac, 0xb0aea6, 0xa68c6c, 0xc8c0b0], roofs: [0x365a72, 0x2e4b63, 0x44697e, 0x6b4a3a], snow: 0.22 },
  sand: { stone: 0xb89468, foot: 0x9c7a52, roof: 0x2f8f8a, kind: K.plain, walls: [0xcca878, 0xc09868, 0xd4b88c, 0xb88a5a, 0xccae84], roofs: [0x2f8f8a, 0xe8e0cc, 0xb8552e, 0x3a7f96, 0xd9a441], snow: 0 },
  bog: { stone: 0x6f6654, foot: 0x4c463a, roof: 0x5a5236, kind: K.thatch, walls: [0x8a7458, 0x7a664c, 0x947e60, 0x6c5a44], roofs: [0x6a6038, 0x585232, 0x7a6c42, 0x4e4a30], snow: 0 },
  shore: { stone: 0x98958b, foot: 0x74716a, roof: 0x3f6470, kind: K.slate, walls: [0xd4d0c4, 0xc4c8c4, 0xb4bebe, 0xd4c8ae, 0xc4a086], roofs: [0x40666f, 0x4e7078, 0x35545e, 0x8a4a34], snow: 0 },
};

// a stone tower: a sloping foot, windows, a wider top with battlements, and a pointed roof (roofH 0: open)
export function tower(b, S, x, z, r, h, roofH = r * 2.6, { foot = -14, seg = 12, y = 0, lamp = false, flag = 0 } = {}) {
  b.push(x, y, z, hash(x, z) * 0.6);
  b.dye(S.foot).lathe([[r * 1.35, foot], [r * 1.24, 0], [r * 1.02, Math.min(6, h * 0.22)]], seg);
  b.dye(S.stone, K.keep).lathe([[r * 1.02, Math.min(6, h * 0.22)], [r * 0.95, h - r * 0.5]], seg, { bays: Math.max(4, Math.round(r * 1.5)) });
  b.dye(S.stone).lathe([[r * 0.95, h - r * 0.5, 0.95], [r * 1.22, h - r * 0.08, 0.6], [r * 1.22, h + r * 0.3]], seg);
  if (roofH) { b.dye(S.stone, K.keep).cyl(r * 0.98, r * 0.98, h, h + r * 0.85, seg, { bays: seg }); b.dye(S.roof, S.kind).spire(r * 1.08, h + r * 0.8, roofH, seg, { gold: S.gold ?? 0xffc861 }); if (flag) banner(b, 0, h + r * 0.8 + roofH, 0, flag, r); }
  else b.disc(r * 1.1, h, seg);
  if (!lamp) b.dye(S.stone).crown(r * 1.16, h + r * 0.28, Math.max(6, Math.round(r * 1.9)), { w: r * 0.36, h: r * 0.3, t: r * 0.16 });
  return b.pop();
}
const banner = (b, x, y, z, color, s = 6) => { b.dye(GOLD, K.metal).beam([x, y, z], [x, y + s * 1.5, z], 0.16, 0.1, 4); b.dye(color, K.plain); const a = [x, y + s * 1.45, z], c = [x + s * 1.5, y + s * 1.05, z + s * 0.25], d = [x, y + s * 0.75, z]; b.tri(a, d, c).tri(d, a, c); };
// a wall with a walk on top, from (x0,z0) to (x1,z1), its foot going down to y0f and y1f
export function rampart(b, S, x0, z0, y0, x1, z1, y1, h, t = 3, foot = 12) {
  const L = Math.hypot(x1 - x0, z1 - z0), nx = (z1 - z0) / L * t / 2, nz = -(x1 - x0) / L * t / 2; b.dye(S.stone);
  const A = (s, e, y) => [(e ? x1 : x0) + s * nx, y, (e ? z1 : z0) + s * nz], k = [0, 0, L, 0, L, h + foot, 0, h + foot];
  b.quad(A(-1.3, 0, y0 - foot), A(-1.3, 1, y1 - foot), A(-1, 1, y1 + h), A(-1, 0, y0 + h), k); b.quad(A(1.3, 1, y1 - foot), A(1.3, 0, y0 - foot), A(1, 0, y0 + h), A(1, 1, y1 + h), k); b.quad(A(-1, 0, y0 + h), A(-1, 1, y1 + h), A(1, 1, y1 + h), A(1, 0, y0 + h));
  const n = Math.max(2, Math.round(L / 3.4)), a = Math.atan2(x1 - x0, z1 - z0); for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; b.push(x0 + (x1 - x0) * f + nx * 0.8 * -1, y0 + (y1 - y0) * f + h, z0 + (z1 - z0) * f + nz * -0.8, a).box(0, -0.3, 0, 0.7, 1.7, 1.9).pop(); }
  return b;
}
// a gate: two round towers and an arch between
export function gate(b, S, x, y, z, yaw, s = 1) {
  b.push(x, y, z, yaw, s); tower(b, S, -7, 0, 4.4, 17, 11, { seg: 10 }); tower(b, S, 7, 0, 4.4, 17, 11, { seg: 10 });
  b.dye(S.stone, K.keep).box(0, 8, 0, 11, 6.5, 6); b.dye(S.stone).box(-4, -12, 0, 3.4, 20, 6).box(4, -12, 0, 3.4, 20, 6); b.dye(0x120d0a, K.plain).box(0, -2, -0.4, 5.4, 10, 4.6); b.dye(S.stone).teeth(-5, 2.8, 5, 2.8, 14.5); b.dye(S.roof, S.kind).push(0, 0, 0, Math.PI / 2).gable(5.4, 11, 14.5, 5).pop(); return b.pop();
}

// Hearthstone Keep, the castle on the Heartisle: ten towers in a ring (as on Chris's map), an inner ward, a great hall and
// the tall tower
export function hearthstone() {
  const b = mason(), S = { ...STYLES.heart, roof: 0x456280 }, R = 116, top = 9, T = [];
  for (let i = 0; i < 10; i++) { const a = (i + 0.5) / 10 * TAU; T.push([Math.sin(a) * R, Math.cos(a) * R]); }
  // the terrace the castle stands on
  b.dye(S.foot).lathe([[R + 26, -46], [R + 13, -6], [R + 9, top - 4], [R + 6, top - 3.4]], 20); b.dye(0x7c8a4a, K.leaf).lathe([[R + 6, top - 3.4], [0, top - 3]], 20);
  b.dye(0xa79c88).lathe([[R - 14, top - 2.6], [R - 44, top - 2.4]], 24);
  T.forEach(([x, z], i) => { const [u, w] = T[(i + 1) % 10]; if (i !== 4 && i !== 9) rampart(b, S, x, z, top - 4, u, w, top - 4, 17, 4.2, 10); else { const mx = (x + u) / 2, mz = (z + w) / 2, k = 0.26; rampart(b, S, x, z, top - 4, mx + (x - mx) * k, mz + (z - mz) * k, top - 4, 17, 4.2, 10); rampart(b, S, mx + (u - mx) * k, mz + (w - mz) * k, top - 4, u, w, top - 4, 17, 4.2, 10); gate(b, S, mx, top - 3, mz, Math.atan2(mx, mz), 1.45); }
    tower(b, S, x, z, i % 2 ? 7.5 : 8.6, i % 2 ? 30 : 34, i % 2 ? 19 : 23, { y: top - 4, foot: -26, flag: i % 2 ? 0 : 0xb8322a }); });
  // houses and stables along the wall
  const d = dice(7); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + 0.1; if (Math.abs(Math.sin(a)) < 0.2) continue; const r = 92 + d() * 5; b.push(Math.sin(a) * r, top - 3, Math.cos(a) * r, a); b.dye(S.walls[i % 5], K.house).room(7 + d() * 6, 8, 0, 5 + d() * 3); b.dye(S.roofs[i % 4], S.kind).push(0, 0, 0, Math.PI / 2).gable(8, 11, 6.5, 5, { wall: [S.walls[i % 5], K.house] }).pop().pop(); }
  // the inner ward, higher up
  const y1 = 26; b.dye(S.foot).lathe([[70, -4], [63, y1 - 1]], 16); b.dye(S.stone).lathe([[63, y1 - 1, 0.7], [64.5, y1], [64.5, y1 + 6], [62.6, y1 + 6], [62.6, y1 + 0.2]], 16); b.crown(63.6, y1 + 6, 64, { w: 3, h: 2, t: 1.4 }); b.dye(0xb0a68f).disc(62.6, y1 + 0.2, 24);
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; tower(b, S, Math.sin(a) * 62, Math.cos(a) * 62, 6, 26 + (i % 3) * 5, 18 + (i % 3) * 2, { y: y1, foot: -26 }); }
  // the great hall, long and high, with buttresses
  b.push(0, y1, 27); b.dye(S.stone, K.keep).room(26, 52, 0, 24); b.dye(S.roof, S.kind).gable(26, 52, 24, 20, { wall: [S.stone, K.keep], over: 1.6, end: 1.4, thick: 0.7 }); b.dye(S.stone); for (const q of [-1, 1]) for (let i = -2; i <= 2; i++) { b.box(q * 14.4, 0, i * 11, 3.2, 17, 2.4); b.push(q * 14.4, 17, i * 11).lathe([[1.7, 0], [0, 6]], 4).pop(); }
  b.dye(0xffb45a, K.lamp).push(0, 27, 26.2, 0, 1, 1, 1, Math.PI / 2).disc(5.2, 0, 16).pop(); b.dye(GOLD, K.metal).push(0, 27, 26.3, 0, 1, 1, 1, Math.PI / 2).ring(5.6, 0.5, 20, 4).pop();
  for (const i of [-1, 0, 1]) { b.push(0, 42, i * 15); b.dye(S.stone, K.keep).cyl(1.8, 1.8, 0, 4, 6, { bays: 6 }); b.dye(S.roof, S.kind).spire(2.1, 4, 7, 6).pop(); } b.pop();
  // wings and the cluster of towers round the tall one
  for (const [x, z, w, l, h, r] of [[-30, -8, 18, 40, 20, 13], [30, -8, 18, 40, 20, 13], [0, -40, 44, 18, 17, 12]]) { b.push(x, y1, z); b.dye(S.stone, K.keep).room(w, l, 0, h); b.dye(S.roof, S.kind); if (w > l) b.push(0, 0, 0, Math.PI / 2).gable(l, w, h, r, { wall: [S.stone, K.keep], over: 1.2 }).pop(); else b.gable(w, l, h, r, { wall: [S.stone, K.keep], over: 1.2 }); b.pop(); }
  for (const [x, z, r, h, k] of [[-19, 1, 7, 52, 30], [19, 1, 7, 46, 28], [-15, -25, 6.4, 60, 30], [16, -24, 7.4, 68, 34], [-39, -28, 6, 40, 24], [39, -28, 6, 44, 24], [-39, 14, 5.4, 36, 22], [39, 14, 5.4, 33, 22]]) tower(b, S, x, z, r, h, k, { y: y1, foot: -6 });
  // the tall tower: eight sides, three steps, four corner turrets, and a crystal under its crown
  b.push(0, y1, -12); b.dye(S.foot).lathe([[19, -2], [17, 8]], 8); b.dye(S.stone, K.keep).lathe([[16, 8], [14.6, 58]], 8, { hard: true, bays: 32 }); b.dye(S.stone).lathe([[14.6, 58, 0.9], [18, 63, 0.55], [18, 66]], 8, { hard: true }).crown(17.4, 66, 24, { w: 2.6, h: 2.4, t: 1.2 }).disc(17.6, 65.6, 8);
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * TAU; b.push(Math.sin(a) * 16, 50, Math.cos(a) * 16); b.dye(S.stone).lathe([[0.4, -6, 0.5], [3.6, 2, 0.8]], 8); b.dye(S.stone, K.keep).cyl(3.6, 3.6, 2, 21, 8, { bays: 6 }); b.dye(S.roof, S.kind).spire(4, 21, 15, 8).pop(); }
  b.dye(S.stone, K.keep).lathe([[12, 65], [11.2, 84]], 8, { hard: true, bays: 16 }); b.dye(S.stone).lathe([[11.2, 84, 0.8], [13.4, 87, 0.6], [13.4, 89]], 8, { hard: true }).crown(12.8, 89, 16, { w: 2.4, h: 1.8, t: 1 });
  b.dye(GOLD, K.metal); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; b.beam([Math.sin(a) * 8.6, 88, Math.cos(a) * 8.6], [Math.sin(a) * 8.2, 100, Math.cos(a) * 8.2], 0.8, 0.7, 5); } b.lathe([[9.6, 99.4], [9.8, 101]], 12); b.dye(0xffc46a, K.crystal, 0, 200).crystal(0, 88, 0, 12, 3.6);
  b.dye(S.roof, S.kind).spire(9.4, 101, 34, 8, { ball: 0.05 }); banner(b, 0, 142, 0, 0xb8322a, 9); b.pop();
  return { b, top: 175, glows: [[0, y1 + 94, -12, 0xffb050, 46, 1], [0, y1 + 27, 54, 0xffa040, 26, 0.6]] };
}

// a town's hall of the Coven: a long nave and one tall spire that can be seen from far away
export function hall(b, S, s = 1, { sand = false } = {}) {
  b.push(0, 0, 0, 0, s);
  if (sand) { b.dye(S.foot).room(34, 34, -14, 2, { top: true }); b.dye(S.stone, K.keep).room(26, 26, 2, 15); b.dye(S.stone).teeth(-13, 12.6, 13, 12.6, 15).teeth(-13, -12.6, 13, -12.6, 15).teeth(12.6, -13, 12.6, 13, 15).teeth(-12.6, -13, -12.6, 13, 15).box(0, 14.4, 0, 25, 0.6, 25); b.dye(S.stone, K.keep).cyl(9.4, 9.2, 15, 20, 16, { bays: 14 });
    b.dye(S.roof, K.metal).lathe([[10, 20, 0.6], [10.2, 22], [9.6, 25], [7.6, 29.4], [4.2, 32.6], [1.2, 34.4], [0.4, 36], [0.2, 41]], 18); for (const [x, z] of [[-14, -14], [14, -14], [14, 14], [-14, 14]]) { b.push(x, 0, z); b.dye(S.stone, K.keep).lathe([[2.9, -10], [2.3, 30]], 10, { bays: 5 }); b.dye(S.stone).lathe([[2.3, 30, 0.7], [3.3, 31.4], [3.3, 32.6], [2, 32.6], [1.9, 36]], 10); b.dye(S.roof, K.metal).lathe([[2.5, 36], [2.3, 37.8], [1.2, 39.4], [0.2, 41], [0.1, 44]], 10).pop(); } return b.pop(); }
  b.dye(S.foot).room(17, 38, -14, 1.4, { top: true, z: -4 }); b.dye(S.stone, K.keep).room(14, 34, 1, 13, { z: -4 }); b.dye(S.roof, S.kind).push(0, 0, -4).gable(14, 34, 13, 11.5, { wall: [S.stone, K.keep], over: 1, thick: 0.5 }).pop();
  b.dye(S.stone); for (const q of [-1, 1]) for (let i = -2; i <= 2; i++) b.box(q * 7.7, 0, i * 7 - 4, 1.8, 9.5, 1.5); for (const q of [-1, 1]) { b.dye(S.stone, K.keep).push(q * 9, 0, -6).room(6, 14, -2, 7); b.dye(S.roof, S.kind).push(0, 0, 0, 0).gable(6, 14, 7, 5, { wall: [S.stone, K.keep] }).pop().pop(); }
  b.push(0, 0, 16); b.dye(S.foot).room(10.6, 10.6, -14, 2); b.dye(S.stone, K.keep).room(9, 9, 2, 30); b.dye(S.stone); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { b.box(x * 4.7, 0, z * 4.7, 1.7, 31, 1.7); b.push(x * 4.7, 31, z * 4.7).lathe([[1.1, 0], [0, 6.5]], 4).pop(); } b.box(0, 29.6, 0, 10.4, 1.2, 10.4);
  b.dye(0xffb45a, K.lamp); for (let i = 0; i < 4; i++) b.push(0, 25, 0, i * Math.PI / 2).push(0, 0, 4.6, 0, 1, 1, 1, Math.PI / 2).disc(1.7, 0, 12).pop().pop(); b.dye(S.roof, S.kind).lathe([[6.6, 30.6, 0.6], [4.8, 33.6], [3.2, 40], [0.1, 60]], 8, { hard: true }); b.dye(GOLD, K.metal).beam([0, 59, 0], [0, 65, 0], 0.18, 0.08, 4).ball(0, 60.4, 0, 0.7, 6).pop();
  return b.pop();
}

// one of the eleven great altars. Chris's own altar stands in the middle, four times its size; round it a terrace, a ring
// of tall stones leaning in, and the altar's crystal hanging over it all with its hoops of gold
const ALTARS = {
  home: [0x4d4760, 0xa79fc0, 0xc48bf0], mirrormere: [0x355a58, 0x8fbfb2, 0x7fe0e6], bogmire: [0x453429, 0x8f7c66, 0x7ff0a0], heartwood: [0x454a38, 0x959a7c, 0x9be86a], northwood: [0x30363c, 0x767a86, 0xffa63c], harvest: [0x8f877e, 0xe4dac4, 0xffc84a],
  stormwall: [0x50546a, 0x9c9da9, 0x5cb8ff], frostcrown: [0x6a80a4, 0xd4e4f2, 0x74c4ff], mesas: [0x7a3420, 0xc87a4c, 0x38e6cc], glass: [0x7c6440, 0xe0c48a, 0xffb43c], hearth: [0x5c5868, 0xbab7ae, 0xffc46a] };
export function altar(name, { model = true, yaw = 0, foot = 60, lift = 0 } = {}) {
  const [dark, light, glow] = ALTARS[name], b = mason(), M = MODELS['altar-' + name], d = dice(name.length * 77 + name.charCodeAt(0));
  b.push(0, lift, 0, yaw);
  b.dye(dark).lathe([[62, -foot - lift], [54, 0], [54, 2.4]], 24); b.dye(light).lathe([[54, 2.4], [45, 2.5], [45, 5, 0.8], [36, 5.1], [36, 7.8, 0.8], [28, 7.9], [28, 10.4, 0.8], [0, 10.5]], 24);
  for (const r of [50, 32]) { b.dye(GOLD, K.metal).push(0, r === 50 ? 2.6 : 8, 0).ring(r, 0.45, 48, 3).pop(); }
  // stairs, four ways
  b.dye(dark); for (let i = 0; i < 4; i++) { b.push(0, 0, 0, i * Math.PI / 2); for (let j = 0; j < 8; j++) b.box(0, -60, 58 - j * 4.3, 12, 61.6 + j * 1.3, 4.4); b.dye(light); for (const q of [-1, 1]) { b.box(q * 7.4, -60, 47, 2, 66, 26); b.dye(0xffc070, K.lamp, 0, 80).ball(q * 7.4, 8.4, 59, 1.1, 6); b.dye(light); } b.dye(dark).pop(); }
  if (M && model) b.push(0, 10.4, 0, 0).model(M, 3.6).pop();
  // the ring of standing stones: tapering, leaning in, with a lit vein and a cap of gold
  const n = 9; for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * TAU, broken = d() < 0.16 && name !== 'hearth' ? 0.55 : 1, h = 42 * broken + d() * 5; b.push(Math.sin(a) * 45, 2, Math.cos(a) * 45, a, 1, 1, 1, -0.10); b.dye(dark, K.stone).lathe([[6.2, -8], [5.2, 3], [5, 4]], 4); b.dye(light); const P = [[4.5, 4], [4.1, h * 0.55], [2.9, h * 0.86]];
    for (let j = 0; j < 2; j++) { const [r0, y0] = P[j], [r1, y1] = P[j + 1]; for (let k = 0; k < 4; k++) { const g = (q, r, y) => [((q === 1 || q === 2) ? 1 : -1) * r, y, ((q > 1) ? -0.55 : 0.55) * r]; b.quad(g(k, r0, y0), g((k + 1) % 4, r0, y0), g((k + 1) % 4, r1, y1), g(k, r1, y1), null, j ? [1, 1, 1, 1] : [0.7, 0.7, 1, 1]); } }
    if (broken === 1) { b.quad([-2.9, h * 0.86, 1.6], [2.9, h * 0.86, 1.6], [0, h, 0], [0, h, 0]).quad([2.9, h * 0.86, -1.6], [-2.9, h * 0.86, -1.6], [0, h, 0], [0, h, 0]).quad([2.9, h * 0.86, 1.6], [2.9, h * 0.86, -1.6], [0, h, 0], [0, h, 0]).quad([-2.9, h * 0.86, -1.6], [-2.9, h * 0.86, 1.6], [0, h, 0], [0, h, 0]); b.dye(GOLD, K.metal).box(0, h * 0.84, 0, 6.6, 1.3, 4); }
    b.dye(glow, K.crystal, 0, 150).box(0, 7, 2.62, 0.8, h * 0.5, 0.5).box(0, 7, -2.62, 0.8, h * 0.5, 0.5); b.pop(); }
  // the crystal and its hoops
  const cy = 46; b.dye(glow, K.crystal, 0, 160).crystal(0, cy, 0, 44, 7.4, { low: 0.3 }); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + 0.3, r = 13 + d() * 6; b.crystal(Math.sin(a) * r, cy + 6 + d() * 20, Math.cos(a) * r, 8 + d() * 7, 1.5 + d(), { yaw: a, tilt: 0.25, low: 0.35 }); }
  b.dye(GOLD, K.metal); b.push(0, cy + 19, 0, 0.4, 1, 1, 1, 0.35).ring(25, 0.62, 56, 5).pop(); b.push(0, cy + 19, 0, 1.9, 1, 1, 1, -0.5).ring(21, 0.5, 48, 5).pop(); b.push(0, cy + 19, 0, 0.9, 1, 1, 1, 1.35).ring(29, 0.55, 56, 5).pop();
  b.pop(); return { b, top: 95 + lift, glow, glows: [[0, lift + cy + 20, 0, glow, 60, 1.2]], beam: [0, lift + cy + 40, 0, glow] };
}

export function lighthouse(H = 64) {
  const b = mason(), S = STYLES.shore; b.dye(0x5c5a5a, K.rock); for (let i = 0; i < 11; i++) { const a = i / 11 * TAU, r = 15 + hash(i, 3) * 9; b.lump(Math.sin(a) * r, -5 + hash(i) * 5, Math.cos(a) * r, 10 + hash(i, 1) * 5, 10 + hash(i, 2) * 6, 10, i); } b.lump(0, -8, 0, 25, 15, 25, 5, 10); b.dye(S.foot).lathe([[15, -20], [13, 5], [11.6, 5.4]], 14).disc(11.6, 5.4, 14);
  b.dye(0xcfc9ba, K.keep).lathe([[8.2, 5], [6.6, H * 0.4]], 14, { bays: 7 }); b.dye(0xa8382c, K.keep).lathe([[6.6, H * 0.4], [6, H * 0.6]], 14, { bays: 7 }); b.dye(0xcfc9ba, K.keep).lathe([[6, H * 0.6], [5.1, H - 9]], 14, { bays: 7 }); b.dye(S.stone).lathe([[5.1, H - 9, 0.9], [7.4, H - 6.6, 0.55], [7.4, H - 5.4]], 14).disc(7.4, H - 5.4, 14).crown(7, H - 5.4, 14, { w: 0.4, h: 2, t: 0.4 });
  b.dye(0xffd08a, K.lamp, 0, 255).cyl(3.5, 3.5, H - 5.4, H + 0.6, 10); b.dye(0x2a2620, K.metal); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; b.beam([Math.sin(a) * 3.7, H - 5.4, Math.cos(a) * 3.7], [Math.sin(a) * 3.7, H + 0.8, Math.cos(a) * 3.7], 0.16, 0.16, 4); } b.dye(0xa8382c, K.metal).lathe([[5, H + 0.5, 0.5], [4.4, H + 1.6], [1.8, H + 4.4], [0.3, H + 5.4], [0.1, H + 9]], 12);
  b.push(13, 3, 7, 0.5); b.dye(0xcfc9ba, K.house).room(11, 7, -8, 5.5); b.dye(0xa8382c, K.tile).push(0, 0, 0, Math.PI / 2).gable(7, 11, 5.5, 4.6, { wall: [0xcfc9ba, K.house] }).pop().pop();
  return { b, top: H + 9, glows: [[0, H - 2.4, 0, 0xffc070, 34, 2]], sweep: [0, H - 2.4, 0, 0xffd9a0] };
}

// a quay and its jetties at a shore; +z is out to sea; the water at y = 0; long: how far along the shore
export function harbour(S, long = 130, jetties = 3, { crane = true, slips = false } = {}) {
  const b = mason(), d = dice(long); b.dye(S.foot).box(0, -12, -6, long, 14.6, 22); b.dye(0x5e574c).box(0, 2.55, -6, long - 2, 0.12, 20); b.dye(S.stone); for (let x = -long / 2 + 5; x < long / 2; x += 9) b.dye(OAK, K.wood).beam([x, 2.4, 4.2], [x, 3.8, 4.2], 0.4, 0.45, 6);
  const boats = [];
  for (let i = 0; i < jetties; i++) { const x = (i + 0.5) / jetties * long - long / 2, L = 46 + d() * 26; b.dye(0x7a634a, K.wood).box(x, 1.7, 5 + L / 2, 5, 0.5, L); for (let z = 9; z < L + 4; z += 7) for (const q of [-2.3, 2.3]) b.dye(OAK, K.wood).beam([x + q, -9, z], [x + q, 3.2, z], 0.36, 0.33, 5); b.dye(0x7a634a, K.wood).box(x, 1.7, 5 + L, 17, 0.5, 5);
    b.dye(0xffb45a, K.lamp, 0, 60).ball(x + 2.3, 6.2, 5 + L, 0.55, 6); b.dye(OAK, K.wood).beam([x + 2.3, 2, 5 + L], [x + 2.3, 5.8, 5 + L], 0.14, 0.12, 4);
    for (let z = 16; z < L; z += 15) for (const q of [-1, 1]) if (d() < 0.72) boats.push([x + q * (5.4 + d()), z + 5, (d() < 0.5 ? 0 : Math.PI) + (d() - 0.5) * 0.12, 0.9 + d() * 0.55]); }
  if (crane) for (const x of [-long * 0.3, long * 0.36]) { b.push(x, 2.6, 0, d() * 1 - 0.5); b.dye(OAK, K.wood).box(0, 0, 0, 5, 0.6, 5).beam([-1.6, 0, 0], [0, 13, 0], 0.4, 0.35, 5).beam([1.6, 0, 0], [0, 13, 0], 0.4, 0.35, 5).beam([0, 11, -3], [0, 17, 11], 0.42, 0.28, 5).beam([0, 13, 0], [0, 17, 11], 0.08, 0.08, 3).beam([0, 17, 11], [0, 5, 11], 0.07, 0.07, 3); b.dye(0x8a6a48, K.wood).box(0, 3.4, 11, 2, 1.8, 2).pop(); }
  for (let i = 0; i < 20; i++) { b.dye([0x8a6a48, 0x6e5236, 0x9a7a52][i % 3], K.wood); const s = 0.9 + d() * 0.9; b.push((d() - 0.5) * long * 0.92, 2.6, -8 + d() * 9, d() * 3).box(0, 0, 0, s * 1.4, s * 1.2, s * 1.2).pop(); }
  // a shipyard's slips: a hull in its ribs under a frame
  if (slips) for (const q of [-1, 1]) { b.push(q * (long / 2 + 26), 0, -8); b.dye(S.foot).box(0, -12, 4, 30, 15, 62); b.dye(0x8a6a48, K.wood); b.beam([0, 5.4, -20], [0, 5.4, 26], 0.7, 0.7, 5); for (let i = 0; i < 12; i++) { const z = -19 + i * 4, w = 7.4 * Math.sin(Math.PI * Math.min(1, (i + 1.6) / 12.5)) + 0.8; for (const p of [-1, 1]) b.beam([0, 5.4, z], [p * w * 0.8, 8.4, z], 0.38, 0.34, 4).beam([p * w * 0.8, 8.4, z], [p * w, 15, z], 0.34, 0.28, 4); }
    b.dye(0x9c7a50, K.wood); for (const p of [-1, 1]) for (const y of [0, 1]) for (let i = 0; i < 8; i++) { const f = (k) => 7.4 * Math.sin(Math.PI * Math.min(1, (k + 1.6) / 12.5)) + 0.8, z0 = -19 + i * 4, z1 = z0 + 4, w0 = f(i), w1 = f(i + 1), A = [p * w0 * (0.8 + y * 0.12), 8.4 + y * 3, z0], B = [p * w1 * (0.8 + y * 0.12), 8.4 + y * 3, z1], C = [p * w1 * (0.9 + y * 0.12), 11 + y * 3, z1], D = [p * w0 * (0.9 + y * 0.12), 11 + y * 3, z0]; b.quad(A, B, C, D).quad(D, C, B, A); }
    b.dye(OAK, K.wood); for (const z of [-22, 4, 28]) { for (const p of [-1, 1]) b.beam([p * 13, 2, z], [p * 12, 27, z], 0.55, 0.45, 5); b.beam([-13, 26.5, z], [13, 26.5, z], 0.5, 0.5, 5); } for (const p of [-1, 1]) b.beam([p * 12, 27, -23], [p * 12, 27, 29], 0.45, 0.45, 5); b.dye(S.roof, S.kind).push(0, 0, -14).gable(25, 20, 27, 8, { over: 1.5, wall: [0x7a634a, K.wood] }).pop(); b.pop(); }
  return { b, boats, top: slips ? 36 : 18 };
}

// floating land: the page's own drift stones and sky garden, larger; and spires, wells and rings of old
export function model(name, s, { y = 0, extra = null, glows = [], top } = {}) { const b = mason(), M = MODELS[name]; b.push(0, y, 0).model(M, s).pop(); extra?.(b); return { b, top: top ?? (M.hi[1] * s + y), glows }; }

// a lone watchtower with a small yard
export function watch(S, h = 46, { twin = false } = {}) {
  const b = mason(); b.dye(S.foot).lathe([[24, -40], [17, 1.6]], 12); b.dye(S.stone).lathe([[17, 1.6, 0.8], [17.4, 2], [17.4, 5.4], [16, 5.4], [16, 2]], 12).crown(16.7, 5.4, 26, { w: 1.9, h: 1.5, t: 1 }); b.dye(0x8f866e, K.earth).disc(16, 2, 12);
  tower(b, S, 0, -2, 7, h, 19, { y: 1, flag: 0xb8322a }); tower(b, S, 6.5, 5, 3.6, h * 0.62, 11, { y: 1 }); if (twin) tower(b, S, -8, 6, 4.2, h * 0.5, 0, { y: 1 }); b.push(-8, 2, -5, 0.6); b.dye(S.walls[0], K.house).room(9, 6.4, 0, 4.4); b.dye(S.roofs[0], S.kind).push(0, 0, 0, Math.PI / 2).gable(6.4, 9, 4.4, 4, { wall: [S.walls[0], K.house] }).pop().pop();
  return { b, top: h + 26, glows: [[0, h + 4, -2, 0xffa850, 12, 0.7]] };
}
// the dead Moonwell: a round court of pale pillars and one tall dark mirror of ice
export function moonwell() {
  const b = mason(), S = STYLES.frost; b.dye(S.foot).lathe([[52, -60], [38, 2], [38, 4]], 20); b.dye(0xc4d0dc).lathe([[38, 4], [30, 4.1], [30, 6.2, 0.8], [12, 6.3], [12, 4.6, 0.6]], 24); b.dye(0x16304e, K.water).disc(12, 4.8, 20);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, h = hash(i, 8) < 0.25 ? 9 + hash(i) * 6 : 24; b.push(Math.sin(a) * 34, 4, Math.cos(a) * 34, a); b.dye(0xccd6e0).lathe([[2.8, 0], [2.8, 1.4], [1.9, 2], [1.6, h - 2], [2.6, h]], 8); if (h === 24) b.box(0, 24, 0, 19, 2.6, 4.4); b.pop(); }
  b.dye(0xccd6e0).push(0, 0, -16); for (const q of [-1, 1]) b.beam([q * 9, 4, 0], [q * 8, 34, 0], 2.6, 1.7, 6); b.pop(); b.push(0, 34, -16, 0, 1, 1, 1, Math.PI / 2).ring(8.4, 1.5, 20, 6, { from: -0.25, to: 0.25 }).pop(); b.dye(0x8fc4ff, K.crystal, 0, 40).crystal(0, 10, -16, 26, 3.6, { sides: 4 });
  return { b, top: 46, glows: [[0, 22, -16, 0x8fc4ff, 26, 0.7]] };
}
// walls round a town, following the ground; pts: [[x, y, z], ...], gates: which stretches have one
export function townWalls(b, S, pts, gates, h = 11) {
  pts.forEach(([x, y, z], i) => { const [u, v, w] = pts[(i + 1) % pts.length], g = gates.includes(i);
    if (g) { const mx = (x + u) / 2, my = Math.max(y, v, (y + v) / 2), mz = (z + w) / 2, k = 11 / (Math.hypot(u - x, w - z) / 2); rampart(b, S, x, z, y, mx + (x - mx) * k, mz + (z - mz) * k, my, h); rampart(b, S, mx + (u - mx) * k, mz + (w - mz) * k, my, u, w, v, h); gate(b, S, mx, my, mz, Math.atan2(mx, mz)); } else rampart(b, S, x, z, y, u, w, v, h);
    tower(b, S, x, z, 4.4, h + 7, i % 3 ? 9 : 0, { y, foot: -18, seg: 10 }); });
}
