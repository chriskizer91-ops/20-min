// air.js: the sky, and the air between the eye and everything else. AIR_GLSL is for any shader that needs either: put
// ...U among its uniforms (light.js) and use
//   vec3 skyAt(vec3 dir)                the sky's light from a direction (without the sun's disc); below level it's the light of the haze that way
//   vec3 withAir(vec3 col, vec3 world)  a thing's light after the air between it and the camera: hazier when far or low
//   vec4 airTo(vec3 world)              the same in two parts: rgb the haze's own light, a how much of the thing comes through
// Each is one look into one small texture (uSkyTex, worked out in atmosphere.js), so they're cheap, and safe in loops.
import * as THREE from 'three';
import { U } from './light.js';
import { AZ, EL } from './atmosphere.js';

export const AIR_GLSL = /* glsl */`
  #ifndef AIR
  #define AIR
  uniform vec3 uSun, uSunCol, uAmbUp, uAmbDn, uZenith, uHorizon, uGlow, uAir, uCamPos, uFlashDir, uFlashCol; uniform float uAirDist, uNight, uStorm, uTime, uFlash;
  uniform vec4 uHaze; uniform highp sampler2D uSkyTex;
  // where a direction lies in the small picture of the sky
  vec2 skyUv(vec3 d) {
    float l = length(d.xz) * length(uSun.xz), ca = l > 1e-5 ? dot(d.xz, uSun.xz) / l : 0.0;
    return vec2(sqrt(clamp(0.5 - 0.5 * ca, 0.0, 1.0)) * ${(AZ - 1).toFixed(1)} + 0.5, (0.5 + 0.5 * sign(d.y) * sqrt(abs(d.y))) * ${(EL - 1).toFixed(1)} + 0.5) / vec2(${AZ}.0, ${EL}.0);
  }
  // the tight glow round the sun, and lightning somewhere behind the haze
  vec3 skyExtra(vec3 d) {
    float s = max(dot(d, uSun), 0.0), s2 = s * s, s4 = s2 * s2, s16 = s4 * s4 * s4 * s4, s64 = s16 * s16 * s16 * s16;
    float s256 = s64 * s64 * s64 * s64, f = max(dot(d, uFlashDir), 0.0);
    return uGlow * (s16 * 0.02 + s64 * 0.09 + s256 * 0.22 + s256 * s256 * s256 * s256 * 0.6) * smoothstep(-0.12, 0.02, d.y)
      + uFlashCol * uFlash * (0.05 + 0.5 * f * f * f * f * f * f) * exp(-abs(d.y) * 5.0);
  }
  vec3 skyAt(vec3 d) { return textureLod(uSkyTex, skyUv(d), 0.0).rgb + skyExtra(d); }
  // how much air the way to a point goes through, for air that thins out over \`tall\` metres
  float airOnWay(float a, float b, float tall) { a = max(a, 0.0) / tall; b = max(b, 0.0) / tall; return abs(b - a) < 1e-3 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a); }
  // what's left of each colour (T), and the light of the haze itself
  void airWay(vec3 w, out vec3 T, out vec3 glow) {
    vec3 v = w - uCamPos; float d = length(v); vec3 n = v / max(d, 1e-3);
    float far = d / uAirDist, rim = d / 60000.0;
    T = exp(-far * uHaze.rgb * airOnWay(uCamPos.y, w.y, 2200.0) - far * uHaze.w * airOnWay(uCamPos.y, w.y, 420.0) - rim * rim * rim * 2.5);
    // near things stay clear: the full light of the haze only builds up over a long way
    glow = (textureLod(uSkyTex, skyUv(n), 0.0).rgb + skyExtra(n)) * (1.0 - T) * (1.0 - 0.55 * T.g);
  }
  vec4 airTo(vec3 w) { vec3 T, g; airWay(w, T, g); return vec4(g, dot(T, vec3(0.3, 0.5, 0.2))); }
  vec3 withAir(vec3 col, vec3 w) { vec3 T, g; airWay(w, T, g); return col * T + g; }
  #endif
`;

// ---------- three small pictures the sky is painted with, made once from seeded dice ----------
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const wave = (x, y, n, s) => { // smooth noise that repeats every n
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), m = (k) => ((k % n) + n) % n, p = m(i), q = m(j), p1 = m(i + 1), q1 = m(j + 1);
  return (hash(p, q, s) * (1 - a) + hash(p1, q, s) * a) * (1 - b) + (hash(p, q1, s) * (1 - a) + hash(p1, q1, s) * a) * b;
};
const heap = (x, y, n, s, oct, ridge) => { let v = 0, a = 0.5, t = 0; for (let o = 0; o < oct; o++) { const w = wave(x * n, y * n, n, s + o); v += a * (ridge ? 1 - Math.abs(2 * w - 1) : w); t += a; a *= 0.55; n *= 2; } return v / t; };
const picture = (size, dot, wrap) => {
  const data = new Uint8Array(size * size * 4); for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const c = dot((i + 0.5) / size, (j + 0.5) / size), o = (j * size + i) * 4; for (let q = 0; q < 4; q++) data[o + q] = Math.max(0, Math.min(255, Math.round(c[q] * 255))); }
  const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = wrap; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
};
// r, g: soft noise; b: threads; a: finer noise
const makeNoise = () => picture(256, (x, y) => [heap(x, y, 4, 1, 6), heap(x, y, 4, 21, 6), heap(x, y, 6, 41, 5, true), heap(x, y, 16, 61, 4)], THREE.RepeatWrapping);
// the moon's face: grey seas about where ours are, craters big and small, and bright rays from two young ones. r: how bright, g: 1 inside the disc
const SEAS = [[-0.32, 0.42, 0.33], [0.22, 0.44, 0.2], [0.36, 0.14, 0.24], [0.7, 0.3, 0.12], [-0.62, 0.12, 0.34], [-0.5, -0.12, 0.26], [-0.2, -0.32, 0.22], [-0.5, -0.4, 0.13], [0.6, -0.08, 0.18], [0.42, -0.24, 0.11], [0.0, 0.05, 0.13], [-0.05, 0.75, 0.13], [0.2, 0.74, 0.1]];
const makeMoon = () => {
  const pits = []; for (let i = 0; i < 260; i++) { const a = hash(i, 1, 5) * 6.283, r = Math.sqrt(hash(i, 2, 5)) * 0.98; pits.push([Math.cos(a) * r, Math.sin(a) * r, 0.008 + 0.05 * hash(i, 3, 5) ** 5]); }
  const young = [[-0.14, -0.66, 0.036, 0.9], [-0.34, 0.16, 0.026, 0.33], [-0.62, 0.14, 0.018, 0.22]];
  return picture(512, (u, v) => {
    const x = (u * 2 - 1) * 1.02, y = (v * 2 - 1) * 1.02, r = Math.hypot(x, y); if (r > 1.02) return [0.6, 0, 0, 1];
    const wx = x + (heap(u, v, 5, 81, 5) - 0.5) * 0.42, wy = y + (heap(u, v, 5, 91, 5) - 0.5) * 0.42, grain = heap(u, v, 24, 101, 4) - 0.5, broad = heap(u, v, 6, 111, 5) - 0.5;
    let sea = 0; for (const [a, b, s] of SEAS) { const q = Math.hypot(wx - a, wy - b) / s; sea += Math.exp(-(q ** 4) * 0.75); } sea = Math.min(1, Math.max(0, (sea - 0.22) / 0.62)); sea = sea * sea * (3 - 2 * sea);
    let c = 0.82 + broad * 0.30 + grain * 0.18 - sea * (0.42 + broad * 0.5);
    const squash = Math.sqrt(Math.max(0.06, 1 - r * r)); // craters flatten towards the edge
    for (const [a, b, s] of pits) { const dx = x - a, dy = y - b; if (Math.abs(dx) > s * 1.6 || Math.abs(dy) > s * 1.6) continue; const al = (dx * a + dy * b) / (Math.hypot(a, b) + 1e-4), ac = Math.sqrt(Math.max(0, dx * dx + dy * dy - al * al)), q = Math.hypot(al / squash, ac) / s; if (q < 1.5) c += (1 - sea * 0.6) * (q < 0.8 ? -0.09 + 0.1 * (dx / s) : q < 1.15 ? 0.09 : 0.03 * (1.5 - q)); }
    for (const [a, b, s, len] of young) { const dx = x - a, dy = y - b, q = Math.hypot(dx, dy), ang = Math.atan2(dy, dx), ray = Math.pow(wave(ang * 5.1 + 40, 3, 64, 7) * 0.7 + wave(ang * 14 + 90, 5, 128, 9) * 0.3, 2.2); c += q < s ? -0.02 : Math.max(0, 1 - q / len) ** 1.6 * ray * 0.55; if (q > s * 0.8 && q < s * 1.25) c += 0.12; }
    return [Math.min(1, Math.max(0, c)), Math.min(1, Math.max(0, (1 - r) * 256)), 0, 1];
  }, THREE.ClampToEdgeWrapping);
};

// the plane of the Milky Way, seen from Aethermoor: up from the south-west, high over the east, down in the north
const GAL = new THREE.Vector3(0.62, 0.38, 0.69).normalize(), GALX = new THREE.Vector3(-0.35, 0.86, -0.16).projectOnPlane(GAL).normalize(), GALZ = new THREE.Vector3().crossVectors(GAL, GALX);

// The sky itself: a ball round the camera, drawn after everything solid so only the dots that show it cost anything
export function makeSky() {
  const noise = makeNoise(), moon = makeMoon();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...U, uNoise: { value: noise }, uMoon: { value: moon }, uGal: { value: GAL }, uGalX: { value: GALX }, uGalZ: { value: GALZ } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vDir; uniform sampler2D uNoise, uMoon; uniform vec3 uGal, uGalX, uGalZ, uCirCol; uniform float uDisc, uCirrus, uDice; ${AIR_GLSL}
      vec4 N(vec2 p, float foot) { p = p * 256.0 + 0.5; vec2 f = fract(p); p = (floor(p) + f * f * (3.0 - 2.0 * f) - 0.5) / 256.0; return textureLod(uNoise, p, max(log2(foot * 256.0), 0.0)); } // foot: how much of the picture one dot covers
      // the same as skyAt, but read smoothly: straight lines between so few dots would show in a clear sky
      vec3 skySmooth(vec3 d) {
        vec2 size = vec2(${AZ}.0, ${EL}.0), p = skyUv(d) * size - 0.5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
        vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3;
        vec2 a = (i - 0.5 + w1 / g0) / size, b = (i + 1.5 + w3 / g1) / size;
        return (textureLod(uSkyTex, a, 0.0).rgb * g0.x + textureLod(uSkyTex, vec2(b.x, a.y), 0.0).rgb * g1.x) * g0.y + (textureLod(uSkyTex, vec2(a.x, b.y), 0.0).rgb * g0.x + textureLod(uSkyTex, b, 0.0).rgb * g1.x) * g1.y;
      }
      // thin ice clouds, 9 km up: threads combed by the wind, in patches
      float cirrus(vec3 d, float px) {
        float t = 1.0 / (max(d.y, 0.0) + 0.09), foot = px * t * t * 0.35; vec2 p = d.xz * t + vec2(0.0011, 0.0004) * uTime;
        vec2 bend = N(p * 0.035 + 0.3, foot * 0.035).rg - 0.5, q = vec2(p.x * 0.88 + p.y * 0.47, p.y * 0.88 - p.x * 0.47) + bend * vec2(0.6, 0.65);
        // where: big patches, broken into tufts drawn out along the wind
        float big = N(p * 0.026 + 0.13, foot * 0.026).r, tuft = N(q * vec2(0.07, 0.16) + 0.6, foot * 0.16).g;
        float where = smoothstep(0.52, 0.78, big * 0.55 + tuft * 0.55 + (uCirrus - 0.5) * 0.25);
        // threads: finer and finer, each only a little of the whole
        float a = N(q * vec2(0.045, 0.7) + bend * 0.1, foot * 0.7).g, b = N(q * vec2(0.08, 1.9) + 0.37, foot * 1.9).g, c = N(q * vec2(0.16, 4.2) + 0.11, foot * 4.2).r;
        float thread = a * 0.40 + b * 0.35 + c * 0.25;
        return where * (0.25 + 0.75 * where) * smoothstep(0.22, 0.80, thread) * smoothstep(0.015, 0.16, d.y);
      }
      // northern lights: a few steps up through curtains that hang 100 to 220 km high
      vec3 aurora(vec3 d, float dither) {
        float north = smoothstep(0.35, 0.92, -d.z / max(length(d.xz), 1e-3)) * smoothstep(0.07, 0.15, d.y) * smoothstep(0.46, 0.16, d.y);
        if (north <= 0.0) return vec3(0.0);
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 32; i++) {
          float h = (float(i) + dither) / 32.0; vec2 p = d.xz / (d.y + 0.1) * (1.0 + h * 0.55);
          vec2 w = textureLod(uNoise, p * vec2(0.022, 0.03) + vec2(uTime * 0.00035, 0.0), 1.0).rg - 0.5;
          float n = textureLod(uNoise, p * vec2(0.018, 0.045) + w * 0.22 + vec2(uTime * 0.0002, uTime * 0.0003), 1.0).r;
          float b1 = max(0.0, 1.0 - abs(n - 0.5) * 30.0), b2 = max(0.0, 1.0 - abs(n - 0.415) * 26.0), rays = 0.45 + 1.3 * smoothstep(0.3, 0.9, textureLod(uNoise, vec2(p.x * 0.5 + p.y * 0.1 + w.x * 1.5 + uTime * 0.002, 0.3), 1.0).b);
          sum += (b1 * b1 + b2 * b2 * 0.45) * rays * mix(vec3(0.16, 1.0, 0.42), vec3(0.55, 0.16, 0.85), smoothstep(0.15, 0.95, h)) * (exp(-h * 2.4) + 0.9 * exp(-h * 14.0)) * smoothstep(0.0, 0.05, h);
        }
        return sum / 32.0 * north;
      }
      void main() {
        vec3 d = normalize(vDir); float px = length(fwidth(d)), s = dot(d, uSun);
        float die = fract(52.9829189 * fract(dot(gl_FragCoord.xy + uDice * 17.0, vec2(0.06711056, 0.00583715))));
        vec3 c = skySmooth(d) + skyExtra(d);
        float through = 1.0; // how much of what's behind the thin clouds shows
        float ci = cirrus(d, px) * uCirrus, up = max(s, 0.0);
        vec3 X = normalize(cross(vec3(0.0, 1.0, 0.0), uSun)), Y = cross(uSun, X); vec2 disc = vec2(dot(d, X), dot(d, Y)) / sin(uDisc); float r = length(disc), edge = px / uDisc;
        if (uNight > 0.45) {
          float sea = smoothstep(0.0, 0.25, d.y), night = smoothstep(0.45, 1.0, uNight);
          // the Milky Way: a soft band, brighter to one side, with dark lanes of dust down its middle
          float b = dot(d, uGal), l = dot(d, uGalX), z = dot(d, uGalZ); vec2 q = vec2(atan(z, l) * 0.9549297, b * 1.6);
          vec4 n = N(q * vec2(1.1, 1.0), 0.004), m = N(q * vec2(3.1, 2.7) + 0.4, 0.004), e = N(q * vec2(9.0, 7.0) + 0.7, 0.004);
          float wide = 0.17 + 0.05 * l, band = exp(-b * b / (wide * wide)), core = exp(-b * b / (wide * wide * 0.2));
          float knots = n.r * 0.35 + m.g * 0.35 + e.a * 0.3, lane = n.g * 0.36 + m.r * 0.36 + e.b * 0.28;
          float off = (b + 0.03 * sin(q.x * 7.0) + (m.g - 0.5) * 0.10) / (wide * 0.55), dust = smoothstep(0.42, 0.72, lane + 0.05) * exp(-off * off);
          vec3 mw = (vec3(0.50, 0.64, 1.0) * band * band * (0.15 + 1.0 * knots) + vec3(1.0, 0.78, 0.60) * core * (0.45 + 0.45 * l) * (0.2 + 1.1 * knots)) * (1.0 - dust * 0.85);
          c += mw * 0.060 * sea * night;
          c += aurora(d, die) * night * 0.85;
        }
        // the thin clouds: they take light from what's behind and glow with what comes through from the sun
        vec3 lit = uCirCol * (0.060 + 0.05 * pow(up, 6.0) + 0.22 * pow(up, 40.0)) + uAmbUp * 0.18;
        c = mix(c, lit + c * 0.35, ci); through = 1.0 - ci * 0.6;
        if (s > 0.99) {
          if (uNight > 0.5) {
            vec4 face = textureLod(uMoon, disc / 1.02 * 0.5 + 0.5, max(log2(edge * 256.0), 0.0));
            float in1 = smoothstep(1.0 + edge * 0.7, 1.0 - edge * 0.7, r), z = sqrt(max(1.0 - r * r, 0.0));
            float day = smoothstep(-0.05, 0.42, dot(vec3(disc, z), vec3(0.62, 0.28, 0.73))); // the sun that lights it stands a little to one side: not quite full
            vec3 light = vec3(1.0, 0.96, 0.88) * pow(face.r, 1.7) * (0.006 + day) * 1.25;
            c = mix(c, light * through + c * 0.8, in1);
          } else {
            // the sun: darker and redder to its edge, a little flattened when low, with thin bars of far cloud across it
            float low = smoothstep(0.22, 0.03, uSun.y); disc.y *= 1.0 + low * 0.10; r = length(disc);
            float in1 = smoothstep(1.0 + edge * 0.7, 1.0 - edge * 0.7, r), z = sqrt(max(1.0 - r * r, 0.0));
            float top = max(uSunCol.r, max(uSunCol.g, uSunCol.b)); vec3 col = pow(max(uSunCol / max(top, 1e-4), 1e-3), vec3(mix(1.0, 1.5 - 0.45 * disc.y, low)) + (1.0 - z) * 0.5);
            float bars = 1.0 - low * 0.5 * smoothstep(0.50, 0.70, textureLod(uNoise, vec2(d.x * 0.7 + d.z * 0.4, d.y * 11.0), 0.0).r);
            col = mix(col, vec3(1.0, 0.93, 0.80), 0.30 * z * (1.0 - low * 0.75));
            c = mix(c, c * 0.5 + col * mix(26.0, 9.0, low) * (0.55 + 0.45 * z) * bars * through * min(top, 1.0), in1);
          }
        }
        c *= 1.0 + (die - 0.5) * 0.012; // a breath of grain, so no bands show
        gl_FragColor = vec4(max(c, 0.0), 1.0); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  m.frustumCulled = false; m.renderOrder = 1000; m.name = 'sky';
  m.add(makeStars());
  return m;
}

// The stars: 9,000 soft dots, few bright and many faint, white to blue and amber, more of them along the Milky Way.
// None is ever smaller than two dots across (a faint one gets dimmer, not smaller), so they don't crawl.
function makeStars() {
  const n = 9000, dir = new Float32Array(n * 3), look = new Float32Array(n * 4), v = new THREE.Vector3(), h = (i, k) => hash(i, k, 77);
  for (let i = 0; i < n; i++) {
    const y = h(i, 1) * 2 - 1, a = h(i, 2) * Math.PI * 2, k = Math.sqrt(1 - y * y); v.set(Math.cos(a) * k, y, Math.sin(a) * k);
    if (i % 2) v.addScaledVector(GAL, -v.dot(GAL) * (0.45 + 0.5 * h(i, 3))).normalize(); // pulled towards the band
    if (v.y < 0 && i < 900) v.y *= -1;
    v.toArray(dir, i * 3);
    const bright = i < 14 ? 1.6 + h(i, 4) * 1.6 : 0.07 * Math.pow(1 - h(i, 4) * 0.985, -0.72), warm = h(i, 5); // like the real sky: for each bright one, many times more faint
    const c = warm < 0.55 ? [0.80, 0.90, 1.12] : warm < 0.8 ? [1, 0.98, 0.94] : warm < 0.94 ? [1.12, 0.92, 0.66] : [1.25, 0.72, 0.45];
    look.set([...c, bright], i * 4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(dir, 3)); g.setAttribute('look', new THREE.BufferAttribute(look, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight, uTime: U.uTime, uRes: U.uRes, uSun: U.uSun, uDisc: U.uDisc },
    vertexShader: `attribute vec4 look; varying vec3 vCol; varying float vSize; uniform float uNight, uTime, uDisc; uniform vec2 uRes; uniform vec3 uSun;
      void main() {
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww;
        float k = uRes.y / 1080.0, want = (1.1 + 1.5 * sqrt(look.a)) * k, wide = max(want, 2.0), up = smoothstep(0.0, 0.30, position.y);
        float shimmer = 1.0 + 0.22 * (1.0 - up * 0.7) * sin(uTime * (1.3 + fract(look.a * 91.0) * 2.0) + position.x * 400.0);
        float show = smoothstep(1.0 - look.a * 0.35, 1.0, uNight + 0.0) , moon = smoothstep(cos(uDisc * 1.05), cos(uDisc * 1.05 + 0.16), dot(position, uSun));
        vCol = look.rgb * min(look.a * 2.0, 3.6) * (want * want) / (wide * wide) * up * shimmer * show * (dot(position, uSun) > cos(uDisc * 1.03) ? 0.0 : 0.25 + 0.75 * moon);
        vSize = wide * 3.0; gl_PointSize = vSize; if (show * up <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: 'varying vec3 vCol; varying float vSize; void main() { vec2 q = (gl_PointCoord - 0.5) * 6.0; float g = exp(-dot(q, q) * 1.4) - 0.0000034; gl_FragColor = vec4(vCol * max(g, 0.0), 1.0); }',
  });
  const p = new THREE.Points(g, mat); p.frustumCulled = false; p.renderOrder = -10; p.name = 'stars';
  p.onBeforeRender = () => { g.setDrawRange(0, U.uNight.value > 0.05 ? n : 0); }; // none by day
  return p;
}

// The light all round as the ships' brass and glass see it: the sky with a broad bright side where the sun is, a line
// of horizon, and dark land under it. Made again when the light has changed (light.turned()).
export function makeReflections(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer), box = new THREE.Scene();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...U },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir; ${AIR_GLSL}
      void main() { vec3 d = normalize(vDir), up = normalize(vec3(d.x, max(d.y, 0.0) + 0.004, d.z)); float s = max(dot(d, uSun), 0.0);
        vec3 sky = textureLod(uSkyTex, skyUv(up), 0.0).rgb + uSunCol * (pow(s, 12.0) * 0.10 + pow(s, 90.0) * 1.2);
        vec3 land = (uSunCol * max(uSun.y, 0.0) * 0.8 + uAmbUp) * vec3(0.055, 0.06, 0.045); land = mix(land, sky, 0.75 * exp(d.y * 14.0));
        gl_FragColor = vec4(mix(land, sky, smoothstep(-0.02, 0.004, d.y)), 1.0); }`,
  })); ball.frustumCulled = false; box.add(ball);
  let rt = null, old = null;
  // the one before is kept until the next is made, so nothing that's still being drawn loses its picture
  return { update() { const next = pmrem.fromScene(box, 0, 0.1, 10, { size: 256 }); scene.environment = next.texture; scene.environmentIntensity = 0.9; old?.dispose(); old = rt; rt = next; } };
}
