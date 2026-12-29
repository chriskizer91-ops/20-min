// glows.js: the air lit up round every lantern, lit window, crystal and gun, and the embers drifting off the crystals.
// Small and soft: the lens (look/lens.js) makes the real glare. They're drawn after the clouds (layer FX), fade where
// they touch the ship, and lie under the same air and clouds as everything else. By day they nearly vanish. A lantern
// far away never shrinks below a dot or two, so a raider's red lights can be told at a kilometre in the dark.
import * as THREE from 'three';
import { U as LOOK } from '../look/light.js';
import { AIR_GLSL } from '../look/air.js';
import { CLOUD_GLSL } from '../look/clouds.js';
import { DEPTH_GLSL, FX } from '../look/stage.js';
import { CHANNELS } from './rig.js';

export const GLOW_CH = 48;
const F = (a, n) => new THREE.Float32BufferAttribute(a, n);

// glows: [{ p, size (m across), color: 'lamp' or 'gem', chan, tag, rig, pulse, flicker }]
export function glowGeometry(glows, colours) {
  const pos = [], col = [], size = [], kind = [], chan = [], tag = [], rig = [], rp = [], ra = [];
  for (const g of glows) {
    pos.push(g.p.x, g.p.y, g.p.z); col.push(...colours[g.color]); size.push(g.size); kind.push(g.pulse ? 1 : g.flicker ? 2 : g.color === 'lamp' ? 3 : 0); chan.push(g.chan ?? 0); tag.push(g.tag ?? 0);
    rig.push(g.rig?.ch ?? 0); rp.push(...(g.rig ? g.rig.pivot.toArray() : [0, 0, 0])); ra.push(...(g.rig ? g.rig.axis.toArray() : [0, 1, 0]));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', F(pos, 3)); geo.setAttribute('tone', F(col, 3)); geo.setAttribute('size', F(size, 1)); geo.setAttribute('kind', F(kind, 1));
  geo.setAttribute('chan', F(chan, 1)); geo.setAttribute('tag', F(tag, 1)); geo.setAttribute('rig', F(rig, 1)); geo.setAttribute('rigP', F(rp, 3)); geo.setAttribute('rigA', F(ra, 3));
  return geo;
}
// uDepth is only there in the game's stage; the shipyard draws straight to the screen
const HAZE = /* glsl */`
  uniform float uStaged;
  float clearOf(float soft) { return uStaged > 0.5 ? softEdge(soft) : 1.0; }
  float through(vec3 w) { return uStaged > 0.5 ? airTo(w).a * cloudVeil(gl_FragCoord.xy / uRes, length(w - uCamPos)) : 1.0; }
`;
const staged = (pts) => { const u = pts.material.uniforms; pts.onBeforeRender = () => { u.uStaged.value = LOOK.uDepth.value ? 1 : 0; }; pts.frustumCulled = false; pts.layers.set(FX); return pts; };

export function glowPoints(geo, U) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...LOOK, uClock: U.uTime, uScale: { value: 400 }, uCrystal: U.uCrystal, uRig: U.uRig, uGlowK: { value: new Array(GLOW_CH).fill(1) }, uStaged: { value: 0 } },
    vertexShader: `attribute vec3 tone, rigP, rigA; attribute float size, kind, chan, tag, rig;
      varying vec3 vCol, vW; varying float vSoft; uniform float uClock, uScale, uCrystal, uNight, uGlowK[${GLOW_CH}]; uniform vec3 uRig[${CHANNELS}];
      vec3 rigRot(vec3 v, vec3 a, float t) { float c = cos(t), s = sin(t); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
      void main() {
        vec3 p = position; vec3 rs = uRig[int(rig + 0.5)];
        if (rig > 0.5) p = rigP + rigRot(p - rigP, rigA, rs.x) + rigA * rs.y;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vW = (modelMatrix * vec4(p, 1.0)).xyz; float ph = position.x * 3.1 + position.z * 1.7;
        float k = kind > 2.5 ? 0.6 : kind > 1.5 ? 0.92 + 0.08 * sin(uClock * 11.0 + ph) + 0.05 * sin(uClock * 6.3 + ph) : kind > 0.5 ? 0.9 + 0.1 * sin(uClock * 2.4 + ph) : 1.0;
        k *= uGlowK[int(chan + 0.5)]; if (chan > 0.5 && chan < 1.5) k *= 1.0 - step(uCrystal, tag);
        k *= kind > 1.5 ? mix(0.10, 0.85, uNight) : mix(0.16, 0.34, uNight);
        float d = size * (kind > 1.5 ? 0.85 : 0.95) * mix(0.8, 1.15, uNight), px = d * uScale / max(-mv.z, 0.1), least = kind > 1.5 && kind < 2.5 ? mix(0.0, 4.5, uNight) : 0.0;
        // smaller than a dot or two: keep its size and let it dim instead, though slower than it should
        float real = min(px, 400.0); if (real < least) { k *= mix(1.0, real / least, 0.55) * 1.6; real = least; }
        vCol = tone * k; vSoft = d * 0.35; gl_PointSize = k < 0.004 ? 0.0 : real;
        mv.xyz *= 1.0 - min(0.5, d * 0.22 / max(length(mv.xyz), 0.1)); // in front of what it sits in
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec3 vCol, vW; varying float vSoft; ${AIR_GLSL} ${CLOUD_GLSL} ${DEPTH_GLSL} ${HAZE}
      void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r >= 1.0) discard;
        float e = 1.0 - r, a = e * e * (0.35 * e + 0.85 * e * e * e * e); gl_FragColor = vec4(vCol * a * clearOf(vSoft) * through(vW), 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = staged(new THREE.Points(geo, mat)); pts.renderOrder = 2; return pts;
}

// Embers drifting up off every crystal; a dead crystal gives none
export function emberGeometry(embers, per) {
  const pos = [], seed = [], spread = [], tag = [];
  embers.forEach((e, i) => { for (let k = 0; k < per; k++) { pos.push(e.p.x, e.p.y, e.p.z); seed.push(i * 13.7 + k * 1.618); spread.push(e.r, e.h); tag.push(e.tag ?? 0); } });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', F(pos, 3)); geo.setAttribute('seed', F(seed, 1)); geo.setAttribute('spread', F(spread, 2)); geo.setAttribute('tag', F(tag, 1));
  return geo;
}
export function emberPoints(geo, U) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...LOOK, uClock: U.uTime, uScale: { value: 400 }, uCrystal: U.uCrystal, uGemCol: U.uGemCol, uWind: U.uWind, uStaged: { value: 0 } },
    vertexShader: `attribute float seed, tag; attribute vec2 spread; uniform float uClock, uScale, uCrystal; uniform vec4 uWind; varying float vA, vHot; varying vec3 vW;
      float h1(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        float life = fract(uClock * (0.30 + 0.16 * h1(seed)) + h1(seed * 1.3)), a = h1(seed * 2.1) * 6.2831 + uClock * (0.6 + h1(seed) * 0.8);
        vec3 p = position + vec3(cos(a) * spread.x * (0.3 + life * 0.9), life * spread.y * 1.3, sin(a) * spread.x * (0.3 + life * 0.9) - life * life * spread.y * uWind.z * 3.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); vW = (modelMatrix * vec4(p, 1.0)).xyz;
        float px = (0.016 + 0.018 * h1(seed * 3.3)) * spread.y * uScale / max(-mv.z, 0.1);
        vA = smoothstep(0.0, 0.08, life) * (1.0 - life) * (1.0 - step(uCrystal, tag)) * (0.6 + 0.4 * sin(uClock * 9.0 + seed * 5.0)); vHot = 1.0 - life; if (px < 1.5) { vA *= px / 1.5 * px / 1.5; px = 1.5; }
        gl_PointSize = vA < 0.004 ? 0.0 : px; gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vA, vHot; varying vec3 vW; uniform vec3 uGemCol; ${AIR_GLSL} ${CLOUD_GLSL} ${DEPTH_GLSL} ${HAZE}
      void main() { float r = length(gl_PointCoord - 0.5) * 2.0, a = pow(max(0.0, 1.0 - r), 1.4) * vA; if (a < 0.004) discard;
        gl_FragColor = vec4(mix(uGemCol, mix(uGemCol, vec3(1.0, 0.8, 0.5), 0.35), vHot) * a * 3.0 * through(vW), 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = staged(new THREE.Points(geo, mat)); pts.renderOrder = 3; return pts;
}
