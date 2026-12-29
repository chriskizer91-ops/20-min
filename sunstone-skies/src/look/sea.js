// sea.js: water. The sea, the lakes, the rivers and the fen's channels are all the same water, drawn by the land's own
// shader (land.js) wherever the water stands higher than the ground, so a shore is one clean line.
//   makeWaves(renderer) -> { texture, update(t) }   a square of moving water that repeats: its slopes, and their squares,
//     so that far waves too small to see still blur the sun's path as they should instead of sparkling (rg, ba)
//   SEA_GLSL: vec3 waterLight(...)                  the light coming off a piece of water
import * as THREE from 'three';
import { quad } from './quad.js';

const WAVES = 44, TILE = 460; // metres across
// long swells down to 9 m chop, spread about the wind, in whole waves over the square so it repeats
function spectrum() {
  let s = 11; const dice = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return ((s >>> 8) & 0xffffff) / 16777216; };
  const out = [];
  for (let i = 0; i < WAVES; i++) {
    const n = 3.5 * Math.pow(15, (i + dice()) / WAVES), a = 0.52 + (dice() + dice() + dice() - 1.5) * 1.7;
    const kx = Math.round(n * Math.cos(a)), kz = Math.round(n * Math.sin(a)), k = Math.max(Math.hypot(kx, kz), 1) * 2 * Math.PI / TILE;
    out.push({ kx, kz, slope: 0.034 * Math.pow(n / 12, -0.10), speed: Math.sqrt(9.81 * k), at: dice() * 6.2832 });
  }
  return out;
}
export function makeWaves(renderer, size = 256) {
  const waves = spectrum(), W = waves.map((w) => new THREE.Vector4(w.kx, w.kz, w.slope, 0));
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
  const Q = quad(`varying vec2 vUv; uniform vec4 uW[${WAVES}];
    void main() { vec2 s = vec2(0.0); for (int i = 0; i < ${WAVES}; i++) { vec4 w = uW[i]; float a = dot(vUv, w.xy) * 6.2831853 - w.w, c = cos(a);
        s += normalize(w.xy) * w.z * (c + 0.30 * cos(2.0 * a)); } // a little sharper at the crests
      gl_FragColor = vec4(s, s * s); }`, { uW: { value: W } });
  let drawn = NaN;
  return { texture: rt.texture, tile: TILE, update(t) {
    if (t === drawn) return; drawn = t;
    waves.forEach((w, i) => { W[i].w = (w.speed * t + w.at) % 6.283185307; });
    Q.draw(renderer, rt);
  } };
}

export const SEA_GLSL = /* glsl */`
  uniform sampler2D uWaves;
  // the water's slope and how rough what's too small to see is. p: where, dx dy: how far a dot on the screen reaches
  void waterShape(vec2 p, vec2 dx, vec2 dy, float open, float gust, out vec2 slope, out vec2 rough) {
    const mat2 T1 = mat2(0.946, 0.325, -0.325, 0.946), T2 = mat2(0.829, -0.559, 0.559, 0.829);
    float t = uTime, calm = 0.55 + 0.45 * open, wind = (0.55 + 0.65 * uStorm) * calm * gust;
    vec4 a = textureGrad(uWaves, p / ${TILE}.0, dx / ${TILE}.0, dy / ${TILE}.0);
    vec2 q = T1 * p - vec2(2.2, 0.6) * t; vec4 b = textureGrad(uWaves, q / 67.0, T1 * dx / 67.0, T1 * dy / 67.0);
    vec2 r = T2 * p - vec2(9.0, 3.0) * t; vec4 c = textureGrad(uWaves, r / 2900.0, T2 * dx / 2900.0, T2 * dy / 2900.0);
    vec2 q2 = T2 * p + vec2(1.4, 1.1) * t; vec4 a2 = textureGrad(uWaves, q2 / 317.0, T2 * dx / 317.0, T2 * dy / 317.0); // the same waves again, turned and smaller, so no pattern shows
    float A = 0.40 * wind * open, B = 0.75 * wind, C = (0.13 + 0.20 * uStorm) * open * gust;
    vec2 bs = b.xy * T1, cs = c.xy * T2; // turned back
    slope = (a.xy + a2.xy * T2) * A + bs * B + cs * C;
    float keep = 1.0 - smoothstep(30.0, 260.0, max(length(dx), length(dy))); vec2 lost = slope * slope * (1.0 - keep * keep); slope *= keep; // towards the horizon waves are only roughness
    vec2 va = max(a.zw - a.xy * a.xy, 0.0), vb = max(b.zw - b.xy * b.xy, 0.0), vc = max(c.zw - c.xy * c.xy, 0.0);
    rough = (va + max(a2.zw - a2.xy * a2.xy, 0.0)) * A * A + vb * B * B + vc * C * C + lost + 0.0012 + 0.005 * wind * wind; // and ripples below all of them
  }
  // v: towards the eye; depth: of the water; sun: how much of the sun gets here; murk: 0 clear sea .. 1 brown fen water;
  // foam: 0..1; bed: the colour of the bottom
  vec3 waterLight(vec3 v, vec2 slope, vec2 rough, float depth, float sun, float murk, float foam, vec3 bed, float ao) {
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
    float s2 = rough.x + rough.y, nv = max(dot(n, v), 0.012), s = sqrt(s2);
    // seen flat on, a rough sea shows more of the faces turned to you, so it mirrors less of the low sky than glass would
    float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * s)) / (1.0 + 22.7 * pow(s2, 0.75));
    vec3 r = reflect(-v, n); r.y = abs(r.y) + s * 0.55 * (1.0 - nv); r = normalize(r);
    vec3 sky = skyAt(r); // the glow round the sun is spread by the waves like the sun itself
    // the sun's (or the moon's) own path
    vec3 h = normalize(uSun + v); vec2 hs = vec2(-h.x, -h.z) / max(h.y, 0.02) - slope;
    vec2 R = rough + 0.00006; float D = exp(-0.5 * min(hs.x * hs.x / R.x + hs.y * hs.y / R.y, 60.0)) / (6.2832 * sqrt(R.x * R.y) * pow(max(h.y, 0.05), 4.0));
    float hv = max(dot(h, v), 0.0), Fh = 0.02 + 0.98 * pow(1.0 - hv, 5.0), nl = max(uSun.y, 0.02);
    float la = nl / max(s * sqrt(1.0 - nl * nl), 1e-3), lb = nv / max(s * sqrt(1.0 - nv * nv), 1e-3);
    float G = 1.0 / (1.0 + max(0.0, (1.0 - 1.259 * la + 0.396 * la * la) / (3.535 * la + 2.181 * la * la)) * step(la, 1.6) + max(0.0, (1.0 - 1.259 * lb + 0.396 * lb * lb) / (3.535 * lb + 2.181 * lb * lb)) * step(lb, 1.6));
    vec3 glint = uSunCol * sun * 3.1416 * D * Fh * G / (4.0 * nv);
    glint = glint / (1.0 + max(glint.r, max(glint.g, glint.b)) / 60.0);
    // what comes back up out of the water: its own colour, and the bed where it's shallow
    vec3 down = uSunCol * sun * (0.25 + 0.75 * nl) * max(nl, 0.1) * 1.6 + uAmbUp * ao, eat = mix(vec3(0.42, 0.075, 0.055), vec3(0.75, 0.62, 0.9), murk);
    float way = depth * (1.0 + 0.5 / max(v.y, 0.35)); vec3 T = exp(-eat * way);
    vec3 own = mix(mix(vec3(0.006, 0.060, 0.088), vec3(0.018, 0.150, 0.150), exp(-depth * 0.07)), vec3(0.030, 0.038, 0.026), murk);
    own = mix(own, own * vec3(0.9, 0.75, 0.7) + vec3(0.004, 0.006, 0.008), uStorm * 0.7);
    // light shining through the crests towards you
    float thru = max(dot(slope, -uSun.xz), 0.0) * 1.2 * (1.0 - murk);
    vec3 body = (own * (1.0 - T) * (1.0 + thru * 3.0) + bed * T * 0.85) * down;
    vec3 col = mix(body, sky, F) + glint;
    vec3 white = vec3(0.86, 0.90, 0.92) * (uSunCol * sun * (0.35 + 0.65 * nl) + mix(uAmbDn, uAmbUp, 0.8) * ao);
    return mix(col, white, foam);
  }
`;
