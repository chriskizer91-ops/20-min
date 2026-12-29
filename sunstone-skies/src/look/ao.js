// ao.js: the soft shade where things come close together: under a deck's rail, between a mast and its sails, in the
// folds of the land. Worked out from the depth alone, at half the picture's size: from every dot it looks along a few
// lines both ways for how high the horizon stands there (after Jimenez and others, "Practical Realtime Strategies for
// Accurate Indirect Occlusion", 2016). Ropes are left out of it: they neither throw this shade nor catch it, or the
// rigging would drag dark smudges over the sky and the land.
//   shadeIn(col, uv, dist)  a thing's light with that shade on it (SHADE_GLSL; in stage.js, before the air)
import * as THREE from 'three';
import { U } from './light.js';
import { quad, sheet } from './quad.js';

export const SHADE_GLSL = /* glsl */`
  uniform highp sampler2D uShadeTex; uniform vec2 uShadeRes; uniform float uShadeK;
  vec3 shadeIn(vec3 c, vec2 uv, float dist) {
    if (uShadeK <= 0.0) return c;
    // the four half-size dots round this one, as far as they lie on the same thing; none does: no shade
    vec2 p = uv * uShadeRes - 0.5, f = fract(p); ivec2 b = ivec2(floor(p)), top = ivec2(uShadeRes) - 1; float s = 0.0, n = 0.0;
    for (int i = 0; i < 4; i++) { ivec2 o = ivec2(i & 1, i >> 1); vec2 t = texelFetch(uShadeTex, clamp(b + o, ivec2(0), top), 0).rg;
      float w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y) * max(0.0, 1.0 - abs(t.g - dist) / (dist * 0.035 + 0.05)); s += t.r * w; n += w; }
    float a = mix(1.0, n > 1e-3 ? s / n : 1.0, smoothstep(0.0, 0.12, n) * uShadeK);
    // full sun and things that shine by themselves are hardly touched by it; light bounces about in pale corners
    vec3 k = vec3(0.2126, 0.7152, 0.0722); float lit = smoothstep(0.16, 0.75, dot(c, k) / max(dot(uSunCol, k) * 0.32 + dot(uAmbUp, k) * 0.6, 1e-4)); a = mix(a, 1.0, lit * 0.55);
    vec3 al = clamp(c / max(max(c.r, max(c.g, c.b)), 1e-4), 0.0, 1.0) * 0.55; vec3 many = ((a * (2.0404 * al - 0.3324) + (-4.7951 * al + 0.6417)) * a + (2.7552 * al + 0.6903)) * a;
    return c * max(vec3(a), many);
  }
`;
const FAR = 9000; // metres; beyond, the air has eaten it anyway

export function makeShade(renderer) {
  const uniforms = { uShadeTex: { value: null }, uShadeRes: { value: new THREE.Vector2(1, 1) }, uShadeK: { value: 0 } };
  // half the size: of four dots the second farthest, so a rope one dot wide falls through
  const half = quad(`varying vec2 vUv; uniform highp sampler2D uDepth; uniform vec2 uNearFar;
    void main() { ivec2 b = ivec2(gl_FragCoord.xy) * 2, s = textureSize(uDepth, 0) - 1; float x = texelFetch(uDepth, min(b, s), 0).r, y = texelFetch(uDepth, min(b + ivec2(1, 0), s), 0).r, z = texelFetch(uDepth, min(b + ivec2(0, 1), s), 0).r, w = texelFetch(uDepth, min(b + ivec2(1, 1), s), 0).r;
      float a = max(x, y), c = max(z, w), l = min(x, y), m = min(z, w), d = a > c ? max(l, c) : max(m, a);
      gl_FragColor = vec4(2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - (d * 2.0 - 1.0) * (uNearFar.y - uNearFar.x))); }`, { uDepth: { value: null }, uNearFar: U.uNearFar });
  const search = (lines, steps) => quad(`varying vec2 vUv; uniform highp sampler2D uZ; uniform vec4 uLook; uniform vec2 uSize; uniform float uTall, uTurn;
    vec3 at(ivec2 p, float z) { vec2 n = (vec2(p) + 0.5) / uSize * 2.0 - 1.0; return vec3((n + uLook.zw) / uLook.xy * z, -z); }
    float zAt(ivec2 p) { return texelFetch(uZ, clamp(p, ivec2(0), ivec2(uSize) - 1), 0).r; }
    void main() { ivec2 p = ivec2(gl_FragCoord.xy); float z = zAt(p); if (z > ${FAR}.0) { gl_FragColor = vec4(1.0, 60000.0, 0.0, 1.0); return; }
      // which way the surface faces: from the neighbours that lie nearer to it
      float l = zAt(p - ivec2(1, 0)), r = zAt(p + ivec2(1, 0)), d = zAt(p - ivec2(0, 1)), u = zAt(p + ivec2(0, 1)); vec3 P = at(p, z);
      vec3 dx = abs(l - z) < abs(r - z) ? P - at(p - ivec2(1, 0), l) : at(p + ivec2(1, 0), r) - P, dy = abs(d - z) < abs(u - z) ? P - at(p - ivec2(0, 1), d) : at(p + ivec2(0, 1), u) - P;
      vec3 N = normalize(cross(dx, dy)), V = normalize(-P);
      // how far it looks: a share of the picture, so metres on a ship and tens of metres on a mountain
      float reach = clamp(z * 0.075, 0.6, 160.0), span = min(reach * uTall / z, uSize.y * 0.16);
      float n1 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn), n2 = fract(n1 * 7.13 + dot(gl_FragCoord.xy, vec2(0.5, 0.25)) + uTurn * 0.6180), sum = 0.0;
      for (int i = 0; i < ${lines}; i++) {
        float a = (float(i) + n1) * ${(Math.PI / lines).toFixed(6)}; vec2 o = vec2(cos(a), sin(a)); vec3 D = vec3(o, 0.0), T = D - dot(D, V) * V, X = normalize(cross(T, V)), M = N - X * dot(N, X);
        float len = max(length(M), 1e-4), cs = clamp(dot(M, V) / len, -1.0, 1.0), n = (dot(T, M) < 0.0 ? -1.0 : 1.0) * acos(cs);
        float h0 = cos(n + 1.5707963), h1 = cos(n - 1.5707963), b0 = h0, b1 = h1;
        for (int j = 0; j < ${steps}; j++) { float t = (float(j) + n2) / ${steps}.0; t = t * t * span + 1.3; ivec2 s = ivec2(round(o * t));
          for (int k = 0; k < 2; k++) { ivec2 q = k == 0 ? p + s : p - s; float zq = zAt(q); vec3 e = at(q, zq) - P; float len2 = max(length(e), 1e-4), base = k == 0 ? b0 : b1;
            // what's too far to belong here counts for nothing, and thin things let go of the horizon again
            float h = mix(base, dot(e / len2, V), clamp((1.0 - len2 / reach) * 1.8, 0.0, 1.0));
            if (k == 0) h0 = h > h0 ? h : mix(h0, h, 0.18); else h1 = h > h1 ? h : mix(h1, h, 0.18); } }
        float a0 = n + clamp(acos(clamp(h0, -1.0, 1.0)) - n, -1.5707963, 1.5707963), a1 = n + clamp(-acos(clamp(h1, -1.0, 1.0)) - n, -1.5707963, 1.5707963);
        sum += len * ((cs + 2.0 * a0 * sin(n) - cos(2.0 * a0 - n)) + (cs + 2.0 * a1 * sin(n) - cos(2.0 * a1 - n))) * 0.25; }
      float open = clamp(sum / ${lines}.0, 0.0, 1.0); open = mix(open, 1.0, smoothstep(${FAR * 0.45}.0, ${FAR}.0, z));
      gl_FragColor = vec4(pow(open, 1.7), z, 0.0, 1.0); }`,
  { uZ: { value: null }, uLook: { value: new THREE.Vector4() }, uSize: uniforms.uShadeRes, uTall: { value: 1 }, uTurn: { value: 0 } });
  const kinds = { film: search(3, 6), high: search(2, 5), medium: search(1, 4) };
  // the specks of the search, evened out over four by four dots that lie on the same thing
  const even = quad(`varying vec2 vUv; uniform highp sampler2D uSrc; uniform vec2 uSize;
    void main() { ivec2 p = ivec2(gl_FragCoord.xy), top = ivec2(uSize) - 1; vec2 c = texelFetch(uSrc, p, 0).rg; float s = c.r, n = 1.0;
      for (int i = 0; i < 25; i++) { ivec2 o = ivec2(i % 5, i / 5) - 2; vec2 t = texelFetch(uSrc, clamp(p + o, ivec2(0), top), 0).rg; float e = float(o.x * o.x + o.y * o.y), w = exp(-e * 0.13) * max(0.0, 1.0 - abs(t.g - c.g) / (c.g * 0.03 + 0.05)); s += t.r * w; n += w; }
      gl_FragColor = vec4(s / n, c.g, 0.0, 1.0); }`, { uSrc: { value: null }, uSize: uniforms.uShadeRes });
  let z = null, raw = null, out = null;
  return {
    uniforms,
    resize(w, h) {
      w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); for (const t of [z, raw, out]) t?.dispose();
      z = sheet(w, h, { sharp: true, type: THREE.FloatType, format: THREE.RedFormat }); raw = sheet(w, h, { sharp: true, type: THREE.FloatType, format: THREE.RGFormat }); out = sheet(w, h, { sharp: true, type: THREE.FloatType, format: THREE.RGFormat });
      uniforms.uShadeRes.value.set(w, h);
    },
    render(depth, camera, { quality, sub, amount }) {
      uniforms.uShadeK.value = quality === 'low' ? 0 : amount; uniforms.uShadeTex.value = out.texture;
      if (!uniforms.uShadeK.value) return;
      const q = kinds[sub && sub.n < 8 ? 'film' : quality] ?? kinds.high, e = camera.projectionMatrix.elements;
      half.u.uDepth.value = depth; half.draw(renderer, z);
      q.u.uZ.value = z.texture; q.u.uLook.value.set(e[0], e[5], e[8], e[9]); q.u.uTall.value = uniforms.uShadeRes.value.y * 0.5 * e[5]; q.u.uTurn.value = sub ? U.uDice.value : 0; q.draw(renderer, raw);
      even.u.uSrc.value = raw.texture; even.draw(renderer, out);
    },
  };
}
