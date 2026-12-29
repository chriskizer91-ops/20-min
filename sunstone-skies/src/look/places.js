// places.js: what stands on the land: the castle of the Heartisle, towns, great altars, towers, a lighthouse, floating
// gardens, and the woods near the eye. Where and what they are comes from Chris's 3D Aethermoor (tools/places/); how
// they're built is ours. Everything stands on the ground as land.js has it (heightAt), with feet that reach into the slope.
//   makePlaces(renderer) -> { group, update(camera, dt), sites, quality }
//   sites: [{ name, kind, x, z, r, top }]   kind: castle, town, village, camp, altar, tower, lighthouse, wonder, ruin
//          r: how far it spreads; top: how high it really reaches, in metres above the sea, trees on it and all, so ships
//          can be steered over it; base: only on what floats: its lowest point. Towns also say how many houses.
// Its files: places-mason.js builds shapes, places-houses.js the houses, places-marks.js the great things, places-towns.js
// lays out towns, places-woods.js the trees, places-paint.js colours it all, places-shade.js the shadows, places-lights.js
// the lamps, beams and smoke.
import * as THREE from 'three';
import { heightAt, kindAt } from './land.js';
import { placePaint, groundPaint } from './places-paint.js';
import { makeShade } from './places-shade.js';
import { HOUSES, plainHouse } from './places-houses.js';
import { layTown, paintGround, groundPatch } from './places-towns.js';
import { STYLES, openModels, hearthstone, altar, lighthouse, model, watch, moonwell } from './places-marks.js';
import { makePlaceLights } from './places-lights.js';
import { makeWoods, TREE } from './places-woods.js';

const TOWNS = [
  { name: 'Hearthstone', kind: 'town', x: 190, z: -1150, r: 300, style: 'heart', n: 330, roads: 7, hall: 1, keep: [180, -1480, 158], harbour: { long: 170, jetties: 4, reach: 1100 }, mills: [[640, -1290, 0.6], [-420, -1180, 1.1]], farms: [[760, -1500], [-560, -1560], [560, -860], [-380, -760]] },
  { name: 'Dawnroost', kind: 'town', x: -4895, z: -2190, r: 250, style: 'red', n: 330, roads: 6, hall: 1.05, walls: 15, mills: [[-5210, -2380, 0.4], [-4560, -2420, 1.2], [-5280, -1930, 0.8]], farms: [[-5350, -2150], [-4720, -1790], [-4480, -2150]] },
  { name: 'Wickhollow', kind: 'town', x: -4780, z: 1510, r: 230, style: 'red', n: 250, roads: 5, hall: 0.85, harbour: { level: 14, long: 90, jetties: 3, reach: 640 }, mills: [[-5080, 1380, 0.8]], farms: [[-5090, 1650], [-4640, 1830]] },
  { name: 'The Shipyard', kind: 'town', x: -1035, z: -4685, r: 220, style: 'north', n: 210, roads: 5, hall: 0.8, harbour: { long: 150, jetties: 4, slips: true, reach: 900 }, towers: [[-1190, -4560, 34, 6], [-900, -4800, 30, 5.4]], mills: [[-1330, -4800, 0.9]] },
  { name: 'Misthollow', kind: 'town', x: 5980, z: -4005, r: 230, style: 'frost', n: 240, roads: 5, hall: 1.1, walls: 13, steep: 0.8 },
  { name: 'Bogmire', kind: 'town', x: -2760, z: 4880, r: 190, style: 'bog', n: 130, roads: 5, towers: [[-2745, 4865, 26, 4]] },
  { name: 'The Northern Pines', kind: 'village', x: -6570, z: -4040, r: 150, style: 'thatch', plots: 'village', n: 90, roads: 4, hall: 0.55, farms: [[-6760, -4200]] },
  { name: 'The Frost Village', kind: 'village', x: 7430, z: -4990, r: 140, style: 'frost', plots: 'village', n: 70, roads: 4, steep: 0.95, towers: [[7470, -5030, 36, 5.4]] },
  { name: 'The Plank Village', kind: 'village', x: 2970, z: 5260, r: 150, style: 'bog', plots: 'village', n: 90, roads: 4, hall: 0.55, harbour: { long: 80, jetties: 2, reach: 700 }, mills: [[3130, 5130, 0.8, 1.3]] },
  { name: 'The Oasis', kind: 'village', x: 6280, z: 2860, r: 170, style: 'sand', n: 130, roads: 5, hall: 0.8, steep: 0.9 },
  { name: 'The Caravan Town', kind: 'village', x: 5905, z: 2560, r: 120, style: 'sand', n: 60, roads: 4, loose: 0.2 },
  { name: 'The Harvest Downs', kind: 'village', x: -1890, z: -6420, r: 170, style: 'thatch', plots: 'village', n: 100, roads: 4, hall: 0.6, mills: [[-2120, -6500, 0.5], [-1700, -6560, 1], [-2060, -6300, 0.2]], farms: [[-2210, -6410], [-2010, -6700], [-1470, -6580], [-1660, -6230]] },
  { name: 'The Logging Town', kind: 'village', x: -5816, z: -3846, r: 130, style: 'north', plots: 'village', n: 70, roads: 4 },
  { name: 'Stormwall Harbour', kind: 'village', x: 9900, z: 700, r: 150, style: 'shore', plots: 'village', n: 90, roads: 4, hall: 0.6, steep: 0.9, harbour: { long: 100, jetties: 3, reach: 600 } },
  { name: 'The Crossroads', kind: 'village', x: -1760, z: -3560, r: 110, style: 'north', plots: 'village', n: 50, roads: 4, steep: 1.1, towers: [[-1745, -3575, 28, 4.6]] },
  { name: 'The Warm Roads Camp', kind: 'camp', x: -7420, z: -30, r: 60, style: 'red', plots: 'camp', n: 22, roads: 3 },
  { name: 'The Northern Camp', kind: 'camp', x: -5770, z: -4620, r: 55, style: 'frost', plots: 'camp', n: 18, roads: 3 },
  { name: 'The Frozen Camp', kind: 'camp', x: 2280, z: -2155, r: 55, style: 'frost', plots: 'camp', n: 18, roads: 3, steep: 1.2 },
];
const A = (name, kind, x, z, r, make, o = {}) => ({ name, kind, x, z, r, make, ...o });
const float = (key, s, up, glow) => () => { const m = model(key, s, { y: up }); m.glows = [[0, m.top * 0.82, 0, glow, 30, 0.4]]; return m; };
const MARKS = [
  A('Hearthstone Keep', 'castle', 180, -1480, 145, hearthstone, { lamps: 1 }),
  A("The Stargazers' Altar", 'altar', -9199, 5940, 66, () => altar('home')), A('The Altar of Mirrormere', 'altar', -4530, 4718, 66, () => altar('mirrormere', { lift: 6 }), { held: true }), A('The Altar in the Fen', 'altar', -2520, 4245, 66, () => altar('bogmire', { lift: 5, model: false }), { held: true }),
  A('The Altar of the Oldest Oak', 'altar', -3885, -323, 66, () => altar('heartwood')), A('The Altar in Eldergrove', 'altar', -5258, -4644, 66, () => altar('northwood')), A('The Altar of the Harvest', 'altar', -1871, -6190, 66, () => altar('harvest', { model: false })),
  A('The Altar of the Stormwall', 'altar', 9921, 440, 66, () => altar('stormwall', { model: false, lift: 8 }), { held: true }), A('The Altar of Frostcrown', 'altar', 5690, -3990, 66, () => altar('frostcrown'), { snow: 0.7 }), A('The Altar of the Red Mesas', 'altar', 8150, -490, 66, () => altar('mesas')), A('The Altar of Glass', 'altar', 5720, 2900, 66, () => altar('glass')),
  A('The Wrecklight', 'lighthouse', 9998, 1929, 30, () => lighthouse(66), { sea: true, lamps: 0.6 }),
  A('The Wreck', 'ruin', 10120, 1800, 24, () => model('wreck', 2.2, { y: 6 }), { sea: true }),
  A('Moonstair', 'tower', -9361, 6189, 34, () => ({ ...model('moonstair', 2.3), glows: [[0, 100, 0, 0xffdf9a, 30, 1]] })), A('Windneedle', 'tower', -9547, 6036, 30, () => ({ ...model('windneedle', 2.2), glows: [[0, 158, 0, 0xb48cff, 40, 1]] })),
  A('The Sky Garden', 'wonder', -9361, 5700, 60, float('skygarden', 2.0, 110, 0xc9a0ff), { afloat: 1, lawn: 290, fall: [38, 290, 18], trees: [[-26, 14, 0.9, 0xe0a0b4], [-32, -6, 0.7, 0xe8b8c0], [24, 22, 0.85, 0xc894d0], [32, -4, 0.8, 0xe0a0b4], [-10, 32, 0.75, 0xe8b8c0], [14, -28, 0.9, 0x62782f], [-20, -24, 0.8, 0xc894d0], [30, 12, 0.6, 0x55702c]] }), A('The Drift', 'wonder', -9440, 5890, 34, float('drift', 2.0, 110, 0xb48cff), { afloat: 1, lawn: 186, trees: [[-7, 4, 0.95, 0x62782f], [6, -8, 0.7, 0xb08a30], [8, 7, 0.6, 0x55702c]], more: [[-60, 40, 34, 1.1], [70, 76, -60, 0.8], [20, 120, -130, 1.25]] }),
  A('Starfall Observatory', 'wonder', -9080, 5820, 48, () => model('observatory', 2.4)), A('Elderhollow', 'wonder', -9487, 5707, 40, () => model('elderhollow', 1.6), { crown: [80, [0x5c7a34, 0x6d8a3c, 0x4f6d2c]] }),
  A('The Oldest Oak', 'wonder', -3800, -235, 60, () => model('oak', 1.7), { crown: [118, [0x4f6d2c, 0x5f7a30, 0x48642a]] }), A('The Hollow Giant', 'ruin', -3957, -201, 30, () => model('hollowgiant', 1.6)), A('The Lost Town in the Heartwood', 'ruin', -3700, -480, 80, () => model('ruins', 1.7), { clearing: 0.8 }),
  A('The Tower of the South-West', 'tower', -5830, 3910, 24, () => watch(STYLES.red, 52)), A('The Frost Tower', 'tower', 3050, -6620, 24, () => watch(STYLES.frost, 60), { snow: 0.8 }), A('The Forest Tower', 'tower', -3895, -3155, 24, () => watch(STYLES.north, 50)),
  A('The Twin Towers', 'tower', 8680, 1410, 24, () => watch(STYLES.sand, 58, { twin: true })), A('The Tower of the Mesas', 'tower', 6105, 260, 24, () => watch(STYLES.sand, 40)), A('The Dead Moonwell', 'wonder', 6090, -4455, 50, moonwell, { snow: 0.6 }),
];
const NEAR = 1900, FAR = 8500; // metres: where a town's houses turn into plain ones, and where even those are gone

export async function makePlaces(renderer) {
  const group = new THREE.Group(), sites = [], halos = [], beams = [], smokes = [], extra = [], clears = [], marks = [], towns = []; group.name = 'places';
  await openModels();
  const many = placePaint({ many: true }), dark = [placePaint({ depth: true }), placePaint({ many: true, depth: true })], paints = new Map(), shapes = new Map(), plain = plainHouse();
  const paintFor = (snow, lamps) => { const k = snow + ',' + lamps; if (!paints.has(k)) paints.set(k, placePaint({ snow, lamps })); return paints.get(k); }, shape = (t) => { if (!shapes.has(t)) shapes.set(t, HOUSES[t].make()); return shapes.get(t); };
  const still = (geo, mat, x, y, z, yaw, name) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = yaw; m.updateMatrix(); m.updateMatrixWorld(true); m.matrixAutoUpdate = false; m.renderOrder = 1; m.name = name; group.add(m); return m; };
  const glowsOf = (list, x, y, z, yaw = 0, always = 0) => { const s = Math.sin(yaw), c = Math.cos(yaw); for (const [a, b, d, color, size, k] of list ?? []) halos.push([x + a * c + d * s, y + b, z - a * s + d * c, color, size, k, always]); };

  // ---------- the great things ----------
  // how high and how wide a thing really is, from its own shape
  const span = (mesh, x, z) => { const P = mesh.geometry.attributes.position, v = new THREE.Vector3(); let top = -1e9, base = 1e9, r = 0; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld); top = Math.max(top, v.y); base = Math.min(base, v.y); r = Math.max(r, Math.hypot(v.x - x, v.z - z)); } return { top, base, r }; };
  // how uneven the ground is round a spot: the lowest and highest of it
  const lie = (x, z, r) => { let lo = 1e9, hi = -1e9; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, h = Math.max(0, heightAt(x + Math.sin(a) * r, z + Math.cos(a) * r)); lo = Math.min(lo, h); hi = Math.max(hi, h); } return [lo, hi]; };
  const crowded = (x, z, me) => TOWNS.some((T) => T.kind !== 'camp' && Math.hypot(x - T.x, z - T.z) < T.r + 50 + me.r) || MARKS.some((m) => m !== me && !m.afloat && Math.hypot(x - (m.at?.[0] ?? m.x), z - (m.at?.[1] ?? m.z)) < me.r + m.r + 15);
  for (const mark of MARKS) {
    // on a steep slope, move to the most level ground close by; then stand high enough that the hill doesn't bury it
    let { x, z } = mark, best = 1e9; const [r, held] = [mark.r * 0.7, mark.sea || mark.held || mark.afloat || mark.kind === 'castle'];
    if (!held) for (let i = 0; i < 90; i++) { const a = i * 2.39996, q = 27 * Math.sqrt(i), u = mark.x + Math.sin(a) * q, v = mark.z + Math.cos(a) * q, [lo, hi] = lie(u, v, r), c = hi - lo + q * 0.06 + (kindAt(u, v) < 3 || lo < 1.5 ? 60 : 0) + (crowded(u, v, mark) ? 90 : 0); if (c < best) { best = c; x = u; z = v; } }
    mark.at = [x, z]; const M = { ...mark, x, z }, [low, high] = lie(x, z, r), y = M.sea ? 0 : held ? Math.max(0, heightAt(x, z)) : Math.max(heightAt(x, z), low + (high - low) * 0.75), made = M.make(), always = M.kind === 'altar' || M.afloat ? 1 : 0, mesh = still(made.b.make(), paintFor(M.snow ?? 0, M.lamps ?? 0), M.x, y, M.z, 0, M.name);
    marks.push({ mesh, r: Math.max(M.r, mesh.geometry.boundingSphere.radius), far: made.top > 60 ? 15000 : 9000, cast: true }); glowsOf(made.glows, M.x, y, M.z, 0, always); const all = [span(mesh, M.x, M.z)];
    for (const [dx, dy, dz, s] of M.more ?? []) { const o = still(mesh.geometry, mesh.material, M.x + dx, y + dy, M.z + dz, dx, M.name); o.scale.setScalar(s); o.updateMatrix(); o.updateMatrixWorld(true); marks.push({ mesh: o, r: 60, far: 9000, cast: true }); all.push(span(o, M.x, M.z)); }
    const planted = extra.length;
    if (!M.afloat) clears.push([M.x, M.z, M.r * (M.clearing ?? 1)]);
    // an old giant's crown: a cloud of trees where its boughs are
    if (M.crown) for (let i = 0; i < 30; i++) { const [H, c] = M.crown, a = i * 2.39996, q = Math.sqrt((i + 0.5) / 30), s = H * (0.34 + 0.12 * ((i * 7) % 5) / 5); extra.push([M.x + Math.sin(a) * q * H * 0.36, M.z + Math.cos(a) * q * H * 0.36, s / 16, i % 3 ? TREE.round : TREE.oak, c[i % c.length], y + H * (0.72 - 0.30 * q * q) - (i % 4) * H * 0.03]); }
    for (const [dx, dz, s, c] of M.trees ?? []) for (const [mx, my, mz, k] of [[0, 0, 0, 1], ...(M.more ?? [])]) extra.push([M.x + mx + dx * k, M.z + mz + dz * k, s * k, TREE.round, c, y + my + M.lawn * k - 0.5]);
    for (const t of extra.slice(planted)) all.push({ top: t[5] + 16 * t[2], base: 1e9, r: Math.hypot(t[0] - M.x, t[1] - M.z) + 5 * t[2] }); // its trees
    sites.push({ name: M.name, kind: M.kind, x: M.x, z: M.z, r: Math.ceil(Math.max(M.r, ...all.map((q) => q.r))), top: Math.ceil(Math.max(...all.map((q) => q.top))), ...(M.afloat ? { base: Math.floor(Math.min(...all.map((q) => q.base))) } : {}) });
    if (made.beam) beams.push({ at: [M.x, y + made.beam[1] - 20, M.z], long: 1500, way: [0, 1, 0], color: made.beam[3], power: 0.55, w0: 9, w1: 60, day: 0.14 });
    if (M.fall) beams.push({ at: [M.x + M.fall[0], y + M.fall[1], M.z + M.fall[2]], long: M.fall[1] - 12, way: [0, -1, 0], color: 0xcfe4ff, power: 0.10, w0: 3.4, w1: 11, day: 5 });
    if (made.sweep) for (const q of [1, -1]) beams.push({ at: [M.x, y + made.sweep[1], M.z], long: 1900, way: [q, 0.012, 0], spin: 0.42, color: made.sweep[3], power: 0.8, w0: 5, w1: 260, day: 0 });
  }

  // ---------- the towns ----------
  const CELL = 512, cols = 8, rows = Math.ceil(TOWNS.length / cols), canvas = document.createElement('canvas'); canvas.width = cols * CELL; canvas.height = rows * 2 * CELL; const g2 = canvas.getContext('2d');
  // the picture's two halves lie above each other: streets in the upper rows, lamplight in the lower
  const sheet = new THREE.CanvasTexture(canvas); sheet.flipY = false; sheet.colorSpace = THREE.NoColorSpace; sheet.anisotropy = 4;
  TOWNS.forEach((plan, ti) => {
    const L = layTown({ ...plan, avoid: MARKS.filter((m) => !m.afloat && m.kind !== 'castle').map((m) => [...m.at, m.r * 0.95]) }), T = L.T, snow = L.S.snow, near = [], all = [], cell = document.createElement('canvas'); cell.width = CELL; cell.height = CELL * 2; paintGround(cell.getContext('2d'), L, 0, 0, CELL);
    const cx = ti % cols, cy = Math.floor(ti / cols); g2.drawImage(cell, 0, 0, CELL, CELL, cx * CELL, cy * CELL, CELL, CELL); g2.drawImage(cell, 0, CELL, CELL, CELL, cx * CELL, (rows + cy) * CELL, CELL, CELL);
    const ball = new THREE.Sphere(new THREE.Vector3(T.x, L.y + 10, T.z), T.r + 60); for (const list of Object.values(L.houses)) for (const h of list) ball.radius = Math.max(ball.radius, Math.hypot(h.x - T.x, h.z - T.z) + 25);
    const crowd = (base, list, name) => {
      const n = list.length, g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'ink', 'stuff', 'surf']) g.setAttribute(k, base.attributes[k]); g.setIndex(base.index); const at = new Float32Array(n * 4), size = new Float32Array(n * 4), wall = new Uint8Array(n * 4), roof = new Uint8Array(n * 4);
      list.forEach((h, i) => { at.set([h.x, h.y, h.z, h.yaw], i * 4); size.set([...h.s, h.seed], i * 4); wall.set([...h.wall, h.snow * 255], i * 4); roof.set([...h.roof, h.kind], i * 4); });
      g.setAttribute('iAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('iSize', new THREE.InstancedBufferAttribute(size, 4)); g.setAttribute('iWall', new THREE.InstancedBufferAttribute(wall, 4, true)); g.setAttribute('iRoof', new THREE.InstancedBufferAttribute(roof, 4, true)); g.instanceCount = n; g.boundingSphere = ball;
      const m = new THREE.Mesh(g, many); m.matrixAutoUpdate = false; m.renderOrder = 1; m.name = name; m.visible = false; group.add(m); return m;
    };
    for (const [type, list] of Object.entries(L.houses)) { near.push(crowd(shape(type), list, T.name + ': ' + type)); if (type !== 'boat') { const H = HOUSES[type]; for (const h of list) all.push({ ...h, yaw: h.yaw + (H.turn ? Math.PI / 2 : 0), s: [h.s[0] * H.size[0], h.s[1] * H.size[1], h.s[2] * H.size[2]] }); } }
    const far = crowd(plain, all, T.name + ', far off');
    const clothMat = groundPaint(sheet, new THREE.Vector2(cols, rows)), u = clothMat.uniforms; u.uCell.value.set(cx, cy); u.uEarth.value.set(T.style === 'sand' ? 0xb98d58 : T.style === 'bog' ? 0x4c4330 : T.style === 'frost' ? 0x6a6a6c : 0x6f6040); u.uCobble.value.set(T.style === 'sand' ? 0xc8a472 : T.style === 'bog' ? 0x6b5a44 : T.kind === 'town' ? 0x756d60 : 0x75644a); u.uSnowy.value = snow;
    const cloth = still(groundPatch(L), clothMat, T.x, L.y, T.z, 0, T.name + ': ground'); cloth.renderOrder = 0.5;
    let top = L.y + 24; if (L.civic) { const hall = still(L.civic.b.make(), paintFor(snow, 1), T.x, L.y, T.z, 0, T.name + ': hall and walls'); top = Math.max(top, span(hall, T.x, T.z).top); marks.push({ mesh: hall, r: T.r + 60, far: 12000, cast: true }); glowsOf(L.civic.glows, T.x, L.y, T.z); }
    if (L.extra.quay) { const q = L.extra.quay; marks.push({ mesh: still(q.shape.b.make(), paintFor(snow, 1), q.x, q.y, q.z, q.yaw, T.name + ': harbour'), r: 160, far: 6000, cast: true }); }
    towns.push({ T, near, far, cloth, r: ball.radius }); for (const [x, y, z, s] of L.lamps) halos.push([x, y, z, 0xffa04a, 4.6 * s, 0.9, 0]); for (const t of L.trees) extra.push(T.style === 'sand' ? [t[0], t[1], t[2] * 1.1, TREE.palm, 0x74823a] : t);
    for (const [type, dx, dy] of [['townhouse', -2.1, 18.5], ['cottage', 4.3, 11], ['ell', -5.8, 14], ['manor', 5.6, 18]]) for (const h of L.houses[type] ?? []) if (h.seed < 0.13) smokes.push([h.x + Math.cos(h.yaw) * dx * h.s[0], h.y + dy * h.s[1], h.z - Math.sin(h.yaw) * dx * h.s[0], h.seed * 5]);
    // nothing wild grows in the streets, or where a house stands
    const spots = L.yards.map(([x, z, r]) => [x, z, r]), lines = L.streets.flatMap((s) => s.line.map(([x, z]) => [x, z, s.w + 3])); clears.push([T.x, T.z, L.square + 8], ...spots, ...lines);
    if (T.kind !== 'camp') clears.push([T.x, T.z, T.r * 0.72]);
    sites.push({ name: T.name, kind: T.kind, x: T.x, z: T.z, r: T.r, top: Math.ceil(top), houses: near.reduce((n, m) => n + m.geometry.instanceCount, 0) });
  });
  sheet.needsUpdate = true;

  // ---------- the woods, the shadows, the lights ----------
  const grid = new Map(), G = 64; for (const c of clears) for (let i = Math.floor((c[0] - c[2] - 8) / G); i <= Math.floor((c[0] + c[2] + 8) / G); i++) for (let j = Math.floor((c[1] - c[2] - 8) / G); j <= Math.floor((c[1] + c[2] + 8) / G); j++) { const k = i * 4096 + j; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c); }
  const clear = (x, z, r) => { for (const c of grid.get(Math.floor(x / G) * 4096 + Math.floor(z / G)) ?? []) if (Math.hypot(x - c[0], z - c[1]) < c[2] + r) return true; return false; };
  const woods = makeWoods(renderer, { clear, extra }), shade = makeShade(renderer, group); group.add(woods.group, shade.ground, ...makePlaceLights({ halos, beams, smokes }));

  const eye = new THREE.Vector3(); let quality = 'high';
  return {
    group, sites, woods, shade, get trees() { return woods.standing; }, // how many trees stand up round the eye
    setQuality(q) { this.quality = q; }, get quality() { return quality; }, set quality(q) { quality = q; woods.scale = q === 'low' ? 0.5 : q === 'medium' ? 0.75 : 1; if (q === 'low') shade.stop(); },
    update(camera) {
      camera.updateMatrixWorld(); eye.setFromMatrixPosition(camera.matrixWorld);
      const k = quality === 'low' ? 0.55 : quality === 'medium' ? 0.8 : 1;
      for (const m of marks) m.mesh.visible = m.mesh.position.distanceTo(eye) < m.far * k + m.r;
      for (const t of towns) { const d = Math.max(0, Math.hypot(t.T.x - eye.x, t.T.z - eye.z, eye.y) - t.r), close = d < NEAR * k; for (const m of t.near) m.visible = close; t.far.visible = !close && d < FAR * k; t.cloth.visible = d < 7000 * k; }
      woods.update(eye);
      if (quality !== 'low') shade.update(eye, (at, reach) => {
        const was = group.children.map((c) => [c, c.visible]), mats = [], put = (m, i) => { mats.push([m, m.material]); m.material = dark[i]; m.visible = true; }; for (const [c] of was) c.visible = false; woods.group.visible = true; const undo = woods.shadow();
        for (const m of marks) if (m.mesh.position.distanceTo(at) < reach + m.r + 400) put(m.mesh, 0); for (const t of towns) if (Math.hypot(t.T.x - at.x, t.T.z - at.z) < reach + t.r) for (const m of t.near) put(m, 1);
        return () => { undo(); for (const [m, w] of mats) m.material = w; for (const [c, v] of was) c.visible = v; };
      });
    },
  };
}
