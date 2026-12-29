// guns.js: a ship's guns as the game sees them. Every gun fires from where it really sits on the model, in the
// direction it really points, and only tilts a little; the camera's direction picks which battery fires (bow,
// port broadside, starboard broadside or stern), and the shots are glowing crystal bolts that take time to fly.
import * as THREE from 'three';
import { makeBattle, FIRE } from '../look/fx-battle.js';
import { makeTrails, lagOf } from '../look/fx-trails.js';
import { GLOW, SPARK, STAR } from '../look/fx.js';
import { heightAt } from '../look/land.js';
import { emit } from './events.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Long-focus chasers are fast, light and accurate; short-focus broadsides are heavy, slower and spread a little
export const KINDS = {
  chaser: { speed: 430, damage: 28, reload: 1.1, yaw: 0.62, pitch: 0.26, spread: 0.002, life: 3.2, size: 1 },
  broadside: { speed: 320, damage: 55, reload: 2.6, yaw: 0.75, pitch: 0.16, spread: 0.012, life: 2.6, size: 1.35 },
};

// Where each gun's muzzle is on a built ship (its own frame), and which way it points
export function gunsOf(ship) {
  const R = ship.recipe, hull = ship.hull, B = { bow: [], stern: [], port: [], starboard: [] };
  for (const g of R.bowGuns ?? []) B.bow.push({ p: V(g.x, g.y, g.z + g.len + 0.35), d: V(0, 0, 1), kind: 'chaser' });
  for (const g of R.swivels ?? []) { const sx = Math.sign(g.x); (sx > 0 ? B.port : B.starboard).push({ p: V(g.x + sx * (g.len + 0.3), g.y + R.rail.h * 0.9, g.z), d: V(sx, 0, 0), kind: 'chaser' }); }
  for (const g of R.sternGuns ?? []) {
    const z = g.port ? hull.zs + 0.3 - g.len - 0.15 : g.z - g.len - 0.15;
    B.stern.push({ p: V(g.x, g.y, z), d: V(0, 0, -1), kind: 'chaser' });
  }
  if (R.ports) for (const side of [1, -1]) for (const y of [].concat(R.ports.y)) for (const z of R.ports.z) {
    const t = hull.tAt(z, y), p = hull.at(z, t, side), n = hull.normal(z, t, side);
    // the guns sit level in their ports, pointing straight out from the side (the hull itself curves away below)
    (side > 0 ? B.port : B.starboard).push({ p: V(...p).addScaledVector(n, 0.75 * R.ports.h), d: n.clone().setY(0).normalize(), kind: 'broadside' });
  }
  return B;
}

// Which battery faces a direction, given the angle between it and the bow (radians, + towards port)
export function batteryFor(rel) {
  const a = Math.atan2(Math.sin(rel), Math.cos(rel));
  if (Math.abs(a) < 0.87) return 'bow';
  if (Math.abs(a) > 2.27) return 'stern';
  return a > 0 ? 'port' : 'starboard';
}
export const BATTERY_NAMES = { bow: 'Bow guns', stern: 'Stern guns', port: 'Port broadside', starboard: 'Starboard broadside' };

// Where to aim to hit a moving ship: a bolt takes on its ship's speed when fired, so it's where the target will be
// relative to the shooter when the bolt gets there, raised a little for the bolt's slow fall (G below)
const G = 9.8 * 0.15;
export function intercept(from, shooterVel, target, targetVel, speed) {
  const rel = targetVel.clone().sub(shooterVel), p = target.clone();
  let t = 0;
  for (let i = 0; i < 3; i++) { t = p.distanceTo(from) / speed; p.copy(target).addScaledVector(rel, t); }
  p.y += 0.5 * G * t * t;
  return p;
}

// Turn `want` towards `axis` until it's inside the gun's swing (yaw) and tilt (pitch), measured in the gun's own frame
export function clampToArc(want, axis, yawMax, pitchMax) {
  const f = axis.clone().setY(0).normalize(), side = new THREE.Vector3(-f.z, 0, f.x); // side: f turned a quarter
  const h = want.clone().setY(0);
  const yaw = Math.max(-yawMax, Math.min(yawMax, Math.atan2(h.dot(side), h.dot(f))));
  const base = Math.atan2(axis.y, Math.hypot(axis.x, axis.z));
  const pitch = base + Math.max(-pitchMax, Math.min(pitchMax, Math.atan2(want.y, Math.hypot(want.x, want.z)) - base));
  const horiz = f.multiplyScalar(Math.cos(yaw)).addScaledVector(side, Math.sin(yaw));
  return horiz.multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch)).normalize();
}

// All the bolts in flight, for every ship. The Captain's burn gold, the raiders' red: a white-hot core in a coloured
// glow, with a thread of vapour behind (src/look/fx-trails.js). What a gun going off and a shot landing look like is in
// src/look/fx-battle.js
export const BOLT_COLORS = { player: 0xffb347, raider: 0xff4636 };
export function makeBolts(scene, max = 400) {
  const battle = makeBattle(scene), { fx } = battle, trails = makeTrails(fx);
  const bolts = [], STILL = V(0, 0, 0), at = V(0, 0, 0), dir = V(0, 0, 0);
  const lin = (color) => { const c = new THREE.Color(color); return [c.r * 6, c.g * 6, c.b * 6]; };
  // one loose spark (p, v, seconds, metres across, colour)
  const spark = (p, v, life, size, color) => fx.glint(p, v, { kind: GLOW, life, size, to: size * 0.6, color: lin(color) });
  // kind: 'chaser' or 'broadside', or a ship's own version of one (its parts change the numbers: see makeGunnery)
  // late: how many seconds after the others this gun is seen to go off (the shot itself leaves at once); tall: how far she stands above her guns
  function fire(from, dir, kind, owner, inherit, late = 0, tall = 3) {
    if (bolts.length >= max) return;
    const K = typeof kind === 'string' ? KINDS[kind] : kind, color = new THREE.Color(BOLT_COLORS[owner] ?? BOLT_COLORS.player);
    const d = dir.clone().add(V((Math.random() - 0.5) * K.spread * 2, (Math.random() - 0.5) * K.spread * 2, (Math.random() - 0.5) * K.spread * 2)).normalize();
    const n = d.clone(), b = { p: from.clone(), prev: from.clone(), v: d.multiplyScalar(K.speed).add(inherit ?? STILL), life: K.life, K, owner, color, late, age: 0, seen: from.clone() };
    b.trail = trails.add(from, b.v, K.life, FIRE[owner] ?? FIRE.player, K.size, late);
    bolts.push(b);
    battle.muzzle(from, n, K.size, owner, inherit ?? STILL, late, tall);
  }
  // a plain burst of light and sparks
  function burst(p, color = 0xffc070, n = 26, power = 1) {
    const c = lin(color); fx.glint(p, STILL, { kind: GLOW, life: 0.3, size: 7 * power, to: 10 * power, color: c });
    for (let i = 0; i < n; i++) fx.glint(p, at.set(fx.rnd() - 0.5, fx.rnd() - 0.3, fx.rnd() - 0.5).normalize().multiplyScalar(12 + fx.rnd() * 30 * power), { kind: SPARK, life: 0.5 + fx.rnd() * 0.8, size: 0.06, drag: 1.5, fall: 6, color: c });
  }
  // move everything; `hit(bolt, a, b)` is asked for each bolt's path this frame and returns true when it hit something
  function update(dt, hit) {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.prev.copy(b.p); b.v.y -= G * dt; b.p.addScaledVector(b.v, dt); b.life -= dt; b.age += dt;
      if (b.life <= 0 || b.p.y < 0) { if (b.p.y < 0) battle.splash(b.p, b.K.size, 0); trails.end(b.trail); bolts.splice(i, 1); continue; }
      if (hit(b, b.prev, b.p)) { trails.end(b.trail); bolts.splice(i, 1); }
    }
    for (const b of bolts) {
      // a shot that goes into a hillside throws up earth once
      if (!b.earth && b.p.y < 1500) { const h = heightAt(b.p.x, b.p.z); if (h > 0 && b.p.y < h) { b.earth = true; battle.splash(b.p, b.K.size, h); trails.end(b.trail); } }
      if (b.age < b.late || b.earth) continue;
      // past the Captain by a whisker: a ring of torn air, and a whistle for whoever makes sounds
      if (b.owner === 'raider' && !b.passed && fx.captain) { const r = fx.captain.L * 0.5 + 14; if (b.p.distanceToSquared(fx.captain.pos) < r * r) { b.passed = true; emit('whistle', { at: b.p.clone(), owner: b.owner }); } }
      const F = FIRE[b.owner] ?? FIRE.player, s = b.K.size, lag = lagOf(b.age, b.late); dir.copy(b.v).normalize(); at.copy(b.p).addScaledVector(b.v, -lag); b.seen.copy(at);
      const len = Math.min(1, (b.age - b.late) * 12) * s;
      fx.shine(at, b.v, SPARK, F[0] * 9, F[1] * 9, F[2] * 9, 0.34 * s, 0.034 * len);  // the coloured fire round it
      fx.shine(at, b.v, SPARK, 15, 12.5, 9.5, 0.13 * s, 0.017 * len);                  // the white-hot shot itself
      fx.shine(at, b.v, GLOW, F[0] * 3.4 + 0.3, F[1] * 3.4 + 0.12, F[2] * 3.4 + 0.06, 3.9 * s, 3.9 * s);
      if (b.K.size > 1.3) fx.shine(at, b.v, STAR, F[0] * 1.6, F[1] * 1.6, F[2] * 1.6, 3.4 * s, 3.4 * s);
    }
  }
  // a shot landed on part of a ship (its speed, and whose it is)
  const land = (p, part, b, ride, whose) => battle.land(p, part, b.v, b.K.size, ride ?? STILL, whose, b.owner);
  return { fire, update, burst, spark, bolts, land, battle, fx };
}

// A ship's guns as its parts and skills make them: damage, reload, range (the bolt's speed), how far they tilt and
// swing, and how big the bolt is. m: multipliers (progress.js `effects`); size: heavy shot's bigger bolts
export function kindsFor(m = {}, size = 1) {
  const out = {};
  for (const [k, K] of Object.entries(KINDS)) out[k] = { ...K, kind: k, damage: K.damage * (m.damage ?? 1), reload: K.reload * (m.reload ?? 1),
    speed: K.speed * (m.range ?? 1), pitch: K.pitch * (m.pitch ?? 1), yaw: K.yaw * (m.swing ?? 1), size: K.size * size };
  return out;
}

// A ship's gunnery: reload clocks per battery, and firing the battery that faces the aim point.
// `slow` stretches the reload (the raiders' crews are slower than the Captain's); `mods` are the ship's own numbers
// (kindsFor); `haste` speeds the reload for a while (the Double Shot ability)
export function makeGunnery(ship, slow = 1, mods = {}, size = 1) {
  const B = gunsOf(ship), ready = { bow: 0, stern: 0, port: 0, starboard: 0 };
  const world = new THREE.Vector3(), dirW = new THREE.Vector3(), nm = new THREE.Matrix3();
  let K = kindsFor(mods, size);
  // the guns of a side are seen to go off one after another, from the stern forwards, a little unevenly
  // (only seen: see lagOf). That way round, sailing on, their smoke makes one long bank
  const order = {}; for (const b in B) { const by = B[b].map((g, i) => i).sort((x, y) => B[b][x].p.z - B[b][y].p.z || y - x); order[b] = by.reduce((o, i, n) => { o[i] = n; return o; }, []); }
  const lateness = (b, i) => (B[b].length < 2 ? 0 : (order[b][i] / (B[b].length - 1)) * Math.min(0.36, 0.035 * B[b].length) + ((i * 7) % 5) * 0.004);
  const reload = (b) => (B[b][0] ? K[B[b][0].kind].reload * slow : 1);
  return {
    B, ready, reload, haste: 1,
    setMods(m = {}, sz = 1) { K = kindsFor(m, sz); },
    get kinds() { return K; },
    count: (b) => B[b].length,
    update(dt) { for (const k in ready) ready[k] = Math.max(0, ready[k] - dt * this.haste); },
    // the middle gun of a battery, in the world: where it is, which way it points, and its kind
    muzzle(b) {
      const g = B[b][B[b].length >> 1]; if (!g) return null;
      nm.getNormalMatrix(ship.body.matrixWorld);
      return { p: g.p.clone().applyMatrix4(ship.body.matrixWorld), d: g.d.clone().applyMatrix3(nm).normalize(), K: K[g.kind] };
    },
    // can battery b reach this point? (inside its swing and tilt, and its range)
    reaches(b, aim) {
      const m = this.muzzle(b); if (!m) return false;
      const want = aim.clone().sub(m.p), dist = want.length(); want.normalize();
      return dist < m.K.speed * m.K.life * 0.92 && want.angleTo(clampToArc(want, m.d, m.K.yaw, m.K.pitch)) < 0.02;
    },
    // fire battery b at the aim point (world); returns how many guns fired
    fire(b, aim, bolts, owner, inherit) {
      if (ready[b] > 0 || !B[b].length) return 0;
      ship.root.updateWorldMatrix(true, true); // where the ship is now, not where it was last drawn
      nm.getNormalMatrix(ship.body.matrixWorld);
      B[b].forEach((g, i) => {
        world.copy(g.p).applyMatrix4(ship.body.matrixWorld);
        dirW.copy(g.d).applyMatrix3(nm).normalize();
        const k = K[g.kind], want = aim.clone().sub(world).normalize();
        bolts.fire(world, clampToArc(want, dirW, k.yaw, k.pitch), k, owner, inherit, lateness(b, i), ship.recipe.length * 0.1);
      });
      ready[b] = reload(b);
      return B[b].length;
    },
  };
}
