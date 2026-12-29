// land-tiles.js: the close-up patterns the ground is drawn with, made on the graphics card when the game starts, so
// there's nothing to download. One texture with a layer for each pattern; every layer repeats without a seam:
//   LEAFY, PINE   treetops from above           r: height, gb: slopes, a: a number for each tree
//   ROCK          cracks and ledges             r: height, gb: slopes, a: how weathered
//   SOIL          tussocks and clods            r: height, gb: slopes, a: a finer grain
//   SAND          wind ripples                  r: height, gb: slopes, a: grain
//   NOISE         four different soft noises, for variety everywhere
import * as THREE from 'three';
import { quad } from './quad.js';

export const TILES_GLSL = /* glsl */`
  #define LEAFY 0.0
  #define PINE 1.0
  #define ROCK 2.0
  #define SOIL 3.0
  #define SAND 4.0
  #define NOISE 5.0
`;
const LAYERS = 6;

const HEIGHTS = /* glsl */`
  varying vec2 vUv; uniform int uLayer;
  uint mixup(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; return v.x ^ v.y; }
  float rnd(vec2 c, float per, int s) { c = mod(c, per); return float(mixup(uvec3(uint(c.x), uint(c.y), uint(s))) >> 8u) / 16777216.0; }
  float soft(vec2 p, float per, int s) { // smooth noise, 0..1, that repeats every per
    vec2 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(rnd(i, per, s), rnd(i + vec2(1, 0), per, s), f.x), mix(rnd(i + vec2(0, 1), per, s), rnd(i + vec2(1, 1), per, s), f.x), f.y); }
  float grad(vec2 p, float per, int s) { // sharper-looking noise, about -1..1
    vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); float v[4];
    for (int k = 0; k < 4; k++) { vec2 o = vec2(k & 1, k >> 1); float a = rnd(i + o, per, s) * 6.2831853; v[k] = dot(vec2(cos(a), sin(a)), f - o); }
    return mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y) * 1.5; }
  float fbm(vec2 u, float per, int s, int oct) { float a = 0.5, t = 0.0; for (int k = 0; k < 7; k++) { if (k < oct) t += a * grad(u * per, per, s + k); a *= 0.5; per *= 2.0; } return t; }
  float ridge(vec2 u, float per, int s, int oct) { float a = 0.5, t = 0.0, w = 1.0; for (int k = 0; k < 7; k++) { if (k < oct) { float n = 1.0 - abs(grad(u * per, per, s + k)) * 1.6; n = max(n, 0.0); n *= n * w; w = clamp(n * 1.8, 0.0, 1.0); t += a * n; } a *= 0.55; per *= 2.0; } return t; }
  // round-topped (or pointed) trees standing about, per across; gives the height and each tree's own number
  vec2 trees(vec2 u, float per, int s, float r0, float r1, float point) {
    vec2 p = u * per, i = floor(p); vec2 best = vec2(0.0, 0.5);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = i + vec2(x, y); vec2 at = c + 0.15 + 0.7 * vec2(rnd(c, per, s), rnd(c, per, s + 1));
      float id = rnd(c, per, s + 2), r = mix(r0, r1, rnd(c, per, s + 3)); vec2 d = p - at; float a = atan(d.y, d.x);
      r *= 1.0 + 0.10 * sin(a * 5.0 + id * 40.0) + 0.06 * sin(a * 9.0 + id * 90.0);
      float q = length(d) / r; if (q >= 1.0) continue;
      float dome = mix(sqrt(1.0 - q * q), pow(1.0 - q, 0.85), point), h = (0.55 + 0.45 * rnd(c, per, s + 4)) * dome;
      if (h > best.x) best = vec2(h, id);
    }
    return best; }
  // broken faces: every piece of rock tilts its own way
  float faces(vec2 u, float per, int s) {
    vec2 p = u * per, i = floor(p); float d1 = 9.0, d2 = 9.0; vec2 c1 = i, o1 = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, y), at = c + vec2(rnd(c, per, s), rnd(c, per, s + 1)), d = p - at; float q = max(abs(d.x * 0.8 + d.y * 0.6), abs(d.y * 0.8 - d.x * 0.6)) + length(d) * 0.6;
      if (q < d1) { d2 = d1; d1 = q; c1 = c; o1 = d; } else if (q < d2) d2 = q; }
    float a = rnd(c1, per, s + 2) * 6.2832; return rnd(c1, per, s + 3) * 0.55 + dot(o1, vec2(cos(a), sin(a))) * 0.75 - (1.0 - smoothstep(0.0, 0.10, d2 - d1)) * 0.28;
  }
  vec4 pattern(vec2 u) {
    if (uLayer == 0) { vec2 w = u + vec2(fbm(u, 16.0, 3, 3), fbm(u, 16.0, 13, 3)) * 0.010; vec2 a = trees(w, 24.0, 20, 0.55, 0.92, 0.0), b = trees(w + 0.37, 41.0, 30, 0.5, 0.85, 0.0); b.x *= 0.62; if (b.x > a.x) a = b;
      a.x += (fbm(u, 64.0, 40, 3) * 0.20) * smoothstep(0.0, 0.3, a.x); return vec4(a.x * 0.92, 0, 0, a.y); }
    if (uLayer == 1) { vec2 a = trees(u, 32.0, 50, 0.5, 0.8, 0.8), b = trees(u + 0.21, 47.0, 60, 0.45, 0.72, 0.8); b.x *= 0.7; if (b.x > a.x) a = b;
      a.x += fbm(u, 96.0, 70, 2) * 0.12 * smoothstep(0.0, 0.3, a.x); return vec4(a.x * 0.95, 0, 0, a.y); }
    if (uLayer == 2) { vec2 w = u + vec2(fbm(u, 7.0, 80, 5), fbm(u, 7.0, 90, 5)) * 0.022; float r = faces(w, 5.0, 100) * 0.46 + faces(w * mat2(1, 1, -1, 1), 9.0, 110) * 0.27 + faces(w, 27.0, 115) * 0.17 + faces(w, 58.0, 118) * 0.09;
      float h = r + fbm(u, 40.0, 120, 5) * 0.12 + 0.18; return vec4(clamp(h, 0.0, 1.0), 0, 0, clamp(0.5 + fbm(w, 6.0, 130, 5) * 1.1, 0.0, 1.0)); }
    if (uLayer == 3) { float h = 0.5 + fbm(u, 12.0, 140, 6) * 0.5, t = trees(u, 60.0, 150, 0.3, 0.75, 0.2).x; return vec4(clamp(h * 0.7 + t * 0.30, 0.0, 1.0), 0, 0, clamp(0.5 + fbm(u, 90.0, 160, 4) * 0.9, 0.0, 1.0)); }
    if (uLayer == 4) { float q = u.x * 22.0 + fbm(u, 4.0, 170, 3) * 3.2 + fbm(u, 13.0, 180, 2) * 0.7, f = fract(q); float h = f < 0.7 ? smoothstep(0.0, 0.7, f) : 1.0 - smoothstep(0.0, 1.0, (f - 0.7) / 0.3);
      return vec4(h * (0.62 + fbm(u, 7.0, 190, 3) * 0.6) + 0.1, 0, 0, clamp(0.5 + fbm(u, 100.0, 200, 3), 0.0, 1.0)); }
    return vec4(0.5 + fbm(u, 4.0, 210, 7) * 0.72, 0.5 + fbm(u, 7.0, 220, 7) * 0.72, clamp(ridge(u, 6.0, 230, 6), 0.0, 1.0), 0.5 + fbm(u + vec2(fbm(u, 5.0, 240, 3), fbm(u, 5.0, 250, 3)) * 0.12, 5.0, 260, 7) * 0.72);
  }
  void main() { gl_FragColor = pattern(vUv); }`;

export function makeTiles(renderer, size = 1024) {
  const tmp = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const out = new THREE.WebGLArrayRenderTarget(size, size, LAYERS, { depthBuffer: false });
  Object.assign(out.texture, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()), colorSpace: THREE.NoColorSpace });
  const A = quad(HEIGHTS, { uLayer: { value: 0 } });
  // slopes: the height's change over a square, times 8, about a half
  const B = quad(`uniform sampler2D uT; uniform float uN; uniform int uLayer; void main() { ivec2 p = ivec2(gl_FragCoord.xy); int n = int(uN);
    vec4 c = texelFetch(uT, p, 0); if (uLayer == 5) { gl_FragColor = c; return; }
    #define AT(x, y) texelFetch(uT, (p + ivec2(x, y) + n) % n, 0).r
    vec2 g = vec2(AT(1, 0) - AT(-1, 0), AT(0, 1) - AT(0, -1)) * 0.5 * uN / 1024.0; gl_FragColor = vec4(c.r, clamp(g * 8.0 * 0.5 + 0.5, 0.0, 1.0), c.a); }`, { uT: { value: tmp.texture }, uN: { value: size }, uLayer: { value: 0 } });
  out.texture.generateMipmaps = true;
  const was = renderer.getRenderTarget(), scene = new THREE.Scene(), cam = new THREE.Camera(); scene.add(B.mesh);
  for (let i = 0; i < LAYERS; i++) {
    A.material.uniforms.uLayer.value = B.material.uniforms.uLayer.value = i;
    A.draw(renderer, tmp);
    renderer.setRenderTarget(out, i); renderer.render(scene, cam);
  }
  renderer.setRenderTarget(was); tmp.dispose(); A.material.dispose(); B.material.dispose();
  return out.texture;
}
