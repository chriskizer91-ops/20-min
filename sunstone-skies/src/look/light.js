// light.js: one light for the whole picture. Everything that's drawn (the sky, the clouds, the land and sea, the ships,
// the smoke, the lens) reads the same numbers from U, so nothing can be lit by a different sun than the rest.
// A LOOK is a time and a weather: each chart has its own, and `go` glides from one to another. Within a look the day
// moves on with `day(k)`, k from 0 to 1: a voyage's first wave to its last.
// A look says where the sun is, what's in the air and what paint goes on top; atmosphere.js works the sky out of that,
// and the light on the ships and the land is taken from that sky, so they always belong together.
//
// The scale: linear light, where a white sail in full daylight is about 1. Lamps, crystals, fire and the sun's glint
// go far above that, and the lens (lens.js) turns it into a picture.
import * as THREE from 'three';
import { AZ, EL, paintSky, readSky, sunThrough } from './atmosphere.js';

const v3 = (...a) => ({ value: new THREE.Vector3(...a) }), num = (value) => ({ value });
export const U = {
  uTime: num(0),                 // seconds of the game's own clock (stands still when paused; the film tool sets it)
  uSun: v3(-0.8, 0.35, 0.3),     // towards the lamp that throws the shadows: the sun, or the moon at night
  uSunCol: v3(2.6, 2.3, 1.8),    // its light on a surface facing it
  uAmbUp: v3(0.42, 0.55, 0.8),   // the light of the sky, from above
  uAmbDn: v3(0.22, 0.24, 0.2),   // and what comes back up from the ground
  // these four are read off the finished sky: straight up, level at the sun's side, the tight glow round the sun, level away from it
  uZenith: v3(0.10, 0.24, 0.6), uHorizon: v3(0.62, 0.74, 0.88), uGlow: v3(1.0, 0.7, 0.4), // the sky's own colours
  uAir: v3(0.55, 0.68, 0.85),    // the haze far things fade into, away from the sun
  uAirDist: num(26000),          // metres until about two thirds of a far thing has faded into the haze (low down, less when high)
  uNight: num(0),                // 0 day .. 1 night (stars, lamps)
  uStorm: num(0),                // 0 fair .. 1 the worst weather
  uCloudiness: num(0.45),        // how much of the sky the clouds cover
  uExposure: num(1), uShade: v3(1, 1, 1), uContrast: num(1), uSat: num(1), // for the lens: brightness, the colour of the dark parts, and so on
  uSkyTex: { value: null },      // the whole sky as a small picture (atmosphere.js); read it with skyAt (air.js)
  uHaze: { value: new THREE.Vector4(0.7, 1.0, 1.5, 0.5) }, // how fast far things lose their red, green and blue; and how much mist lies low
  uDisc: num(0.01), uCirrus: num(0.5), uCirCol: v3(1, 1, 1), // how big the sun or moon looks (radians), the thin high clouds and the light on them
  uFlash: num(0), uFlashDir: v3(1, 0.1, 0), uFlashPos: v3(), uFlashCol: v3(0.75, 0.85, 1.25), // lightning: how bright right now (0..1), which way and where it is, its light
  uCamPos: v3(), uDepth: num(null), uRes: { value: new THREE.Vector2(1, 1) }, uNearFar: { value: new THREE.Vector2(1, 70000) },
  uInvViewProj: { value: new THREE.Matrix4() },
  uDice: num(0),                 // a different number for every sub picture, for whatever throws dice per dot
};

// where the lamp stands: degrees round (as the map lies: 0 east, 90 south, 180 west) and degrees up
const at = (round, up) => { const a = round * Math.PI / 180, b = up * Math.PI / 180; return [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]; };
// What the words in a look mean:
//   lamp: the colour and strength of the sun (or moon) where the ships fly; warm: how much of the evening's red it takes from the air
//   fill: how strong the light of the sky is; bounce: what comes back up from the ground
//   ray, mie, ozone: how much air, haze and ozone (1: a clear day on Earth); haloG: how tight the haze glows round the sun; dust: the colour of the haze
//   bright, tint, rich: the sky's strength, colour and how strong its colours are
//   low, mid, high, anti: paint: along the horizon towards the sun, a band over that, overhead, and low opposite the sun
//   halo: the tight glow round the sun; disc: how wide the sun or moon looks, in degrees to its edge
export const LOOKS = {
  // Fair Winds: late golden afternoon
  golden: { sun: at(159, 14), lamp: [3.2, 2.65, 1.9], warm: 0.6, fill: 4.0, bounce: 1.0,
    ray: 1, mie: 2.8, ozone: 1.4, haloG: 0.76, dust: [1.08, 0.94, 0.44], bright: 7.2, tint: [1.0, 0.97, 1.0], rich: 1.25,
    low: [0.52, 0.17, 0.03], lowTall: 0.12, mid: [0.05, 0.025, 0], midAt: 0.2, midWide: 0.2, high: [-0.01, 0, 0.02], anti: [0.12, 0.02, 0.07],
    halo: [2.4, 1.5, 0.62], disc: 0.62, cirrus: 0.62, airDist: 11500, mist: 0.75,
    night: 0, storm: 0, cloudiness: 0.42, exposure: 1, shade: [1, 0.96, 1.08], contrast: 1.05, sat: 1.05 },
  // Rough Air: a red sunset under broken storm clouds
  ember: { sun: at(166.7, 5), lamp: [3.05, 1.35, 0.5], warm: 0.25, fill: 4.6, bounce: 1.0,
    ray: 1.1, mie: 3.0, ozone: 2.4, haloG: 0.76, dust: [1.05, 0.72, 0.5], bright: 6.6, tint: [1.1, 0.88, 0.98], rich: 1.15,
    low: [0.55, 0.20, 0.03], lowTall: 0.06, mid: [0.36, 0.05, 0.03], midAt: 0.11, midWide: 0.17, high: [0.022, 0.0, 0.03], anti: [0.07, 0.01, 0.035],
    halo: [2.6, 1.05, 0.3], disc: 1.15, cirrus: 0.5, airDist: 11000, mist: 0.75,
    night: 0.15, storm: 0.65, cloudiness: 0.62, exposure: 1.15, shade: [1.02, 0.84, 1.40], contrast: 1.08, sat: 1.08 },
  // Black Sky: night, a bright moon, the crystals and guns the only warm light
  moon: { sun: at(-39.3, 30), lamp: [0.42, 0.52, 0.78], warm: 0, fill: 4.6, bounce: 1.0,
    ray: 1.1, mie: 1.2, ozone: 2, haloG: 0.72, dust: [0.62, 0.8, 1.35], bright: 0.85, tint: [0.64, 0.80, 1.2], rich: 1.15,
    low: [0, 0, 0], lowTall: 0.2, mid: [0, 0, 0], midAt: 0.3, midWide: 0.2, high: [0.001, 0.0015, 0.004], anti: [0, 0, 0],
    halo: [0.10, 0.13, 0.19], disc: 1.5, cirrus: 0.4, airDist: 12000, mist: 0.75,
    night: 1, storm: 0.3, cloudiness: 0.5, exposure: 2.05, shade: [0.94, 0.98, 1.2], contrast: 1.05, sat: 1 },
};
export const LOOK_FOR = { fair: 'golden', rough: 'ember', black: 'moon' }; // each chart's look
// How the day moves on within a look: what's different at some k (0 the first wave, 1 the last). What isn't named stays.
const DAY = {
  // high afternoon, the honey hour (as above), deep gold just before the sun goes
  golden: [
    [0, { sun: at(150, 31), lamp: [3.25, 2.85, 2.25], mie: 2.0, dust: [1.1, 0.98, 0.72], bright: 6.0, low: [0.10, 0.06, 0.02], mid: [0, 0, 0], anti: [0, 0, 0], halo: [2.0, 1.6, 1.05], airDist: 13500, mist: 0.6, cirrus: 0.55 }],
    [0.45, {}],
    [1, { sun: at(166, 6.5), lamp: [3.3, 2.2, 1.15], mie: 3.0, ozone: 2, dust: [1.2, 0.76, 0.42], bright: 7.5, rich: 1.15, low: [0.85, 0.30, 0.07], lowTall: 0.11, mid: [0.24, 0.08, 0.02], midAt: 0.14, midWide: 0.16, anti: [0.13, 0.03, 0.06], halo: [2.6, 1.3, 0.42], disc: 0.85, cirrus: 0.7, airDist: 10500, mist: 0.85 }],
  ],
  // storm-gold under the clouds, the violent sunset (as above), the last red band with the sun half down
  ember: [
    [0, { sun: at(160, 10.5), lamp: [3.1, 1.75, 0.78], bright: 6.4, rich: 1.2, tint: [1.05, 0.93, 0.92], low: [0.62, 0.30, 0.05], lowTall: 0.10, mid: [0.24, 0.07, 0.02], high: [0.012, 0.0, 0.016], anti: [0.05, 0.01, 0.02], halo: [2.5, 1.3, 0.45], disc: 0.9, night: 0.08, storm: 0.6 }],
    [0.4, {}],
    [1, { sun: at(172, 1.3), lamp: [2.5, 0.95, 0.40], fill: 6.0, bright: 7.5, ozone: 3.2, rich: 1.2, low: [0.62, 0.12, 0.012], lowTall: 0.045, mid: [0.30, 0.022, 0.028], midAt: 0.07, midWide: 0.12, high: [0.012, 0.0, 0.030], anti: [0.045, 0.008, 0.04], halo: [1.9, 0.50, 0.12], disc: 1.35, night: 0.42, storm: 0.72, exposure: 1.3 }],
  ],
  // the moon just up and warm, climbing (as above), high and small
  moon: [
    [0, { sun: at(-22, 15), lamp: [0.46, 0.49, 0.66], fill: 5.6, halo: [0.14, 0.13, 0.15], disc: 1.7, bright: 0.8 }],
    [0.5, {}],
    [1, { sun: at(-62, 47), lamp: [0.42, 0.54, 0.82], disc: 1.4, bright: 0.85 }],
  ],
};
export const DAY_START = { golden: 0.45, ember: 0.4, moon: 0.5 }; // the hour each look has when nobody asks for another
const mix = (a, b, k) => Object.fromEntries(Object.keys(a).map((n) => [n, Array.isArray(a[n]) ? a[n].map((x, i) => x + (b[n][i] - x) * k) : a[n] + (b[n] - a[n]) * k]));
const smooth = (k) => k * k * (3 - 2 * k), copy = (o) => mix(o, o, 0);
// a look at one hour of its day
export function lookAt(name, k = DAY_START[name]) {
  const days = DAY[name], base = LOOKS[name]; k = Math.min(1, Math.max(0, k));
  let i = 0; while (i < days.length - 2 && k > days[i + 1][0]) i++;
  const [k0, a] = days[i], [k1, b] = days[i + 1];
  return mix({ ...base, ...a }, { ...base, ...b }, Math.min(1, Math.max(0, (k - k0) / (k1 - k0))));
}
// Lightning, by the game's clock: one gentle flicker every 8 to 20 seconds, sometimes a double (never more than two
// flashes in a second). flashAt(seconds) -> { on: 0..1, n: which one }
const dice = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
export function flashAt(time) {
  const n = Math.floor(time / 14), t = time - n * 14 - 4 - dice(n) * 6; // one in every 14 s, somewhere between its 4th and 10th
  const pulse = (x, fall) => (x <= 0 ? 0 : Math.min(1, x / 0.08) * Math.exp(-Math.max(0, x - 0.08) / fall));
  return { on: Math.min(1, (0.55 + 0.45 * dice(n + 0.3)) * Math.max(pulse(t, 0.16), dice(n + 0.6) > 0.4 ? 0.75 * pulse(t - 0.42, 0.3) : 0)), n };
}

const PLAIN = { airDist: 'uAirDist', night: 'uNight', storm: 'uStorm', cloudiness: 'uCloudiness', exposure: 'uExposure', contrast: 'uContrast', sat: 'uSat', cirrus: 'uCirrus' };
const SKY = new Float32Array(AZ * EL * 4), HALF = new Uint16Array(AZ * EL * 4);
U.uSkyTex.value = new THREE.DataTexture(HALF, AZ, EL, THREE.RGBAFormat, THREE.HalfFloatType, undefined, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter);
// the sky's light from a direction, for the game's own sums: the same as skyAt in the shaders, without the tight glow. -> [r, g, b]
export function skyColour(d) { const s = U.uSun.value, l = Math.hypot(d.x, d.z) * Math.hypot(s.x, s.z); return readSky(SKY, d.y, l > 1e-5 ? (d.x * s.x + d.z * s.z) / l : 0); }

// three.js's own lights follow U, for the ships' materials. makeLight(scene) -> { sun, hemi, set, go, day, update, now, name }
export function makeLight(scene) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), sun = new THREE.DirectionalLight(0xffffff, 1);
  hemi.layers.enableAll(); sun.layers.enableAll();
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(hemi, sun, sun.target);
  let name = 'golden', hour = DAY_START.golden, wanted = hour, pace = 0, now = lookAt(name), from = null, t = 1, span = 1, turned = true, own = false;
  const ambUp = new THREE.Vector3(), ambDn = new THREE.Vector3();
  let painted = null; // the look the sky was last worked out for
  const far = (a, b) => { let d = 0; for (const k of Object.keys(a)) if (Array.isArray(a[k])) a[k].forEach((x, i) => { d = Math.max(d, Math.abs(x - b[k][i]) / (k === 'sun' ? 1 : Math.max(0.2, Math.abs(x)))); }); else if (!(k in PLAIN)) d = Math.max(d, Math.abs(a[k] - b[k]) / Math.max(0.05, Math.abs(a[k]))); return d; };
  function put(all = true) {
    for (const [k, u] of Object.entries(PLAIN)) U[u].value = now[k];
    U.uSun.value.set(...now.sun).normalize(); U.uShade.value.set(...now.shade); U.uHaze.value.w = now.mist; U.uDisc.value = now.disc * Math.PI / 180;
    // the lamp: its colour after the air it came through; it goes out as it sinks
    const sy = U.uSun.value.y, T = sunThrough(now, Math.max(sy, 0.012)), top = Math.max(...T, 1e-6), out = Math.min(1, Math.max(0, (sy + 0.01) / 0.03));
    U.uSunCol.value.set(...now.lamp.map((c, i) => c * Math.pow(T[i] / top, now.warm) * out));
    U.uGlow.value.set(...now.halo).multiplyScalar(out);
    if (!all && painted && far(now, painted) < 0.005) return; // too small a change to see: the sky stays for now
    painted = copy(now); turned = true;
    paintSky(now, SKY); for (let i = 0; i < SKY.length; i++) HALF[i] = THREE.DataUtils.toHalfFloat(Math.min(SKY[i], 60000));
    U.uSkyTex.value.needsUpdate = true;
    // the light of the sky on something facing up, added up over all of it; and what the ground sends back
    const up = [0, 0, 0]; let all1 = 0;
    for (let j = 1; j <= 12; j++) for (let i = 0; i < 9; i++) { const y = (j - 0.5) / 12, c = readSky(SKY, y, Math.cos((i + 0.5) / 9 * Math.PI)); all1 += y; for (let q = 0; q < 3; q++) up[q] += c[q] * y; }
    const pale = (up[0] * 0.25 + up[1] * 0.6 + up[2] * 0.15); // the clouds and the land mix the sky's colours a little
    ambUp.set(...up.map((c) => (c * 0.72 + pale * 0.28) / all1 * now.fill));
    const S = U.uSunCol.value; ambDn.set((S.x * sy * 0.5 + ambUp.x) * 0.30, (S.y * sy * 0.5 + ambUp.y) * 0.27, (S.z * sy * 0.5 + ambUp.z) * 0.20).multiplyScalar(now.bounce);
    U.uZenith.value.set(...readSky(SKY, 1, 0)); U.uHorizon.value.set(...readSky(SKY, 0.03, 0.2)); U.uAir.value.set(...readSky(SKY, 0.03, -0.7));
    const hi = sunThrough(now, sy, 9); U.uCirCol.value.set(...hi.map((c, i) => now.bright * now.tint[i] * c * [1, 1.07, 1.02][i]));
  }
  // flicker: the lightning lifts the light of the sky a little for everything, and the clouds and haze read it themselves
  function lamps(centre) {
    const gate = smooth(Math.min(1, Math.max(0, (now.storm - 0.45) / 0.15))) * (1 - now.night > 0.5 ? 1 : 0), f = gate > 0 && api.lightning ? flashAt(U.uTime.value) : { on: 0, n: 0 };
    const k = U.uFlash.value = f.on * gate, F = U.uFlashCol.value;
    if (k > 0) { const a = dice(f.n + 0.1), b = dice(f.n + 0.2); U.uFlashPos.value.set((a - 0.5) * 21000, 1500, (b - 0.5) * 14000); if (centre) U.uFlashDir.value.copy(U.uFlashPos.value).sub(centre).normalize(); }
    U.uAmbUp.value.copy(ambUp).addScaledVector(F, k * 0.35); U.uAmbDn.value.copy(ambDn).addScaledVector(F, k * 0.06);
    const c = U.uSunCol.value, m = Math.max(c.x, c.y, c.z, 1e-6), a = U.uAmbUp.value, b = U.uAmbDn.value;
    sun.color.setRGB(c.x / m, c.y / m, c.z / m, THREE.LinearSRGBColorSpace); hemi.color.setRGB(a.x, a.y, a.z, THREE.LinearSRGBColorSpace); hemi.groundColor.setRGB(b.x, b.y, b.z, THREE.LinearSRGBColorSpace);
    // three.js spreads a lamp's light by pi, our own shaders don't: without this the ships stand in a third of the land's sun
    sun.intensity = m * api.clear * 2.2; hemi.intensity = 1;
  }
  const api = {
    sun, hemi, get now() { return now; }, get name() { return name; }, get hour() { return hour; },
    lightning: true, // false: no lightning at all
    // how much of the sun reaches the ship you fly (a cloud between dims it); set every frame from the clouds
    clear: 1,
    // a look at once: its name (and an hour of its day), or numbers of your own over the golden one
    set(look, k) {
      own = typeof look !== 'string'; name = own ? 'own' : look; t = 1;
      if (own) now = { ...lookAt('golden'), ...copy(look) }; else { hour = wanted = k ?? DAY_START[name]; now = lookAt(name, hour); }
      put(); lamps();
    },
    // glide to a look over some seconds
    go(look, seconds = 8, k) { if (look === name) return; if (seconds <= 0) { api.set(look, k); return; } name = look; own = false; from = copy(now); hour = wanted = k ?? DAY_START[look]; t = 0; span = seconds; },
    // the day moves on: 0 the look's first hour .. 1 its last. Glides there over some seconds; 0: at once
    day(k, seconds = 25) {
      if (own) return; wanted = Math.min(1, Math.max(0, k));
      if (seconds <= 0) { hour = wanted; if (t >= 1) { now = lookAt(name, hour); put(); lamps(); } } else pace = Math.abs(wanted - hour) / seconds;
    },
    // true once after the light changed enough that the reflections on the ships should be made again
    turned() { const q = turned; turned = false; return q; },
    update(dt, centre) {
      if (hour !== wanted) { const s = pace * dt; hour = Math.abs(wanted - hour) <= s ? wanted : hour + Math.sign(wanted - hour) * s; if (t >= 1) { now = lookAt(name, hour); put(hour === wanted); } }
      if (t < 1) {
        t = Math.min(1, t + dt / span); const k = smooth(t), to = lookAt(name, hour);
        now = mix(from, to, k);
        // between day and night the sun sinks below the horizon, and only then the moon comes up (or the other way round)
        if (Math.abs(from.night - to.night) > 0.5) { const s = k < 0.5 ? from.sun : to.sun, d = Math.abs(2 * k - 1), l = Math.hypot(s[0], s[2]) || 1, e = Math.asin(s[1] / Math.hypot(...s)) * d - 0.12 * (1 - d); now.sun = [s[0] / l * Math.cos(e), Math.sin(e), s[2] / l * Math.cos(e)]; now.disc = (k < 0.5 ? from : to).disc; now.lamp = [...(k < 0.5 ? from : to).lamp];
          for (const [p, dusk] of [['low', [0.20, 0.10, 0.08]], ['mid', [0.05, 0.035, 0.055]], ['anti', [0.03, 0.05, 0.10]], ['high', [0.018, 0.032, 0.085]]]) now[p] = now[p].map((c, i) => c * d * d + dusk[i] * (1 - d)); } // a blue dusk in between
        put(t >= 1);
      }
      lamps(centre);
      if (centre) { sun.target.position.copy(centre); sun.position.copy(centre).addScaledVector(U.uSun.value, 400); }
    },
  };
  put(); lamps();
  return api;
}
