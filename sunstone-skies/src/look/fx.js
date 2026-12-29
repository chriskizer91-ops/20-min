// fx.js: fire, smoke, sparks and flying pieces: the engine under them all (what happens when is in fx-battle.js and
// fx-wind.js). Nearly everything here is worked out from when and how it was born, so any moment can be drawn again.
//   puff    a ball of smoke, fire or flame: film strips of a real moving gas (assets/fx/, made by tools/fx-bake/), lit
//           from any side by the sun, the sky and the guns. All of them are one batch, drawn far to near
//   glint   light by itself: a glow, a spark, a muzzle's jet, a ring, a star. One batch, added on top
//   chunk   a solid piece flying off: a splinter, a rag of sail, a shard of crystal. One batch on layer 0
//   lamp    two real lights at most, that the flashes share: they light the ships and the smoke
// makeFx(scene) gives the same engine every time for the same scene. fx.update(dt, camera) once a step, last.
import * as THREE from 'three';
import powderUrl from '../../assets/fx/powder.webp';
import blastUrl from '../../assets/fx/blast.webp';
import flameUrl from '../../assets/fx/flame.webp';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';
import { DEPTH_GLSL } from './stage.js';
import { quad } from './quad.js';

export const WIND = new THREE.Vector3(3.4, 0.25, 1.7); // metres a second, everywhere: smoke, vapour, motes and rags drift with it
export const POWDER = 0, BLAST = 1, FLAME = 2;           // the film strips
export const GLOW = 0, SPARK = 1, JET = 2, RING = 3, STAR = 4; // the kinds of glint
export const WOOD = 0, CLOTH = 1, SHARD = 2;             // the kinds of chunk

// a dice of its own, so nothing here touches the game's Math.random
export function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const F = {
  uFxTime: { value: 0 }, uWind: { value: WIND }, uSoft: { value: 1 }, uPuffA: { value: null }, uPuffB: { value: null }, uFlame: { value: null },
  uLampP: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uLampC: { value: [new THREE.Vector3(), new THREE.Vector3()] }, // where (w: 1/how far it reaches, squared), and its light
  uAimClear: { value: 0.5 },
};
export const FXU = F;

// ---------- the film strips, unpacked once from grey pictures into two textures ----------
const SHEET = { w: 3072, h: 1536 };
// the pictures start opening with the page; fxReady is there to wait for, so the first shot has its smoke
const load = (url) => { const i = new Image(); i.src = url; return i.decode().then(() => i); };
let pictures = null, packed = false;
export const fxReady = Promise.all([powderUrl, blastUrl, flameUrl].map(load)).then((all) => { pictures = all; }).catch((err) => console.error('The smoke pictures did not load', err));
function unpack(renderer) {
  if (packed || !pictures) return; packed = true;
  const [p, b, f] = pictures; pictures = null;
    // each picture holds eight grey layers side by side, four across and two down: right, left, top, bottom / front, back, thick, hot
    const tex = (im) => { const t = new THREE.Texture(im); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; };
    const tp = tex(p), tb = tex(b);
    const pack = (row) => {
      const rt = new THREE.WebGLRenderTarget(SHEET.w, SHEET.h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
      const q = quad(`uniform sampler2D uP, uB; varying vec2 vUv;
        vec4 four(sampler2D t, vec2 u) { vec2 k = vec2(0.25, 0.5); u.y += ${row}.0; return vec4(texture2D(t, u * k).r, texture2D(t, (u + vec2(1.0, 0.0)) * k).r, texture2D(t, (u + vec2(2.0, 0.0)) * k).r, texture2D(t, (u + vec2(3.0, 0.0)) * k).r); }
        void main() { vec2 u = vec2(fract(vUv.x * 2.0), vUv.y); gl_FragColor = vUv.x < 0.5 ? four(uP, u) : four(uB, u); }`, { uP: { value: tp }, uB: { value: tb } });
      q.draw(renderer, rt); q.material.dispose(); return rt.texture;
    };
    F.uPuffA.value = pack(0); F.uPuffB.value = pack(1); tp.dispose(); tb.dispose();
    const t = new THREE.Texture(f); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; F.uFlame.value = t;
}

// ---------- shader pieces ----------
export const FX_GLSL = /* glsl */`
  uniform float uFxTime, uSoft; uniform vec3 uWind; uniform vec4 uLampP[2]; uniform vec3 uLampC[2];
  float h11(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n21(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
  // where something thrown at v is after t seconds: k slows it to the wind's speed, g pulls it down
  vec3 thrown(vec3 v, float t, float k, float g) { float e = (1.0 - exp(-k * t)) / k; return uWind * t + (v - uWind) * e - vec3(0.0, g / k * (t - e), 0.0); }
  vec3 thrownV(vec3 v, float t, float k, float g) { float e = exp(-k * t); return uWind * (1.0 - e) + v * e - vec3(0.0, g / k * (1.0 - e), 0.0); }
  // the colour of fire, from cool (0) to white hot (1)
  vec3 fire(float t) { return vec3(1.0, 0.22, 0.035) * t * t * 5.0 + vec3(1.0, 0.50, 0.11) * pow(t, 4.0) * 13.0 + vec3(0.7, 0.8, 0.55) * pow(t, 8.0) * 9.0; }
`;
const HEAD_V = `${AIR_GLSL} ${CLOUD_GLSL} ${FX_GLSL} uniform vec2 uRes;`, HEAD_F = `${AIR_GLSL} ${CLOUD_GLSL} ${DEPTH_GLSL} ${FX_GLSL}`;
export const fxMaterial = (o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...o, uniforms: { ...U, ...F, ...o.uniforms }, vertexShader: HEAD_V + o.vertexShader, fragmentShader: HEAD_F + o.fragmentShader });
const PREMUL = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true };
export { PREMUL };

const puffMat = () => fxMaterial({
  ...PREMUL,
  vertexShader: `
    uniform float uAimClear; attribute vec4 iP, iA, iC, iX; // middle + size; frame, thickness, turn, heat; colour + strip (+0.5: mirrored); axis + stretch
    varying vec2 vQ; varying vec4 vF, vC, vAir; varying vec3 vSunL, vLampL, vLampC, vKind; varying float vHeat;
    vec4 cell(float f, float strip) { float n = strip > 1.5 ? 32.0 : 64.0; f = strip > 1.5 ? mod(f, n) : clamp(f, 0.0, 62.99); float a = floor(f), b = strip > 1.5 ? mod(a + 1.0, n) : a + 1.0;
      return vec4(mod(a, 8.0), floor(a / 8.0), mod(b, 8.0), floor(b / 8.0)); }
    void main() {
      float strip = floor(iC.w), mir = fract(iC.w) > 0.25 ? -1.0 : 1.0, size = iP.w;
      vec3 c = (viewMatrix * vec4(iP.xyz, 1.0)).xyz; float dist = -c.z;
      vec2 q = position.xy; vec2 sq = vec2(q.x * mir, q.y);
      vec3 ax = (viewMatrix * vec4(iX.w > 0.0 ? normalize(iX.xyz + vec3(0.0, 1e-4, 0.0)) : vec3(0.0, 1.0, 0.0), 0.0)).xyz; float al = length(ax.xy);
      float turn = iA.z; vec2 grow = vec2(1.0);
      if (iX.w > 0.0) { turn = atan(-ax.x, ax.y) + iA.z; grow = vec2(1.0, max(1.0, strip > 1.5 ? 0.0 : al * iX.w)); if (strip > 1.5) grow.y = mix(0.55, 1.0, al) * iX.w; }
      vec2 cs = vec2(cos(turn), sin(turn)); vec2 e = q * grow; if (strip > 1.5) e.y += 0.42 * grow.y; // a flame stands on its foot
      vec3 p = c + vec3(e.x * cs.x - e.y * cs.y, e.x * cs.y + e.y * cs.x, 0.0) * size;
      // what comes close to the eye thins out, and so does what would fill the picture
      float share = size * projectionMatrix[1][1] * 0.5 / max(dist, 0.1);
      float a = iA.y * smoothstep(size * 0.25 + 1.0, size * 0.9 + 9.0, dist) * (1.0 - 0.85 * smoothstep(0.45, 1.3, share));
      // the view down the guns stays clear enough to see what you're shooting at
      vec4 mid = projectionMatrix * vec4(c, 1.0); a *= 1.0 - uAimClear * exp(-dot(mid.xy, mid.xy) / max(mid.w * mid.w, 1e-4) * 9.0);
      gl_Position = a < 0.004 || dist < 1.0 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * vec4(p, 1.0);
      vQ = sq + 0.5; vF = cell(iA.x, strip); vKind = vec3(strip, fract(iA.x), size); vHeat = iA.w; vC = vec4(iC.rgb, a);
      vec3 s = (viewMatrix * vec4(uSun, 0.0)).xyz; vSunL = vec3((s.x * cs.x + s.y * cs.y) * mir, -s.x * cs.y + s.y * cs.x, s.z);
      vLampL = vec3(0.0); vLampC = vec3(0.0);
      for (int i = 0; i < 2; i++) { vec3 l = uLampP[i].xyz - iP.xyz; float d2 = dot(l, l), k = 1.0 / (1.0 + d2 * uLampP[i].w); vec3 lc = uLampC[i] * k * k; l = (viewMatrix * vec4(l / sqrt(d2 + 0.5), 0.0)).xyz; vLampL += l * dot(lc, vec3(0.33)); vLampC += lc; }
      vLampL = normalize(vLampL + vec3(0.0, 0.0, 1e-4)); vLampL = vec3((vLampL.x * cs.x + vLampL.y * cs.y) * mir, -vLampL.x * cs.y + vLampL.y * cs.x, vLampL.z);
      vAir = airTo(iP.xyz); vAir.rgb *= 1.0; vSunL *= sqrt(cloudShade(iP.xyz) * (iX.w > 0.0 ? 1.0 : iX.x)); // its length carries the shade
    }`,
  fragmentShader: `
    uniform sampler2D uPuffA, uPuffB, uFlame;
    varying vec2 vQ; varying vec4 vF, vC, vAir; varying vec3 vSunL, vLampL, vLampC, vKind; varying float vHeat;
    float side(vec3 d, vec4 A, vec4 B) { vec3 k = vec3(d.x > 0.0 ? A.r : A.g, d.y > 0.0 ? A.b : A.a, d.z > 0.0 ? B.r : B.g); return dot(d * d, k); }
    void main() {
      vec2 q = clamp(vQ, 0.004, 0.996); q.y = 1.0 - q.y;
      bool flame = vKind.x > 1.5; vec2 cellSize = flame ? vec2(0.125, 0.25) : vec2(0.0625, 0.125);
      vec2 gx = dFdx(q) * cellSize, gy = dFdy(q) * cellSize;
      vec3 light; float a;
      if (flame) {
        float f = mix(textureGrad(uFlame, (vF.xy + q) * cellSize, gx, gy).r, textureGrad(uFlame, (vF.zw + q) * cellSize, gx, gy).r, vKind.y);
        float t = f * vHeat; light = fire(t) * vC.rgb; a = smoothstep(0.1, 0.8, t) * 0.35; light *= vC.a; a *= vC.a;
      } else {
        vec2 o = vec2(vKind.x * 0.5, 0.0), u0 = (vF.xy + q) * cellSize + o, u1 = (vF.zw + q) * cellSize + o;
        vec4 A = mix(textureGrad(uPuffA, u0, gx, gy), textureGrad(uPuffA, u1, gx, gy), vKind.y), B = mix(textureGrad(uPuffB, u0, gx, gy), textureGrad(uPuffB, u1, gx, gy), vKind.y);
        a = B.b * vC.a; if (a < 0.003) discard;
        float sun = side(vSunL, A, B);
        // smoke with the light behind it glows at its thin edges
        float back = max(-vSunL.z, 0.0); sun += back * back * (1.0 - B.b) * 0.9;
        light = vC.rgb * (uSunCol * 0.46 * sun * (0.45 + 0.55 * sun) + uAmbUp * (0.06 + 0.62 * A.b * A.b) + uAmbDn * (0.05 + 0.5 * A.a) + uHorizon * 0.10 * B.r * B.r + vLampC * side(vLampL, A, B));
        float hot = (vKind.x > 0.5 ? B.a : B.b * B.b * 0.62 * (0.4 + 0.6 * B.r)) * vHeat;
        light += fire(clamp(hot, 0.0, 1.1)); light *= a;
      }
      float k = cloudVeil(gl_FragCoord.xy / uRes, 1.0 / gl_FragCoord.w) * mix(1.0, softEdge(vKind.z * 0.22 + 0.2), uSoft);
      gl_FragColor = vec4(light * vAir.a + vAir.rgb * a, a) * k;
      #include <colorspace_fragment>
    }`,
});

const glintMat = () => fxMaterial({
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, premultipliedAlpha: true,
  vertexShader: `
    attribute vec4 iP, iV, iC, iS; // from + born; speed + life; light + kind; size, second size (spark: seconds long), slowing, pull
    varying vec2 vQ; varying vec4 vC; varying vec4 vK;
    void main() {
      float t = uFxTime - iP.w, k = t / iV.w, kind = iC.w, seed = h11(iP.w * 7.13 + iP.x * 0.37 + iV.x * 1.7 + iV.z);
      bool live = iS.z < 0.0; // set down anew for every picture
      if (live) { t = 0.0; k = 0.0; }
      if (t < 0.0 || k > 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
      vec3 w = iP.xyz + (live ? vec3(0.0) : thrown(iV.xyz, t, max(iS.z, 0.01), iS.w)), v = live ? iV.xyz : thrownV(iV.xyz, t, max(iS.z, 0.01), iS.w);
      vec3 to = uCamPos - w; float dist = length(to); to /= dist;
      float px = 2.0 * dist / (projectionMatrix[1][1] * uRes.y), fade = live ? 1.0 : 1.0 - k, size; vec3 p; vec2 q = position.xy * 2.0;
      if (kind > 0.5 && kind < 2.5) { // along its way: a spark, or a muzzle's jet
        vec3 d = v; float sp = max(length(d), 1e-3); d /= sp;
        float len = kind > 1.5 ? iS.y * (0.55 + 0.45 * min(k * 3.0, 1.0)) : max(sp * iS.y, iS.x * 1.2), wid = kind > 1.5 ? iS.x * (0.7 + 0.6 * k) : iS.x * (1.0 - 0.6 * k);
        vec3 s = cross(d, to); float sl = length(s); s = sl > 1e-3 ? s / sl : vec3(1.0, 0.0, 0.0);
        float thin = max(wid, px * 0.9); fade *= wid / thin; wid = thin;
        len = max(len * sl, wid) ; vec3 along = normalize(cross(to, s)); if (dot(along, d) < 0.0) along = -along;
        p = w + s * q.x * wid + along * (kind > 1.5 ? (q.y * 0.5 + 0.5) * len : (q.y - 1.0) * 0.5 * len + wid * 0.5 * (q.y + 1.0) * 0.5);
        if (kind < 1.5) fade = live ? fade : fade * (0.75 + 0.5 * sin(uFxTime * 40.0 + seed * 50.0)); else fade = 1.0 - k * k;
        size = wid * 2.0;
      } else {
        size = kind > 2.5 && kind < 3.5 ? mix(iS.x, iS.y, 1.0 - pow(1.0 - k, 3.0)) : mix(iS.x, iS.y, sqrt(k));
        fade *= fade; float share = size * projectionMatrix[1][1] * 0.5 / dist; fade *= smoothstep(0.5, 3.0, dist / max(size, 1.0) + 0.4) / (1.0 + max(share - 0.35, 0.0) * 4.0);
        float a = kind > 3.5 ? seed * 6.28 : 0.0; vec2 r = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
        vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        size = max(size, px); p = w + (rt * r.x + up * r.y) * size * 0.5;
      }
      vQ = q; vK = vec4(kind, k, seed, size); vC = vec4(iC.rgb * fade * airTo(w).a, 1.0);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `
    varying vec2 vQ; varying vec4 vC; varying vec4 vK;
    void main() {
      float r = length(vQ), a = 0.0; vec3 c = vC.rgb;
      if (vK.x < 0.5) { float g = max(1.0 - r, 0.0); a = g * g * (0.22 + 1.6 * g * g * g * g); }
      else if (vK.x < 1.5) { float x = 1.0 - abs(vQ.x), y = vQ.y * 0.5 + 0.5; a = x * x * y * y * smoothstep(1.0, 0.9, vQ.y) * 1.6; }
      else if (vK.x < 2.5) { // the jet: narrow at the muzzle, torn at the tip
        float y = clamp(vQ.y * 0.5 + 0.5, 0.0, 1.0), w = mix(0.16, 0.9, pow(y, 0.7)), n = n21(vec2(vQ.x * 3.0 + vK.z * 40.0, y * 4.0 - vK.y * 5.0)) * 0.65 + n21(vec2(vQ.x * 8.0, y * 11.0 - vK.y * 11.0 + vK.z * 90.0)) * 0.35;
        float e = 1.0 - abs(vQ.x) / w - y * y * 0.85 - (1.0 - n) * y * 1.1 + 0.22; a = smoothstep(0.0, 0.75, e) * smoothstep(0.0, 0.05, y); a *= a; c = mix(c, vec3(dot(c, vec3(0.5))), smoothstep(0.45, 1.0, a) * 0.7) * 1.3; }
      else if (vK.x < 3.5) { float w = 0.022 + 0.05 * (1.0 - vK.y), an = atan(vQ.y, vQ.x), n = n21(vec2(an * 2.0 + 20.0, vK.z * 30.0)), d = (r - 0.84 - 0.05 * n) / w; a = exp(-d * d) * smoothstep(0.25, 0.8, n21(vec2(an * 1.6 + 9.0, vK.z * 77.0))); a *= smoothstep(1.0, 0.97, r); }
      else { vec2 q = abs(vQ); float s = max(0.0, 1.0 - r); a = s * s * (0.016 / (q.x * q.y * 6.0 + 0.012)) * 0.5 + pow(s, 6.0) * 2.0; }
      float z = 1.0 / gl_FragCoord.w; a *= cloudVeil(gl_FragCoord.xy / uRes, z) * mix(1.0, softEdge(vK.x < 0.5 ? vK.w * 0.3 + 0.1 : 0.15), uSoft);
      gl_FragColor = vec4(c * a, 0.0);
      #include <colorspace_fragment>
    }`,
});

const chunkMat = () => new THREE.ShaderMaterial({
  uniforms: { ...U, ...F }, side: THREE.DoubleSide,
  vertexShader: `${AIR_GLSL} ${CLOUD_GLSL} ${FX_GLSL}
    attribute vec4 iP, iV, iS, iC; // from + born; speed + life; three sizes + slowing; colour + kind
    varying vec3 vN, vW, vC; varying float vGlow, vShade;
    vec3 spin(vec3 v, vec3 a, float r) { float c = cos(r), s = sin(r); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
    void main() {
      float t = uFxTime - iP.w, k = t / iV.w; if (t < 0.0 || k > 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
      float s0 = h11(iP.w * 3.1 + iV.x), s1 = h11(iV.y * 1.3 + iP.x * 0.1), s2 = h11(iV.z * 2.3 + iP.z * 0.1), kind = iC.w;
      vec3 ax = normalize(vec3(s0, s1, s2) - 0.5 + 1e-3); float turn = s1 * 6.28 + t * (kind == 1.0 ? 2.6 : 6.0 + 9.0 * s2) * (s0 > 0.5 ? 1.0 : -1.0);
      vec3 q = position, n = normal;
      if (kind == 1.0) { float b = sin(q.x * 5.0 + t * 7.0 + s0 * 6.0) * 0.28 + sin(q.z * 4.0 - t * 5.0) * 0.2; q.y = q.y * 0.02 + b * 0.5; n = normalize(vec3(-cos(q.x * 5.0 + t * 7.0 + s0 * 6.0) * 0.6, 1.0, -cos(q.z * 4.0 - t * 5.0) * 0.4)); q.xz *= 0.8 + 0.4 * vec2(h11(q.x + s0 * 9.0), h11(q.z + s1 * 9.0)); }
      else if (kind == 2.0) { q.xz *= 1.0 - 0.8 * smoothstep(-0.1, 0.5, q.y); n = normalize(n + vec3(0.0, 0.3, 0.0)); }
      else q.xz *= 1.0 - 0.75 * smoothstep(0.1, 0.5, abs(q.y + s2 * 0.2)); // splintered ends
      q = spin(q * iS.xyz * (1.0 - smoothstep(0.85, 1.0, k)), ax, turn); vN = spin(n, ax, turn);
      vec3 w = iP.xyz + thrown(iV.xyz, t, max(iS.w, 0.01), 9.8);
      if (kind == 1.0) w += vec3(sin(t * 2.3 + s0 * 6.0), 0.4 * sin(t * 4.6), cos(t * 1.9 + s1 * 6.0)) * min(t, 1.5) * 1.1; // rags rock from side to side as they fall
      vW = w + q; vC = iC.rgb; vShade = cloudShade(w); vGlow = kind == 2.0 ? 1.0 - k : kind == 0.0 ? step(0.72, s2) * exp(-t * 1.1) * -1.0 : 0.0;
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    }`,
  fragmentShader: `${AIR_GLSL} ${FX_GLSL} varying vec3 vN, vW, vC; varying float vGlow, vShade;
    void main() { vec3 n = normalize(vN), v = normalize(uCamPos - vW); if (dot(n, v) < 0.0) n = -n;
      vec3 l = uSunCol * 0.32 * (max(dot(n, uSun), 0.0) + 0.12) * vShade + mix(uAmbDn, uAmbUp, n.y * 0.5 + 0.5) * 0.7;
      for (int i = 0; i < 2; i++) { vec3 d = uLampP[i].xyz - vW; float d2 = dot(d, d), k = 1.0 / (1.0 + d2 * uLampP[i].w); l += uLampC[i] * k * k * max(dot(n, d / sqrt(d2 + 0.01)), 0.0); }
      vec3 c = vC * l; if (vGlow > 0.0) c += vC * vC * (1.2 + 9.0 * pow(max(1.0 - abs(dot(n, v)), 0.0), 2.0)) * vGlow * 1.8; else c += fire(0.62) * -vGlow;
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`,
});

// a batch of one shape, with room for `max`, and four numbers each for every name
export function batch(shape, names, max, usage = THREE.DynamicDrawUsage) {
  const g = new THREE.InstancedBufferGeometry(); g.index = shape.index; g.setAttribute('position', shape.attributes.position); if (shape.attributes.normal) g.setAttribute('normal', shape.attributes.normal);
  const data = {}; for (const n of names) { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(usage); g.setAttribute(n, a); data[n] = a; }
  g.instanceCount = 0; return { g, data, max };
}

const engines = new WeakMap();
export function makeFx(scene) {
  if (engines.has(scene)) return engines.get(scene);
  const rnd = dice(20261006), square = new THREE.PlaneGeometry(1, 1), v = new THREE.Vector3(), w = new THREE.Vector3();
  let now = 0, detail = 1;

  // ---------- puffs: kept here, and set down far to near for every picture ----------
  const PMAX = 1500, LIVE = 220, PF = 24, pf = new Float32Array(PMAX * PF), free = []; for (let i = PMAX - 1; i >= 0; i--) free.push(i);
  const used = new Uint8Array(PMAX); let steal = 0;
  const puffs = batch(square, ['iP', 'iA', 'iC', 'iX'], PMAX + LIVE);
  const puffMesh = new THREE.Mesh(puffs.g, puffMat()); puffMesh.renderOrder = 3; puffMesh.layers.set(1); puffMesh.frustumCulled = false; puffMesh.name = 'fx-puffs';
  // o: strip, delay, life, from, to (sizes), drag, rise, thick, heat, cool (seconds until the heat is gone), color, frames [first, last], turn, spin,
  //    sun: how much of the sun gets to it through the rest of its cloud, long: drawn out along the wind, this many times (below 0: upwards)
  function puff(p, vel, o) {
    let i = free.pop(); if (i === undefined) { i = steal; steal = (steal + 7) % PMAX; }
    used[i] = 1; const b = i * PF, c = o.color ?? 0.8, col = typeof c === 'number' ? null : c, fr = o.frames ?? [0, 62];
    pf[b] = p.x; pf[b + 1] = p.y; pf[b + 2] = p.z; pf[b + 3] = vel.x; pf[b + 4] = vel.y; pf[b + 5] = vel.z; pf[b + 6] = now + (o.delay ?? 0); pf[b + 7] = o.life;
    pf[b + 8] = o.from; pf[b + 9] = o.to; pf[b + 10] = o.drag ?? 2; pf[b + 11] = o.rise ?? 0.8; pf[b + 12] = (o.strip ?? POWDER) + (rnd() < 0.5 ? 0.5 : 0);
    pf[b + 13] = o.turn ?? rnd() * 6.283; pf[b + 14] = (o.spin ?? 0.25) * (rnd() - 0.5) * 2; pf[b + 15] = o.thick ?? 0.8; pf[b + 16] = o.heat ?? 0; pf[b + 17] = o.cool ?? 0.3;
    pf[b + 18] = col ? col[0] : c; pf[b + 19] = col ? col[1] : c; pf[b + 20] = col ? col[2] : c; pf[b + 21] = fr[0] * 100 + fr[1]; pf[b + 22] = o.sun ?? 1; pf[b + 23] = o.long ?? 0;
  }
  // a puff for this one picture only (a flame stuck to a hull): p, size, frame, thickness, heat, colour, axis, stretch
  let live = [], shown = []; const pool = [];
  function flame(p, size, frame, thick, heat, axis, stretch = 1, mirror = false, strip = FLAME) {
    if (live.length >= LIVE) return; const f = pool.pop() ?? { p: new THREE.Vector3(), a: new THREE.Vector3() };
    f.p.copy(p); f.a.copy(axis); f.size = size; f.frame = frame; f.thick = thick; f.heat = heat; f.stretch = stretch; f.strip = strip + (mirror ? 0.5 : 0); live.push(f);
  }
  const BUCKETS = 512, count = new Int32Array(BUCKETS + 1), keys = new Int16Array(PMAX + LIVE), px = new Float32Array((PMAX + LIVE) * 3);
  let alive = 0;
  function layOut(camera) {
    const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], fx = -e[8], fy = -e[9], fz = -e[10];
    count.fill(0); alive = 0;
    const key = (i, x, y, z) => { const d = (x - cx) * fx + (y - cy) * fy + (z - cz) * fz; if (d < 0.5) { keys[i] = -1; return; } const k = BUCKETS - 1 - Math.min(BUCKETS - 1, Math.floor(Math.log2(d + 1) * 38)); keys[i] = k; count[k + 1]++; alive++; };
    for (let i = 0; i < PMAX; i++) {
      keys[i] = -1; if (!used[i]) continue; const b = i * PF, t = now - pf[b + 6]; if (t < 0) continue;
      const k = pf[b + 10], E = (1 - Math.exp(-k * t)) / k; // the same way of flying as in the shaders, rising instead of falling
      px[i * 3] = pf[b] + WIND.x * t + (pf[b + 3] - WIND.x) * E; px[i * 3 + 1] = pf[b + 1] + WIND.y * t + (pf[b + 4] - WIND.y) * E + pf[b + 11] * (t - E); px[i * 3 + 2] = pf[b + 2] + WIND.z * t + (pf[b + 5] - WIND.z) * E;
      key(i, px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
    }
    for (let j = 0; j < shown.length; j++) { const f = shown[j]; key(PMAX + j, f.p.x, f.p.y, f.p.z); }
    for (let i = 0; i < BUCKETS; i++) count[i + 1] += count[i];
    const P = puffs.data.iP.array, A = puffs.data.iA.array, C = puffs.data.iC.array, X = puffs.data.iX.array;
    for (let i = 0; i < PMAX + shown.length; i++) {
      const at = keys[i]; if (at < 0) continue; const o = count[at]++ * 4;
      if (i >= PMAX) { const f = shown[i - PMAX]; P[o] = f.p.x; P[o + 1] = f.p.y; P[o + 2] = f.p.z; P[o + 3] = f.size; A[o] = f.frame; A[o + 1] = f.thick; A[o + 2] = 0; A[o + 3] = f.heat; C[o] = C[o + 1] = C[o + 2] = 1; C[o + 3] = f.strip; X[o] = f.a.x; X[o + 1] = f.a.y; X[o + 2] = f.a.z; X[o + 3] = f.stretch; continue; }
      const b = i * PF, t = now - pf[b + 6], k = t / pf[b + 7], f1 = pf[b + 21] % 100, f0 = (pf[b + 21] - f1) / 100;
      P[o] = px[i * 3]; P[o + 1] = px[i * 3 + 1]; P[o + 2] = px[i * 3 + 2]; P[o + 3] = pf[b + 8] + (pf[b + 9] - pf[b + 8]) * (1 - Math.pow(1 - k, 2.6)); // it swells fast at first, then slowly
      A[o] = f0 + (f1 - f0) * Math.pow(k, pf[b + 12] >= 1 ? 1.2 : 0.62); const thin = 1 - k; A[o + 1] = pf[b + 15] * Math.min(1, t * 22) * (thin * thin * (3 - 2 * thin)); A[o + 2] = pf[b + 13] + pf[b + 14] * t; A[o + 3] = pf[b + 16] * Math.exp(-t / pf[b + 17] * 2.2);
      C[o] = pf[b + 18]; C[o + 1] = pf[b + 19]; C[o + 2] = pf[b + 20]; C[o + 3] = pf[b + 12]; X[o + 3] = pf[b + 23]; if (pf[b + 23] > 0) { X[o] = WIND.x; X[o + 1] = 0; X[o + 2] = WIND.z; A[o + 2] = 0; } else if (pf[b + 23] < 0) { X[o] = X[o + 2] = 0; X[o + 1] = 1; X[o + 3] = -pf[b + 23]; A[o + 2] *= 0.06; } else X[o] = pf[b + 22];
    }
    puffs.g.instanceCount = alive;
    for (const n in puffs.data) { const a = puffs.data[n]; a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, alive) * 4); a.needsUpdate = true; }
  }

  // ---------- glints and chunks: born once, then the graphics card flies them ----------
  // send a stretch of numbers on; ones still waiting to be sent (nothing was drawn meanwhile) stay in the queue
  const again = (a, from, n) => { if (a.updateRanges.length > 40) { a.clearUpdateRanges(); a.addUpdateRange(0, a.array.length); } else a.addUpdateRange(from, n); a.needsUpdate = true; };
  function ring(shape, names, max, mat, layer, order, name) {
    const B = batch(shape, names, max), m = new THREE.Mesh(B.g, mat); m.frustumCulled = false; m.layers.set(layer); m.renderOrder = order; m.name = name; scene.add(m);
    let next = 0, lo = Infinity, hi = -1, last = 0;
    return { m, B, get busy() { return last > now; },
      slot(until) { const i = next; next = (next + 1) % max; lo = Math.min(lo, i); hi = Math.max(hi, i); last = Math.max(last, until); return i * 4; },
      send() { m.visible = last > now; B.g.instanceCount = m.visible ? max : 0; if (hi < 0) return; for (const n in B.data) again(B.data[n], lo * 4, (hi - lo + 1) * 4); lo = Infinity; hi = -1; },
      clear() { for (const n in B.data) { B.data[n].array.fill(0); B.data[n].clearUpdateRanges(); B.data[n].needsUpdate = true; } last = 0; lo = Infinity; hi = -1; } };
  }
  scene.add(puffMesh);
  const gm = glintMat(), glints = ring(square, ['iP', 'iV', 'iC', 'iS'], 1600, gm, 1, 4, 'fx-glints');
  const put4 = (a, o, x, y, z, q) => { const A = a.array; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = q; };
  // o: kind, delay, life, size, to, drag, fall, color [r, g, b] (linear light, far above 1)
  function glint(p, vel, o) {
    const t0 = now + (o.delay ?? 0), i = glints.slot(t0 + o.life), D = glints.B.data, c = o.color;
    put4(D.iP, i, p.x, p.y, p.z, t0); put4(D.iV, i, vel.x, vel.y, vel.z, o.life); put4(D.iC, i, c[0], c[1], c[2], o.kind ?? GLOW); put4(D.iS, i, o.size, o.to ?? o.size, Math.max(0.01, o.drag ?? 1.5), o.fall ?? 0);
  }
  // light for this one picture only (a bolt's head)
  const lit = batch(square, ['iP', 'iV', 'iC', 'iS'], 1200), litMesh = new THREE.Mesh(lit.g, gm); litMesh.frustumCulled = false; litMesh.layers.set(1); litMesh.renderOrder = 5; litMesh.name = 'fx-lit'; scene.add(litMesh);
  let litN = 0, litShown = 0;
  function shine(p, along, kind, r, g, b, size, len) { if (litN >= lit.max) return; const o = litN++ * 4, D = lit.data; put4(D.iP, o, p.x, p.y, p.z, 0); put4(D.iV, o, along.x, along.y, along.z, 1); put4(D.iC, o, r, g, b, kind); put4(D.iS, o, size, len, -1, 0); }

  const chunks = ring(new THREE.BoxGeometry(1, 1, 1, 3, 2, 3), ['iP', 'iV', 'iS', 'iC'], 420, chunkMat(), 0, 0, 'fx-chunks');
  // o: kind, delay, life, size [x, y, z], drag, color
  function chunk(p, vel, o) {
    const t0 = now + (o.delay ?? 0), i = chunks.slot(t0 + o.life), D = chunks.B.data, c = o.color, s = o.size;
    put4(D.iP, i, p.x, p.y, p.z, t0); put4(D.iV, i, vel.x, vel.y, vel.z, o.life); put4(D.iS, i, s[0], s[1], s[2], o.drag ?? 0.35); put4(D.iC, i, c[0], c[1], c[2], o.kind ?? WOOD);
  }
  // where a chunk (or anything thrown) will be after t seconds: for the smoke it leaves behind
  const fly = (out, p, vel, t, k, g = 9.8) => { const E = (1 - Math.exp(-k * t)) / k; return out.set(p.x + WIND.x * t + (vel.x - WIND.x) * E, p.y + WIND.y * t + (vel.y - WIND.y) * E - g / k * (t - E), p.z + WIND.z * t + (vel.z - WIND.z) * E); };

  // ---------- lamps: many flashes, two real lights ----------
  const lamps = [], real = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 90, 2); l.layers.enableAll(); scene.add(l); return l; });
  // o: delay, life, color [r, g, b], power (candela; 100 is a gun), who: 0 the Captain's guns, 1 the rest. rides: moves with this speed
  function lamp(p, o, rides) { if (lamps.length > 90) lamps.shift(); lamps.push({ x: p.x, y: p.y, z: p.z, vx: rides?.x ?? 0, vy: rides?.y ?? 0, vz: rides?.z ?? 0, t: now + (o.delay ?? 0), life: o.life ?? 0.16, c: o.color ?? [1, 0.6, 0.25], power: o.power ?? 100, who: o.who ?? 1 }); }
  const sum = [new Float64Array(7), new Float64Array(7)];
  function light() {
    sum[0].fill(0); sum[1].fill(0);
    // the second lamp goes to whichever flash looks brightest from here, and what's close to it
    let best = 0, bx = 0, by = 0, bz = 0;
    for (let i = lamps.length - 1; i >= 0; i--) {
      const l = lamps[i], t = now - l.t; if (t > l.life) { lamps.splice(i, 1); continue; } if (t < 0) { l.k = 0; continue; }
      const f = 1 - t / l.life; l.k = l.power * f * f; const x = l.x + l.vx * t, y = l.y + l.vy * t, z = l.z + l.vz * t; l.nx = x; l.ny = y; l.nz = z;
      if (l.who === 0) continue; const d = (x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2, s = l.k / (d + 400); if (s > best) { best = s; bx = x; by = y; bz = z; }
    }
    for (const l of lamps) { if (!l.k) continue; if (l.who !== 0 && (l.nx - bx) ** 2 + (l.ny - by) ** 2 + (l.nz - bz) ** 2 > 2500) continue; const S = sum[l.who === 0 ? 0 : 1]; S[0] += l.nx * l.k; S[1] += l.ny * l.k; S[2] += l.nz * l.k; S[3] += l.k; S[4] += l.c[0] * l.k; S[5] += l.c[1] * l.k; S[6] += l.c[2] * l.k; }
    for (const n of [0, 1]) {
      const S = sum[n], k = S[3], L = real[n], P = F.uLampP.value[n], C = F.uLampC.value[n];
      if (k < 0.5) { L.intensity = 0; C.set(0, 0, 0); continue; }
      const p = Math.min(k, n ? 5200 : 2400); // together no brighter than this
      L.position.set(S[0] / k, S[1] / k, S[2] / k); L.color.setRGB(S[4] / k, S[5] / k, S[6] / k, THREE.LinearSRGBColorSpace); L.intensity = p; L.distance = 40 + Math.sqrt(p) * 3.2;
      const near = Math.sqrt(p) * 0.45; P.set(L.position.x, L.position.y, L.position.z, 1 / (near * near)); C.set(L.color.r, L.color.g, L.color.b).multiplyScalar(2.6);
    }
  }
  const cam = new THREE.Vector3();

  // ---------- big flashes: never more than three hard ones a second over a large part of the picture ----------
  const big = [];
  // how bright a flash of this size (metres) may be here, 0.15 to 1
  function gentle(p, size) {
    const share = size / Math.max(1, cam.distanceTo(p)); if (share < 0.28) return 1;
    while (big.length && now - big[0] > 1) big.shift();
    if (big.length >= 2) return 0.18; big.push(now); return 1;
  }

  // something to do a little later (a chain of explosions)
  const plans = []; const later = (s, fn) => { plans.push({ t: now + s, fn }); };

  const fx = {
    rnd, puff, flame, glint, shine, chunk, lamp, later, gentle, fly, scene, cam, real, meshes: { puffMesh, glints: glints.m, litMesh, chunks: chunks.m },
    get now() { return now; }, get detail() { return detail; }, get alive() { return alive; }, get shining() { return litShown; },
    // 1: all of it (high), 0.6 medium, 0.35 low
    set detail(k) { detail = k; },
    // farther away, fewer puffs do
    many(p, n) { const d = cam.distanceTo(p); return Math.max(1, Math.round(n * detail * (d < 350 ? 1 : d < 900 ? 0.65 : 0.4))); },
    update(dt, camera) {
      now += dt; F.uFxTime.value = now;
      for (let i = plans.length - 1; i >= 0; i--) if (plans[i].t <= now) { const [p] = plans.splice(i, 1); p.fn(); }
      if (camera) cam.setFromMatrixPosition(camera.matrixWorld);
      for (let i = 0; i < PMAX; i++) if (used[i] && now - pf[i * PF + 6] > pf[i * PF + 7]) { used[i] = 0; free.push(i); }
      for (const f of shown) pool.push(f); shown.length = 0; const s = shown; shown = live; live = s;
      litShown = litN; litN = 0;
      light(); for (const f of fx.also) f(dt, camera);
      glints.send(); chunks.send();
      lit.g.instanceCount = litShown; litMesh.visible = litShown > 0; if (litShown) for (const n in lit.data) { const a = lit.data[n]; a.clearUpdateRanges(); a.addUpdateRange(0, litShown * 4); a.needsUpdate = true; }
    },
    also: [], // other parts that run with this clock
    clear() { used.fill(0); free.length = 0; for (let i = PMAX - 1; i >= 0; i--) free.push(i); glints.clear(); chunks.clear(); lamps.length = 0; plans.length = 0; live.length = 0; shown.length = 0; litN = litShown = 0; light(); for (const f of fx.cleared) f(); },
    cleared: [],
  };
  // just before the solid things are drawn (so before the smoke is): everything set down for where the eye is now
  const eye = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  eye.frustumCulled = false; eye.renderOrder = -20; eye.name = 'fx-eye'; eye.layers.enable(1); scene.add(eye);
  puffMesh.visible = false;
  eye.onBeforeRender = (renderer, _scene, camera) => {
    if (camera.layers.mask === 2) return; // the second half of the picture (stage.js): already done
    unpack(renderer); F.uSoft.value = U.uDepth.value || camera.layers.mask === 1 ? 1 : 0;
    layOut(camera); puffMesh.visible = alive > 0 && packed;
  };
  engines.set(scene, fx);
  return fx;
}
