// light.js: one light for the whole picture. Everything that's drawn (the sky, the clouds, the land and sea, the ships,
// the smoke, the lens) reads the same numbers from U, so nothing can be lit by a different sun than the rest.
// A LOOK is a time and a weather: each chart has its own, and `go` glides from one to another.
//
// The scale: linear light, where a white sail in full daylight is about 1. Lamps, crystals, fire and the sun's glint
// go far above that, and the lens (lens.js) turns it into a picture.
import * as THREE from 'three';

const v3 = (...a) => ({ value: new THREE.Vector3(...a) }), num = (value) => ({ value });
export const U = {
  uTime: num(0),                 // seconds of the game's own clock (stands still when paused; the film tool sets it)
  uSun: v3(-0.8, 0.35, 0.3),     // towards the lamp that throws the shadows: the sun, or the moon at night
  uSunCol: v3(2.6, 2.3, 1.8),    // its light on a surface facing it
  uAmbUp: v3(0.42, 0.55, 0.8),   // the light of the sky, from above
  uAmbDn: v3(0.22, 0.24, 0.2),   // and what comes back up from the ground
  uZenith: v3(0.10, 0.24, 0.6), uHorizon: v3(0.62, 0.74, 0.88), uGlow: v3(1.0, 0.7, 0.4), // the sky's own colours
  uAir: v3(0.55, 0.68, 0.85),    // the haze far things fade into, away from the sun
  uAirDist: num(26000),          // metres until two thirds of a far thing has faded into the haze (at sea level)
  uNight: num(0),                // 0 day .. 1 night (stars, lamps)
  uStorm: num(0),                // 0 fair .. 1 the worst weather
  uCloudiness: num(0.45),        // how much of the sky the clouds cover
  uExposure: num(1), uShade: v3(1, 1, 1), uContrast: num(1), uSat: num(1), // for the lens: brightness, the colour of the dark parts, and so on
  uCamPos: v3(), uDepth: num(null), uRes: { value: new THREE.Vector2(1, 1) }, uNearFar: { value: new THREE.Vector2(1, 70000) },
  uInvViewProj: { value: new THREE.Matrix4() },
  uDice: num(0),                 // a different number for every sub picture, for whatever throws dice per dot
};

const L = (o) => o;
export const LOOKS = {
  // Fair Winds: late golden afternoon
  golden: L({ sun: [-0.80, 0.34, 0.30], sunCol: [3.1, 2.35, 1.45], ambUp: [0.36, 0.50, 0.78], ambDn: [0.26, 0.24, 0.18], zenith: [0.07, 0.19, 0.50], horizon: [0.62, 0.68, 0.76], glow: [1.25, 0.78, 0.36],
    air: [0.52, 0.62, 0.78], airDist: 26000, night: 0, storm: 0, cloudiness: 0.42, exposure: 1, shade: [1, 0.96, 1.08], contrast: 1.05, sat: 1.05 }),
  // Rough Air: a red sunset under broken storm clouds
  ember: L({ sun: [-0.93, 0.10, 0.22], sunCol: [3.0, 1.25, 0.45], ambUp: [0.26, 0.24, 0.42], ambDn: [0.16, 0.11, 0.12], zenith: [0.06, 0.08, 0.24], horizon: [0.60, 0.36, 0.38], glow: [1.9, 0.72, 0.22],
    air: [0.40, 0.30, 0.42], airDist: 19000, night: 0.15, storm: 0.65, cloudiness: 0.62, exposure: 1.15, shade: [1.02, 0.84, 1.40], contrast: 1.08, sat: 1.08 }),
  // Black Sky: night, a bright moon, the crystals and guns the only warm light
  moon: L({ sun: [0.55, 0.52, -0.45], sunCol: [0.42, 0.52, 0.78], ambUp: [0.045, 0.07, 0.15], ambDn: [0.02, 0.028, 0.045], zenith: [0.006, 0.012, 0.04], horizon: [0.05, 0.075, 0.14], glow: [0.16, 0.18, 0.26],
    air: [0.035, 0.05, 0.10], airDist: 24000, night: 1, storm: 0.3, cloudiness: 0.5, exposure: 1.6, shade: [0.94, 0.98, 1.2], contrast: 1.05, sat: 1 }),
};
export const LOOK_FOR = { fair: 'golden', rough: 'ember', black: 'moon' }; // each chart's look

const TO = { sun: 'uSun', sunCol: 'uSunCol', ambUp: 'uAmbUp', ambDn: 'uAmbDn', zenith: 'uZenith', horizon: 'uHorizon', glow: 'uGlow', air: 'uAir', airDist: 'uAirDist', night: 'uNight', storm: 'uStorm',
  cloudiness: 'uCloudiness', exposure: 'uExposure', shade: 'uShade', contrast: 'uContrast', sat: 'uSat' };
const copy = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v]));

// three.js's own lights follow U, for the ships' materials. makeLight(scene) -> { sun, hemi, set, go, update, now, name }
export function makeLight(scene) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1), sun = new THREE.DirectionalLight(0xffffff, 1);
  hemi.layers.enableAll(); sun.layers.enableAll();
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(hemi, sun, sun.target);
  let now = copy(LOOKS.golden), from = null, to = null, t = 1, span = 1, name = 'golden', turned = true;
  function put() {
    for (const [k, v] of Object.entries(now)) { const u = U[TO[k]]; if (Array.isArray(v)) u.value.set(...v); else u.value = v; }
    U.uSun.value.normalize();
    const c = U.uSunCol.value, m = Math.max(c.x, c.y, c.z, 1e-6); sun.color.setRGB(c.x / m, c.y / m, c.z / m, THREE.LinearSRGBColorSpace);
    const a = U.uAmbUp.value, b = U.uAmbDn.value; hemi.color.setRGB(a.x, a.y, a.z, THREE.LinearSRGBColorSpace); hemi.groundColor.setRGB(b.x, b.y, b.z, THREE.LinearSRGBColorSpace);
    turned = true;
  }
  const api = {
    sun, hemi, get now() { return now; }, get name() { return name; },
    // how much of the sun reaches the ship you fly (a cloud between dims it); set every frame from the clouds
    clear: 1,
    set(look) { name = typeof look === 'string' ? look : 'own'; now = copy(typeof look === 'string' ? LOOKS[look] : { ...LOOKS.golden, ...look }); t = 1; put(); },
    // glide to a look over some seconds
    go(look, seconds = 8) { if (look === name) return; if (seconds <= 0) { api.set(look); return; } name = look; from = copy(now); to = LOOKS[look]; t = 0; span = seconds; },
    // true once after the light changed enough that the reflections on the ships should be made again
    turned() { const q = turned; turned = false; return q; },
    update(dt, centre) {
      if (t < 1) {
        t = Math.min(1, t + dt / span); const k = t * t * (3 - 2 * t);
        for (const key of Object.keys(now)) now[key] = Array.isArray(now[key]) ? now[key].map((_, i) => from[key][i] + (to[key][i] - from[key][i]) * k) : from[key] + (to[key] - from[key]) * k;
        put();
      }
      const c = U.uSunCol.value; sun.intensity = Math.max(c.x, c.y, c.z) * api.clear; hemi.intensity = 1;
      if (centre) { sun.target.position.copy(centre); sun.position.copy(centre).addScaledVector(U.uSun.value, 400); }
    },
  };
  put();
  return api;
}
