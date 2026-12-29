// places-mason.js: the mason builds shapes out of simple pieces (walls, roofs, towers, rocks, crystals) into one mesh that
// places-paint.js colours. A piece has a colour, a kind of stuff (K) and a place on its surface in metres, so the paint can
// lay stones, tiles, planks and windows on it. Metres, y up; y = 0 is the ground, and feet reach below it into the slope.
import * as THREE from 'three';

// what a thing is made of; the paint knows how each looks. `house` and `keep` walls have windows: along them the surface
// is counted in windows, and upwards in storeys of 3 m
export const K = { stone: 0, house: 1, keep: 2, tile: 3, slate: 4, thatch: 5, wood: 6, metal: 7, crystal: 8, rock: 9, leaf: 10, lamp: 11, cloth: 12, earth: 13, ice: 14, plain: 15, water: 16 };
// whose colour: its own, or the town's (each house brings a colour for its walls and one for its roof); `spin` turns round a hub (mill sails)
export const SLOT = { own: 0, wall: 1, roof: 2, spin: 3, rock: 4 };
const TAU = Math.PI * 2;
export const hash = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
export const dice = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const lin = new Map(), col = new THREE.Color();
const rgb = (hex) => { let v = lin.get(hex); if (!v) { col.set(hex); lin.set(hex, v = [col.r, col.g, col.b].map((q) => Math.round(Math.sqrt(q) * 255))); } return v; };
export const packed = rgb; // a colour as the paint reads it: the square root of its light, in bytes

export function mason() {
  let cap = 4096, n = 0, P = new Float32Array(cap * 3), N = new Int8Array(cap * 4), C = new Uint8Array(cap * 4), M = new Uint8Array(cap * 4), S = new Float32Array(cap * 2);
  const idx = [];
  let m = new THREE.Matrix4(); const stack = [], v = new THREE.Vector3(), nm = new THREE.Vector3(), t4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler();
  let ink = [128, 128, 128], kind = 0, slot = 0, ao = 1, glow = 0;
  const grow = () => { cap *= 2; const c = (a, k) => { const b = new a.constructor(cap * k); b.set(a); return b; }; P = c(P, 3); N = c(N, 4); C = c(C, 4); M = c(M, 4); S = c(S, 2); };
  function put(x, y, z, nx, ny, nz, s, t, shade = 1) {
    if (n >= cap) grow();
    v.set(x, y, z).applyMatrix4(m); P[n * 3] = v.x; P[n * 3 + 1] = v.y; P[n * 3 + 2] = v.z;
    nm.set(nx, ny, nz).transformDirection(m); N[n * 4] = nm.x * 127; N[n * 4 + 1] = nm.y * 127; N[n * 4 + 2] = nm.z * 127;
    C[n * 4] = ink[0]; C[n * 4 + 1] = ink[1]; C[n * 4 + 2] = ink[2]; C[n * 4 + 3] = Math.max(0, Math.min(1, ao * shade)) * 255;
    M[n * 4] = kind; M[n * 4 + 1] = slot; M[n * 4 + 2] = glow; M[n * 4 + 3] = 0; S[n * 2] = s; S[n * 2 + 1] = t; return n++;
  }
  const flip = () => m.determinant() < 0;
  const tri = (a, b, c) => { if (flip()) idx.push(a, c, b); else idx.push(a, b, c); };
  const B = {
    get count() { return n; }, get tris() { return idx.length / 3; },
    // the brush: a colour, a stuff, and whose colour it is
    dye(hex, k = K.stone, s = SLOT.own, g = 0) { ink = rgb(hex); kind = k; slot = s; glow = g; return B; },
    shade(a) { ao = a; return B; },
    push(x = 0, y = 0, z = 0, yaw = 0, sx = 1, sy = sx, sz = sx, pitch = 0, roll = 0) { stack.push(m); t4.compose(v.set(x, y, z), q4.setFromEuler(e4.set(pitch, yaw, roll, 'YXZ')), new THREE.Vector3(sx, sy, sz)); m = m.clone().multiply(t4); return B; },
    pop() { m = stack.pop(); return B; },
    at(x, y, z, yaw, f, s = 1) { B.push(x, y, z, yaw, s); f(B); return B.pop(); },
    // four corners, anticlockwise from outside; st: their places on the surface; sh: how dark each corner is
    quad(a, b, c, d, st, sh = [1, 1, 1, 1]) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      if (!st) { const L = Math.hypot(ux, uy, uz), H = Math.hypot(wx, wy, wz); st = [0, 0, L, 0, L, H, 0, H]; }
      const i = put(...a, nx, ny, nz, st[0], st[1], sh[0]); put(...b, nx, ny, nz, st[2], st[3], sh[1]); put(...c, nx, ny, nz, st[4], st[5], sh[2]); put(...d, nx, ny, nz, st[6], st[7], sh[3]);
      tri(i, i + 1, i + 2); tri(i, i + 2, i + 3); return B;
    },
    tri(a, b, c, st, sh = [1, 1, 1]) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      st ??= [0, 0, Math.hypot(ux, uy, uz), 0, Math.hypot(ux, uy, uz) / 2, Math.hypot(wx, wy, wz)];
      const i = put(...a, nx, ny, nz, st[0], st[1], sh[0]); put(...b, nx, ny, nz, st[2], st[3], sh[1]); put(...c, nx, ny, nz, st[4], st[5], sh[2]);
      tri(i, i + 1, i + 2); return B;
    },
    // a flat wall from (x0,z0) to (x1,z1), its face on the right-hand side as you walk along it; darker under the eaves
    wall(x0, z0, x1, z1, y0, y1, eave = 0.62) {
      const L = Math.hypot(x1 - x0, z1 - z0), win = kind === K.house || kind === K.keep, w = win ? Math.max(1, Math.round(L / 2.9)) : L, k = win ? 1 / 3 : 1;
      if (eave < 1 && y1 - y0 > 3) { const y = y1 - 1.1; B.quad([x0, y0, z0], [x1, y0, z1], [x1, y, z1], [x0, y, z0], [0, y0 * k, w, y0 * k, w, y * k, 0, y * k]); B.quad([x0, y, z0], [x1, y, z1], [x1, y1, z1], [x0, y1, z0], [0, y * k, w, y * k, w, y1 * k, 0, y1 * k], [1, 1, eave, eave]); }
      else B.quad([x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [0, y0 * k, w, y0 * k, w, y1 * k, 0, y1 * k]);
      return B;
    },
    // four walls round a middle (w along x, d along z), and a top if asked
    room(w, d, y0, y1, { top = false, eave = 0.62, x = 0, z = 0 } = {}) {
      const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2;
      B.wall(a, e, b, e, y0, y1, eave).wall(b, e, b, c, y0, y1, eave).wall(b, c, a, c, y0, y1, eave).wall(a, c, a, e, y0, y1, eave);
      if (top) B.quad([a, y1, e], [b, y1, e], [b, y1, c], [a, y1, c]);
      return B;
    },
    box(x, y, z, w, h, d) { return B.room(w, d, y, y + h, { top: true, eave: 1, x, z }); },
    // a gable roof over w x d, its ridge along z, with overhanging eaves, a thickness, and the two gable walls in wallDye
    gable(w, d, y, h, { over = 0.7, end = 0.6, thick = 0.35, wall = null, x = 0, z = 0, sag = 0 } = {}) {
      const a = w / 2, r = Math.hypot(a, h), k = h / a, o = a + over, yo = y - over * k, z0 = z - d / 2 - end, z1 = z + d / 2 + end, R = r + over * r / a, T = y + h + thick, e = yo + thick, zm = z, s = T - sag;
      const keep = [ink, kind, slot, glow];
      for (const q of [1, -1]) {
        const E0 = [x + q * o, e, q > 0 ? z1 : z0], E1 = [x + q * o, e, q > 0 ? z0 : z1], R1 = [x, T, q > 0 ? z0 : z1], R0 = [x, T, q > 0 ? z1 : z0], D = d + end * 2;
        if (sag) { const Em = [x + q * o, e, zm], Rm = [x, s, zm]; B.quad(E0, Em, Rm, R0, [0, 0, D / 2, 0, D / 2, R, 0, R], [0.8, 0.8, 1, 1]).quad(Em, E1, R1, Rm, [D / 2, 0, D, 0, D, R, D / 2, R], [0.8, 0.8, 1, 1]); }
        else B.quad(E0, E1, R1, R0, [0, 0, D, 0, D, R, 0, R], [0.82, 0.82, 1.05, 1.05]);
        // the edge you see from below, and the board along the gable
        ink = ink.map((c) => c * 0.72);
        B.quad([E1[0], yo, E1[2]], [E0[0], yo, E0[2]], [x + q * a, y, E0[2]], [x + q * a, y, E1[2]], null, [0.5, 0.5, 0.35, 0.35]);
        B.quad([x + q * o, yo, q > 0 ? z1 : z0], [x + q * o, yo, q > 0 ? z0 : z1], E1, E0, null, [0.8, 0.8, 0.8, 0.8]);
        for (const zz of [z0, z1]) { const f = (zz === z1) === (q > 0), A = [x + q * o, yo, zz], G = [x + q * o, e, zz], H = [x, T, zz], J = [x, y + h - 0.1, zz]; if (f) B.quad(A, G, H, J); else B.quad(J, H, G, A); }
        ink = keep[0];
      }
      if (wall) { [ink, kind, slot] = [rgb(wall[0]), wall[1], wall[2] ?? 0]; const W = Math.max(1, Math.round(w / 2.9)), kk = kind === K.house || kind === K.keep, u = kk ? W : w, f = kk ? 1 / 3 : 1;
        B.tri([x - a, y, z + d / 2], [x + a, y, z + d / 2], [x, y + h, z + d / 2], [0, y * f, u, y * f, u / 2, (y + h) * f], [0.9, 0.9, 0.6]);
        B.tri([x + a, y, z - d / 2], [x - a, y, z - d / 2], [x, y + h, z - d / 2], [0, y * f, u, y * f, u / 2, (y + h) * f], [0.9, 0.9, 0.6]); [ink, kind, slot, glow] = keep; }
      return B;
    },
    // a roof sloping up from all four sides to a ridge along the longer way (a point when square)
    hip(w, d, y, h, { over = 0.7, x = 0, z = 0, flat = 0 } = {}) {
      const a = w / 2 + over, b = d / 2 + over, l = d > w ? (d - w) / 2 : 0, s = w > d ? (w - d) / 2 : 0, y0 = y - over * 0.5, t = y + h, f = flat * Math.min(w, d) / 2;
      const c = [[x - a, y0, z + b], [x + a, y0, z + b], [x + a, y0, z - b], [x - a, y0, z - b]], u = [[x - s - f, t, z + l + f], [x + s + f, t, z + l + f], [x + s + f, t, z - l - f], [x - s - f, t, z - l - f]];
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, L = Math.hypot(c[j][0] - c[i][0], c[j][2] - c[i][2]), U = Math.hypot(u[j][0] - u[i][0], u[j][2] - u[i][2]), H = Math.hypot(h, i % 2 ? a - s : b - l); B.quad(c[i], c[j], u[j], u[i], [0, 0, L, 0, (L + U) / 2, H, (L - U) / 2, H], [0.82, 0.82, 1.05, 1.05]); }
      if (flat) B.quad(...u);
      return B.quad(c[3], c[2], c[1], c[0], null, [0.35, 0.35, 0.35, 0.35]);
    },
    // turned on a lathe: profile = [[radius, height], ...] from the bottom up; round corners unless `hard`
    lathe(profile, seg = 12, { hard = false, bays = 0, wob = null, from = 0, to = 1 } = {}) {
      const win = kind === K.house || kind === K.keep, k = win ? 1 / 3 : 1;
      let run = 0;
      for (let i = 0; i + 1 < profile.length; i++) {
        const [r0, y0, s0 = 1] = profile[i], [r1, y1, s1 = 1] = profile[i + 1], l = Math.hypot(r1 - r0, y1 - y0); if (l < 1e-6) continue;
        const ny = (r0 - r1) / l, nr = (y1 - y0) / l, R = Math.max(r0, r1), w = win ? (bays || Math.max(3, Math.round(R * TAU / 2.9))) : R * TAU, base = [];
        // one upright pair of corners at angle g, its normal at angle q
        const pair = (f, q) => { const g = f * TAU, x = Math.sin(g), z = Math.cos(g), nx = Math.sin(q) * nr, nz = Math.cos(q) * nr, o0 = wob ? wob(g, y0) : 1, o1 = wob ? wob(g, y1) : 1;
          base.push([put(x * r0 * o0, y0, z * r0 * o0, nx, ny, nz, f * w, win ? y0 * k : run, s0), put(x * r1 * o1, y1, z * r1 * o1, nx, ny, nz, f * w, win ? y1 * k : run + l, s1)]); };
        for (let j = 0; j < seg; j++) {
          const f = from + (to - from) * j / seg, f2 = from + (to - from) * (j + 1) / seg;
          if (hard) { pair(f, (f + f2) * TAU / 2); pair(f2, (f + f2) * TAU / 2); } else { if (!j) pair(f, f * TAU); pair(f2, f2 * TAU); }
        }
        for (let j = 0; j + 1 < base.length; j += hard ? 2 : 1) { const [a, d] = base[j], [b, c] = base[j + 1]; if (r0 > 1e-4) tri(a, b, c); if (r1 > 1e-4) tri(a, c, d); }
        run += l;
      }
      return B;
    },
    cyl(r0, r1, y0, y1, seg = 12, o) { return B.lathe([[r0, y0], [r1, y1]], seg, o); },
    disc(r, y, seg = 12, o) { return B.lathe([[r, y], [0, y]], seg, o); },
    // a pointed tower roof with a flared foot and, on top, a gold ball
    spire(r, y, h, seg = 12, { flare = 1.18, ball = 0.05, gold = 0xffc861 } = {}) {
      B.lathe([[r * 0.98, y - 0.1, 0.35], [r * flare, y - h * 0.03, 0.4]], seg); B.lathe([[r * flare, y - h * 0.03, 0.75], [r * 0.82, y + h * 0.16], [r * 0.4, y + h * 0.58], [0.02 * r, y + h, 1.1]], seg);
      if (ball) { const keep = [ink, kind, slot, glow]; B.dye(gold, K.metal); const b = r * 0.13 + 0.1; B.lathe([[b * 0.25, y + h * 0.97], [b * 0.25, y + h * (1 + ball * 1.5)], [0, y + h * (1 + ball * 4)]], 5); B.ball(0, y + h * (1 + ball), 0, b, 6); [ink, kind, slot, glow] = keep; }
      return B;
    },
    ball(x, y, z, r, seg = 8, ry = r) { const p = [], q = Math.max(3, seg >> 1); for (let i = 0; i <= q; i++) { const a = -Math.PI / 2 + Math.PI * i / q; p.push([Math.cos(a) * r, Math.sin(a) * ry]); } B.push(x, y, z); B.lathe(p, seg); return B.pop(); },
    // a hoop: R across, r thick
    ring(R, r, seg = 32, sides = 5, { from = 0, to = 1 } = {}) {
      const rows = [];
      for (let i = 0; i <= seg; i++) { const f = from + (to - from) * i / seg, a = f * TAU, row = []; for (let j = 0; j <= sides; j++) { const b = j / sides * TAU, c = Math.cos(b), s = Math.sin(b); row.push(put(Math.sin(a) * (R + r * c), r * s, Math.cos(a) * (R + r * c), Math.sin(a) * c, s, Math.cos(a) * c, f * R * TAU, j / sides * r * TAU)); } rows.push(row); }
      for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) { const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1]; tri(a, b, c); tri(a, c, d); }
      return B;
    },
    // a round beam from a to b
    beam(a, b, r0, r1 = r0, seg = 5) {
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(); if (L < 1e-5) return B;
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); stack.push(m); m = m.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(1, 1, 1)));
      B.lathe([[r0, 0], [r1, L]], seg); return B.pop();
    },
    // battlements along a wall top: teeth with gaps
    teeth(x0, z0, x1, z1, y, { w = 1.6, h = 1.5, t = 0.8, gap = 1.3 } = {}) {
      const L = Math.hypot(x1 - x0, z1 - z0), k = Math.max(1, Math.round((L + gap) / (w + gap))), a = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i < k; i++) { const f = (i + 0.5) / k; B.push(x0 + (x1 - x0) * f, y, z0 + (z1 - z0) * f, a); B.box(0, 0, 0, t, h, w); B.pop(); }
      return B;
    },
    crown(r, y, k, { w = 1.5, h = 1.6, t = 0.7 } = {}) { for (let i = 0; i < k; i++) { const a = i / k * TAU; B.push(Math.sin(a) * r, y, Math.cos(a) * r, a); B.box(0, 0, 0, w, h, t); B.pop(); } return B; },
    // a crystal: six sides, pointed at both ends, hard edges
    crystal(x, y, z, h, r, { tilt = 0, yaw = 0, low = 0.18, sides = 6, roll = 0 } = {}) {
      B.push(x, y, z, yaw, 1, 1, 1, tilt, roll); B.lathe([[0, 0], [r, h * low], [r * 0.82, h * 0.68], [0, h]], sides, { hard: true }); return B.pop();
    },
    // rough rock: a lump with corners, wider at the foot when `foot`
    lump(x, y, z, rx, ry, rz, seed, seg = 7, rings = 4) {
      const p = []; for (let i = 0; i <= rings; i++) { const a = -Math.PI / 2 + Math.PI * i / rings; p.push([Math.cos(a), Math.sin(a)]); }
      B.push(x, y, z, hash(seed) * 6, rx, ry, rz); B.lathe(p, seg, { hard: true, wob: (g, yy) => 0.74 + 0.5 * hash(Math.round((g % TAU) * 100) / 100, yy, seed) }); return B.pop();
    },
    // one of Chris's own models out of his 3D Aethermoor (tools/places/), `s` times its size; leaves: its trees' too
    model(M, s = 1, leaves = false) {
      // its kinds: stone, wood, metal, leaf, glow, water, snow, earth, cloth, brick, silk, dew
      const KIND = [K.stone, K.wood, K.metal, K.leaf, K.lamp, K.water, K.plain, K.earth, K.plain, K.stone, K.plain, K.plain], a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], keep = [ink, kind, slot, glow];
      const at = (i, o) => { for (let k = 0; k < 3; k++) o[k] = (M.lo[k] + M.v[i * 3 + k] / 65535 * (M.hi[k] - M.lo[k])) * s; }; slot = 0;
      for (let t = 0; t < M.nt; t++) {
        const p = M.c[t] * 4, j = M.p[p + 3]; if (j === 3 && !leaves) continue;
        at(M.i[t * 3], a); at(M.i[t * 3 + 1], b); at(M.i[t * 3 + 2], c); ink = [M.p[p], M.p[p + 1], M.p[p + 2]]; kind = KIND[j]; glow = 0;
        if (j === 4 && ink[2] > ink[0] * 0.9) { kind = K.crystal; glow = 90; }
        const nx = Math.abs((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])), ny = Math.abs((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])), nz = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
        const f = ny > nx && ny > nz ? (q) => [q[0], q[2]] : nx > nz ? (q) => [q[2], q[1]] : (q) => [q[0], q[1]]; B.tri(a, b, c, [...f(a), ...f(b), ...f(c)]);
      }
      [ink, kind, slot, glow] = keep; return B;
    },
    // the finished shape
    make() {
      const g = new THREE.BufferGeometry(), at = (name, a, k, norm) => g.setAttribute(name, new THREE.BufferAttribute(a.slice(0, n * k), k, norm));
      at('position', P, 3); at('normal', N, 4, true); at('ink', C, 4, true); at('stuff', M, 4); at('surf', S, 2);
      g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
    },
  };
  return B;
}
