// places-houses.js: the houses, mills, huts, tents and boats that towns are made of. Each is one small shape, drawn many
// times over; its walls and roof take the colours of the house it's drawn as (SLOT). True size, in metres; fronts face
// +z; every foot goes 9 m down into the slope. HOUSES[type] = { make(), size: [w, h, d] } (size: for the far, plain one)
import { mason, K, SLOT } from './places-mason.js';

const WALL = 0xbcbcbc, ROOF = 0xbcbcbc, STONE = 0x8d857a, OAK = 0x4a3524, GOLD = 0xe8b04a;
const foot = (b, w, d, x = 0, z = 0) => b.dye(STONE).room(w + 0.5, d + 0.5, -9, 0.6, { top: true, eave: 1, x, z });
const walls = (b, w, d, y0, y1, x = 0, z = 0) => b.dye(WALL, K.house, SLOT.wall).room(w, d, y0, y1, { x, z });
const roof = (b) => b.dye(ROOF, K.tile, SLOT.roof), side = [WALL, K.house, SLOT.wall];
const stack = (b, x, y, z, h, w = 1.1) => { b.dye(0x8a7566).box(x, y, z, w, h, w * 0.8); b.dye(0x5d4a40).box(x, y + h, z, w + 0.35, 0.35, w * 0.8 + 0.35); b.dye(0x9a5a3c, K.plain).box(x, y + h + 0.3, z, 0.45, 0.7, 0.45); };
const dormer = (b, x, y, z, yaw, w = 2.2) => b.push(x, y, z, yaw).dye(WALL, K.house, SLOT.wall).room(w, 3, 0, 1.8, { eave: 0.7 }) && roof(b).gable(w, 3, 1.8, 1.3, { over: 0.35, end: 0.35, thick: 0.2, wall: side }).pop();

function cottage() {
  const b = mason(); foot(b, 11, 7.5); walls(b, 11, 7.5, 0.4, 4.4);
  b.push(0, 0, 0, Math.PI / 2); roof(b).gable(7.5, 11, 4.4, 4.8, { wall: side, over: 0.9, sag: 0.35 }).pop();
  dormer(b, -2.4, 5.0, 2.2, 0); stack(b, 4.3, 5.5, -0.9, 5);
  b.push(3, 0, 5.2); b.dye(WALL, K.house, SLOT.wall).room(4, 3.6, 0.4, 2.9); roof(b).gable(4, 3.6, 2.9, 2.2, { wall: side, over: 0.5 }).pop();
  return b.make();
}
function townhouse() {
  const b = mason(); foot(b, 7, 11); b.dye(0xa79c8c, K.keep, SLOT.wall).room(7, 11, 0.4, 3.4); walls(b, 7.9, 11.9, 3.4, 10);
  b.dye(OAK, K.wood).box(0, 3.1, 0, 8.1, 0.35, 12.1); roof(b).gable(7.9, 11.9, 10, 6.6, { wall: side, over: 0.8, end: 0.8 });
  dormer(b, 2.4, 11.2, 1.5, Math.PI / 2); dormer(b, -2.4, 11.2, -1.5, -Math.PI / 2); stack(b, -2.1, 12.4, -4, 5.4, 1.3); stack(b, 1.6, 13, 3.6, 4, 1);
  return b.make();
}
function ell() {
  const b = mason(); foot(b, 14, 7.5); foot(b, 7, 8, 3.5, 6); walls(b, 14, 7.5, 0.4, 6.4); walls(b, 7, 9, 0.4, 6.4, 3.5, 5);
  b.push(0, 0, 0, Math.PI / 2); roof(b).gable(7.5, 14, 6.4, 5.2, { wall: side }).pop(); b.push(3.5, 0, 3.6); roof(b).gable(7, 11, 6.4, 4.9, { wall: side }).pop();
  dormer(b, -3.6, 7.2, 2.2, 0); stack(b, -5.8, 7.5, 0, 6, 1.3); stack(b, 3.5, 9, -2.4, 4.4);
  return b.make();
}
function barn() {
  const b = mason(); foot(b, 9, 19); b.dye(0x8a7a68, K.wood, SLOT.wall).room(9, 19, 0.4, 4.2); roof(b).gable(9, 19, 4.2, 6, { wall: [0x8a7a68, K.wood, SLOT.wall], over: 1.2, sag: 0.4 });
  b.dye(0x2a1c12, K.wood).box(0, 0.4, 9.45, 3.6, 3.6, 0.2); b.dye(0x8a7a68, K.wood, SLOT.wall).push(5.6, 0, -2).room(3.4, 9, 0.2, 2.6).pop(); roof(b).quad([7.8, 2.4, 2.9], [7.8, 2.4, -6.9], [3.8, 5.2, -6.9], [3.8, 5.2, 2.9], null);
  return b.make();
}
function round() {
  const b = mason(); b.dye(STONE).cyl(5, 4.6, -9, 1, 12); b.dye(WALL, K.keep, SLOT.wall).lathe([[4.3, 1], [4.1, 12.4], [4.9, 13.2, 0.7], [4.9, 14.4]], 12, { bays: 7 }); roof(b).spire(4.9, 14.4, 10.5, 12);
  foot(b, 8, 7, 6.5, 0); walls(b, 9, 7, 0.4, 6, 6, 0); b.push(6.5, 0, 0, Math.PI / 2); roof(b).gable(7, 10, 6, 4.8, { wall: side }).pop(); stack(b, 9, 8, 0.8, 5.4);
  return b.make();
}
function manor() {
  const b = mason(); foot(b, 16, 11); b.dye(0xa79c8c, K.keep, SLOT.wall).room(16, 11, 0.4, 3.6); walls(b, 16.4, 11.4, 3.6, 9.4); roof(b).hip(16.4, 11.4, 9.4, 6.4, { over: 1 });
  for (const x of [-4.8, 0, 4.8]) dormer(b, x, 10, 3.9, 0, 2.4); b.push(-4.4, 0, 6.4); walls(b, 5, 4, 0.4, 9.4); roof(b).gable(5, 4.6, 9.4, 4.6, { wall: side }).pop();
  stack(b, -5.6, 12.4, -1, 5, 1.5); stack(b, 5.6, 12.4, -1, 5, 1.5);
  return b.make();
}
function desert() {
  const b = mason(), w = (W, D, y0, y1, x, z) => { b.dye(WALL, K.keep, SLOT.wall).room(W, D, y0, y1, { top: false, x, z, eave: 0.95 }); b.dye(0x9a8a70, K.earth, SLOT.wall).quad([x - W / 2, y1 - 0.7, z + D / 2], [x + W / 2, y1 - 0.7, z + D / 2], [x + W / 2, y1 - 0.7, z - D / 2], [x - W / 2, y1 - 0.7, z - D / 2]);
    b.dye(WALL, K.plain, SLOT.wall); for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box(x + sx * (W / 2 - 0.2), y1, z + sz * (D / 2 - 0.2), 0.8, 0.8, 0.8); };
  w(12, 10, -9, 5.4, 0, 0); w(7, 6.4, 5, 10, -2.2, -1.4); w(5, 5, -9, 8.2, 7, 2);
  b.push(7, 8, 2); roof(b).lathe([[2.4, 0], [2.3, 1], [1.7, 2.1], [0.8, 2.8], [0, 3.1]], 10).pop();
  b.dye(0xb06a3a, K.cloth, SLOT.roof).quad([-5, 2.6, 8.4], [2, 2.6, 8.4], [2, 3.6, 5], [-5, 3.6, 5]); b.dye(OAK, K.wood).beam([-5, -1, 8.3], [-5, 2.6, 8.3], 0.12).beam([2, -1, 8.3], [2, 2.6, 8.3], 0.12);
  return b.make();
}
function stilt() {
  const b = mason(); b.dye(0x3b3028, K.wood); for (const x of [-5, 0, 5]) for (const z of [-4.5, 0, 5.5]) b.beam([x, -7, z], [x * 0.96, 3.6, z * 0.96], 0.32, 0.26, 4);
  b.dye(0x6e5a46, K.wood).box(0, 3.4, 0.6, 12.4, 0.4, 12.6); b.dye(0x8a7a68, K.house, SLOT.wall).push(0, 3.8, -0.4); b.room(8.6, 7.6, 0.2, 3.6); roof(b).gable(8.6, 7.6, 3.6, 5.2, { over: 1.3, end: 1.2, sag: 0.4, wall: side }); stack(b, 2.6, 5, -1, 4.4, 0.9); b.pop();
  b.dye(OAK, K.wood).beam([-6, 4.8, 6.8], [6, 4.8, 6.8], 0.1, 0.1, 4).beam([4.6, -2, 9.5], [4.6, 3.6, 6.8], 0.16, 0.16, 4).beam([3.4, -2, 9.5], [3.4, 3.6, 6.8], 0.16, 0.16, 4);
  return b.make();
}
function mill() {
  const b = mason(); b.dye(STONE).cyl(6, 5.4, -9, 1.4, 12); b.dye(WALL, K.keep, SLOT.wall).lathe([[5.2, 1.4], [3.7, 14.5, 0.85]], 12, { bays: 6 }); b.dye(OAK, K.wood).lathe([[5.4, 5], [6.6, 5.2], [6.6, 5.6], [5, 5.6]], 12);
  roof(b).lathe([[4.3, 14.2, 0.5], [4.1, 15], [3.2, 17.4], [1.4, 19], [0, 19.4]], 12); b.dye(OAK, K.wood).beam([0, 15.5, 2.6], [0, 15.5, 5.8], 0.42, 0.34, 6);
  // the sails turn round (0, 15.5, 5.2): see `spin` in the paint
  for (let i = 0; i < 4; i++) { b.push(0, 0, 0, 0, 1, 1, 1, 0, i * Math.PI / 2); b.dye(0x5a4330, K.wood, SLOT.spin).box(0, 0, 0.2, 0.34, 12.6, 0.3); b.dye(0xe9dfc8, K.plain, SLOT.spin); b.quad([0.2, 2.4, 0.1], [2.5, 2.4, 0.5], [2.5, 12.2, 0.5], [0.2, 12.2, 0.1], null).quad([0.2, 12.2, 0.1], [2.5, 12.2, 0.5], [2.5, 2.4, 0.5], [0.2, 2.4, 0.1], null);
    b.dye(0x5a4330, K.wood, SLOT.spin); for (const y of [2.4, 5.6, 8.9, 12.1]) b.box(1.35, y, 0.5, 2.5, 0.16, 0.16); b.pop(); }
  return b.make();
}
function tent() {
  const b = mason(); b.dye(WALL, K.cloth, SLOT.wall).lathe([[4.6, -1.5], [4.3, 2.2], [0.25, 6.6]], 9, { hard: true }); b.dye(OAK, K.wood).beam([0, 6, 0], [0, 8.4, 0], 0.09, 0.07, 4); b.dye(0xffffff, K.plain, SLOT.roof).tri([0, 8.3, 0], [0, 7.5, 0], [2, 7.9, 0.2]).tri([0, 7.5, 0], [0, 8.3, 0], [2, 7.9, 0.2]);
  b.dye(0x2c2018, K.plain).tri([-1, 0, 4.42], [1, 0, 4.42], [0, 3, 3.6]);
  return b.make();
}
// a fishing boat, sail rolled up; 13 m, bow to +z
function boat() {
  const b = mason(), R = [[-6.2, 1.5, 1.9], [-3, 2.1, 1.5], [1, 2.2, 1.4], [4.4, 1.3, 1.8], [6.6, 0.05, 2.5]];
  for (let i = 0; i + 1 < R.length; i++) for (const q of [1, -1]) { const [z0, w0, h0] = R[i], [z1, w1, h1] = R[i + 1], A = [q * w0, h0, z0], B = [q * w1, h1, z1], C = [q * w1 * 0.55, -0.9, z1 * 0.93], D = [q * w0 * 0.55, -0.9, z0 * 0.93]; b.dye(WALL, K.wood, SLOT.wall); if (q > 0) b.quad(D, C, B, A, null, [0.6, 0.6, 1, 1]); else b.quad(A, B, C, D, null, [1, 1, 0.6, 0.6]);
    b.dye(0x6e5236, K.wood); const a = [q * w0 * 0.95, h0 - 0.5, z0], c = [q * w1 * 0.95, h1 - 0.5, z1]; if (q > 0) b.quad([0, h0 - 0.5, z0], a, c, [0, h1 - 0.5, z1]); else b.quad([0, h1 - 0.5, z1], c, a, [0, h0 - 0.5, z0]); }
  b.dye(WALL, K.wood, SLOT.wall).quad([1.5, 1.9, -6.2], [-1.5, 1.9, -6.2], [-0.8, -0.9, -5.8], [0.8, -0.9, -5.8], null); b.dye(0x8a6a48, K.wood).box(0, 0.9, -3.8, 2.4, 1.9, 2.4);
  b.dye(OAK, K.wood).beam([0, 0.6, 1], [0, 13, 0.6], 0.17, 0.1, 5).beam([-3.2, 8.4, 0.9], [3.2, 9.6, 0.9], 0.1, 0.1, 4); b.dye(0xffffff, K.plain, SLOT.roof).beam([-3, 8.1, 1], [3, 9.3, 1], 0.36, 0.3, 5);
  return b.make();
}
// how all of them look from far away: a block with a roof on it (1 x 1 x 1, stretched)
export function plainHouse() {
  const b = mason(); b.dye(WALL, K.house, SLOT.wall).push(0, 0, 0); b.wall(-0.5, 0.5, 0.5, 0.5, -0.6, 0.55, 1).wall(0.5, 0.5, 0.5, -0.5, -0.6, 0.55, 1).wall(0.5, -0.5, -0.5, -0.5, -0.6, 0.55, 1).wall(-0.5, -0.5, -0.5, 0.5, -0.6, 0.55, 1);
  b.tri([-0.5, 0.55, 0.5], [0.5, 0.55, 0.5], [0, 1, 0.5]).tri([0.5, 0.55, -0.5], [-0.5, 0.55, -0.5], [0, 1, -0.5]); roof(b).quad([0.56, 0.5, 0.55], [0.56, 0.5, -0.55], [0, 1.02, -0.55], [0, 1.02, 0.55]).quad([-0.56, 0.5, -0.55], [-0.56, 0.5, 0.55], [0, 1.02, 0.55], [0, 1.02, -0.55]);
  return b.make();
}
export const HOUSES = {
  cottage: { make: cottage, size: [8.5, 9.5, 11.5], turn: 1 }, townhouse: { make: townhouse, size: [8.4, 17, 12.4] }, ell: { make: ell, size: [9, 12, 14], turn: 1 }, barn: { make: barn, size: [10, 10.5, 19.5] }, round: { make: round, size: [10, 20, 10] },
  manor: { make: manor, size: [12, 16, 16.5], turn: 1 }, desert: { make: desert, size: [12, 9, 11] }, stilt: { make: stilt, size: [10, 13, 10] }, mill: { make: mill, size: [8, 19, 8] }, tent: { make: tent, size: [8, 6.5, 8] }, boat: { make: boat, size: [3, 2, 12] },
};
export { GOLD, OAK, STONE };
