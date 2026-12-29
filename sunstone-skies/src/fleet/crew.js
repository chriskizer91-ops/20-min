// crew.js: the people aboard. Small figures in the ship's colours, joined into her other pieces, so they cost no extra
// draw calls: a helm hand at the wheel, the Captain (or a mate) by the taffrail, a lookout in each crow's nest, gunners
// at the guns on deck, and hands along the rails. The shader sways them a little (shaders.js), each in their own time.
import * as THREE from 'three';
import { place, lathe, tube, clamp, lerp } from '../ship/kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hash = (i) => { const x = Math.sin(i * 78.233 + 1.7) * 43758.5453; return x - Math.floor(x); };
const SKIN = [[0.42, 0.24, 0.15], [0.26, 0.135, 0.075], [0.13, 0.062, 0.035], [0.50, 0.30, 0.20]], HAIR = [[0.03, 0.018, 0.012], [0.12, 0.05, 0.02], [0.20, 0.17, 0.14], [0.012, 0.01, 0.01]];

// One figure standing at p, facing `yaw`, `s` high for every metre of a grown person's 1.75. pose: helm, aim, rail,
// watch, arms (behind the back); rank: 2 the Captain, 1 a mate or helm hand, 0 a hand
export function figure(batch, C, p, yaw, s, pose, rank, id, fine = true) {
  const m = place(p, { euler: [0, yaw, 0], scale: s }), seg = fine ? 8 : 5, who = hash(id * 3.1), skin = SKIN[Math.floor(hash(id) * 4)], hair = HAIR[Math.floor(hash(id + 9) * 4)];
  const put = (g, color, mat) => {
    if (mat) g.applyMatrix4(mat);
    const P = g.attributes.position, U = g.attributes.uv; for (let i = 0; i < P.count; i++) U.setXY(i, who, Math.max(0, P.getY(i)));
    batch.add('crew', g, m, { color });
  };
  const coat = rank ? C.coat : [C.slops, C.shirt, C.coat][Math.floor(hash(id + 4) * 3)], belly = hash(id + 2) * 0.03, lean = pose === 'rail' ? 0.16 : pose === 'aim' ? 0.22 : 0;
  const tilt = new THREE.Matrix4().makeTranslation(0, 0.86, 0).multiply(new THREE.Matrix4().makeRotationX(lean)).multiply(new THREE.Matrix4().makeTranslation(0, -0.86, 0));
  // boots, legs
  for (const x of [-1, 1]) {
    const dz = pose === 'aim' ? x * 0.16 : x * 0.05;
    put(lathe([[0.001, 0], [0.065, 0], [0.066, 0.06], [0.056, 0.14], [0.066, 0.40], [0.001, 0.41]], seg - 2), [0.018, 0.012, 0.009], place([x * 0.10, 0, dz]));
    put(tube([V(x * 0.10, 0.38, dz), V(x * 0.09, 0.66, dz * 0.6), V(x * 0.07, 0.92, 0)], 0.074, seg - 2, 1), C.slops, null);
  }
  // coat and skirts, belt, shoulders
  const skirt = rank ? 0.52 : 0.78;
  put(lathe([[0.001, skirt], [0.21 - (rank ? 0 : 0.03), skirt], [0.165 + belly, 0.96], [0.175 + belly, 1.12], [0.20, 1.34], [0.17, 1.43], [0.07, 1.49], [0.001, 1.50]], seg), coat, tilt.clone().multiply(place([0, 0, 0], { scale: [1, 1, 0.72] })));
  put(lathe([[0.17 + belly, 0.965], [0.183 + belly, 0.98], [0.183 + belly, 1.03], [0.17 + belly, 1.045]], seg), rank ? C.cuff : [0.03, 0.018, 0.01], tilt.clone().multiply(place([0, 0, 0], { scale: [1, 1, 0.74] })));
  if (rank && fine) for (const x of [-1, 1]) put(new THREE.SphereGeometry(0.075, 6, 4), C.cuff, tilt.clone().multiply(place([x * 0.18, 1.42, 0], { scale: [1.1, 0.45, 1] })));
  // arms
  const H = { helm: [[-0.26, 1.18, 0.42], [0.26, 1.12, 0.42]], aim: [[-0.12, 1.16, 0.46], [0.16, 1.20, 0.40]], rail: [[-0.28, 0.95, 0.36], [0.28, 0.95, 0.36]], watch: [[-0.10, 1.60, 0.24], [0.26, 0.92, 0.14]], arms: [[-0.08, 1.02, -0.20], [0.08, 1.00, -0.20]] }[pose];
  [-1, 1].forEach((x, i) => {
    const a = V(x * 0.20, 1.40, 0), h = V(...H[i]), e = a.clone().lerp(h, 0.5).add(V(x * 0.09, -0.07, -0.03));
    put(tube([a, e, h], 0.052, seg - 2, fine ? 3 : 1), coat, tilt); put(new THREE.SphereGeometry(0.05, 6, 4), skin, tilt.clone().multiply(place(h)));
    if (rank && fine) put(new THREE.SphereGeometry(0.066, 6, 4), C.cuff, tilt.clone().multiply(place(h.clone().lerp(e, 0.28))));
  });
  // neckerchief, head, hair, and a hat or a scarf tied round it
  put(lathe([[0.09, 1.44], [0.10, 1.48], [0.065, 1.54]], seg), rank === 2 ? [0.7, 0.62, 0.5] : C.cuff, tilt);
  const head = tilt.clone().multiply(place([0, 1.62, 0.015]));
  put(new THREE.SphereGeometry(0.108, seg, 6), skin, head.clone().multiply(place([0, 0, 0], { scale: [0.88, 1.12, 1] })));
  put(new THREE.SphereGeometry(0.115, seg, 6), hair, head.clone().multiply(place([0, 0.015, -0.028], { scale: [0.95, 1.05, 0.95] })));
  if (rank === 2 || (rank === 1 && hash(id + 6) > 0.4)) { // a cocked hat
    const hat = lathe([[0.001, 0.13], [0.08, 0.12], [0.112, 0.02], [0.135, 0.005], [0.235, 0.03], [0.225, 0.012], [0.11, -0.012]], 12), P = hat.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), r = Math.hypot(x, z); if (r < 0.16) continue; const k = Math.cos(1.5 * Math.atan2(x, z)); const up = (1 - k * k) * 0.11; P.setXYZ(i, x * (1 - up * 2.6), P.getY(i) + up, z * (1 - up * 2.6)); }
    hat.computeVertexNormals(); put(hat, rank === 2 ? C.coat.map((v) => v * 0.7) : [0.02, 0.016, 0.015], head.clone().multiply(place([0, 0.055, -0.01])));
    if (rank === 2) put(tube([V(-0.05, 0.1, -0.1), V(-0.10, 0.26, -0.16), V(-0.10, 0.30, -0.30)], 0.03, 5, 3), C.dark ? [0.5, 0.02, 0.015] : [0.75, 0.68, 0.56], head.clone());
  } else put(lathe([[0.116, 0], [0.122, 0.04], [0.10, 0.10], [0.001, 0.13]], seg), hash(id + 8) > 0.45 ? C.cuff : C.shirt, head.clone().multiply(place([0, 0.01, -0.012])));
  if (pose === 'watch' && fine) put(new THREE.CylinderGeometry(0.022, 0.034, 0.34, 6).rotateX(Math.PI / 2), C.gilt, head.clone().multiply(place([-0.05, 0.0, 0.27])));
}

export function crew(hull, batch, R, q, C) {
  if (q.level === 'far') return;
  const k = R.kit, s = 0.74 * Math.pow(k, 0.62), full = q.level === 'full'; let id = Math.round(R.length * 7);
  const stand = (x, z, yaw, pose, rank = 0, y = null) => figure(batch, C, V(x, y ?? hull.deckY(z), z), yaw, s, pose, rank, id++, full);
  const W = R.wheel, wk = W.r / 0.72; stand(0.02, W.z - (W.double ? 0.75 : 0.62) * wk - 0.16 * s, 0, 'helm', 1);
  if (!full) return;
  if (R.length > 14) { const z = R.quarterdeck ? lerp(R.quarterdeck.front, hull.zs, 0.30) : W.z + 1.5 * k; stand(hull.deckHalf(z) * 0.42, z, -0.35, 'arms', 2); if (R.length > 30) stand(-hull.deckHalf(z) * 0.5, z - 0.5 * k, 0.5, 'watch', 1); }
  for (const g of R.bowGuns) if (!g.face) stand(g.x + 0.14 * s, g.z - 0.95 * k - 0.2 * s, 0, 'aim');
  for (const M of R.masts) if (M.nest) stand(0.16 * k, M.z - 0.34 * k, hash(M.z) * 3, 'watch', 0, hull.deckY(M.z) + M.height * 0.985 + 0.02 * k);
  // along the rails, between the ports, some looking out and some in
  const z0 = (R.quarterdeck?.front ?? hull.zs + 1.5 * k) + 2.2 * k, z1 = (R.forecastle?.back ?? hull.zb - 2.6 * k) - 1.6 * k, n = clamp(Math.round(R.length / 5.5), 1, 9);
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, z = lerp(z0, z1, (i + 0.25 + 0.5 * hash(i + R.length)) / n), out = hash(i * 5 + 1) > 0.35, x = side * (hull.deckHalf(z) - (out ? 0.62 : 1.15) * Math.max(0.55, k));
    if (R.clusters.some((c) => Math.abs(c.z - z) < 0.5 * k && Math.abs(x) < 1.6 * k)) continue;
    stand(x, z, out ? side * Math.PI / 2 : side * -1.2 + hash(i) * 0.8, out ? 'rail' : 'arms');
  }
}
