// cloud-noise.js: what the clouds are carved from, made once at the start.
//   makeNoise(renderer) -> { shape, detail, small }  two blocks of noise drawn by the graphics card, and a small copy
//                                                    of the first one for the game's own sums (densityAt)
//   makeWeather() -> { tex, data, size }             where the clouds stand: a square of sky that repeats, WEATHER metres wide
//       r: how deep inside a cloud (1 its heart, 0 its rim, -1 far off)   g: how tall it grows
//       b: the low mist, in streaks                                       a: metres to the nearest place a cloud could stand
//   makeGround() -> { tex, data }                    where the low mist likes to lie: the sea and the valleys
import * as THREE from 'three';
import { quad } from './quad.js';
import { heightAt } from './land-data.js';

export const WEATHER = 26000, GROUND = { w: 30000, h: 22000 };
const SHAPE = 128, DETAIL = 64, SMALL = 32;

const NOISE_GLSL = /* glsl */`
  precision highp int;
  uvec3 dice(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
  vec3 rnd(ivec3 c, int f, uint seed) { c = ((c % f) + f) % f; return vec3(dice(uvec3(c) + uvec3(seed, seed * 7u, seed * 13u)) >> 8u) / 16777215.0; }
  // round puffs with creases between them, f of them across; it repeats
  float puffs(vec3 p, int f, uint seed) {
    p *= float(f); vec3 b = floor(p); ivec3 c = ivec3(b); p -= b; float m = 1.0;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      ivec3 o = ivec3(x, y, z); vec3 d = vec3(o) + rnd(c + o, f, seed) - p; m = min(m, dot(d, d)); }
    return 1.0 - m;
  }
  float grad(ivec3 c, int f, uint seed, vec3 d) { return dot(rnd(c, f, seed) * 2.0 - 1.0, d); }
  // smooth rolling noise, about -1 .. 1; it repeats
  float waves(vec3 p, int f, uint seed) {
    p *= float(f); vec3 b = floor(p); ivec3 c = ivec3(b); p -= b; vec3 u = p * p * p * (p * (p * 6.0 - 15.0) + 10.0);
    return 1.5 * mix(mix(mix(grad(c, f, seed, p), grad(c + ivec3(1, 0, 0), f, seed, p - vec3(1, 0, 0)), u.x), mix(grad(c + ivec3(0, 1, 0), f, seed, p - vec3(0, 1, 0)), grad(c + ivec3(1, 1, 0), f, seed, p - vec3(1, 1, 0)), u.x), u.y),
      mix(mix(grad(c + ivec3(0, 0, 1), f, seed, p - vec3(0, 0, 1)), grad(c + ivec3(1, 0, 1), f, seed, p - vec3(1, 0, 1)), u.x), mix(grad(c + ivec3(0, 1, 1), f, seed, p - vec3(0, 1, 1)), grad(c + ivec3(1, 1, 1), f, seed, p - vec3(1, 1, 1)), u.x), u.y), u.z);
  }
`;
const block = (n) => {
  const rt = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false });
  rt.texture.wrapR = THREE.RepeatWrapping; return rt;
};
const cam = new THREE.Camera();
function fill(renderer, rt, n, body) {
  const Q = quad(`varying vec2 vUv; uniform float uZ; ${NOISE_GLSL} void main() { vec3 p = vec3(vUv, uZ); ${body} }`, { uZ: { value: 0 } });
  const was = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false;
  for (let z = 0; z < n; z++) { Q.material.uniforms.uZ.value = (z + 0.5) / n; renderer.setRenderTarget(rt, z); renderer.render(Q.mesh.parent, cam); }
  renderer.setRenderTarget(was); renderer.autoClear = auto; Q.material.dispose();
}

export function makeNoise(renderer) {
  const shape = block(SHAPE), detail = block(DETAIL);
  // four sizes of puff, each a few times smaller than the last; the biggest is bent about so no two clouds look alike
  fill(renderer, shape, SHAPE, `vec3 w = vec3(waves(p, 3, 11u), waves(p, 3, 12u), waves(p, 3, 13u)), v = vec3(waves(p, 9, 15u), waves(p, 9, 16u), waves(p, 9, 17u));
    gl_FragColor = vec4(clamp(puffs(p + w * 0.05, 4, 1u) * 0.8 + 0.2 * (waves(p, 4, 14u) * 0.5 + 0.5), 0.0, 1.0), puffs(p + w * 0.03 + v * 0.02, 9, 2u), puffs(p + v * 0.03, 17, 3u) * 0.8 + 0.2 * (v.x * 0.5 + 0.5), puffs(p + v * 0.02, 31, 4u));`);
  // r: small puffs, for the crisp tops   g: torn threads, for the edges below   b, a: smooth bends
  fill(renderer, detail, DETAIL, `vec3 w = vec3(waves(p, 4, 21u), waves(p, 4, 22u), waves(p, 4, 23u)); vec3 q = p + w * 0.09;
    float t = 1.0 - abs(waves(q, 4, 24u)) * 1.3, s = 1.0 - abs(waves(q + w.zxy * 0.03, 8, 25u)) * 1.3;
    gl_FragColor = vec4(puffs(p + w * 0.07, 4, 5u) * 0.38 + puffs(p + w.yzx * 0.05, 7, 6u) * 0.3 + puffs(p + w.zxy * 0.02, 15, 7u) * 0.14 + 0.18 * (waves(p, 5, 26u) * 0.6 + 0.62), clamp(t * 0.62 + s * 0.38, 0.0, 1.0), w.x * 0.5 + 0.5, w.y * 0.5 + 0.5);`);
  // the small copy: every slice side by side in one picture, read back once
  const rt = new THREE.WebGLRenderTarget(SMALL * 8, SMALL * 4, { depthBuffer: false });
  const Q = quad(`varying vec2 vUv; uniform sampler3D uShape; void main() { vec2 g = vUv * vec2(8.0, 4.0), c = floor(g); vec3 p = vec3(fract(g), (c.x + c.y * 8.0 + 0.5) / 32.0); vec4 s = vec4(0.0);
    for (int i = 0; i < 8; i++) s += textureLod(uShape, p + (vec3(i & 1, (i >> 1) & 1, i >> 2) - 0.5) / 64.0, 0.0);
    gl_FragColor = s / 8.0; }`, { uShape: { value: shape.texture } });
  Q.draw(renderer, rt);
  const px = new Uint8Array(SMALL * SMALL * SMALL * 4), small = new Uint8Array(px.length);
  renderer.readRenderTargetPixels(rt, 0, 0, SMALL * 8, SMALL * 4, px);
  for (let z = 0; z < SMALL; z++) for (let y = 0; y < SMALL; y++) { const o = (((z >> 3) * SMALL + y) * SMALL * 8 + (z & 7) * SMALL) * 4; small.set(px.subarray(o, o + SMALL * 4), (z * SMALL + y) * SMALL * 4); }
  rt.dispose(); Q.material.dispose();
  return { shape: shape.texture, detail: detail.texture, small, n: SMALL };
}

// ---------- where the clouds stand ----------
function dice(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// smooth noise on a square that repeats: f bumps across, about -1 .. 1
function rolling(f, seed) {
  const r = dice(seed), g = Array.from({ length: f * f }, () => { const a = r() * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; });
  return (u, v) => {
    u = (u - Math.floor(u)) * f; v = (v - Math.floor(v)) * f; const i = Math.floor(u) % f, j = Math.floor(v) % f, x = u - Math.floor(u), y = v - Math.floor(v), i1 = (i + 1) % f, j1 = (j + 1) % f;
    const a = g[j * f + i], b = g[j * f + i1], c = g[j1 * f + i], d = g[j1 * f + i1], p = x * x * x * (x * (x * 6 - 15) + 10), q = y * y * y * (y * (y * 6 - 15) + 10);
    const t = (a[0] * x + a[1] * y) * (1 - p) + (b[0] * (x - 1) + b[1] * y) * p, w = (c[0] * x + c[1] * (y - 1)) * (1 - p) + (d[0] * (x - 1) + d[1] * (y - 1)) * p;
    return (t * (1 - q) + w * q) * 1.5;
  };
}
const half = (data, w, h, wrap) => {
  const out = new Uint16Array(data.length); for (let i = 0; i < data.length; i++) out[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = wrap; t.generateMipmaps = false; t.needsUpdate = true; return t;
};
export function makeWeather(n = 384) {
  const data = new Float32Array(n * n * 4), m = WEATHER / n, r = dice(20261), crowd = rolling(4, 5), bendX = rolling(9, 6), bendZ = rolling(9, 7);
  for (let i = 0; i < n * n; i++) { data[i * 4] = -1; data[i * 4 + 1] = 0.3; }
  // one round lump: how deep inside it a place is, joined softly to what's there already
  const lump = (x, z, R, top, tall) => {
    const reach = R * 1.5, i0 = Math.floor((x - reach) / m), i1 = Math.ceil((x + reach) / m), j0 = Math.floor((z - reach) / m), j1 = Math.ceil((z + reach) / m);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(i * m - x, j * m - z) / R; if (d > 1.5) continue; const c = d < 1 ? top * (1 - d * d) : -2 * (d - 1);
      const o = ((((j % n) + n) % n) * n + (((i % n) + n) % n)) * 4, was = data[o], k = 0.22, h = Math.max(k - Math.abs(was - c), 0) / k, w = Math.min(1, Math.max(0, (c - was) / k * 0.5 + 0.5));
      data[o] = Math.max(was, c) + h * h * k * 0.25; data[o + 1] += (tall - data[o + 1]) * w;
    }
  };
  // each cloud is a big heap with smaller ones leaning on it; they crowd together in some parts of the sky and leave others open
  for (let c = 0; c < 150; c++) {
    const x = r() * WEATHER, z = r() * WEATHER, near = crowd(x / WEATHER, z / WEATHER), big = Math.pow(r(), 1.7), R = 560 + big * 1350, top = Math.min(1, Math.max(0.15, 0.6 + near * 0.8 + (r() - 0.5) * 0.5));
    const tall = Math.min(1, 0.1 + big * 0.8 + near * 0.25 + r() * 0.12), a = r() * 6.283, lean = r() * 6.283;
    lump(x, z, R, top, tall);
    // the smaller heaps, mostly strung out one way, so a cloud is longer than it's wide
    for (let k = 0, q = 3 + Math.floor(r() * 5); k < q; k++) { const b = k % 3 ? lean + (r() - 0.5) * 1.1 + (k % 2) * 3.14 : a + k * 2.4, e = R * (0.6 + r() * 0.75), s = 0.3 + r() * 0.42; const S = Math.max(420, R * s); lump(x + Math.cos(b) * e, z + Math.sin(b) * e, S, top * (0.7 + r() * 0.35), Math.min(S / 1300 - 0.12, tall * (0.3 + r() * 0.6))); }
  }
  const s1 = rolling(5, 31), s2 = rolling(13, 32), s3 = rolling(29, 33);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j * n + i) * 4, u = i / n + bendX(i / n, j / n) * 0.02, v = j / n + bendZ(i / n, j / n) * 0.02;
    data[o + 2] = 0.5 + s1(u, v) * 0.42 + s2(u, v) * 0.3 + s3(u, v) * 0.2;
  }
  // how far it is to the nearest cloud, passed along from dot to dot, forwards and back, twice (the sky repeats)
  const far = new Float32Array(n * n), w = (k) => (k + n) % n; for (let i = 0; i < n * n; i++) far[i] = data[i * 4] > -0.55 ? 0 : 1e6;
  for (let pass = 0; pass < 4; pass++) for (let t = 0; t < n * n; t++) {
    const back = pass & 1, k = back ? n * n - 1 - t : t, i = k % n, j = (k / n) | 0, s = back ? 1 : -1, r1 = w(j + s) * n;
    far[k] = Math.min(far[k], far[j * n + w(i + s)] + 1, far[r1 + i] + 1, far[r1 + w(i - 1)] + 1.414, far[r1 + w(i + 1)] + 1.414);
  }
  for (let i = 0; i < n * n; i++) data[i * 4 + 3] = Math.max(0, (far[i] * 0.92 - 1.5) * m);
  return { data, n, tex: half(data, n, n, THREE.RepeatWrapping) };
}

// where the low mist lies: thick on the sea and in the valleys, none on the slopes above it
export function makeGround(w = 240, h = 176) {
  const hs = new Float32Array(w * h), data = new Float32Array(w * h * 4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) hs[j * w + i] = Math.max(0, heightAt(((i + 0.5) / w - 0.5) * GROUND.w, ((j + 0.5) / h - 0.5) * GROUND.h));
  const at = (i, j) => hs[Math.min(h - 1, Math.max(0, j)) * w + Math.min(w - 1, Math.max(0, i))];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let mean = 0; for (const [a, b] of [[6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, 4], [4, -4], [-4, -4]]) mean += at(i + a, j + b) / 8;
    const y = hs[j * w + i], valley = Math.min(1, Math.max(0, (mean - y) / 70)), o = (j * w + i) * 4;
    data[o] = y < 1 ? 0.72 + valley * 0.28 : 0.34 + valley * 0.66; data[o + 1] = y;
  }
  return { data, w, h, tex: half(data, w, h, THREE.ClampToEdgeWrapping) };
}
