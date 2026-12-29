// fx-battle.js: what a fight looks like: guns going off, shots landing on timber, canvas and crystal, ships burning,
// and ships going down. Only pictures: nothing here changes who hits what. Built from the pieces in fx.js.
import * as THREE from 'three';
import { makeFx, dice, WIND, POWDER, BLAST, GLOW, SPARK, JET, RING, STAR, WOOD, CLOTH, SHARD } from './fx.js';
import { heightAt } from './land.js';
import { U } from './light.js';

const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), d = V(), UP = new THREE.Vector3(0, 1, 0), STILL = V();
// linear light. The Captain's fire is gold, the raiders' is red
export const FIRE = { player: [1, 0.56, 0.13], raider: [1, 0.115, 0.05] };
const HOT = [1, 0.62, 0.28], EMBER = [1, 0.3, 0.06], TIMBER = [[0.30, 0.17, 0.08], [0.20, 0.11, 0.055], [0.42, 0.27, 0.14]];
const CANVAS = { player: [[0.80, 0.74, 0.60], [0.62, 0.55, 0.44]], raider: [[0.42, 0.085, 0.05], [0.28, 0.06, 0.045]] };
const GEM = [[1.0, 0.62, 0.18], [0.30, 0.62, 1.0], [1.0, 0.82, 0.45]];
const times = (k, s) => [k[0] * s, k[1] * s, k[2] * s];

const made = new WeakMap();
export function makeBattle(scene) {
  if (made.has(scene)) return made.get(scene);
  const fx = makeFx(scene), rnd = fx.rnd, pick = (l) => l[Math.floor(rnd() * l.length) % l.length], r = (lo, hi) => lo + (hi - lo) * rnd();
  const any = (out, k = 1) => out.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(k * (0.4 + 0.6 * rnd()));

  // the side of a cloud of smoke towards the sun is bright, the other in its shade. off: where in the cloud, from its middle
  const shade = (off) => { const s = U.uSun.value, l = off.length() || 1; return 0.35 + 0.65 * Math.min(1, Math.max(0, 0.5 + 0.75 * (off.x * s.x + off.y * s.y + off.z * s.z) / l)); };

  // ---------- a gun goes off: a flash, a jet of fire, then smoke that rolls out and hangs ----------
  // p: the muzzle, n: which way it fires, s: how big a gun, who: 'player' or 'raider', ride: the ship's own speed, wait: seconds until it does,
  // tall: how far the ship stands above her guns (a big ship's smoke climbs higher)
  function muzzle(p, n, s, who, ride, wait = 0, tall = 3) {
    const F = FIRE[who] ?? FIRE.player, near = fx.cam.distanceTo(p) < 500, from = a.copy(p).addScaledVector(ride, wait), many = fx.many(from, 5);
    fx.glint(b.copy(from).addScaledVector(n, 0.7 * s), ride, { kind: GLOW, delay: wait, life: 0.13, size: 6.5 * s, to: 9.5 * s, color: [F[0] * 5 + 2, F[1] * 5 + 1.4, F[2] * 5 + 0.6] });
    // the air round it lights up: seen over the ship's own rail, when she's between you and her guns
    fx.glint(b.copy(from).addScaledVector(n, 4 * s).add({ x: 0, y: tall * 0.7, z: 0 }), ride, { kind: GLOW, delay: wait, life: 0.17, size: 9 * s + tall * 1.6, to: 11 * s + tall * 2.2, color: [F[0] * 0.95, F[1] * 0.9, F[2] * 0.7] });
    fx.glint(from, c.copy(ride).addScaledVector(n, 1), { kind: JET, delay: wait, life: 0.12, size: 1.5 * s, to: 9.5 * s, drag: 0.01, color: [F[0] * 11 + 3, F[1] * 11 + 1.6, F[2] * 9 + 0.5] });
    fx.lamp(b.copy(from).addScaledVector(n, 4 * s).add({ x: 0, y: tall, z: 0 }), { delay: wait, life: 0.24, power: 620 * s, color: [1, 0.35 + F[1] * 0.45, 0.1 + F[2]], who: who === 'raider' ? 1 : 0 }, ride);
    // burning powder thrown out, that goes over into smoke
    for (let i = 0; i < (near ? 2 : 1); i++) fx.puff(b.copy(from).addScaledVector(n, 0.8 * s), c.copy(ride).multiplyScalar(0.6).addScaledVector(n, r(26, 40) * s * (1 - i * 0.45)), { strip: BLAST, delay: wait, life: r(0.4, 0.6), from: 1.1 * s, to: 4.6 * s, drag: 6.5, rise: 0, thick: 0.9, heat: 1.0, cool: 0.7, color: 0.5, frames: [2, 28] });
    for (let i = 0; i < many; i++) {
      const k = (i + rnd() * 0.6) / many, sp = 2.5 + 13 * k * k + 6 * k;
      c.copy(ride).multiplyScalar(0.9).addScaledVector(n, sp * s).add(any(d, 1.2 + 2 * k));
      fx.puff(b.copy(from).addScaledVector(n, (0.5 + k) * s), c, { strip: i % 3 === 1 ? BLAST : POWDER, delay: wait + k * 0.03, life: r(3.6, 7), from: (1.3 + 1.1 * k) * s, to: r(8, 12) * s * (0.85 + 0.3 * k), drag: r(1.2, 1.6), rise: r(0.8, 2), thick: r(0.5, 0.8), sun: shade(d), heat: i % 3 === 1 ? 0 : 1.5 * (1 - k * 0.5), cool: 0.3, color: [0.86, 0.84, 0.82], frames: i % 3 === 1 ? [16, 46] : [2 + 6 * rnd(), 46], spin: 0.35 });
    }
    // and some that climbs, so the bank stands up over the rail
    if (near) for (let i = 0; i < 2; i++) { c.copy(ride).multiplyScalar(0.9).addScaledVector(n, r(5, 11) * s).add({ x: 0, y: r(1.6, 2.9) * tall, z: 0 }).add(any(d, 1.5)); fx.puff(b.copy(from).addScaledVector(n, 1.5 * s), c, { strip: i ? BLAST : POWDER, delay: wait + 0.05, life: r(3.4, 5.6), from: 2 * s, to: r(9, 13) * s, drag: r(1.2, 1.5), rise: r(1.4, 2.6), thick: r(0.42, 0.62), heat: i ? 0 : 1, cool: 0.3, color: [0.88, 0.86, 0.84], frames: i ? [16, 46] : [4, 46], sun: 1 }); }
    for (let i = 0; i < fx.many(from, 7); i++) fx.glint(from, c.copy(ride).addScaledVector(n, r(14, 60)).add(any(d, 9)), { kind: SPARK, delay: wait, life: r(0.25, 0.85), size: 0.05 * s, to: 0.035, drag: 2.2, fall: 7, color: times(HOT, r(6, 14)) });
  }

  // ---------- a blast: fire rolling up into dirty smoke, sparks, and a ring of pushed air ----------
  function blast(p, size, ride = STILL, o = {}) {
    const g = fx.gentle(p, size * 2.6), tint = o.tint ?? HOT;
    fx.glint(p, ride, { kind: GLOW, life: 0.22, size: size * 2.2, to: size * 3.4, color: times([tint[0] + 0.2, tint[1] + 0.12, tint[2] + 0.05], 7 * g) });
    fx.glint(p, ride, { kind: GLOW, life: 0.9, size: size * 2.4, to: size * 1.8, color: times(EMBER, 0.9) });
    if (o.ring !== false) fx.glint(p, ride, { kind: RING, life: 0.4, size: size * 0.6, to: size * 4.6, color: times(tint, 0.55 * g) });
    fx.lamp(p, { life: 0.55, power: size * size * 26 * (0.4 + 0.6 * g), color: [1, 0.5, 0.18] }, ride);
    const n = fx.many(p, 6);
    for (let i = 0; i < n; i++) { any(d, size * 0.32); fx.puff(b.copy(p).add(d), c.copy(ride).multiplyScalar(0.75).addScaledVector(d, r(2.2, 4.5)), { strip: BLAST, sun: shade(d), delay: i * 0.025, life: r(2.2, 3.4), from: size * 0.5, to: size * r(1.3, 2.0), drag: 2.4, rise: 2.6, thick: 0.97, heat: r(0.8, 1), cool: 6, color: r(0.13, 0.24), turn: r(-0.5, 0.5), spin: 0.12, frames: [0, 60] }); }
    for (let i = 0; i < fx.many(p, 4); i++) { any(d, size * 0.4); fx.puff(b.copy(p).add(d), c.copy(ride).multiplyScalar(0.45).addScaledVector(d, 2).add({ x: 0, y: 2, z: 0 }), { strip: POWDER, sun: shade(d), delay: 0.3 + i * 0.09, life: r(4, 7.5), from: size * 0.5, to: size * r(1.3, 2.1), drag: 1.6, rise: 1.6, thick: 0.72, heat: 0.7, cool: 0.6, color: [0.17, 0.15, 0.145], frames: [4, 60] }); }
    for (let i = 0; i < fx.many(p, 26); i++) fx.glint(p, c.copy(ride).add(any(d, size * r(3, 7))).add({ x: 0, y: size * 1.4, z: 0 }), { kind: SPARK, life: r(0.5, 1.7), size: 0.045 + size * 0.006, to: 0.045, drag: 1.3, fall: 8, color: times(rnd() < 0.3 ? HOT : EMBER, r(6, 15)) });
  }

  // pieces of timber thrown out from p round the way n, some leaving smoke behind
  function timber(p, n, ride, many, big, speed, smoking = 0) {
    for (let i = 0; i < many; i++) {
      c.copy(ride).multiplyScalar(0.8).addScaledVector(n, speed * r(0.3, 1)).add(any(d, speed * 0.7)).add({ x: 0, y: speed * 0.3 * rnd(), z: 0 });
      const len = big * r(0.35, 1.2), w = big * r(0.035, 0.10), life = r(1.6, 3.2) * (big > 2 ? 1.8 : 1);
      fx.chunk(p, c, { kind: WOOD, life, size: [w, len, w * r(0.5, 1.6)], drag: 0.3, color: pick(TIMBER) });
      if (i < smoking) for (let j = 0; j < 13; j++) { const t = 0.07 + j * 0.13; if (t > life * 0.95) break; fx.fly(b, p, c, t, 0.3); fx.puff(b, d.set(r(-0.5, 0.5), 0.6, r(-0.5, 0.5)), { strip: j < 3 ? BLAST : POWDER, delay: t, life: r(1.4, 2.4), from: 0.35 * big, to: big * r(0.9, 1.4), thick: 0.55 * (1 - j / 16), heat: j < 6 ? 1 : 0, cool: 0.5, color: [0.13, 0.12, 0.115], frames: [6, 58] }); }
    }
  }

  // ---------- a shot lands ----------
  // p: where, part: what it hit, v: the shot's way, s: its size, ride: the ship's speed, whose: 'player' or 'raider' (the ship that was hit), by: who fired
  function land(p, part, v, s, ride, whose, by) {
    const n = a.copy(v).normalize().multiplyScalar(-1), F = FIRE[by] ?? FIRE.player, k = s * 1.15;
    if (part === 'sails') { // rags of canvas, that flutter down; a puff of dust
      fx.glint(p, ride, { kind: GLOW, life: 0.12, size: 4 * k, to: 5 * k, color: times(F, 3.5) });
      for (let i = 0; i < 9; i++) { const z = r(0.35, 1.25) * k; fx.chunk(b.copy(p).add(any(d, 0.8 * k)), c.copy(ride).multiplyScalar(0.8).addScaledVector(n, -r(2, 12)).add(any(d, 6)), { kind: CLOTH, life: r(3, 5.5), size: [z, z, z * r(0.5, 1.1)], drag: 2.1, color: pick(CANVAS[whose] ?? CANVAS.player) }); }
      for (let i = 0; i < 2; i++) fx.puff(p, c.copy(ride).multiplyScalar(0.8).addScaledVector(n, -8 + i * 11).add(any(d, 2)), { life: r(1, 1.8), from: 0.7 * k, to: 3.4 * k, drag: 3, thick: 0.45, color: [0.7, 0.66, 0.58], frames: [8, 60] });
      for (let i = 0; i < 6; i++) fx.glint(p, c.copy(ride).addScaledVector(n, -r(5, 30)).add(any(d, 8)), { kind: SPARK, life: r(0.2, 0.5), size: 0.05 * k, drag: 2, fall: 5, color: times(F, 7) });
      return;
    }
    if (part === 'crystals') { // a ring of blue and gold, and shards of light
      const g = fx.gentle(p, 14 * k);
      fx.glint(p, ride, { kind: STAR, life: 0.42, size: 9 * k, to: 15 * k, color: [3.2 * g, 4.6 * g, 8 * g] });
      fx.glint(p, ride, { kind: GLOW, life: 0.3, size: 9 * k, to: 12 * k, color: [5 * g, 3.6 * g, 2.2 * g] });
      fx.glint(p, ride, { kind: RING, life: 0.45, size: 1.5 * k, to: 13 * k, color: [0.7, 1.5, 3.2] });
      fx.glint(p, ride, { kind: RING, delay: 0.07, life: 0.55, size: 1 * k, to: 19 * k, color: [1.3, 0.75, 0.25] });
      fx.lamp(p, { life: 0.4, power: 240 * k, color: [0.45, 0.65, 1] }, ride);
      for (let i = 0; i < 20; i++) { const z = r(0.07, 0.24) * k; fx.chunk(p, c.copy(ride).multiplyScalar(0.85).addScaledVector(n, r(0, 10)).add(any(d, r(8, 20))).add({ x: 0, y: 5, z: 0 }), { kind: SHARD, life: r(1.2, 2.6), size: [z, z * r(2.5, 5), z], drag: 0.6, color: pick(GEM) }); }
      for (let i = 0; i < 26; i++) fx.glint(p, c.copy(ride).add(any(d, r(8, 34))).add({ x: 0, y: 4, z: 0 }), { kind: rnd() < 0.25 ? STAR : SPARK, life: r(0.5, 1.6), size: rnd() < 0.25 ? 0.5 * k : 0.05 * k, to: 0.04, drag: 1.8, fall: 5, color: times(pick(GEM), r(5, 12)) });
      return;
    }
    // timber: a scorching flash, splinters, sparks and a burst of dirty smoke
    fx.glint(p, ride, { kind: GLOW, life: 0.12, size: 6 * k, to: 9 * k, color: [F[0] * 4 + 3, F[1] * 4 + 2, F[2] * 4 + 1] });
    fx.lamp(b.copy(p).addScaledVector(n, 1.5), { life: 0.22, power: 130 * k, color: [1, 0.5, 0.2] }, ride);
    for (let i = 0; i < 2; i++) fx.puff(b.copy(p).addScaledVector(n, 1.1 + i * 0.6), c.copy(ride).addScaledVector(n, 4 + i * 6).add(any(d, 3)), { strip: BLAST, life: r(0.8, 1.3), from: 1.8 * k, to: 7 * k, drag: 1.6, rise: 2, thick: 0.95, heat: 0.95, cool: 2, color: 0.2, frames: [2, 40], turn: r(-0.6, 0.6) });
    for (let i = 0; i < fx.many(p, 4); i++) fx.puff(b.copy(p).addScaledVector(n, 1), c.copy(ride).addScaledVector(n, r(1, 9)).add(any(d, 3)), { sun: shade(d), life: r(2.4, 4.6), from: 1.6 * k, to: r(6, 9.5) * k, drag: 1.3, rise: 1.4, thick: 0.78, heat: 0.6, cool: 0.3, color: [0.27, 0.235, 0.21], frames: [3, 58] });
    for (let i = 0; i < fx.many(p, 15); i++) fx.glint(p, c.copy(ride).addScaledVector(n, r(4, 26)).add(any(d, r(6, 22))), { kind: SPARK, life: r(0.3, 1.1), size: 0.055 * k, to: 0.03, drag: 1.7, fall: 9, color: times(HOT, r(6, 15)) });
    timber(p, n, ride, fx.many(p, 12), 1.25 * k, 17);
  }

  // a column of water thrown up, that falls back as spray: s, about a third of its height in metres; ring: how much runs out over the sea
  function water(p, s, ring = 0) {
    const white = [1.25, 1.3, 1.34], S = U.uSunCol.value, A = U.uAmbUp.value, wet = [S.x * 0.3 + A.x * 0.8, S.y * 0.3 + A.y * 0.8, S.z * 0.3 + A.z * 0.8], n = fx.many(p, 13);
    for (let i = 0; i < n; i++) { const k = i / n, o = rnd() * 6.28, w = s * 0.55 * k; fx.puff(d.set(p.x + Math.cos(o) * w, p.y, p.z + Math.sin(o) * w), c.set(Math.cos(o) * s * 0.7 * k, s * r(2.6, 3.8) * (1.08 - k * 0.8), Math.sin(o) * s * 0.7 * k), { strip: i % 2 ? POWDER : BLAST, delay: k * 0.12, life: r(1.7, 2.9) + s * 0.05, from: s * 0.45, to: s * r(1.1, 1.8), drag: 1.25, rise: -s * 1.5 - 5, thick: 0.92, color: white, frames: [6, 46], long: -r(1.5, 2.4), turn: r(-1, 1) }); }
    for (let i = 0; i < fx.many(p, 34); i++) { const o = rnd() * 6.28, w = r(0.15, 1.1); fx.glint(p, c.set(Math.cos(o) * s * w, s * r(1.6, 4.2), Math.sin(o) * s * w), { kind: SPARK, life: r(1, 2.2) + s * 0.04, size: r(0.05, 0.12) + s * 0.008, to: 0.03, drag: 0.5, fall: 9.8, color: wet }); }
    if (ring) for (let i = 0; i < 12; i++) { const o = (i / 12) * 6.28 + rnd() * 0.3; fx.puff(p, c.set(Math.cos(o) * s * 2.2, 1.2, Math.sin(o) * s * 2.2), { delay: 0.08, life: r(3, 5), from: s * 0.4, to: s * r(1.2, 1.7), drag: 1.5, rise: -0.2, thick: 0.55, color: white, frames: [14, 48] }); }
  }
  // a shot goes into the sea or the ground
  function splash(p, s, ground) {
    const at = b.copy(p).setY(Math.max(0, ground) + 0.3).clone(); if (ground <= 0.5) { water(at, 3 * s); return; }
    for (let i = 0; i < 6; i++) fx.puff(at, c.set(r(-1.6, 1.6), r(3, 11), r(-1.6, 1.6)), { life: r(1.4, 2.6), from: 0.9 * s, to: r(4, 7) * s, drag: 1.5, rise: -1, thick: 0.8, color: [0.48, 0.38, 0.27], frames: [6, 50] });
  }

  // ---------- damage: smoke, then flames licking from the hull, embers streaming aft; then going down ----------
  const wrecks = new WeakMap(); let nth = 1;
  // the places on a hull that burn: along both sides at the gun deck and on the deck itself, the same for a ship every time
  function wreck(flyer) {
    const ship = flyer.ship, own = wrecks.get(flyer); if (own && own.ship === ship) return own;
    const R = ship.recipe, H = ship.hull, L = R.length, q = dice(977 * nth++), pts = [], n = Math.round(6 + L * 0.2);
    for (let i = 0; i < n; i++) {
      const z = R.hull.stern + (R.hull.bow - R.hull.stern) * (0.12 + 0.76 * ((i * 0.618 + q() * 0.12) % 1)), side = i % 3 === 2 ? 0 : i % 2 ? 1 : -1, half = H.deckHalf(z);
      const p = side ? V().set(...H.at(z, 0.12 + 0.3 * q(), side)) : V().set((q() - 0.5) * half, H.deckY(z) + 0.1, z);
      if (side) p.x += side * 0.12; pts.push({ p, side, size: (0.7 + 0.7 * q()) * (1.5 + L * 0.085), at: 0.28 + 0.72 * (i / n), f: q() * 32, m: q() < 0.5 });
    }
    const w = { ship, pts, smoke: 0, ember: 0, chain: 0, next: 0, hitSea: false, last: false, seed: q }; wrecks.set(flyer, w); return w;
  }
  const lean = V(), at = V(), axis = V();
  function burn(flyer, dt) {
    const f = flyer.frac('hull'), down = flyer.down, k = down ? (down.why === 'hull' ? 1 : 0.55) : Math.max(0, (0.62 - f) / 0.62), old = wrecks.get(flyer);
    if (old && !down) { old.chain = 0; old.next = 0; old.hitSea = false; old.last = false; }
    if (k <= 0) return;
    const W = wreck(flyer), R = flyer.ship.recipe, L = R.length, M = flyer.ship.body.matrixWorld, sp = flyer.velocity, far = fx.cam.distanceTo(flyer.pos);
    if (W.hitSea && down) return;
    lean.copy(WIND).sub(sp).multiplyScalar(0.03); const ll = lean.length(); if (ll > 1.1) lean.multiplyScalar(1.1 / ll); axis.copy(UP).add(lean).normalize();
    // flames, once she's under a third or so; more places catch as it gets worse
    const heat = down ? 1 : Math.max(0, (k - 0.3) / 0.7); let lit = 0, sx = 0, sy = 0, sz = 0;
    for (const P of W.pts) {
      const on = Math.min(1, Math.max(0, (heat - P.at * 0.85) * 5)); if (on <= 0) continue;
      at.copy(P.p).applyMatrix4(M); lit++; sx += at.x; sy += at.y; sz += at.z;
      const z = P.size * (0.55 + 0.45 * on) * (down ? 1.35 : 1), wob = 0.85 + 0.15 * Math.sin(fx.now * 9 + P.f);
      if (far < 1600) {
        fx.flame(at, z * 1.7, P.f + fx.now * 22, on, 0.74 * wob, axis, 1.3, P.m);
        if (far < 700) fx.flame(b.copy(at).addScaledVector(axis, z * 0.12).add({ x: 0.25 * z * (P.m ? 1 : -1), y: 0, z: 0.2 * z }), z * 1.2, P.f + 13 + fx.now * 27, on, 0.62, axis, 1.2, !P.m);
      }
      fx.shine(b.copy(at).addScaledVector(axis, z * 0.5), UP, GLOW, 0.6 * on * wob, 0.17 * on * wob, 0.03 * on, z * 3.6, z * 3.6);
    }
    if (lit) fx.lamp(at.set(sx / lit, sy / lit + L * 0.05, sz / lit), { life: 0.07, power: (40 + L * 6) * heat * (0.8 + 0.2 * Math.sin(fx.now * 23) + 0.15 * Math.sin(fx.now * 37)), color: [1, 0.42, 0.12] });
    // smoke: thin and grey at first, then thick and black with the fire's light at its foot
    W.smoke -= dt;
    if (W.smoke <= 0) {
      W.smoke = (down ? 0.055 : 0.13 - 0.08 * k) / Math.max(0.35, fx.detail) * (far > 900 ? 1.8 : 1);
      const P = W.pts[Math.floor(rnd() * Math.max(2, Math.min(W.pts.length, W.pts.length * k * 1.1)))]; at.copy(P.p).applyMatrix4(M).addScaledVector(axis, P.size * 0.7);
      const dark = 0.34 - 0.27 * k, z = down ? L * 0.12 + 1 : L * 0.055 + 0.9;
      fx.puff(at, c.copy(sp).multiplyScalar(down ? 0.25 : 0.4).add({ x: r(-1, 1), y: 3 + 3 * k, z: r(-1, 1) }), { life: down ? r(7, 12) : r(2.6, 4.6) + 2 * k, from: z, to: down ? L * r(0.4, 0.62) + 5 : L * (0.13 + 0.17 * k) + 3, drag: 0.9, rise: 2.2 + 1.5 * k, thick: down ? 0.85 : 0.3 + 0.5 * k, heat: heat > 0 ? 0.9 * heat : 0, cool: 0.45, color: [dark, dark * 0.93, dark * 0.9], frames: [5, 60], spin: 0.3 });
    }
    W.ember -= dt;
    if (W.ember <= 0 && heat > 0 && lit && far < 1200) {
      W.ember = (down ? 0.02 : 0.07) / fx.detail; const P = pick(W.pts); at.copy(P.p).applyMatrix4(M);
      fx.glint(at, c.copy(sp).multiplyScalar(0.7).add(any(d, 3)).add({ x: 0, y: r(2, 6), z: 0 }), { kind: SPARK, life: r(0.8, 2.2), size: r(0.035, 0.07), to: 0.05, drag: 1.1, fall: -2.5, color: times(EMBER, r(4, 12)) });
    }
    if (down) fall(flyer, W, dt, L, M);
  }

  // going down: blasts run along the hull, then the magazine; she trails wreckage, and ends in the sea or on the ground
  function fall(flyer, W, dt, L, M) {
    const t = flyer.down.t, dead = flyer.down.why === 'crystals', sp = flyer.velocity;
    if (t >= W.next && W.chain < (dead ? 5 : 9)) {
      const i = W.chain++; W.next = t + (i === 0 ? 0.32 : r(0.36, 0.75));
      const P = W.pts[(i * 5 + 1) % W.pts.length]; at.copy(P.p).applyMatrix4(M); const p = at.clone();
      if (dead) land(p.setY(p.y + L * 0.1), 'crystals', c.set(r(-1, 1), -0.4, r(-1, 1)), 0.6 + L * 0.03, sp, 'raider', 'player');
      if (!dead || i % 2) { blast(p, (i === 0 ? 0.27 : r(0.15, 0.24)) * L + 2, sp, { ring: false }); timber(p, d.set(P.side || r(-1, 1), 0.7, r(-0.5, 0.5)).normalize().clone(), sp, fx.many(p, 7), 1.2 + L * 0.05, 19, i % 2 ? 1 : 2); }
      if (!dead && i === 5) magazine(flyer, L, sp);
    }
    // burning wreckage falling away
    if (rnd() < dt * 1.5) { at.copy(pick(W.pts).p).applyMatrix4(M); timber(at.clone(), d.set(r(-1, 1), 0.2, r(-1, 1)).clone(), sp, 1, 1 + L * 0.05, 7, 1); }
    const ground = heightAt(flyer.pos.x, flyer.pos.z);
    if (flyer.pos.y < Math.max(0, ground) + L * 0.06) { W.hitSea = true; crash(flyer.pos, L, ground, sp); }
    else if (t > 15.7 && !W.last) { W.last = true; blast(flyer.pos.clone(), L * 0.5 + 2, sp, dead ? { tint: [0.5, 0.75, 1] } : {}); timber(flyer.pos.clone(), UP, sp, 16, 1.5 + L * 0.06, 24, 5); }
  }
  function magazine(flyer, L, sp) {
    const p = flyer.pos.clone(); p.y += 1; blast(p, L * 0.42 + 3, sp); timber(p, UP, sp, fx.many(p, 16), 1.5 + L * 0.06, 26, 6);
    for (let i = 0; i < 6; i++) fx.chunk(p, c.copy(sp).add(any(d, 16)).add({ x: 0, y: 7, z: 0 }), { kind: CLOTH, life: r(5, 8), size: [r(1, 2.6), 1.6, r(1, 2.4)], drag: 1.6, color: pick(CANVAS.raider) });
  }
  function crash(pos, L, ground, sp) {
    const wet = ground <= 0.5, p = pos.clone().setY(Math.max(0, ground) + 0.5);
    if (wet) {
      water(p, L * 0.42 + 3, 1);
    } else {
      blast(p.clone().setY(p.y + L * 0.12), L * 0.55 + 3, STILL); timber(p, UP, STILL, 14, 1.5 + L * 0.05, 22, 5);
      for (let i = 0; i < 10; i++) { const o = (i / 10) * 6.28; fx.puff(p, c.set(Math.cos(o) * L * 0.7, L * 0.12, Math.sin(o) * L * 0.7), { delay: 0.05, life: r(4, 7), from: L * 0.15, to: L * r(0.5, 0.8), drag: 1.4, rise: 0.6, thick: 0.75, color: [0.46, 0.36, 0.25], frames: [6, 60] }); }
    }
    // and what's left smokes on for a while
    for (let i = 0; i < 26; i++) fx.puff(b.copy(p).add({ x: r(-0.15, 0.15) * L, y: 1, z: r(-0.15, 0.15) * L }), c.set(0, 5, 0), { delay: 0.6 + i * 0.3, life: r(6, 9), from: L * 0.1, to: L * r(0.4, 0.6), drag: 0.6, rise: 4.5, thick: 0.75, heat: wet ? 0 : 0.8, cool: 0.6, color: [0.09, 0.085, 0.085], frames: [6, 60] });
  }

  const api = { fx, muzzle, land, blast, timber, splash, burn, crash };
  made.set(scene, api);
  return api;
}
