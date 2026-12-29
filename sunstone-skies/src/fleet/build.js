// build.js: puts a levelled-up ship together and runs its working parts. It gives back what the game's ships give back
// (ship/build.js: root, body, update, stats, ...), so the game can fly it, plus the controls the shipyard and the
// game turn:
//   control.sail       0..1: the wing sails fold back and furl as sail is taken in, and spread as it's let out
//   control.turn/climb the rudder swings, the wheel spins, the belly fins tilt (from update's opts in the game)
//   control.stations   per side, 0..1: the gun-port lids swing open and the guns run out
//   fire(battery)      that battery's guns kick back and flash, then roll out again
//   control.power      the crystal power shared between sails, guns and lift: the conduits, the yard-tip crystals
//                      and the lift vents glow with each share
//   control.damage     0..1 for hull, sails and crystals: scorched and holed planks, torn sails, crystals going dark
//   fit({...})         the garage's fittings: armour, racing canvas, long-focus guns, high-angle mounts, crystal cage
import * as THREE from 'three';
import { LEVELS } from '../ship/build.js';
import { commonShapes, bow } from '../ship/parts.js';
import { clamp, lerp, smooth, triangles, lathe } from '../ship/kit.js';
import { RigBatch, rigState, CHANNELS } from './rig.js';
import { COLOURS } from './materials.js';
import { bakeLight } from './bake.js';
import { ownShadow } from './shadow.js';
import { crew } from './crew.js';
import { glowGeometry, glowPoints, emberGeometry, emberPoints, GLOW_CH } from './glows.js';
import { makeHull, buildHull, brass, channels, stern, quarterGalleries, windows, vents, armour, strakesOf } from './hull.js';
import { guns } from './guns.js';
import { furnaces, conduits } from './crystals.js';
import { masts, bowsprit } from './rigging.js';
import { ramWork, deck, rails, boats, bowWork, lanterns, fins, rudder, bigWork } from './fittings.js';

// The levelled-up ships are drawn finer than the game's old ones: full detail is about twice their budget, since only the
// ship you fly (or one right alongside) is ever drawn at full
// Each ship's recipe sets how fine it's drawn (fine: smaller ships spend their triangles on finer detail)
function detailFor(level, R) {
  const FINE = R.fine ?? 1.25, q = { ...LEVELS[level], level }, r = Math.sqrt(FINE);
  if (level === 'full') {
    q.stations = Math.round(q.stations * r); q.rings = Math.round(q.rings * r);
    q.latheSeg = Math.round(q.latheSeg * r); q.tubeRad = Math.round(q.tubeRad * r); q.sailDiv = Math.round(q.sailDiv * r);
    q.balusterStep = 1 / FINE; q.rivetStep = 1 / FINE;
  }
  if (level === 'middle') { q.balusterStep = 2.5; q.sailDiv = 5; q.balusters = false; q.railPath = 1.0; q.latheSeg = 6; }
  if (level === 'far') q.balusters = false;
  if (level === 'full') q.balusters = true;
  return q;
}

let count = 0;
export const FITTINGS = ['armour', 'racing', 'storm', 'longFocus', 'highAngle', 'heavyShot', 'cage', 'vents'];
export const NO_FIT = Object.fromEntries(FITTINGS.map((f) => [f, false]));

// The model: every piece of one ship at one level of detail, in one set of colours. It's built once and shared by
// every ship drawn from it (the Captain's, or each raider's), each with its own materials, damage and working parts.
export function fleetModel(R, level, fart, colours = COLOURS.captain) {
  const q = detailFor(level, R);
  R.kit ??= 1;
  // how large the planks and boards are: in step with everything else aboard, smaller on a small ship
  const ts = clamp(Math.pow(R.kit, 0.8), 0.55, 1.4), T = (n) => fart.tiles[n].map((v) => v * ts);
  R.tiles = { planks: T('planks'), plates: T('plates'), deck: T('deck'), band: T('band') };
  R.railScale = clamp(R.length / 25, 0.55, 1.2);
  // rings get more sides the bigger they are, so the crowns' halos and the tops' rims stay round
  const S = { ...commonShapes(q), rects: fart.rects,
    baluster: lathe([[0.042, 0], [0.042, 0.07], [0.022, 0.13], [0.03, 0.3], [0.04, 0.5], [0.03, 0.68], [0.02, 0.84], [0.042, 0.92], [0.042, 1]], 5),
    clamp: (r, w) => lathe([[r, -w], [r + w, 0], [r, w]], 8),
    ring: (r, w) => lathe([[r, -w], [r + w * 0.8, -w * 0.5], [r + w, 0], [r + w * 0.8, w * 0.5], [r, w]], Math.max(q.latheSeg, Math.round(r * q.latheSeg * (r > 0.6 ? 1.4 : 0)))) };
  const hull = makeHull(R);
  const batch = new RigBatch({ still: level === 'far', surfaces: fart.surfaces(colours, ts) }), glows = [], lights = [], embers = [];
  buildHull(hull, batch, q);
  brass(hull, batch, R, q, S);
  const feet = channels(hull, batch, R, q, S);
  stern(hull, batch, R, q, S, glows);
  quarterGalleries(hull, batch, R, q, S, glows);
  windows(hull, batch, R, q, S, glows);
  guns(hull, batch, R, q, S, glows);
  const furn = furnaces(hull, batch, R, q, S, glows, lights, embers);
  conduits(hull, batch, R, q, S, furn);
  masts(hull, batch, R, q, S, glows, feet, colours);
  if (R.bowsprit) bowsprit(hull, batch, R, q, S, glows);
  bow(hull, { add: (key, g, m, o) => batch.add(key === 'brass' && g !== S.rivet ? 'bronze' : key, g, m, o) }, { ...R, bowsprit: null }, q, S, glows); // the ram is dark bronze, its rivets brass
  ramWork(batch, R, q, S);
  bowWork(hull, batch, R, q, S);
  bigWork(hull, batch, R, q, S, glows);
  fins(hull, batch, R, q, S);
  rudder(hull, batch, R, q, S);
  lanterns(hull, batch, R, q, S, glows);
  deck(hull, batch, R, q, S, glows);
  rails(hull, batch, R, q, S);
  boats(hull, batch, R, q, S);
  vents(hull, batch, R, q, glows);
  armour(hull, batch, R, q, S);
  crew(hull, batch, R, q, colours);

  const parts = batch.build((groups) => bakeLight(groups, { length: R.length, glows, lights, level }));
  return { R, level, q, hull, colours, parts, names: batch.names, counts: batch.triangles, points: batch.points(), glows: glowGeometry(glows, colours), embers: level === 'far' ? null : emberGeometry(embers, level === 'full' ? 14 : 5) };
}

// One ship from a model: its own materials (so its own damage and power), its own working parts. motion: false
// leaves the swaying to whoever holds it (a raider's own ship wrapper)
export function fleetShip(model, fart, { fits, motion = true } = {}) {
  const { R, level, q, hull } = model;
  const inst = fart.instance(model.colours);
  const [s1, s2] = strakesOf(R);
  inst.U.uStrake.value.set(s1?.[0] ?? 0, s1?.[1] ?? 0, s1 ? 1 : 0, 0);
  inst.U.uStrake2.value.set(s2?.[0] ?? 0, s2?.[1] ?? 0, s2 ? 1 : 0, 0);
  const U = inst.U;
  const root = new THREE.Group(); root.name = R.name;
  const body = new THREE.Group(); root.add(body);
  const meshes = [];
  for (const part of model.parts) {
    const mesh = new THREE.Mesh(part.geometry, inst.get(part.key, part.moving));
    mesh.name = part.key; mesh.castShadow = motion; mesh.receiveShadow = motion; // others throw their own shadow (below)
    if (motion) mesh.customDepthMaterial = inst.depth(part.key, part.moving);
    mesh.userData = { fit: part.fit, moving: part.moving, triangles: triangles(part.geometry) };
    if (part.moving) mesh.frustumCulled = false; // it moves out of its rest-pose bounds
    body.add(mesh); meshes.push(mesh);
  }
  const glow = glowPoints(model.glows, U); glow.name = 'glow'; body.add(glow);
  const sparks = model.embers ? emberPoints(model.embers, U) : null;
  if (sparks) { sparks.name = 'embers'; body.add(sparks); }
  const bounds = new THREE.Box3(); for (const m of meshes) { m.geometry.boundingBox ?? m.geometry.computeBoundingBox(); bounds.union(m.geometry.boundingBox); }
  if (!motion) { const shade = ownShadow(body, meshes, (m) => inst.ownDepth(m.name, m.userData.moving), bounds, U); meshes[0].frustumCulled = false; meshes[0].onBeforeRender = (renderer) => shade(renderer); }
  // the named pieces' points, never drawn: where a shot lands goes by them (game/damage.js)
  for (const z of model.points) { const p = new THREE.Mesh(z.geometry); p.name = z.name; p.visible = false; body.add(p); }

  // ---------- the working parts ----------
  const rig = rigState(model.names);
  const control = {
    sail: 0.55, turn: 0, climb: 0,
    stations: { port: 0, starboard: 0 },
    power: { sails: 1 / 3, guns: 1 / 3, lift: 1 / 3 },
    damage: { hull: 0, sails: 0, crystals: 0 },
  };
  const now = { fold: 0.1, furl: [0, 0], lids: { port: 0, starboard: 0 }, run: { port: 0, starboard: 0 }, kick: { port: 0, starboard: 0, bow: 0, stern: 0 }, wheel: 0, rudder: 0, fin: 0, climb: 0 };
  let fitted = { ...NO_FIT };
  const variant = () => (q.level === 'full' ? (fitted.longFocus ? 8 : 0) + (fitted.highAngle ? 16 : 0) : 0);
  function fit(f = {}) {
    fitted = { ...fitted, ...f };
    const kind = q.level === 'full' && fitted.longFocus ? 'long' : 'std', mount = q.level === 'full' && fitted.highAngle ? 'hi' : 'lo';
    for (const m of meshes) {
      const F = m.userData.fit;
      m.visible = !F ? true : F === 'armour' ? fitted.armour : F === 'canvas' ? !fitted.racing || q.level !== 'full' : F === 'racing' ? fitted.racing
        : F === 'cage' ? fitted.cage : F === 'mount-hi' ? fitted.highAngle : F.startsWith('guns-') ? F === `guns-${kind}-${mount}` : true;
    }
    inst.storm(fitted.storm);
    stats.triangles = meshes.reduce((n, m) => n + (m.visible ? m.userData.triangles : 0), 0);
    stats.drawCalls = meshes.filter((m) => m.visible).length + 1 + (sparks ? 1 : 0);
    return fitted;
  }
  const stats = { triangles: 0, drawCalls: 0, parts: model.counts };
  fit(fits);

  function fire(battery) { if (battery in now.kick) now.kick[battery] = 1; }

  // how she rides the air: a slow heave, easing over into a turn like something heavy, nose up in a climb. A raider's
  // ship is swayed by whoever holds it (raiders.js)
  let clock = (count++ * 3.7) % 11, bank = 0, nose = 0;
  function ride(dt, turn, climb, calm) {
    clock += dt; if (!motion) return clock;
    const t = clock, sway = (calm ? 0.45 : 1) * clamp(Math.pow(20 / R.length, 0.35), 0.7, 1.5), slow = clamp(Math.pow(20 / R.length, 0.25), 0.75, 1.3); bank += (turn - bank) * (1 - Math.exp(-dt * 2.2)); nose += (climb - nose) * (1 - Math.exp(-dt * 2.5));
    body.position.y = (Math.sin(t * 0.9 * slow) * 0.12 + Math.sin(t * 0.47 * slow) * 0.08) * sway * R.railScale;
    body.rotation.z = (Math.sin(t * 0.6 * slow) * 0.013 + Math.sin(t * 0.37 * slow + 1) * 0.008) * sway + bank * 0.19; // a right turn (turn > 0) leans her to starboard
    body.rotation.x = Math.sin(t * 0.73 * slow) * 0.009 * sway - nose * 0.07; body.rotation.y = Math.sin(t * 0.31 * slow) * 0.006 * sway;
    return t;
  }
  const K = glow.material.uniforms.uGlowK.value;
  function update(dt, opts = {}) {
    const c = control;
    if (opts.turn != null) c.turn = opts.turn;
    if (opts.climb != null) c.climb = opts.climb;
    if (opts.sail != null) c.sail = opts.sail;
    const t = ride(dt, c.turn, c.climb, opts.calm); U.uTime.value = t;
    const ease = (a, b, rate) => a + (b - a) * (1 - Math.exp(-dt * rate));
    // sails: the wings fold back and the canvas furls as sail is taken in, the upper tier first
    now.fold = ease(now.fold, lerp(1.1, 0, smooth(0.0, 0.62, c.sail)), 1.6);
    // a ship with one tier of sails furls it at the halfway point between the two tiers' points
    const single = !R.masts.some((M) => M.tiers.length > 1);
    now.furl[1] = ease(now.furl[1], clamp((0.45 - c.sail) / 0.4, 0, 1), 2);
    now.furl[0] = ease(now.furl[0], clamp(((single ? 0.35 : 0.25) - c.sail) / (single ? 0.3 : 0.22), 0, 1), 2);
    rig.each('yard:', (v, name) => { const tier = +name.split(':')[2]; v.set(now.fold * (1 + tier * 0.12), 0, now.furl[tier]); });
    // the helm
    now.rudder = ease(now.rudder, -c.turn * 0.5, 4);
    now.wheel += c.turn * dt * 2.2;
    now.climb = ease(now.climb, c.climb, 3);
    rig.set('rudder', now.rudder); rig.set('wheel', now.wheel);
    rig.each('fin:', (v) => v.set(-now.climb * 0.32, 0, 0));
    // the guns: lids swing open, then the guns run out; to stand down, the guns run in, then the lids shut
    for (const s of ['port', 'starboard']) {
      const want = c.stations[s] > 0.5 || now.kick[s] > 0;
      if (want) { now.lids[s] = Math.min(1, now.lids[s] + dt * 1.4); if (now.lids[s] > 0.75) now.run[s] = Math.min(1, now.run[s] + dt * 1.1); }
      else { now.run[s] = Math.max(0, now.run[s] - dt * 1.1); if (now.run[s] < 0.1) now.lids[s] = Math.max(0, now.lids[s] - dt * 1.2); }
      const lid = smooth(0, 1, now.lids[s]), run = smooth(0, 1, now.run[s]), kick = Math.pow(now.kick[s], 2.2);
      rig.set(`lids:${s}`, -2.05 * lid);
      const ph = R.ports?.h ?? 1;
      const back = q.level === 'full' && fitted.longFocus ? 1.55 : 1.03; // long barrels come further in, so the lids can shut
      rig.set(`guns:${s}`, 0, -(1 - run) * ph * back - kick * ph * 0.36);
    }
    for (const b of ['bow', 'stern']) rig.set(`guns:${b}`, 0, -Math.pow(now.kick[b], 2.2) * 0.38 * R.kit);
    // swivel guns on the rails kick back when their side fires, and are always ready
    for (const s of ['port', 'starboard']) rig.set(`swivel:${s}`, 0, -Math.pow(now.kick[s], 2.2) * 0.3 * R.kit);
    for (const b in now.kick) now.kick[b] = Math.max(0, now.kick[b] - dt / 1.6);
    // the glows: lanterns and windows steady; crystals by their health (shader); guns by run-out and firing;
    // the vents and yard-tip crystals by their share of the power
    const alive = 1 - c.damage.crystals, total = fitted.cage ? 0.8 : 1;
    const v = variant();
    for (const [b, base] of [['port', 2], ['starboard', 3], ['bow', 4], ['stern', 5], ['port', 14], ['starboard', 15]]) {
      const run = base < 4 ? smooth(0, 1, now.run[b]) : 1, flash = Math.pow(now.kick[b], 6) * 2.5;
      for (const o of [0, 8, 16, 24]) K[base + o] = o === v ? run * (0.55 + c.power.guns * 1.2 * total) + flash : 0;
    }
    K[6] = (0.15 + c.power.lift * 1.7 * total * (1 + Math.max(0, now.climb) * 0.6)) * Math.min(1, alive * 4) * (fitted.vents ? 1.8 : 1);
    K[7] = (0.15 + c.power.sails * 1.6 * total) * Math.min(1, alive * 4);
    // the wind in the sails: fuller with more sail set, hard and shivering in a turn
    { const w = U.uWind.value, hard = Math.abs(c.turn); w.set(ease(w.x, 0.45 + 0.6 * c.sail - hard * 0.12, 1.5), ease(w.y, 0.35 + 0.35 * c.sail + hard * 0.9, 2), ease(w.z, clamp(0.12 + 0.88 * c.sail, 0, 1), 0.8), c.turn); }
    U.uPow.value.set(c.power.sails * total, c.power.guns * total, c.power.lift * total);
    U.uHullDmg.value = c.damage.hull; U.uSailDmg.value = c.damage.sails; U.uCrystal.value = 1 - c.damage.crystals;
    for (let i = 0; i < CHANNELS; i++) U.uRig.value[i].copy(rig.state[i]);
    if (sparks) sparks.material.uniforms.uScale.value = glow.material.uniforms.uScale.value;
    return t;
  }
  update(0);
  return { root, body, update, stats, bounds, glow, length: R.length, recipe: R, level, hull, control, fire, fit,
    ready: (b) => (R.ports && b in now.run ? now.run[b] : 1), get fitted() { return fitted; }, meshes, uniforms: U, rig, materials: inst };
}

export function buildFleetShip(R, level, fart, { colours, fits } = {}) {
  return fleetShip(fleetModel(R, level, fart, colours ?? COLOURS.captain), fart, { fits });
}
