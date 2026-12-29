// flight.js: how a ship flies, the Captain's and the raiders' alike. How fast it goes, how tight it turns and how
// quickly it climbs all come from its stats in docs/ships.md (src/ships/index.js), so each class feels different:
//   top speed = 14 + 3.2 m/s per point of speed   (the Cutter's 10 is 46 m/s, about 165 km/h)
//   turning   = 0.06 + 0.028 radians a second per point   (the Skiff's 10 turns a full circle in 18 seconds)
//   climbing  = 3 + 2.1 m/s per point
// and damage takes its toll (docs/ships.md, "What the stats mean"):
//   torn sails slow the ship and make it turn badly
//   cracked crystals make it climb badly and sink, and at zero force it down out of the fight
//   at zero hull it goes down
//
// Nobody can fly into the land (Chris, December 29). Every ship keeps LOWEST metres above the ground or the sea, about
// treetop height with the ship itself between, and lifts over mountains by herself: she looks along her course and
// starts to climb in good time, as steeply as it takes, slowing down if the slope is steeper than she can manage. The
// Captain keeps the wheel and can turn away, or fly higher, at any moment.
import * as THREE from 'three';
import { THINNING, heightAt } from './world.js';

export const LOWEST = 100;      // metres above the ground: about 330 ft
const CLEAR = 125;              // the height she makes for over a rise, so she doesn't skim every bump
const LOOK = [0, 60, 140, 240, 360, 500, 660, 840, 1040, 1260, 1500]; // how far ahead she looks, in metres
const RISE = 34;                // the fastest she is ever lifted, in metres a second
// tall things standing on the land (places.js): she flies over them as if they were hills, except from well below one
// that floats, where she is kept under it
let tall = [];
export function setTall(sites) { tall = sites.filter((s) => s.base != null || s.top - Math.max(0, heightAt(s.x, s.z)) > 70).map((s) => ({ x: s.x, z: s.z, r: s.r + 25, top: s.top, base: s.base })); }
let py = 1e9; // the height of the ship that's asking
function ground(x, z) {
  let h = Math.max(0, heightAt(x, z));
  for (const s of tall) {
    const dx = x - s.x, dz = z - s.z, d2 = dx * dx + dz * dz;
    // (LOWEST metres above every tip would be far too much: half that is clear of the flags)
    if (d2 < s.r * s.r && s.top - LOWEST * 0.5 > h && !(s.base != null && py < s.base)) h = s.top - LOWEST * 0.5;
  }
  return h;
}
// How the land ahead asks her to fly: { rise: the climb it needs, in m/s; over: her height above the ground here; }
const ahead = { rise: -1e9, over: 0, slow: 1 };
export function lookAhead(pos, heading, turning, speed) {
  const v = Math.max(speed, 6); let x = pos.x, z = pos.z, rise = -1e9, last = 0;
  py = pos.y; ahead.over = pos.y - ground(x, z);
  for (const d of LOOK) {
    // along the curve she is flying, not only straight on
    const step = d - last, h = heading - turning * Math.min(d / v, 8) * 0.5; last = d;
    x += Math.sin(h) * step; z += Math.cos(h) * step;
    const up = ground(x, z) + CLEAR - pos.y;
    if (up > 0 || d < 100) rise = Math.max(rise, up / Math.max(d / v, 1.6)); // metres to gain, over the seconds until she is there
  }
  ahead.rise = rise; ahead.slow = rise > RISE * 0.8 ? Math.max(0.25, RISE * 0.8 / rise) : 1;
  return ahead;
}

export function handling(st) {
  return { vmax: 14 + 3.2 * st.speed, turn: 0.06 + 0.028 * st.turning, climb: 3 + 2.1 * st.climbing };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// `pace` scales top speed (the raiders sail a little slower than the Captain). `mods` are the multipliers from the
// Captain's parts, skills and tuning (progress.js `effects`): on full health, speed, turning and climbing.
export function makeFlyer(ship, stats, start, pace = 1, mods = {}) {
  const H = handling(stats);
  const full = { hull: stats.hull, sails: stats.sails, crystals: stats.crystals };
  const s = {
    ship, stats, H, full, health: { ...full }, mods: {}, boost: { speed: 1, turn: 1, accel: 1 },
    shield: 1, // what share of a hit's damage gets through (the Sunstone Ward lowers it)
    pos: start.pos.clone(), heading: start.heading, speed: H.vmax * 0.45 * pace, sail: 0.5, vy: 0, turn: 0, climb: 0,
    velocity: new THREE.Vector3(),
    lifted: false, // the land ahead is lifting her
    down: null, // how it's going down, once it is: 'hull' or 'crystals', and for how long
    aimY: 0, // how far below its deck to aim at it (the middle of its hull)
  };
  // never put down inside a hill or a castle
  const clearOf = () => { py = 1e9; s.pos.y = Math.min(THINNING, Math.max(s.pos.y, ground(s.pos.x, s.pos.z) + LOWEST + 40)); };
  clearOf();
  s.aimAt = () => s.pos.clone().setY(s.pos.y + s.aimY);
  // new parts, skills or tuning: the handling and full health change, and the ship keeps the same share of each
  s.setMods = (m = {}) => {
    s.mods = m;
    const base = handling(stats);
    H.vmax = base.vmax * (m.speed ?? 1); H.turn = base.turn * (m.turn ?? 1); H.climb = base.climb * (m.climb ?? 1);
    for (const k of ['hull', 'sails', 'crystals']) {
      const f = s.health[k] / full[k];
      full[k] = stats[k] * (m[k] ?? 1); s.health[k] = full[k] * f;
    }
  };
  ship.root.rotation.order = 'YXZ';
  s.frac = (k) => s.health[k] / full[k];
  s.crew = () => Math.ceil(stats.crew * s.frac('hull')); // the crew falls with the hull
  s.forward = () => new THREE.Vector3(Math.sin(s.heading), 0, Math.cos(s.heading));
  s.repair = (k) => { for (const p in full) s.health[p] = Math.min(full[p], s.health[p] + full[p] * k); };
  s.hit = (part, damage) => {
    if (s.down) return;
    s.health[part] = Math.max(0, s.health[part] - damage * s.shield);
    if (s.health.hull <= 0) s.down = { why: 'hull', t: 0, roll: Math.random() < 0.5 ? -1 : 1 };
    else if (s.health.crystals <= 0) s.down = { why: 'crystals', t: 0, roll: Math.random() < 0.5 ? -1 : 1 };
  };

  // c: turn (-1 port .. 1 starboard), climb (-1 .. 1), and either sail (a rate, from the keys) or sailTo (set outright)
  s.update = (dt, c) => {
    if (s.down) return sink(dt);
    const sf = s.frac('sails'), cf = s.frac('crystals');
    const vmax = H.vmax * pace * (0.3 + 0.7 * sf) * s.boost.speed, turnRate = H.turn * (0.45 + 0.55 * sf) * s.boost.turn, climbRate = H.climb * (0.25 + 0.75 * cf);
    s.sail = c.sailTo != null ? clamp(c.sailTo, 0, 1) : clamp(s.sail + (c.sail ?? 0) * dt * 0.5, 0, 1);
    const land = lookAhead(s.pos, s.heading, s.turn * turnRate, s.speed);
    const target = s.sail * vmax * land.slow;
    s.speed += (target - s.speed) * (1 - Math.exp(-dt * (target > s.speed ? 0.35 * s.boost.accel : land.slow < 1 ? 1.4 : 0.6)));
    // controls are eased in, the way a heavy ship answers its wheel
    s.turn += ((c.turn ?? 0) - s.turn) * (1 - Math.exp(-dt * 3));
    s.climb += ((c.climb ?? 0) - s.climb) * (1 - Math.exp(-dt * 2.5));
    const grip = 0.35 + 0.65 * Math.min(1, s.speed / (H.vmax * 0.3));
    s.heading -= s.turn * turnRate * grip * dt;
    // lift fades in the thin air near the Thinning, sooner with cracked crystals, and a badly cracked set sinks
    const ceiling = 200 + (THINNING - 200) * (0.3 + 0.7 * cf);
    let want = s.climb * climbRate;
    if (want > 0) want *= clamp((ceiling - s.pos.y) / 400, 0, 1);
    want -= Math.max(0, 0.5 - cf) * 10;
    // the land: going down is eased off near the lowest height, and a rise ahead lifts her whatever the wheel says
    const over = land.over;
    if (want < 0) want *= clamp((over - LOWEST) / 60, 0, 1);
    const lift = Math.min(RISE, land.rise);
    s.lifted = lift > want + 0.5 && lift > 1; // the land is flying her (main.js tells the Captain)
    if (lift > want) want = lift;
    s.vy += clamp((want - s.vy) * (1 - Math.exp(-dt * 2.2)), -14 * dt, 14 * dt); // a heavy ship: no jolts
    move(dt);
    py = s.pos.y; const least = LOWEST + ground(s.pos.x, s.pos.z);
    if (s.pos.y < least) { s.pos.y += Math.min(least - s.pos.y, Math.max(RISE * 1.5 * dt, (least - s.pos.y) * dt * 4)); if (s.vy < 0) s.vy = 0; }
    s.pos.y = Math.min(s.pos.y, THINNING);
    ship.root.position.y = s.pos.y;
    ship.update(dt, { turn: s.turn * Math.min(1, s.speed / (H.vmax * 0.4) + 0.2), climb: clamp(s.vy / H.climb, -1.6, 1.6) });
  };

  // going down: a holed hull rolls over and falls; dead crystals let the ship sink, still upright
  function sink(dt) {
    const d = s.down; d.t += dt;
    s.speed *= Math.exp(-dt * (d.why === 'hull' ? 0.5 : 0.25));
    if (d.why === 'hull') { s.vy -= 7 * dt; s.heading -= d.roll * 0.15 * dt; }
    else s.vy += (-16 - s.vy) * (1 - Math.exp(-dt * 0.8));
    move(dt);
    const k = Math.min(1, d.t / 6);
    ship.root.rotation.x = (d.why === 'hull' ? 0.55 : 0.12) * k * k;
    ship.root.rotation.z = d.roll * (d.why === 'hull' ? 0.9 : 0.25) * k;
    ship.update(dt, { turn: 0, climb: 0 });
  }
  function move(dt) {
    s.velocity.copy(s.forward()).multiplyScalar(s.speed).setY(s.vy);
    s.pos.addScaledVector(s.velocity, dt);
    ship.root.position.copy(s.pos);
    ship.root.rotation.y = s.heading;
  }
  // back to new, for a fresh start
  s.reset = (pos, heading) => {
    Object.assign(s.health, full); s.down = null; s.pos.copy(pos); clearOf(); s.heading = heading; s.vy = 0; s.turn = 0; s.climb = 0;
    s.speed = H.vmax * 0.45 * pace; s.sail = 0.5; ship.root.rotation.set(0, heading, 0);
  };
  s.setMods(mods);
  return s;
}
