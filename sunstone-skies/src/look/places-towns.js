// places-towns.js: lays towns out on the land: a square, crooked streets that keep off the steep ground, houses shoulder
// to shoulder along them and looser towards the edge, yards, gardens, lamps, walls, a harbour where there's water near.
//   layTown(T) -> { houses: { type: [...] }, streets, yards, lamps, trees, civic: { b, ... }, ground: a patch of the land }
// All dice are seeded: the same town every time.
import * as THREE from 'three';
import { heightAt, kindAt } from './land.js';
import { mason, dice, K, packed } from './places-mason.js';
import { HOUSES } from './places-houses.js';
import { STYLES, hall, harbour, townWalls, tower } from './places-marks.js';

const TAU = Math.PI * 2;
const wet = (x, z) => heightAt(x, z) < 1.6 || kindAt(x, z) < 3, slope = (x, z, r = 9) => Math.hypot(heightAt(x + r, z) - heightAt(x - r, z), heightAt(x, z + r) - heightAt(x, z - r)) / (2 * r);
const PLOTS = { // which houses stand where: near the square, about the middle, at the edge
  town: [['townhouse', 'townhouse', 'manor', 'ell', 'townhouse', 'round'], ['townhouse', 'ell', 'cottage', 'cottage', 'townhouse', 'manor'], ['cottage', 'cottage', 'barn', 'ell']],
  village: [['cottage', 'ell', 'townhouse', 'manor'], ['cottage', 'cottage', 'ell', 'barn'], ['cottage', 'barn', 'cottage']],
  sand: [['desert'], ['desert'], ['desert', 'desert', 'tent']], bog: [['stilt'], ['stilt'], ['stilt']], camp: [['tent'], ['tent'], ['tent']],
};

export function layTown(T) {
  // if the spot is mostly water or cliff, move to the best ground close by
  if (T.style !== 'bog' || T.plots) {
    const good = (x, z) => { let n = 0; for (let i = 0; i < 40; i++) { const a = i * 2.39996, q = T.r * 0.8 * Math.sqrt((i + 0.5) / 40), u = x + Math.sin(a) * q, w = z + Math.cos(a) * q; if (!wet(u, w) && slope(u, w) < (T.steep ?? 0.62) * 0.8) n++; } return n / 40; };
    let best = Math.min(good(T.x, T.z), 0.62), at = null; if (best < 0.62) for (let i = 1; i < 500; i++) { const a = i * 2.39996, q = 46 * Math.sqrt(i), x = T.x + Math.sin(a) * q, z = T.z + Math.cos(a) * q, g = Math.min(good(x, z), 0.75) - q / 4200; if (g > best) { best = g; at = [x, z]; } }
    if (at) T = { ...T, x: Math.round(at[0]), z: Math.round(at[1]) };
  }
  const S = STYLES[T.style], r = dice(Math.abs(Math.round(T.x * 7 + T.z * 13)) + 5), bog = T.style === 'bog' && !T.plots, plots = PLOTS[T.plots ?? (T.style === 'sand' ? 'sand' : bog ? 'bog' : 'town')], R = T.r, houses = {}, lamps = [], trees = [], yards = [], streets = [], cell = new Map();
  const dry = (x, z) => bog ? kindAt(x, z) > 0 && heightAt(x, z) < 9 : !wet(x, z), okay = (x, z) => dry(x, z) && slope(x, z) < (T.steep ?? 0.62) && !T.avoid?.some((a) => Math.hypot(x - a[0], z - a[1]) < a[2]) && !(T.keep && Math.hypot(x - T.keep[0], z - T.keep[1]) < T.keep[2]);
  const key = (x, z) => Math.floor(x / 12) * 4096 + Math.floor(z / 12), near = (x, z, rad, road) => { for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const p of cell.get(key(x + i * 12, z + j * 12)) ?? []) if ((road === undefined || p[3] === road) && Math.hypot(p[0] - x, p[1] - z) < rad + p[2]) return true; return false; };
  const take = (x, z, rad, road = 0) => { const k = key(x, z); if (!cell.has(k)) cell.set(k, []); cell.get(k).push([x, z, rad, road]); };
  const cx = T.x, cz = T.z, square = T.square ?? (T.plots === 'camp' ? 10 : 24);
  // the streets: some leading out, some going round
  const out = T.roads ?? 5, a0 = r() * TAU;
  if (!T.none) for (let i = 0; i < out; i++) {
    let a = a0 + (i + (r() - 0.5) * 0.35) / out * TAU, x = cx + Math.sin(a) * square * 0.6, z = cz + Math.cos(a) * square * 0.6; const line = [[x, z]], home = a;
    for (let s = 0; s < (R * 1.12) / 9; s++) { let best = null, cost = 1e9; for (let k = -2; k <= 2; k++) { const b = a + k * 0.16, u = x + Math.sin(b) * 9, w = z + Math.cos(b) * 9, c = (dry(u, w) ? 0 : 9) + slope(u, w) * 1.4 + Math.abs(heightAt(u, w) - heightAt(x, z)) * 0.16 + Math.abs(b - home) * 0.35 + r() * 0.12; if (c < cost) { cost = c; best = b; } } if (cost > 5) break; a = best; x += Math.sin(a) * 9; z += Math.cos(a) * 9; if (T.keep && Math.hypot(x - T.keep[0], z - T.keep[1]) < T.keep[2] - 4) break; line.push([x, z]); }
    if (line.length > 2) streets.push({ line, w: 3.4 });
  }
  if (!T.none) for (let q = square + 24, n = 0; q < R; q += 30 + r() * 13, n++) {
    const p1 = r() * 6, p2 = r() * 6; let line = [];
    for (let i = 0; i <= 64; i++) { const a = i / 64 * TAU, k = q * (1 + 0.10 * Math.sin(a * 2 + p1) + 0.07 * Math.sin(a * 5 + p2)), x = cx + Math.sin(a) * k, z = cz + Math.cos(a) * k, gap = q > R * 0.55 && Math.sin(a * 1.5 + p2 * 2) > 0.55; if (okay(x, z) && !gap) line.push([x, z]); else { if (line.length > 4) streets.push({ line, w: 2.7 }); line = []; } }
    if (line.length > 4) streets.push({ line, w: 2.7 });
  }
  const long = (line) => { const o = []; for (let i = 0; i + 1 < line.length; i++) { const [x0, z0] = line[i], [x1, z1] = line[i + 1], L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 3)); for (let k = 0; k < n; k++) o.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n, Math.atan2(x1 - x0, z1 - z0)]); } return o; };
  take(cx, cz, square * 0.55, 0);
  const paths = streets.map((s) => long(s.line)); paths.forEach((p, i) => p.forEach(([x, z]) => take(x, z, streets[i].w, 1)));
  const shades = [...S.walls], roofs = [...S.roofs];
  const house = (type, x, z, yaw, s = 1) => {
    const H = HOUSES[type], w = shades[Math.floor(r() * shades.length)], q = roofs[Math.floor(r() * roofs.length)], tall = 0.9 + r() * 0.24, size = s * (0.92 + r() * 0.2);
    let kind = S.kind; if (T.style === 'red' && r() < 0.12) kind = K.thatch; if (type === 'desert' || type === 'tent' || type === 'boat') kind = K.plain;
    const [hw, hd] = H.turn ? [H.size[2] / 2, H.size[0] / 2] : [H.size[0] / 2, H.size[2] / 2], sn = Math.sin(yaw), cs = Math.cos(yaw); let y = 0, lo = 1e9, hi = -1e9;
    for (const [a, b] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const h = heightAt(x + (a * hw * cs + b * hd * sn), z + (-a * hw * sn + b * hd * cs)); lo = Math.min(lo, h); hi = Math.max(hi, h); if (!a) y = h; } y = bog ? Math.max(0.6, y) : lo + (hi - lo) * 0.62;
    (houses[type] ??= []).push({ x, y, z, yaw, s: [size, size * tall, size], seed: r(), wall: packed(w), roof: packed(kind === K.thatch && T.style === 'red' ? 0x9c8150 : q), kind, snow: S.snow });
    return y;
  };
  let left = T.n ?? 200; const lived = new Array(streets.length).fill(0);
  // along the streets, from the square outwards
  const walks = paths.flatMap((p) => [1, -1].map((side) => ({ p, side }))), at = walks.map(() => 1 + r() * 4), turns = []; walks.forEach((w, i) => { const [x, z] = w.p[0]; turns.push([Math.hypot(x - cx, z - cz) + r() * 40, i]); }); turns.sort((a, b) => a[0] - b[0]);
  if (!T.none) for (const [, wi] of turns) { const { p, side } = walks[wi], w = streets[wi >> 1].w; let s = at[wi];
    while (s < p.length - 1 && left > 0) {
      const [x0, z0] = p[Math.floor(s)], q = Math.hypot(x0 - cx, z0 - cz) / R, tier = plots[q < 0.36 ? 0 : q < 0.72 ? 1 : 2], type = tier[Math.floor(r() * tier.length)], H = HOUSES[type], f = H.turn ? H.size[2] : H.size[0], d = H.turn ? H.size[0] : H.size[2];
      const mid = p[Math.min(p.length - 1, Math.floor(s + f / 6))], yaw = mid[2] - side * Math.PI / 2, off = w + d / 2 + 0.6 + (q > 0.5 ? r() * 5 : r() * 0.8), x = mid[0] - Math.sin(yaw) * off, z = mid[1] - Math.cos(yaw) * off;
      const rad = Math.min(f, d) * 0.5; if (r() < 1.12 - q * 0.75 - (T.loose ?? 0) && okay(x, z) && !near(x, z, rad * 0.88)) { house(type, x, z, yaw + (r() - 0.5) * 0.12 + (r() < 0.04 ? 1.57 : 0)); take(x, z, rad); if (Math.abs(f - d) > 4) { const e = (Math.max(f, d) - Math.min(f, d)) / 2, t = f > d ? yaw + Math.PI / 2 : yaw; take(x + Math.sin(t) * e, z + Math.cos(t) * e, rad * 0.8); take(x - Math.sin(t) * e, z - Math.cos(t) * e, rad * 0.8); } yards.push([x, z, Math.max(f, d) * 0.62, yaw, f, d]); left--; lived[wi >> 1]++;
        const back = off + d * 0.5 + 7, tx = mid[0] - Math.sin(yaw) * back + (r() - 0.5) * 8, tz = mid[1] - Math.cos(yaw) * back + (r() - 0.5) * 8; if (r() < 0.5 && okay(tx, tz) && !near(tx, tz, 3.4)) { trees.push([tx, tz, 0.5 + r() * 0.4]); take(tx, tz, 3); } }
      s += (f + 0.7 + r() * (q > 0.45 ? 9 : 1.6)) / 3;
    } }
  // a lane nobody lives on isn't a lane
  for (let i = streets.length - 1; i >= 0; i--) if (lived[i] < 3 && streets[i].w < 3 && !T.none) { streets.splice(i, 1); paths.splice(i, 1); }
  paths.forEach((p, i) => { for (let s = 3 + r() * 5; s < p.length; s += 10 + r() * 4) { const [x, z, d] = p[Math.floor(s)], e = streets[i].w * (r() < 0.5 ? 1 : -1); lamps.push([x + Math.cos(d) * e, heightAt(x, z) + (bog ? 6.5 : 4.2), z - Math.sin(d) * e, 1]); } });
  // the town's great pieces, in one shape, measured from the middle of the square
  const b = mason(), y0 = Math.max(bog ? 1 : 0, heightAt(cx, cz)), glows = [], extra = { boats: [] }; let top = 30;
  if (T.hall) { const k = T.hall, [hx, hz] = T.hallAt ?? [cx, cz]; b.push(hx - cx, heightAt(hx, hz) - y0, hz - cz, T.hallYaw ?? a0).push(0, 0, 0); hall(b, S, k, { sand: T.style === 'sand' }); b.pop().pop(); top = 66 * k; const hy = T.hallYaw ?? a0, out = T.style === 'sand' ? 0 : 16 * k; glows.push([hx - cx + Math.sin(hy) * out, heightAt(hx, hz) - y0 + (T.style === 'sand' ? 22 : 25) * k, hz - cz + Math.cos(hy) * out, 0xffa850, 24, 0.5]); yards.push([hx, hz, 24 * k, 0, 30, 30]); }
  if (T.well !== false && T.plots !== 'camp') { b.push(square * 0.55, heightAt(cx + square * 0.55, cz) - y0, 0); b.dye(S.foot).lathe([[2.6, -4], [2.4, 1.1], [1.8, 1.1], [1.7, -0.5]], 10); b.pop(); }
  if (T.walls) {
    const n = T.walls, pts = []; for (let i = 0; i < n; i++) { const a = i / n * TAU + a0; let q = R + 16; while (q > R * 0.5 && (wet(cx + Math.sin(a) * q, cz + Math.cos(a) * q) || slope(cx + Math.sin(a) * q, cz + Math.cos(a) * q) > 0.95)) q -= 8; const x = Math.sin(a) * q, z = Math.cos(a) * q; pts.push([x, heightAt(cx + x, cz + z) - y0, z]); }
    townWalls(b, S, pts, [0, Math.floor(n / 3), Math.floor(2 * n / 3)], T.wallH ?? 11);
  }
  if (T.towers) for (const [x, z, h, rad = 5] of T.towers) { tower(b, S, x - cx, z - cz, rad, h, rad * 2.7, { y: heightAt(x, z) - y0, foot: -20, flag: 0xb8322a }); top = Math.max(top, h + 20); glows.push([x - cx, heightAt(x, z) - y0 + h, z - cz, 0xffa850, 12, 0.6]); }
  if (T.harbour) { // the nearest water: look round for the shore, then build out over it
    const lake = T.harbour.level ?? 0; let best = null;
    for (let i = 0; i < 72; i++) { const a = i / 72 * TAU, u = Math.sin(a), w = Math.cos(a); for (let q = 30; q < (T.harbour.reach ?? 700); q += 8) { const x = cx + u * q, z = cz + w * q; if (heightAt(x, z) < lake - 0.5 || (lake && kindAt(x, z) < 3)) { let open = 0; for (let e = 20; e <= 160; e += 20) open += heightAt(x + u * e, z + w * e) < lake - 0.5 || (lake > 0 && kindAt(x + u * e, z + w * e) < 3) ? 1 : 0; const c = q - open * 40; if (open > 4 && (!best || c < best.c)) best = { c, x, z, a }; break; } } }
    if (best) { const L = T.harbour, h = harbour(S, L.long ?? 130, L.jetties ?? 3, L), y = lake ? heightAt(best.x + Math.sin(best.a) * 30, best.z + Math.cos(best.a) * 30) : 0; extra.quay = { shape: h, x: best.x - Math.sin(best.a) * 3, y, z: best.z - Math.cos(best.a) * 3, yaw: best.a };
      const sn = Math.sin(best.a), cs = Math.cos(best.a); for (const [bx, bz, yaw, s] of h.boats) { const x = extra.quay.x + bx * cs + bz * sn, z = extra.quay.z - bx * sn + bz * cs; (houses.boat ??= []).push({ x, y: y + 0.2, z, yaw: best.a + yaw, s: [s, s, s], seed: r(), wall: packed([0x8a5a3a, 0x3f6a78, 0xa84232, 0xd8c8a0, 0x4a6a4a][Math.floor(r() * 5)]), roof: packed([0xe8dcc0, 0xc8553a, 0xd9b060][Math.floor(r() * 3)]), kind: K.plain, snow: 0 }); lamps.push([x, y + 5, z, 0.6]); }
      // sheds along the quay, and a road up to the town
      for (let i = -2; i <= 2; i++) { const x = extra.quay.x + i * 24 * cs - 26 * sn, z = extra.quay.z - i * 24 * sn - 26 * cs; if (!wet(x, z) && slope(x, z) < 0.8 && !near(x, z, 7)) { house(i % 2 ? 'barn' : 'townhouse', x, z, best.a); yards.push([x, z, 12, best.a, 10, 16]); take(x, z, 8); } } }
  }
  for (const m of T.mills ?? []) { if (wet(m[0], m[1])) continue; house('mill', m[0], m[1], m[2] ?? 0.6, m[3] ?? 1.5); yards.push([m[0], m[1], 13, 0, 9, 9]); }
  for (const f of T.farms ?? []) for (const [type, dx, dz, yaw] of [['barn', 0, 0, 0.3], ['cottage', 22, 8, 1.8], ['ell', 4, 28, 3.3]]) { const x = f[0] + dx, z = f[1] + dz; if (!wet(x, z)) { house(type, x, z, yaw); yards.push([x, z, 13, yaw, 11, 11]); } }
  return { T, S, houses, streets, yards, lamps, trees, civic: b.tris ? { b, top, glows, y: y0 } : null, y: y0, square, extra };
}

// the ground of a town: a cloth over the land in its shape, painted from a small picture: r streets, g trodden yards,
// b the dark at the foot of walls; and in the picture's lower half r the lamplight, g gardens
export function paintGround(g, L, px, py, size) {
  const { T } = L, k = size / (2 * (T.r + 60)), X = (x) => (x - T.x + T.r + 60) * k, Z = (z) => (z - T.z + T.r + 60) * k;
  const inside = (y, f) => { g.save(); g.beginPath(); g.rect(px, y, size, size); g.clip(); g.translate(px, y); f(); g.restore(); }, soft = (x, z, r, c, a) => { const q = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r * k); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(0.55, `rgba(${c},${a * 0.6})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(X(x) - r * k, Z(z) - r * k, 2 * r * k, 2 * r * k); };
  const strokes = (w, color, a) => { g.lineCap = g.lineJoin = 'round'; for (const s of L.streets) { g.strokeStyle = `rgba(${color},${a})`; g.lineWidth = (s.w + w) * 2 * k; g.beginPath(); s.line.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Z(z))); g.stroke(); } };
  g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(px, py, size, size * 2); g.globalCompositeOperation = 'lighter';
  inside(py, () => {
    for (const [x, z, r] of L.yards) soft(x, z, r * 2.1, '0,255,0', 0.5); if (!T.none) { soft(T.x, T.z, L.square * 2.2, '0,255,0', 0.9); if (T.kind === 'town') soft(T.x, T.z, T.r * 0.75, '0,255,0', 0.6); };
    strokes(2.4, '0,255,0', 0.35); g.globalCompositeOperation = 'lighten'; strokes(0.5, '110,0,0', 1); strokes(-0.4, '230,0,0', 1); if (!T.none) { g.fillStyle = 'rgb(235,0,0)'; g.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, q = L.square * (0.92 + 0.13 * Math.sin(a * 3 + 1)); g.lineTo(X(T.x + Math.sin(a) * q), Z(T.z + Math.cos(a) * q)); } g.fill(); }
    g.globalCompositeOperation = 'lighter'; for (const [x, z, , yaw, f, d] of L.yards) for (const [e, a] of [[3.4, 0.25], [1.7, 0.4]]) { g.save(); g.translate(X(x), Z(z)); g.rotate(-yaw); g.fillStyle = `rgba(0,0,255,${a})`; g.fillRect(-(f / 2 + e) * k, -(d / 2 + e) * k, (f + 2 * e) * k, (d + 2 * e) * k); g.restore(); }
  });
  const r = dice(T.r + 3);
  inside(py + size, () => { for (const [x, , z, s] of L.lamps) soft(x, z, 17 * s, '255,0,0', 0.85); if (!T.none) soft(T.x, T.z, L.square * 1.7, '255,0,0', 0.8);
    for (const [x, z, , yaw, f, d] of L.yards) if (r() < 0.55 && L.S.snow < 0.5 && slope(x, z) < 0.3) { g.save(); g.translate(X(x - Math.sin(yaw) * (d / 2 + 8)), Z(z - Math.cos(yaw) * (d / 2 + 8))); g.rotate(-yaw); g.fillStyle = `rgba(0,${120 + r() * 135 | 0},0,1)`; const w = f * (0.7 + r() * 0.5), h = 9 + r() * 6; g.fillRect(-w / 2 * k, -h / 2 * k, w * k, h * k); g.restore(); } });
  g.globalCompositeOperation = 'source-over';
}
export function groundPatch(L, seg = 40) {
  const { T } = L, R = T.r + 60, n = seg + 1, P = new Float32Array(n * n * 3), N = new Float32Array(n * n * 3), S = new Float32Array(n * n * 2), I = [], v = new THREE.Vector3();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * n + i, x = T.x - R + 2 * R * i / seg, z = T.z - R + 2 * R * j / seg, h = Math.max(0.1, heightAt(x, z)); P.set([x - T.x, h + 0.35 - L.y, z - T.z], o * 3); v.set(heightAt(x - 9, z) - heightAt(x + 9, z), 18, heightAt(x, z - 9) - heightAt(x, z + 9)).normalize(); N.set([v.x, v.y, v.z], o * 3); S.set([i / seg, j / seg], o * 2); }
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(S, 2)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
