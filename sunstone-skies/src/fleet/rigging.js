// rigging.js: each levelled-up ship's masts, wing sails and rigging.
//   Masts in three parts, as on a real frigate: the lower mast, a fighting top (a platform with a rail) where it
//   meets the topmast, and a pole above with the pennant; the mainmast has a crow's nest.
//   Wing sails are ribbed like a bat's wing: battens fan out from the yard's root, and the canvas bellies between
//   them, so the trailing edge is scalloped. A plum stripe runs along it. Each yard is a working part: as sail is
//   taken in, the canvas folds down onto its yard like a fan and the yards swing back along the hull, like a bird
//   folding its wings; let out, they spread wide again.
//   Racing canvas (a garage fitting) is a second set: pale silk with more battens and a fuller, rounder edge.
//   The shrouds come down to deadeyes on the channels; stays run mast to mast and out to the bowsprit.
import * as THREE from 'three';
import { clamp, lerp, place, lathe, tube, box } from '../ship/kit.js';
import { TILE } from './paint.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Where a point on a sail lies in its own frame: p - C = α (B - C) + β (A - B); furled, it lies at C + α (B - C)
function furlTo(A, B, C) {
  const u = B.clone().sub(C), v = A.clone().sub(B), uu = u.dot(u), uv = u.dot(v), vv = v.dot(v), det = uu * vv - uv * uv;
  return (p) => { const d = p.clone().sub(C), du = d.dot(u), dv = d.dot(v); const a = clamp((du * vv - dv * uv) / det, 0, 1.05); return C.clone().addScaledVector(u, a); };
}

// One ribbed wing sail from the mast top A, out to the yard's tip B, back to its root C
function wingSail(batch, A, B, C, o) {
  const { n, belly, battens, scallop, roach, trim, key, fit, rig, q } = o;
  // the cloth's own directions, along the yard and up from it, for its seams and the crest
  const ux = B.clone().sub(C).normalize(), uy = A.clone().sub(C); uy.addScaledVector(ux, -uy.dot(ux)).normalize();
  const heart = C.clone().multiplyScalar(0.36).addScaledVector(A, 0.32).addScaledVector(B, 0.32), size = 0.165 * Math.min(B.distanceTo(C), A.distanceTo(C) * 1.3);
  const nrm = new THREE.Vector3().crossVectors(B.clone().sub(A), C.clone().sub(A)).normalize();
  if (nrm.z < 0) nrm.negate();
  const nb = battens - 1;
  const edge = (s) => 1 - scallop * Math.pow(Math.sin(Math.PI * ((s * nb) % 1)), 1.4) + roach * Math.sin(Math.PI * s);
  const bulge = (s) => Math.sin(Math.PI * ((s * nb) % 1));
  const point = (rho, s) => {
    const r = rho * edge(s), wa = r * s, wb = r * (1 - s), wc = 1 - r;
    const g = Math.pow(Math.max(0, 27 * Math.max(0, wa) * Math.max(0, wb) * Math.max(0, wc)), 0.8), pb = bulge(s) * Math.pow(r, 0.8);
    const off = belly * (0.7 * g + 0.4 * pb);
    const p = A.clone().multiplyScalar(wa).add(B.clone().multiplyScalar(wb)).add(C.clone().multiplyScalar(wc)).addScaledVector(nrm, off);
    return { p, d: p.clone().sub(C), bil: Math.min(1, g * 0.6 + pb * 0.7) };
  };
  // rows from the root out to the edge, with extra rows framing the trim stripe so it stays crisp
  const rows = [];
  for (let i = 0; i <= n; i++) rows.push(i / n);
  if (trim) rows.push(...trim.flatMap(([a, b]) => [a - 0.004, a + 0.004, b - 0.004, b + 0.004]));
  rows.sort((a, b) => a - b);
  const R = rows.filter((x, i) => i === 0 || x - rows[i - 1] > 1e-4), cols = n * 2 + nb * 2;
  const pos = [], uv = [], sail = [], crest = [], col = [], idx = [];
  for (let i = 0; i < R.length; i++) for (let j = 0; j <= cols; j++) {
    const pt = point(R[i], j / cols);
    pos.push(pt.p.x, pt.p.y, pt.p.z); uv.push(pt.d.dot(ux) / TILE.canvas[0], pt.d.dot(uy) / TILE.canvas[1]); sail.push(pt.bil * belly * 1.6, (j / cols) * nb, R[i], 0);
    const h = pt.p.sub(heart); crest.push(o.crest ? h.dot(ux) / size * Math.sign(-ux.x || 1) * -1 : 9, o.crest ? h.dot(uy) / size : 9);
    const inTrim = trim && trim.some(([a, b]) => R[i] > a && R[i] < b);
    col.push(...(inTrim ? o.trimColour : [1, 1, 1]));
  }
  const W = cols + 1;
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < cols; j++) { const a = i * W + j, b = a + 1, c = a + W, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('sail', new THREE.Float32BufferAttribute(sail, 4)); g.setAttribute('crest', new THREE.Float32BufferAttribute(crest, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const furl = furlTo(A, B, C);
  batch.add(key, g, null, { ...rig, furl, fit });
  if (q.level !== 'full') return;
  // battens: thin rods from the root out to the edge, on the canvas's ridges
  const radial = Math.max(3, q.tubeRad - 3);
  for (let k = 1; k < nb; k++) {
    const pts = []; for (let i = 0; i <= 6; i++) pts.push(point(0.04 + 0.96 * (i / 6), k / nb).p.addScaledVector(nrm, 0.02));
    batch.add('spar', tube(pts, 0.028, radial, 2), null, { ...rig, furl, fit });
  }
  // the bolt rope along the trailing edge
  if (q.level === 'full') {
    const pts = []; for (let j = 0; j <= cols; j += 2) pts.push(point(1, j / cols).p);
    batch.add('rope', tube(pts, 0.03, 4, 1), null, { ...rig, furl, fit });
  }
}

// The canvas furled on its yard: a roll along the yard, thickest at the root, that grows as the sail is taken in
function bundle(batch, root, tip, r, rig) {
  const d = tip.clone().sub(root), len = d.length(), dir = d.clone().normalize(), base = root.clone().add(V(0, -r * 0.6, 0));
  const prof = [[0.001, 0]]; for (let i = 0; i <= 10; i++) { const t = i / 10; prof.push([r * lerp(1, 0.42, t) * (i % 2 ? 0.80 : 1.06) * (i === 0 ? 0.75 : 1), (0.03 + 0.87 * t) * len]); } prof.push([0.001, 0.93 * len]); // nipped in where it's tied
  const g = lathe(prof, 7).applyMatrix4(place(base, { dir: d })), P = g.attributes.position, U = g.attributes.uv, n = P.count, sail = new Float32Array(n * 4), to = [];
  // it's built shrunk onto the yard; the furl channel grows it back out
  for (let i = 0; i < n; i++) {
    const p = V(P.getX(i), P.getY(i), P.getZ(i)), along = p.clone().sub(base).dot(dir), a = base.clone().addScaledVector(dir, along);
    to.push(p); P.setXYZ(i, a.x, a.y, a.z); U.setXY(i, along / TILE.canvas[0], U.getX(i) * r * 6.28 / TILE.canvas[1]); sail.set([0, 0.5, 0.5, 1], i * 4);
  }
  g.setAttribute('sail', new THREE.BufferAttribute(sail, 4));
  batch.add('canvas', g, null, { ...rig, furl: (p, i) => to[i] });
}

export function masts(hull, batch, R, q, S, glows, feet, colours) {
  const seg = Math.max(6, q.latheSeg), rs = R.railScale, k = R.kit;
  const ropes = [], rr = 0.030 * Math.pow(k, 0.8);
  const ropeTo = (a, b, rig) => ropes.push({ a, b, rig });
  R.masts.forEach((M, mi) => {
    // two tiers of sails: a lower mast, a fighting top and a topmast. One tier: a single pole with crosstrees at its head
    const two = M.tiers.length > 1, y0 = hull.deckY(M.z), H = M.height, r0 = 0.1 + 0.0045 * R.length + 0.03;
    const top = two ? M.tiers[1].at * H - 0.28 * k : H * 0.97;
    const mx = (y) => (!two ? lerp(r0, r0 * 0.45, (y - y0) / H) : y - y0 < top ? lerp(r0, r0 * 0.78, (y - y0) / top) : lerp(r0 * 0.62, r0 * 0.4, (y - y0 - top) / (H - top)));
    const truck = H + (M.nest ? 1.6 * k : 0.4 * k);
    if (two) {
      batch.add('spar', lathe([[r0, 0], [r0 * 0.9, top * 0.5], [r0 * 0.78, top + 0.5 * k]], seg), place([0, y0, M.z]));
      batch.add('spar', lathe([[r0 * 0.62, 0], [r0 * 0.5, (H - top) * 0.6], [r0 * 0.4, H - top + 0.3 * k], [r0 * 0.25, truck - top]], seg), place([0, y0 + top - 0.6 * k, M.z + r0 * 0.05]));
    } else batch.add('spar', lathe([[r0, 0], [r0 * 0.8, H * 0.5], [r0 * 0.45, H], [r0 * 0.3, truck]], seg), place([0, y0, M.z]));
    batch.add('brass', lathe([[r0 * 1.9, 0], [r0 * 1.9, 0.08 * k], [r0 * 1.45, 0.16 * k], [r0 * 1.15, 0.3 * k], [r0 * 1.1, 0.42 * k]], seg), place([0, y0, M.z]));
    const bands = q.level === 'far' ? 0 : q.level === 'full' ? Math.max(3, Math.round(H / (1.0 * Math.max(0.6, k)))) : 3;
    for (let i = 1; i < bands; i++) { const y = y0 + (i / bands) * H; if (!two || Math.abs(y - y0 - top) > 0.4 * k) batch.add(i % 3 ? 'iron' : 'brass', S.ring(mx(y), (0.035 + R.length * 0.0008) * Math.max(0.6, k)), place([0, y, M.z])); }
    batch.add('brass', lathe([[r0 * 0.4, 0], [r0 * 0.5, 0.1 * k], [r0 * 0.3, 0.22 * k], [r0 * 0.4, 0.36 * k], [r0 * 0.2, 0.5 * k], [0.001, 0.82 * k]], seg), place([0, y0 + truck, M.z]));
    pennant(batch, V(0, y0 + truck - 0.05 * k, M.z), H * 0.5, H * 0.055, q.level === 'full' ? 30 : q.level === 'middle' ? 6 : 2, colours.pennant);
    const yT = y0 + top, tr = r0 * (two ? 5.2 : 3.2);
    if (q.level !== 'far' && two) {
      // the fighting top: a round platform on trestle-trees, with a rail; the mast cap above it
      batch.add('deck', lathe([[0.001, -0.06 * k], [tr, -0.06 * k], [tr, 0.06 * k], [0.001, 0.06 * k]], Math.max(10, seg)), place([0, yT, M.z], { scale: [1, 1, 0.82] }));
      batch.add('brass', S.ring(tr, 0.05 * k), place([0, yT, M.z], { scale: [1, 1, 0.82] }));
      for (const x of [-1, 1]) batch.add('wood', box(0.14 * k, 0.18 * k, tr * 1.7), place([x * r0 * 1.2, yT - 0.15 * k, M.z]));
      for (const z of [-1, 1]) batch.add('wood', box(tr * 1.9, 0.12 * k, 0.12 * k), place([0, yT - 0.12 * k, M.z + z * tr * 0.45]));
      batch.add('brass', box(r0 * 3.2, 0.32 * k, r0 * 2.2), place([0, yT + 0.62 * k, M.z]));
      if (q.level === 'full') {
        const ring = []; for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI * 2; ring.push(V(Math.sin(a) * tr * 0.96, yT + 0.55 * k, M.z + Math.cos(a) * tr * 0.96 * 0.82)); }
        batch.add('brass', tube(ring, 0.03 * k, 4, 1, true), null);
        for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.26; batch.add('bronze', new THREE.CylinderGeometry(0.025 * k, 0.025 * k, 0.5 * k, 4), place([Math.sin(a) * tr * 0.96, yT + 0.3 * k, M.z + Math.cos(a) * tr * 0.96 * 0.82])); }
      }
      // futtock shrouds: from the top's rim down to the lower mast
      for (const s of [1, -1]) for (const dz of [-0.4, 0.4]) ropeTo(V(s * tr * 0.92, yT, M.z + dz * k), V(s * r0 * 0.9, yT - 1.4 * k, M.z + dz * 0.5 * k));
    } else if (q.level !== 'far') {
      // crosstrees: two light arms across the masthead, spreading the topmost stays
      batch.add('wood', box(tr * 2, 0.08 * k, 0.1 * k), place([0, yT, M.z]));
      batch.add('wood', box(0.1 * k, 0.08 * k, tr * 1.2), place([0, yT + 0.02 * k, M.z]));
      batch.add('brass', S.ring(mx(yT) * 1.1, 0.035 * k), place([0, yT + 0.08 * k, M.z]));
    }
    // the crow's nest: a hooped basket high on the mainmast
    if (M.nest && q.level !== 'far') {
      const yn = y0 + H * 0.985, nr = r0 * 3.4;
      batch.add('wood', lathe([[nr * 0.86, 0], [nr, 0.12 * k], [nr * 1.04, 0.45 * k], [nr, 0.75 * k], [nr * 0.94, 0.8 * k]], Math.max(10, seg)), place([0, yn, M.z]));
      batch.add('deck', new THREE.CircleGeometry(nr * 0.86, Math.max(10, seg)).rotateX(-Math.PI / 2), place([0, yn + 0.02 * k, M.z]));
      for (const y of [0.1, 0.72]) batch.add('brass', S.ring(lerp(nr * 0.98, nr, y), 0.035 * k), place([0, yn + y * k, M.z]));
      glows.push({ p: V(0, yn + 1.0 * k, M.z), size: 1.6 * k, color: 'lamp', chan: 0, flicker: true });
    }
    // the yards and their wing sails, each pair a working part
    M.tiers.forEach((Ti, ti) => {
      const yr = y0 + Ti.at * H;
      if (q.level !== 'far') batch.add('brass', lathe([[mx(yr) * 1.25, -0.12 * k], [mx(yr) * 1.4, -0.06 * k], [mx(yr) * 1.4, 0.06 * k], [mx(yr) * 1.25, 0.12 * k]], seg), place([0, yr, M.z]));
      for (const side of [1, -1]) {
        const rig = { ch: batch.ch(`yard:${mi}:${ti}:${side > 0 ? 'port' : 'starboard'}`), pivot: V(0, yr, M.z), axis: V(0, side, 0) };
        const root = V(side * mx(yr), yr, M.z), tip = V(side * Ti.span, yr + Ti.rise, M.z - Ti.sweep);
        const yd = tip.clone().sub(root), len = yd.length(), dir = yd.clone().normalize();
        batch.add('spar', lathe([[0.085 * rs, 0], [0.06 * rs, len * 0.6], [0.048 * rs, len]], Math.max(5, seg >> 1)), place(root, { dir: yd }), rig);
        if (q.level !== 'far') {
          batch.add('brass', lathe([[0.065, 0], [0.08, 0.05], [0.065, 0.12], [0.04, 0.16], [0.001, 0.42]].map(([a, b]) => [a * rs, b * rs]), Math.max(5, seg >> 1)), place(tip, { dir: yd }), rig);
          batch.add('brass', S.ring(0.07 * rs, 0.03 * k), place(root.clone().lerp(tip, 0.5), { dir: yd }), rig);
          // a sunstone at the yard's tip, glowing with the sails' share of the crystal power
          batch.add('crystal', lathe([[0.001, -0.12 * k], [0.07 * k, 0], [0.001, 0.2 * k]], 5), place(tip.clone().addScaledVector(dir, 0.5 * rs), { dir: yd }), rig);
        }
        glows.push({ p: tip.clone().addScaledVector(dir, 0.55 * rs), size: 0.9 * k, color: 'gem', chan: 7, rig });
        if (q.level === 'full') batch.add('dark', box(0.12 * k, 0.2 * k, 0.1 * k), place(tip.clone().add(V(0, -0.14 * k, 0))), rig); // a block for the sheet
        const yA = ti === M.tiers.length - 1 ? y0 + H * 0.95 : yT - 0.12 * k;
        const A = V(side * mx(yA), yA, M.z), Bp = root.clone().lerp(tip, 0.96), Cp = root.clone().lerp(tip, 0.035).add(V(0, 0.05 * k, 0));
        const common = { q, rig, trimColour: colours.trim.map((v, i) => v / colours.cloth[i]), crest: ti === 0 }, nb = R.battens ?? 5;
        wingSail(batch, A, Bp, Cp, { ...common, n: q.sailDiv, belly: 0.1 * len, battens: nb, scallop: 0.07, roach: 0, trim: [[0.86, 0.92]], key: 'canvas', fit: 'canvas' });
        if (q.level === 'full') wingSail(batch, A, Bp, Cp, { ...common, n: q.sailDiv, belly: 0.08 * len, battens: nb + 2, scallop: 0.025, roach: 0.1, trim: [[0.8, 0.83], [0.87, 0.9]], key: 'silk', fit: 'racing', trimColour: colours.silkTrim.map((v, i) => v / colours.silk[i]) });
        if (q.level !== 'far') bundle(batch, Cp.clone().add(V(0, -0.02 * k, 0)), Bp, 0.17 * rs + 0.04 * k, rig);
        ropeTo(A.clone(), tip.clone().add(V(0, 0.05 * k, 0)), rig);
        // the sheet, from the yard's tip down to the rail: it bends as the yard swings
        const zr = clamp(tip.z - 0.6 * k, hull.zs + 0.3 * k, hull.zb - 0.3 * k), end = V(side * (hull.deckHalf(zr) - 0.05 * k), hull.deckY(zr) + R.rail.h, zr);
        const L = tip.distanceTo(end);
        ropeTo(tip.clone(), end, { ...rig, weight: (p) => p.distanceTo(end) / L });
      }
    });
    // shrouds down to the deadeyes on the channels (or to the deck's edge on a ship without), with ratlines;
    // a two-tier mast also has topmast shrouds down to its top's rim
    const head = two ? yT - 0.3 * k : y0 + H * 0.62;
    for (const side of [1, -1]) {
      const f = feet?.[mi]?.[side] ?? [-0.55, 0, 0.55].map((dz) => {
        const z = clamp(M.z + dz * (0.6 + R.length * 0.02), hull.zs + 0.2, hull.zb - 0.2);
        return V(side * (hull.deckHalf(z) - 0.02), hull.deckY(z) + 0.06 * k, z);
      });
      const hd = V(side * mx(head), head, M.z);
      for (const p of f) ropeTo(hd, p);
      if (q.ratlines && f.length > 1) {
        const rungs = Math.floor((head - f[0].y) / (0.42 * Math.max(0.6, k)));
        for (let i = 1; i < rungs; i++) { const t = i / rungs; batch.add('rope', tube(f.map((p) => p.clone().lerp(hd, t)), 0.013 + R.length * 0.0003, 3, 2, false, 0), null); }
      }
      if (two) {
        const th = V(side * mx(y0 + H * 0.93), y0 + H * 0.93, M.z), rim = [-0.5, 0, 0.5].map((dz) => V(side * tr * 0.9, yT + 0.08 * k, M.z + dz * k));
        for (const p of rim) ropeTo(th, p);
        if (q.ratlines) {
          const rungs = Math.floor((th.y - yT) / (0.45 * k));
          for (let i = 1; i < rungs; i++) { const t = i / rungs; batch.add('rope', tube(rim.map((p) => p.clone().lerp(th, t)), 0.012, 3, 2, false, 0), null); }
        }
      }
      // a backstay from the masthead to the aft end of the channel (or the deck's edge)
      ropeTo(V(side * mx(y0 + H * 0.9), y0 + H * 0.9, M.z), f[0].clone().add(V(0, 0, -0.6 * k)));
    }
  });
  // stays: the foremast out to the bowsprit, and mast to mast; the aftermost mast back to the taffrail
  const sorted = [...R.masts].sort((a, b) => b.z - a.z);
  const topOf = (M, f = 0.94) => V(0, hull.deckY(M.z) + M.height * f, M.z);
  const B = R.bowsprit;
  if (B) {
    const a = V(...B.from), b = V(...B.to);
    ropeTo(topOf(sorted[0]), b.clone()); ropeTo(topOf(sorted[0], 0.62), a.clone().lerp(b, 0.62));
  } else ropeTo(topOf(sorted[0]), V(0, hull.deckY(hull.zb - 0.3) + 0.2 * k, hull.zb - 0.3));
  for (let i = 0; i < sorted.length - 1; i++) { ropeTo(topOf(sorted[i + 1]), topOf(sorted[i], 0.6)); ropeTo(topOf(sorted[i + 1], 0.55), V(0, hull.deckY(sorted[i].z) + 0.8 * k, sorted[i].z)); }
  const last = sorted[sorted.length - 1];
  for (const side of [1, -1]) ropeTo(topOf(last), V(side * (hull.deckHalf(hull.zs + 0.5 * k) - 0.1 * k), hull.deckY(hull.zs + 0.5 * k) + 0.1 * k, hull.zs + 0.5 * k));
  if (!q.ropeRad) return;
  for (const { a, b, rig } of ropes) {
    const mid = a.clone().lerp(b, 0.5).add(V(0, -a.distanceTo(b) * 0.012, 0));
    batch.add('rope', tube([a, mid, b], rr, q.ropeRad, Math.max(1, q.tubePer >> 1), false, 0.5), null, rig ?? {});
  }
}

// A pennant: a long swallow-tailed streamer from the mast top, flying aft: the hoist in one colour, the fly in another
function pennant(batch, top, len, wid, n, [hoist, fly]) {
  const pos = [], nor = [], uv = [], col = [], sail = [], idx = [], across = n > 8 ? 4 : 2;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= across; j++) {
    const t = i / n, v = j / across - 0.5, w = wid * (1.15 - t * 0.75), fork = 1 - 0.16 * (1 - Math.abs(v) * 2) * t; // the fly's middle is cut back
    pos.push(top.x, top.y - wid * 0.6 + v * w, top.z - t * fork * len); nor.push(1, 0, 0); uv.push(t * len / TILE.canvas[0], v * w / TILE.canvas[1]);
    col.push(...(t < 0.13 || (t > 0.17 && t < 0.19) ? hoist : fly)); sail.push(len, 0.5, t, 2);
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < across; j++) { const a = i * (across + 1) + j, b = a + across + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(), F = (k, a, s) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  F('position', pos, 3); F('normal', nor, 3); F('uv', uv, 2); F('color', col, 3); F('sail', sail, 4); g.setIndex(idx);
  batch.add('flag', g);
}

// The bowsprit and jib-boom out over the ram, with a dolphin striker below and its stays
export function bowsprit(hull, batch, R, q, S, glows) {
  const B = R.bowsprit, a = V(...B.from), b = V(...B.to), d = b.clone().sub(a), seg = Math.max(6, q.latheSeg);
  batch.add('spar', lathe([[B.r, 0], [B.r * 0.85, d.length() * 0.6], [B.r * 0.55, d.length()]], Math.max(6, seg >> 1)), place(a, { dir: d }));
  const k = R.kit;
  for (const t of [0.12, 0.35, 0.58, 0.8]) batch.add('brass', S.ring(lerp(B.r, B.r * 0.55, t) * 1.02, 0.035 * k), place(a.clone().lerp(b, t), { dir: d }));
  batch.add('brass', lathe([[B.r * 0.6, 0], [B.r * 0.8, 0.08 * k], [B.r * 0.5, 0.2 * k], [0.001, 0.7 * k]], Math.max(6, seg >> 1)), place(b, { dir: d }));
  glows.push({ p: b.clone().add(d.clone().normalize().multiplyScalar(0.4 * k)), size: 0.7 * k, color: 'lamp', chan: 0 });
  if (q.level === 'far') return;
  const sp = a.clone().lerp(b, 0.55), down = sp.clone().add(V(0, -1.7 * k, 0.2 * k));
  batch.add('spar', lathe([[0.07 * k, 0], [0.05 * k, 1.7 * k]], 6), place(sp, { dir: down.clone().sub(sp) }));
  const rr = 0.030 * Math.pow(k, 0.8);
  for (const [p0, p1] of [[b, down], [down, V(0, hull.deckY(hull.zb) - 0.6 * k, hull.zb - 0.2 * k)]]) batch.add('rope', tube([p0, p0.clone().lerp(p1, 0.5).add(V(0, -0.05, 0)), p1], rr, Math.max(3, q.ropeRad), 2, false, 0.5), null);
  const zg = hull.zb - 1.5 * k;
  for (const s of [1, -1]) batch.add('rope', tube([a.clone().lerp(b, 0.45), V(s * hull.deckHalf(zg) * 0.9, hull.deckY(zg) + 0.2 * k, zg)], rr, Math.max(3, q.ropeRad), 2, false, 0.5), null);
  // a net under the bowsprit, between it and the head rails
  if (q.level === 'full') for (let i = 0; i <= 6; i++) {
    const t = 0.05 + (i / 6) * 0.42, p = a.clone().lerp(b, t);
    for (const s of [1, -1]) batch.add('rope', tube([p, V(s * (0.5 + t * 0.6) * k, p.y - (0.4 + t * 0.5) * k, p.z - 0.4 * k)], 0.012, 3, 1), null);
  }
}
