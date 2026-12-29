// main.js: Sunstone Skies, the laptop game. The Captain flies the four levelled-up ships over Chris's map and fights
// waves of raiders: swing the camera round the ship to aim, and whichever guns face where you look fire. Shots tear
// the hull, the sails or the crystals (docs/ships.md); a raider with no hull left goes down, and so does the Captain.
// Three ways to play (voyage.js): voyages, where shards from raiders buy ships and parts in port and renown buys
// skills (progress.js, garage.js, abilities.js); free flight, with everything unlocked; and exploring, with no raiders
// (explore.js). Around the flying: sound and music (sound.js), the settings (settings-panel.js), the firing board and
// choosing what to aim at (board.js), the photo camera (photo.js), the flight guide (guide.js), and trees when flying
// low (ground.js). What happens in the game is announced (events.js) for whichever of them wants to know.
import * as THREE from 'three';
import { loadShipArt } from '../ship/materials.js';
import { STATS } from '../ships/index.js';
import { FLEET } from '../fleet/index.js';
import { fleetArt } from '../fleet/materials.js';
import { buildFleetShip } from '../fleet/build.js';
import { regionAt, MAP, THINNING, heightAt } from './world.js';
import { U, makeLight, LOOKS, LOOK_FOR } from '../look/light.js';
import { makeSky, makeReflections } from '../look/air.js';
import { makeClouds } from '../look/clouds.js';
import { makeLand } from '../look/land.js';
import { makePlaces } from '../look/places.js';
import { makeLens } from '../look/lens.js';
import { makeStage, FX } from '../look/stage.js';
import { quads } from '../look/quad.js';
import { makeInput } from './input.js';
import { makeFlyer, setTall } from './flight.js';
import { makeBolts, makeGunnery, batteryFor, BATTERY_NAMES, intercept } from './guns.js';
import { makeRaiders } from './raiders.js';
import { hitZones, firstHit } from './damage.js';
import { makeSmoke, smokeFrom, makeWard, makeAir, fxReady } from './effects.js';
import * as P from './progress.js';
import { makeDirector } from './voyage.js';
import { makeAbilities } from './abilities.js';
import { makeGarage } from './garage.js';
import { emit, on } from './events.js';
import { settings, setSettings } from './settings.js';
import { makeSound } from './sound.js';
import { makeBoard } from './board.js';
import { makePhoto } from './photo.js';
import { makeGuide } from './guide.js';
import { makeSettingsPanel } from './settings-panel.js';
import { makeExplore } from './explore.js';
import { icon, fillIcons, silhouette, skyArt } from './icons.js';
import { makeDial, makeCompass, makeSight, drawChart, paintMap, ringArt } from './hud.js';
import minimapUrl from '../../assets/map/minimap.webp';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;
const PARTS = ['hull', 'sails', 'crystals'];
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const compassDeg = (heading) => ((180 - THREE.MathUtils.radToDeg(heading)) % 360 + 360) % 360; // north is up the map (-z)
const SHIPS = FLEET;
const NAMES = Object.fromEntries(SHIPS.map((R) => [R.id, R.name]));
// the crystal power, shifted in flight (R): the Captain's own tuning from the garage, or most of it to the sails or
// to the guns (the lift keeps a fifth)
const POWER_MODES = ['yours', 'sails', 'guns'];
const POWER_SHARES = { sails: { sails: 0.6, guns: 0.2, lift: 0.2 }, guns: { sails: 0.2, guns: 0.6, lift: 0.2 } };

async function main() {
  fillIcons();
  const canvas = $('stage');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); // the edges are smoothed in stage.js
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping; // the lens does that (src/look/lens.js)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 1, 70000);
  const [land, art] = await Promise.all([makeLand(renderer), loadShipArt(renderer), fxReady]);
  const fart = fleetArt(art), places = await makePlaces(renderer); // after the land: it stands on it
  // how it all looks (src/look/): one light for everything, the sky, the land and sea, the clouds, and the lens
  const light = makeLight(scene), clouds = makeClouds(renderer), lens = makeLens(renderer), stage = makeStage(renderer, scene, camera, { clouds, lens });
  const reflections = makeReflections(renderer, scene), sun = light.sun;
  scene.add(makeSky(), land.group, places.group); setTall(places.sites);
  for (const part of [clouds, land, places]) stage.onQuality((q) => part.setQuality?.(q)); // high, medium or low (the settings)
  stage.picture(settings.picture); on('settings', (s) => stage.picture(s.picture)); on('pause', (p) => stage.pace.rest(p.paused));
  let relit = -1e9, unseen = false;
  // the light, the clouds and the land for this moment
  function look(dt) {
    U.uTime.value = time;
    light.clear += (0.3 + 0.7 * clouds.shadowAt(player.pos) - light.clear) * (1 - Math.exp(-dt * 3));
    light.update(dt, player.pos);
    clouds.update(dt, camera, player.pos);
    if (unseen) return; // the tests' clock running on between two pictures: nothing to draw waves and tree shade for
    land.update(camera, dt); places.update(camera, dt);
    if ((paused || time - relit > 0.5) && light.turned()) { relit = time; reflections.update(); }
  }

  // each chart has its own sky, and the day moves on in it from a voyage's first wave to its last
  function skyFor(seconds) {
    if (W.mode !== 'campaign') { if (light.name !== 'golden') light.go('golden', seconds, 0.25); else light.day(0.25, seconds); return; }
    const at = P.on(cap), k = Math.min(1, (at.wave - 1) / Math.max(1, P.wavesIn(at.voyage) - 1)), want = LOOK_FOR[cap.chart];
    if (light.name !== want) light.go(want, seconds, k); else light.day(k, seconds);
  }
  on('wave', (e) => { if (!e.reinforcements && W.mode === 'campaign') skyFor(25); });
  on('mode', (e) => { if (e.mode === 'flight' && W.mode === 'campaign') skyFor(6); });

  const bolts = makeBolts(scene), smoke = makeSmoke(scene), ward = makeWard(scene);
  const raiders = makeRaiders(scene, art, bolts, fart);

  // ---------- the Captain, and the ship they fly ----------
  let cap = P.load() ?? P.newCaptain();
  const built = new Map(), zones = new Map();
  const shipFor = (R) => { if (!built.has(R.id)) built.set(R.id, buildFleetShip(R, 'full', fart)); return built.get(R.id); };
  const start = { pos: new THREE.Vector3(0, 680, 2600), heading: Math.PI };
  let player = null, gunnery = null;
  function fly(id) {
    if (player?.down) return;
    const R = SHIPS.find((s) => s.id === id), ship = shipFor(R);
    const keep = player ? { pos: player.pos.clone(), heading: player.heading } : start;
    const worn = player ? PARTS.map((k) => player.frac(k)) : null; // damage carries over to the next ship
    if (player) scene.remove(player.ship.root);
    ship.root.rotation.set(0, keep.heading, 0);
    if (cap.ships.includes(id)) cap.ship = id;
    player = makeFlyer(ship, STATS[id], keep);
    if (worn) PARTS.forEach((k, i) => { player.health[k] = player.full[k] * worn[i]; });
    if (!zones.has(id)) zones.set(id, hitZones(ship));
    player.aimY = zones.get(id).aim.y;
    gunnery = makeGunnery(ship);
    outfit();
    scene.add(ship.root);
    const r = R.length * 0.85;
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 400 - r * 1.6, far: 400 + r * 1.6 }); // the light stands 400 m off (light.js)
    sun.shadow.camera.updateProjectionMatrix();
    cam.dist = camDistFor(R);
    $('ship-name').textContent = R.name; $('ship-cls').textContent = R.cls;
    for (const b of $('ships').children) b.setAttribute('aria-pressed', String(b.dataset.ship === id));
    if (!$('port').hidden) frameView();
  }
  // the Captain's parts, skills and tuning, on the ship: how she flies and fires, and what she shows
  function outfit() {
    const id = player.ship.recipe.id, tuned = powerMode === 'yours' ? cap : { ...cap, power: POWER_SHARES[powerMode] };
    const e = P.effects(tuned, id), L = P.looks(cap, id);
    player.setMods(e);
    gunnery.setMods(e, L.heavyShot ? 1.25 : 1);
    player.ship.fit(Object.fromEntries(Object.keys(player.ship.fitted).map((k) => [k, !!L[k]])));
    Object.assign(player.ship.control.power, tuned.power);
  }
  let powerMode = 'yours';
  function setPower(mode) {
    if (!POWER_MODES.includes(mode) || mode === powerMode) return;
    powerMode = mode;
    if (player) outfit();
    for (const b of document.querySelectorAll('#power [data-power]')) b.setAttribute('aria-pressed', String(b.dataset.power === mode));
    emit('power', { mode });
  }
  const nextPower = () => { setPower(POWER_MODES[(POWER_MODES.indexOf(powerMode) + 1) % POWER_MODES.length]); toast(powerMode === 'yours' ? 'Crystal power: your own tuning' : `Crystal power to the ${powerMode}`); };

  const atTitle = () => !$('start').hidden;

  // ---------- the camera: behind the ship, swung round it by the mouse or a drag ----------
  const cam = { yaw: 0, pitch: 0.2, dist: 40, zoom: 1, look: new THREE.Vector3(), shake: 0 };
  const camDistFor = (R) => R.length * 1.35 + 16;
  // the camera never goes into a hill behind the ship
  const overLand = () => { camera.position.y = Math.max(camera.position.y, Math.max(0, heightAt(camera.position.x, camera.position.z)) + 14); };
  const TITLE = { sun: Math.atan2(LOOKS.golden.sun[0], LOOKS.golden.sun[2]), round: 3.69, up: 0.05, far: 1.06, bow: 2.74, from: [400, 420, -1500] }; // the title camera: how far round from the sun, how high, how many ship lengths off; where she points, from the sun, and where she starts
  const aimPoint = new THREE.Vector3();
  let locked = null, reach = true;
  // on the title screen: close by her side in the low light, drifting slowly round. Where it stands is measured from the
  // golden sun, just out of the picture on the right, and it goes by the game's clock
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function titleCamera() {
    const L = player.ship.recipe.length, t = still ? 12 : time, near = still ? 0 : Math.exp(-t / 2.6);
    const a = TITLE.sun + TITLE.round + Math.sin(t * 0.045) * 0.2 + near * 0.3, up = TITLE.up + Math.sin(t * 0.06 + 1) * 0.05 + near * 0.12;
    const target = player.pos.clone().add(new THREE.Vector3(0, L * 0.3, 0)), d = (L * TITLE.far + 7) * (1 + near * 0.9);
    cam.look.set(-Math.sin(a) * Math.cos(up), -Math.sin(up), -Math.cos(a) * Math.cos(up));
    camera.position.copy(target).addScaledVector(cam.look, -d); overLand(); camera.lookAt(target);
    locked = null; aimPoint.copy(target);
  }
  function placeCamera(dt, inp) {
    const sens = (inp.locked ? 0.0026 : touch ? 0.0042 : 0.005) * settings.sensitivity;
    cam.yaw -= inp.look.x * sens;
    cam.pitch = THREE.MathUtils.clamp(cam.pitch + inp.look.y * sens, -0.35, 1.25);
    cam.zoom = THREE.MathUtils.clamp(cam.zoom * Math.pow(1.12, inp.zoom), 0.55, 2.6);
    // left alone for a while (and not mouse-locked), the camera eases back behind the ship
    const idle = performance.now() / 1000 - inp.lastLook;
    if (!inp.locked && idle > 3.5 && !inp.fire) {
      const k = 1 - Math.exp(-dt * 1.2);
      cam.yaw = Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw)) * (1 - k); cam.pitch += (0.2 - cam.pitch) * k;
    }
    const a = player.heading + cam.yaw, R = player.ship.recipe;
    cam.look.set(Math.sin(a) * Math.cos(cam.pitch), -Math.sin(cam.pitch), Math.cos(a) * Math.cos(cam.pitch));
    const target = player.pos.clone().add(new THREE.Vector3(0, R.length * 0.42 + 2, 0));
    camera.position.copy(target).addScaledVector(cam.look, -cam.dist * cam.zoom); overLand();
    camera.lookAt(target);
    if (cam.shake > 0) { cam.shake = Math.max(0, cam.shake - dt); const s = cam.shake * 0.012 * (settings.shake / 0.65); camera.rotation.x += (Math.random() - 0.5) * s; camera.rotation.y += (Math.random() - 0.5) * s; }
    // the guns lock on to the raider nearest the crosshair, and lead it
    locked = null;
    let bestA = Infinity;
    for (const r of raiders.list) {
      if (r.f.down) continue;
      const v = r.f.pos.clone().sub(camera.position), along = v.dot(cam.look);
      if (along <= 0) continue;
      const ang = v.angleTo(cam.look), tol = Math.max(0.05, Math.atan((r.R.length * 0.8) / along));
      if (ang < tol && ang < bestA) { bestA = ang; locked = r; }
    }
    aimPoint.copy(target).addScaledVector(cam.look, 800);
  }
  function aimFor(battery) {
    reach = true;
    if (!locked) return;
    player.ship.root.updateMatrixWorld(true);
    const m = gunnery.muzzle(battery);
    if (!m) { reach = false; return; }
    aimPoint.copy(intercept(m.p, player.velocity, board.point(locked) ?? locked.f.aimAt(), locked.f.velocity, m.K.speed));
    reach = gunnery.reaches(battery, aimPoint);
  }

  // ---------- shots landing ----------
  let hits = 0, downed = 0;
  function hitTest(b, a, c) {
    if (b.owner === 'player') {
      const h = raiders.hitBy(a, c);
      if (!h) return false;
      h.r.f.hit(h.h.part, b.K.damage); hits++;
      bolts.land(h.h.at, h.h.part, b, h.r.f.velocity, 'raider');
      emit('hit', { owner: 'player', target: 'enemy', part: h.h.part, damage: b.K.damage, at: h.h.at });
      return true;
    }
    if (player.down) return false;
    const h = firstHit(zones.get(player.ship.recipe.id), player.ship.body, a, c);
    if (!h) return false;
    player.hit(h.part, b.K.damage);
    bolts.land(h.at, h.part, b, player.velocity, 'player');
    hurt = Math.min(1, hurt + 0.45); cam.shake = 0.3;
    emit('hit', { owner: 'raider', target: 'player', part: h.part, damage: b.K.damage * player.shield, at: h.at });
    return true;
  }

  // ---------- the raiders come in waves (voyage.js), and pay for going down ----------
  const director = makeDirector({
    captain: () => cap, raiders, player: () => player, classOf: (id) => SHIPS.find((s) => s.id === id).cls,
    compass: (a) => COMPASS[Math.round(compassDeg(a) / 45) % 8],
    ui: { banner, toast, choice, port: (open) => (open ? enterPort() : leavePort()) },
  });
  const W = director.W;
  function reward(gone) {
    for (const r of gone) {
      downed++;
      const how = r.f.down.why, what = `${r.name} ${how === 'hull' ? 'going down' : 'sinking, crystals dead'}`;
      if (W.mode !== 'campaign') { toast(what); emit('sunk', { id: r.id, captain: !!r.captain, how, pos: r.f.pos.clone(), shards: 0 }); continue; }
      const shards = P.bounty(cap, r.id, how, !!r.captain), before = P.levelOf(cap.renown).level;
      cap.hold += shards; cap.renown += P.renownFor(cap, r.id, !!r.captain);
      toast(`${what} · +${shards} shards${how === 'crystals' ? ' (the crystals shattered: half pay)' : ''}`);
      emit('sunk', { id: r.id, captain: !!r.captain, how, pos: r.f.pos.clone(), shards });
      const after = P.levelOf(cap.renown).level;
      if (after > before) { banner(`Level ${after}`, 'A skill point to spend in port'); emit('level', { level: after }); }
    }
  }
  function enterPort() {
    setPower('yours');
    if (cap.ship !== player.ship.recipe.id) fly(cap.ship);
    player.repair(1); abilities.reset(); ward.mesh.visible = false;
    garage.open(); cam.yaw = 2.4; cam.pitch = 0.25;
    frameView();
    emit('mode', { mode: 'port' });
  }
  function leavePort() { if (cap.ship !== player.ship.recipe.id) fly(cap.ship); else outfit(); garage.close(); cam.zoom = 1; frameView(); emit('mode', { mode: 'flight' }); }
  // in port the garage covers the right of the screen, so the view moves over to put the ship in the space left
  const portZoom = () => (player.ship.recipe.length < 20 ? 0.56 : 0.72);
  function frameView() {
    const w = innerWidth, h = innerHeight, panel = $('port').hidden ? 0 : $('port').getBoundingClientRect().width;
    if (atTitle()) camera.setViewOffset(w, h, -w * 0.19, h * 0.09, w, h); // the name and the choices are on the left
    else if (panel) { // and up a little, so the middle of the ship is in the middle of it
      const L = player.ship.recipe.length, up = (L * 0.2 + 1.2) / (cam.dist * portZoom()) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) * h;
      camera.setViewOffset(w, h, panel / 2, up, w, h);
    } else camera.clearViewOffset();
  }

  // ---------- the ship buttons and the help ----------
  for (const R of SHIPS) {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.ship = R.id; b.title = R.cls; b.innerHTML = `${silhouette(R.id)}<b>${R.name}</b><small>${R.cls}</small>`;
    b.addEventListener('click', () => { if (W.mode !== 'campaign' || (W.state === 'port' && cap.ships.includes(R.id))) { P.chooseShip(cap, R.id); fly(R.id); garage.render(); } });
    $('ships').append(b);
  }
  const toggleHelp = () => { const h = $('help'); h.hidden = !h.hidden; $('btn-help').setAttribute('aria-expanded', String(!h.hidden)); };
  // the other ships (free flight and exploring): when it's calm and the mouse is free, or while Tab is held
  let tab = false;
  addEventListener('keydown', (e) => { if (e.key === 'Tab' && flying() && !paused && !e.target.closest?.('button')) { e.preventDefault(); tab = true; } });
  addEventListener('keyup', (e) => { if (e.key === 'Tab') tab = false; });
  addEventListener('blur', () => { tab = false; });
  $('btn-help').addEventListener('click', toggleHelp);
  const mini = $('minimap'), mctx = mini.getContext('2d'), mimg = new Image(); let mapArt = null;
  mimg.onload = () => { mapArt = paintMap(mimg); }; mimg.src = minimapUrl;
  // the map's drawing size follows its size on screen (small in the corner, or big in the middle), so it stays sharp
  const sizeMap = () => { const r = mini.getBoundingClientRect(); mini.width = Math.round(r.width * devicePixelRatio); mini.height = Math.round(r.height * devicePixelRatio); mctx.imageSmoothingQuality = 'high'; };
  const bigMap = () => { document.body.classList.toggle('map-open', mini.classList.toggle('map-big')); sizeMap(); };
  // exploring, a click on the big map sets a waypoint there; otherwise a click makes the map bigger or smaller
  mini.addEventListener('click', (e) => {
    if (W.mode === 'explore' && mini.classList.contains('map-big')) {
      const r = mini.getBoundingClientRect();
      if (explore.point((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)) { bigMap(); return; }
    }
    bigMap();
  });
  mini.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); bigMap(); } });

  const input = makeInput(canvas, document.body);
  canvas.addEventListener('pointerdown', () => setTimeout(() => $('touch-hint').classList.add('gone'), 4000), { once: true });
  // full size on a laptop's 1500 x 870, up with a bigger screen, and down more slowly than the window, to stay readable
  const fitFor = (w, h) => { const k = Math.min(h / 870, w / 1480); return Math.max(0.7, Math.min(1.75, k < 1 ? k ** 0.6 : k)).toFixed(3); };
  function resize() {
    const w = innerWidth, h = innerHeight;
    document.documentElement.style.setProperty('--fit', fitFor(w, h)); // the HUD grows with the screen
    renderer.setSize(w, h, false); stage.resize(renderer.domElement.width, renderer.domElement.height);
    camera.aspect = w / h; camera.fov = w < h ? 68 : 55; camera.updateProjectionMatrix(); frameView();
    camera.userData.pixelScale = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    for (const s of built.values()) s.glow.material.uniforms.uScale.value = camera.userData.pixelScale;
    sizeMap();
  }
  addEventListener('resize', resize);

  // ---------- the garage, the abilities, the choice after a wave, and the start ----------
  const garage = makeGarage({ captain: () => cap, names: NAMES, free: () => W.mode !== 'campaign',
    setSail: () => { if (W.mode !== 'campaign') { garage.close(); frameView(); W.state = 'calm'; W.timer = Math.max(W.timer, 4); emit('mode', { mode: 'flight' }); } else director.setSail(); },
    changed: () => { if (cap.ship !== player.ship.recipe.id) fly(cap.ship); else outfit(); updatePurse(); } });
  const abilities = makeAbilities({ captain: () => cap, player: () => player, gunnery: () => gunnery, toast });
  const air = makeAir(smoke, { player: () => player, raiders, abilities, ward, quality: () => stage.quality }); // the wind, and the abilities' light
  $('btn-flyon').addEventListener('click', () => director.flyOn());
  $('btn-port').addEventListener('click', () => director.putIn());
  $('btn-garage').addEventListener('click', () => openFreeGarage());
  for (const b of $('abilities').querySelectorAll('[data-ability]')) b.addEventListener('click', () => abilities.use(b.dataset.ability));
  // in free flight the garage opens between waves; the game waits while it's open
  function openFreeGarage() {
    if (W.mode === 'campaign' || !director.calm || W.state === 'port') return;
    W.state = 'port'; garage.open(); frameView();
    emit('mode', { mode: 'port' });
  }
  // begin playing: free flight, a new Captain (fresh: true), or carrying on with the saved one
  function begin(mode, fresh = false) {
    if (mode === 'free' || mode === 'explore') cap = P.freeCaptain();
    else if (fresh) { P.forget(); cap = P.newCaptain(); P.save(cap); }
    else cap = P.load() ?? P.newCaptain();
    document.body.classList.toggle('free', mode !== 'campaign');
    document.body.classList.toggle('exploring', mode === 'explore');
    $('start').hidden = true; document.body.classList.remove('at-title');
    if (player) scene.remove(player.ship.root);
    setPower('yours'); cam.yaw = 0; cam.pitch = 0.2; region = ''; player = null; fly(cap.ship);
    director.begin(mode);
    skyFor(0);
    abilities.reset(); updatePurse(); frameView(); input.flush();
    emit('mode', { mode: W.state === 'port' ? 'port' : 'flight' });
  }
  const again = $('start-new');
  if (P.load()) { // a Captain to carry on with: that's the main choice, and says where they are
    const at = P.on(cap);
    $('start-continue').hidden = false;
    $('s-where').textContent = `The ${NAMES[cap.ship]} · ${P.CHARTS[cap.chart].name}, voyage ${at.voyage} · ${cap.shards.toLocaleString()} shards`;
    again.className = 'way'; again.innerHTML = `${icon('captain')}<span>A new Captain</span><small>starts over</small>`;
  }
  $('start-continue').addEventListener('click', () => begin('campaign'));
  // with a Captain saved, a new one takes a second click: the saved one is forgotten
  $('start-new').addEventListener('click', (e) => {
    const b = e.currentTarget;
    if (P.load() && !b.dataset.sure) { b.dataset.sure = '1'; b.querySelector('span').textContent = 'Click again to start over'; b.querySelector('small').textContent = 'the saved Captain is forgotten'; return; }
    begin('campaign', true);
  });
  addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat && atTitle() && $('settings').hidden && !document.activeElement?.matches('button')) (P.load() ? $('start-continue') : again).click(); });
  // a button pressed with the mouse in flight lets go of the keyboard, or Space would press it again
  addEventListener('click', (e) => { if (e.detail && $('start').hidden && W.state !== 'port') e.target.closest?.('button')?.blur(); });
  $('start-free').addEventListener('click', () => begin('free'));
  $('start-explore').addEventListener('click', () => begin('explore'));
  // the charts on the title screen show their skies: the world behind turns to that light
  for (const b of document.querySelectorAll('.diff')) {
    b.insertAdjacentHTML('afterbegin', skyArt(b.dataset.sky));
    if (!P.chartOpen(cap, b.dataset.sky)) b.insertAdjacentHTML('beforeend', icon('lock'));
    b.addEventListener('click', () => { light.go(LOOK_FOR[b.dataset.sky], still ? 0 : 3); for (const q of document.querySelectorAll('.diff')) q.setAttribute('aria-pressed', String(q === b)); });
  }
  // on the title: the Captain's own ship if she's a big one, or the Frigate
  { const own = cap.ship; fly(['brig', 'frigate', 'galleon', 'manowar'].includes(own) ? own : 'frigate'); cap.ship = own; titleStart(); player.sail = 0.85; player.speed = player.H.vmax * 0.7; }
  resize();

  // ---------- pausing: for the settings and the photo camera the world stops, and keeps being drawn ----------
  let paused = false;
  function setPaused(on) {
    if (paused === on) return;
    paused = on;
    if (!on) input.flush(); // whatever the mouse and keys did meanwhile isn't flying
    emit('pause', { paused });
  }
  const flying = () => !atTitle() && W.state !== 'port' && !!player;
  const mode = () => (atTitle() ? 'title' : photo.on ? 'photo' : W.state === 'port' ? 'port' : 'flight');

  // ---------- around the flying: sound, the firing board, the photo camera, the guide, the settings, exploring ----------
  const sound = makeSound({ mode, paused: () => paused, player: () => player, gunnery: () => gunnery, cam,
    fighting: () => W.state === 'fight', surging: () => abilities.surging });
  const board = makeBoard({ gunnery: () => gunnery, player: () => player, locked: () => locked, reach: () => reach, battery: () => batteryFor(cam.yaw),
    flying: () => flying() && !paused && W.mode !== 'explore',
    foes: () => raiders.list.filter((r) => !r.f.down).map((r) => ({ at: Math.atan2(r.f.pos.x - player.pos.x, r.f.pos.z - player.pos.z) - player.heading, locked: r === locked })) });
  const photo = makePhoto({ camera, renderer, scene, stage, light, lens, draw: () => stage.render(), player: () => player, cam, canFly: () => flying() && !player.down && !paused, pause: setPaused, input });
  const guide = makeGuide({ player: () => player, cam, flying: () => flying() && !paused && !photo.on });
  const settingsPanel = makeSettingsPanel({ stage, land, renderer, pause: setPaused, flying: () => flying() && !photo.on, guideAgain: () => guide.again(), testSound: () => { sound.unlock().then(() => sound.test()); } });
  const explore = makeExplore({ scene, camera, player: () => player, exploring: () => W.mode === 'explore' && flying() && !photo.on, paused: () => paused });
  for (const b of document.querySelectorAll('#power [data-power]')) b.addEventListener('click', () => setPower(b.dataset.power));
  // Esc opens the settings, unless it's the Esc that lets the mouse go from the view (the photo camera and the settings
  // themselves take their own Esc first)
  let letGo = -1e9;
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) letGo = performance.now(); });
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.repeat || document.pointerLockElement || performance.now() - letGo < 300) return;
    settingsPanel.open();
  });

  // ---------- the HUD (its drawn parts are in hud.js) ----------
  let region = '', regionTimer = 0, flown = 0, hudTimer = 0, hurt = 0, hurtShown = 0, quiet = 0, purseWas = '';
  const dial = makeDial(), compass = makeCompass(), sight = makeSight(camera);
  $('map-ring').innerHTML = ringArt();
  const uiScale = () => settings.hudScale * (parseFloat(document.documentElement.style.getPropertyValue('--fit')) || 1);
  const put = (id, text) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };
  const flash = (el) => { el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); };
  // a banner; while one is up, the name of a new region waits its turn
  function banner(title, line) { put('banner-title', title); put('banner-line', line ? line[0].toUpperCase() + line.slice(1) : ''); $('region').classList.remove('on'); flash($('banner')); quiet = 5; }
  function toast(text) { put('toast', text); flash($('toast')); }
  // after a wave: what each choice would mean, in numbers
  function choice(show) {
    $('choice').hidden = !show; document.body.classList.toggle('show-choice', show);
    if (!show) return;
    put('c-fly', `The hold pays ×${P.holdBonus({ ...cap, streak: cap.streak + 1 }).toFixed(1)} when it's banked, but the damage stays.`);
    put('c-port', `Bank ${Math.round(cap.hold * P.holdBonus(cap)).toLocaleString()} shards, repair her and visit the garage.`);
  }
  // which side a shot came from: the red comes in from there
  const side = new THREE.Vector3();
  on('hit', (d) => {
    if (d.target !== 'player') return;
    side.copy(d.at).sub(player.pos); const from = Math.atan2(side.x, side.z) - Math.atan2(cam.look.x, cam.look.z);
    $('hurt').style.setProperty('--x', (-Math.sin(from)).toFixed(2)); $('hurt').style.setProperty('--y', (-Math.cos(from) * 0.8).toFixed(2));
  });

  const proj = new THREE.Vector3();
  function tags() {
    const ui = uiScale(), W2 = innerWidth / 2, H2 = innerHeight / 2, placed = [];
    for (const r of raiders.list) {
      let el = r.tag;
      if (!el) {
        el = r.tag = document.createElement('div'); el.className = `tag${r.captain ? ' captain' : ''}`;
        el.innerHTML = `<span class="who"><b></b><span class="d"></span></span><span class="meters">${PARTS.map((k) => `<span class="meter ${k}"><i></i></span>`).join('')}</span><span class="arrow"></span>`;
        el.querySelector('b').textContent = r.captain ? r.name : r.R.cls;
        $('tags').append(el);
      }
      if (r.f.down) { el.remove(); continue; }
      proj.copy(r.f.pos); proj.y += r.R.length * 0.5 + 3; proj.project(camera);
      // in pixels from the middle of the screen; off screen (or behind), held at the edge she's nearest to
      const behind = proj.z > 1;
      let x = proj.x * W2 * (behind ? -1 : 1), y = -proj.y * H2 * (behind ? -1 : 1);
      const edge = behind || Math.abs(x) > W2 - 40 || y < -H2 + 50 || y > H2 - 20;
      const aside = behind || Math.abs(x) > W2 - 40;
      if (aside) { x = (x < 0 ? -1 : 1) * (W2 - 74 * ui); y = Math.max(-H2 * 0.4, Math.min(H2 * 0.3, y)); } // round to the side: turn that way
      else if (edge) y = y < 0 ? -H2 + 190 * ui : H2 - 60 * ui;
      el.classList.toggle('edge', edge); el.classList.toggle('locked', r === locked); el.classList.toggle('whole', PARTS.every((k) => r.f.frac(k) > 0.995));
      placed.push({ el, x: W2 + x, y: H2 + y });
      el.querySelector('.arrow').style.transform = aside ? `rotate(${x < 0 ? -90 : 90}deg)` : edge && y > 0 ? 'rotate(180deg)' : '';
      const d = `${Math.round(r.f.pos.distanceTo(player.pos)).toLocaleString()} m`, dEl = el.querySelector('.d'); if (dEl.textContent !== d) dEl.textContent = d;
      el.querySelectorAll('.meter i').forEach((i, n) => { i.style.width = `${(r.f.frac(PARTS[n]) * 100).toFixed(0)}%`; });
    }
    // marks that would land on top of each other are stacked instead
    placed.sort((a, b) => b.y - a.y);
    placed.forEach((a, i) => {
      for (let j = 0; j < i; j++) { const b = placed[j]; if (Math.abs(a.x - b.x) < 100 * ui && b.y - a.y < 30 * ui) a.y = b.y - 30 * ui; }
      a.el.style.transform = `translate(${(a.x / ui).toFixed(1)}px, ${(a.y / ui).toFixed(1)}px) translate(-50%, -100%)`;
    });
    for (const el of [...$('tags').children]) if (!raiders.list.some((r) => r.tag === el)) el.remove();
  }
  // the chart: small and round with her in the middle, or all of Aethermoor (M)
  function chart() {
    if (!mapArt) return;
    const box = mini.getBoundingClientRect(); if (Math.abs(box.width * devicePixelRatio - mini.width) > 1) sizeMap();
    drawChart(mctx, mini.width, mini.height, { art: mapArt, MAP, at: player.pos, heading: player.heading, look: player.heading + cam.yaw, big: mini.classList.contains('map-big'), extra: explore.drawMap,
      foes: raiders.list.filter((q) => !q.f.down).map((q) => ({ x: q.f.pos.x, z: q.f.pos.z, locked: q === locked, captain: !!q.captain })) });
  }
  function hud(dt, battery) {
    hudTimer -= dt; quiet = Math.max(0, quiet - dt);
    hurt = Math.max(0, hurt - dt * 1.2);
    // the red swells and fades, it never snaps; badly holed or going down, some of it stays
    const low = player.down ? 0.75 : player.frac('hull') < 0.25 ? 0.3 + Math.sin(time * 2.2) * 0.08 : 0;
    if (low && hurt < 0.05) { $('hurt').style.setProperty('--x', '0'); $('hurt').style.setProperty('--y', '0'); }
    hurtShown += (Math.max(hurt, low) - hurtShown) * (1 - Math.exp(-dt * 9)); $('hurt').style.opacity = hurtShown.toFixed(3);
    const n = gunnery.count(battery), rl = gunnery.ready[battery], full = gunnery.reload(battery);
    put('battery-name', n ? BATTERY_NAMES[battery] : `No ${BATTERY_NAMES[battery].toLowerCase()}`);
    put('battery-count', !n ? '–' : locked && !reach ? 'out of reach' : `${n} gun${n > 1 ? 's' : ''}`);
    sight(dt, { guns: n, wait: n ? Math.max(0, rl / full) : 1, target: locked, reach, aimPoint });
    tags();
    const calm = W.state !== 'fight' && W.state !== 'port';
    document.body.classList.toggle('show-ships', tab || (calm && W.state !== 'after' && !input.locked && !player.down));
    if (input.locked || (flown += dt) > 25) document.body.classList.add('aimed'); // the hint about the mouse goes once it's used, or after a while
    // the compass follows the view; a mark for each raider, and the way to go when exploring
    const bearing = (v) => compassDeg(Math.atan2(v.x - player.pos.x, v.z - player.pos.z)), way = explore.course ? explore.course.points[explore.course.next] : explore.waypoint;
    const marks = raiders.list.filter((q) => !q.f.down).map((q) => ({ at: bearing(q.f.pos), kind: q === locked ? 'locked' : q.captain ? 'captain' : 'foe' }));
    if (way) marks.push({ at: bearing(way), kind: 'way' });
    compass(compassDeg(player.heading + cam.yaw), compassDeg(player.heading), marks, uiScale());
    if (hudTimer > 0) return;
    hudTimer = 0.1;
    put('r-speed', String(Math.round(player.speed * 3.6)));
    put('r-height', `${Math.round(player.pos.y).toLocaleString()} m`);
    put('r-sail', `${Math.round(player.sail * 100)}%`);
    dial(player.speed / player.H.vmax, player.sail);
    for (const k of PARTS) {
      $(`h-${k}`).style.width = `${player.frac(k) * 100}%`;
      put(`n-${k}`, String(Math.ceil(player.health[k])));
      $(`row-${k}`).classList.toggle('low', player.frac(k) < 0.3);
    }
    updatePurse();
    abilityBar();
    if (W.state === 'after') $('c-time').style.transform = `scaleX(${Math.max(0, W.choiceTimer / 25)})`;
    const deg = compassDeg(player.heading);
    put('compass-text', `${['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]} ${Math.round(deg)}°`);
    const w = $('warn');
    if (player.down) w.hidden = true;
    else if (player.frac('crystals') < 0.5) { w.hidden = false; put('warn', 'The crystals are cracked: she\'s sinking'); }
    else if (player.lifted && player.vy > 4) { w.hidden = false; put('warn', 'High ground ahead: she\'s lifting over it'); }
    else if (player.pos.y > THINNING - 350) { w.hidden = false; put('warn', 'Nearing the Thinning: the crystals can\'t lift you higher'); }
    else if (Math.abs(player.pos.x) > MAP.w / 2 + 1500 || Math.abs(player.pos.z) > MAP.h / 2 + 1500) { w.hidden = false; put('warn', 'Open sea: Aethermoor is behind you'); }
    else w.hidden = true;
    const r = regionAt(player.pos.x, player.pos.z);
    if (r !== region && quiet <= 0 && W.state !== 'port' && (regionTimer -= 0.1) <= 0) { region = r; regionTimer = 2; put('region', r); flash($('region')); }
    if (W.state !== 'port') chart();
  }

  // the shards, the hold, the voyage and the Captain's level
  function updatePurse() {
    if (!player) return;
    const lv = P.levelOf(cap.renown);
    let html;
    if (W.mode === 'explore') html = `<span class="n">${regionAt(player.pos.x, player.pos.z)}</span><span class="v">Aethermoor</span>`;
    else if (W.mode === 'free') html = `<span class="n">Free flight</span><span class="v">Wave <b>${W.n + 1}</b> · downed <b>${downed}</b></span>`;
    else {
      const at = P.on(cap), waves = P.wavesIn(at.voyage);
      const pips = Array.from({ length: waves }, (_, i) => `<i class="${i + 1 < at.wave ? 'won' : i + 1 === at.wave ? 'now' : ''}${i + 1 === waves ? ' last' : ''}"></i>`).join('');
      html = `<span class="n">${P.CHARTS[cap.chart].name}</span><span class="v">Voyage <b>${at.voyage}</b> · wave <b>${at.wave}</b> of ${waves} · danger <b>${P.danger(cap)}</b></span><span class="pips" aria-hidden="true">${pips}</span>`
        + `<span class="m"><span title="In the hold: banked in port">${icon('hold')}${cap.hold.toLocaleString()} <small>${cap.streak ? `×${P.holdBonus(cap).toFixed(1)} ` : ''}in the hold</small></span><span title="Shards">${icon('shard')}${cap.shards.toLocaleString()} <small>shards</small></span></span>`;
    }
    $('level').hidden = W.mode !== 'campaign';
    if (html !== purseWas) { purseWas = html; $('purse').innerHTML = html; }
    put('level-n', String(lv.level));
    $('level-bar').style.width = `${lv.need ? (lv.into / lv.need) * 100 : 100}%`;
    put('level-pts', P.skillPoints(cap) > 0 ? ` · ${P.skillPoints(cap)} to spend` : '');
  }
  function abilityBar() {
    const have = new Map(abilities.view().map((a) => [a.id, a]));
    let i = 0;
    for (const el of $('abilities').querySelectorAll('[data-ability]')) {
      const a = have.get(el.dataset.ability);
      el.hidden = !a;
      if (!a) continue;
      el.style.setProperty('--i', String(i++)); el.style.setProperty('--back', `${((1 - a.wait) * 100).toFixed(0)}%`);
      el.classList.toggle('on', a.on); el.classList.toggle('ready', a.wait <= 0); el.classList.toggle('wait', a.wait > 0 && !a.on);
      const t = a.wait > 0 && !a.on ? String(Math.ceil(a.left)) : '', s = el.querySelector('small'); if (s.textContent !== t) s.textContent = t;
    }
    $('abilities').hidden = !have.size; $('abilities').style.setProperty('--n', String(have.size));
  }

  // the title screen: she sails on by herself, weaving a little, and nothing else happens; far out, she starts over
  function titleStart() { player.pos.set(...TITLE.from); player.heading = TITLE.sun + TITLE.bow; }
  function titleTick(dt) {
    player.update(dt, { turn: Math.sin(time * 0.07) * 0.06, climb: 0, sail: 0 }); player.sail = 0.85;
    if (Math.abs(player.pos.x) > 10500 || Math.abs(player.pos.z) > 7000) titleStart();
    player.ship.root.updateMatrixWorld(true);
    titleCamera(); look(dt);
    player.ship.glow.material.uniforms.uScale.value = camera.userData.pixelScale;
  }

  let last = performance.now(), time = 0, held = null;
  // one step of the game: controls, flying, the raiders, the camera, the guns, the shots, the HUD
  function tick(dt) {
    // paused (the settings, the photo camera): nothing moves; the photo camera can still fly round
    if (paused) { photo.frame(); if (photo.on) look(0); else land.update(camera, 0); return; }
    time += dt;
    const inp = held ?? input.read();
    if (atTitle()) { titleTick(dt); return; }
    for (const k of inp.pressed) {
      if (k >= '1' && k <= '6') { const id = SHIPS[+k - 1].id; if (W.mode !== 'campaign' || (W.state === 'port' && cap.ships.includes(id))) { P.chooseShip(cap, id); fly(id); garage.render(); } }
      else if (k === 't') board.cycle();
      else if (k === 'r' && W.state !== 'port') nextPower();
      else if (k === 'o' && W.state !== 'port') photo.enter();
      else if (k === 'c') { cam.yaw = 0; cam.pitch = 0.2; }
      else if (k === 'm') bigMap();
      else if (k === 'h') toggleHelp();
      else if (k === 'z') abilities.use('surge');
      else if (k === 'x') abilities.use('double');
      else if (k === 'v') abilities.use('control');
      else if (k === 'b') abilities.use('ward');
      else if (k === 'g') { if (W.state === 'port' && W.mode !== 'campaign') { garage.close(); frameView(); W.state = 'calm'; W.timer = Math.max(W.timer, 4); emit('mode', { mode: 'flight' }); } else openFreeGarage(); }
      else if (k === 'Enter' && document.activeElement?.matches('button:focus-visible')) continue; // Enter presses the button the keyboard is on
      else if (k === 'Enter' && W.state === 'after') director.flyOn();
      else if (k === 'p' && W.state === 'after') director.putIn();
      else if (k === 'Enter' && W.state === 'port' && W.mode === 'campaign') director.setSail();
    }
    // in port (or the free-flight garage) the world waits: the ship rides at anchor and the camera turns round her
    if (W.state === 'port') {
      player.ship.root.position.copy(player.pos); player.ship.root.rotation.set(0, player.heading, 0);
      player.ship.update(dt, { calm: true, turn: 0, climb: 0 });
      player.ship.root.updateMatrixWorld(true);
      cam.yaw += dt * 0.08; cam.zoom = portZoom();
      placeCamera(dt, { ...inp, look: { x: inp.look.x, y: inp.look.y }, lastLook: performance.now() / 1000 });
      look(dt);
      player.ship.glow.material.uniforms.uScale.value = camera.userData.pixelScale;
      director.update(dt);
      hud(dt, 'bow');
      board.update(); guide.update(dt); explore.update(dt); // in port these put themselves away
      return;
    }
    // the flagship's working parts: sail set, gun decks manned in a fight (or when a side is fired), damage shown
    const C = player.ship.control, facing = batteryFor(cam.yaw);
    if (C) {
      C.sail = player.sail;
      const fight = W.state === 'fight' && !player.down;
      for (const s of ['port', 'starboard']) C.stations[s] = fight || (inp.fire && facing === s) ? 1 : 0;
      for (const k of PARTS) C.damage[k] = 1 - player.frac(k);
    }
    abilities.update(dt);
    player.update(dt, inp);
    player.ship.root.updateMatrixWorld(true);
    const gone = raiders.update(dt, player, camera);
    placeCamera(dt, inp);
    const battery = batteryFor(cam.yaw);
    aimFor(battery);
    gunnery.update(dt);
    if (inp.fire && !player.down) {
      const n = gunnery.fire(battery, aimPoint, bolts, 'player', player.velocity);
      if (n) {
        player.ship.fire?.(battery);
        cam.shake = Math.max(cam.shake, Math.min(0.14, 0.05 + n * 0.006));
        emit('shot', { owner: 'player', battery, count: n, pos: player.pos });
      }
    }
    bolts.update(dt, hitTest, camera);
    smokeFrom(player, smoke, bolts.spark, dt);
    for (const r of raiders.list) smokeFrom(r.f, smoke, bolts.spark, dt);
    ward.update(player.ship, player.down ? 0 : abilities.ward(), dt);
    air.update(dt, camera); smoke.update(dt, camera);
    reward(gone);
    director.update(dt);
    look(dt);
    player.ship.glow.material.uniforms.uScale.value = camera.userData.pixelScale;
    hud(dt, battery);
    board.update(); guide.update(dt); explore.update(dt);
  }
  async function prepare() {
    const half = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), was = renderer.getRenderTarget();
    renderer.setRenderTarget(half);
    // both layers: the solid things, and what glows and smokes; those that are hidden for now as well
    const hidden = []; scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    const jobs = [0, FX].map((l) => { camera.layers.set(l); return renderer.compileAsync(scene, camera); });
    camera.layers.set(0); for (const o of hidden) o.visible = false;
    jobs.push(...quads.map((q) => renderer.compileAsync(q.scene, q.cam)));
    renderer.setRenderTarget(was);
    await Promise.race([Promise.allSettled(jobs), new Promise((done) => setTimeout(done, 30000))]);
    half.dispose();
    // and one real picture with a raider beside her, for what only shows itself when it's drawn
    const foe = raiders.spawn('skiff', player.pos.clone().add(new THREE.Vector3(40, 0, 40)), 0);
    foe.f.ship.root.updateMatrixWorld(true); titleCamera(); look(0); reflections.update(); stage.render(); raiders.clear();
  }
  function frame(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; // (a first picture can be stamped before the clock was set: never backwards)
    tick(dt);
    stage.render();
    requestAnimationFrame(frame);
  }
  // every shader is made ready behind the loading line, many at once, so the first minutes of flying don't stutter
  await prepare();
  last = performance.now(); requestAnimationFrame(frame);
  document.body.classList.add('ready');

  // for tools/check.mjs
  window.__game = {
    ready: true, get player() { return player; }, get gunnery() { return gunnery; }, cam, fly, input, raiders, bolts, renderer, camera, scene, waves: W,
    get captain() { return cap; }, director, garage, abilities, ward, begin, P,
    get hits() { return hits; }, get downed() { return downed; }, get locked() { return locked; },
    TITLE, sound, board, photo, guide, settingsPanel, explore, land, places, light, clouds, lens, stage, look, heightAt, settings, setSettings, on, emit, get aimPoint() { return aimPoint; }, smoke, air,
    get paused() { return paused; }, pause: setPaused, get power() { return powerMode; }, setPower, mode,
    // run the game's clock without drawing, holding these controls (for tests on slow software rendering;
    // tools/sim-voyage.mjs uses longer ticks to sail faster)
    step(seconds, controls = {}, dt = 1 / 60) {
      held = { turn: 0, climb: 0, sail: 0, fire: false, look: { x: 0, y: 0 }, zoom: 0, pressed: new Set(), lastLook: performance.now() / 1000, locked: false, ...controls };
      for (let t = 0; t < seconds - 1e-6; t += dt) { unseen = t + dt < seconds - 1e-6; tick(dt); }
      held = null; unseen = false;
    },
  };
}

main().catch((err) => {
  console.error(err);
  const e = $('error'); e.hidden = false; e.textContent = `The game couldn't start: ${err.message}`;
});
