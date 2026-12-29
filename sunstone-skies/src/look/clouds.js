// clouds.js: the clouds. Heaped white clouds between 900 and 2,200 m (far out over the sea they tower much higher,
// most of all in bad weather), and patches of low mist at 250 to 450 m over the sea and in the valleys.
//
// They are real volumes: for every dot of the picture a ray walks out from the eye, takes long steps through clear air
// and short ones inside a cloud, and at each short one looks towards the sun to see how much light gets that far in.
//   makeClouds(renderer) -> { update(dt, camera, target), resize(w, h), render({ camera, depth, quality, sub }), shadowAt(p), densityAt(p) }
//   render       fills U.uCloudTex (rgb: their light, with the air in front of them already over it; a: how much of
//                what's behind comes through), U.uCloudDist (r: metres to the cloud) and U.uCloudShadow (their shade)
//   shadowAt(p)  0 .. 1, how much sun reaches a place     densityAt(p)  0 clear air .. 1 the thick of a cloud (for hiding in)
//
// How a picture is put together: every picture walks only a quarter of the dots, and the rest are carried over from the
// pictures before, moved to where they belong now. A film (sub) walks every dot, in finer steps, and carries nothing over.
// The ship you fly always has clear air round it, and between it and the camera.
import * as THREE from 'three';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { quad } from './quad.js';
import { makeNoise, makeWeather, makeGround, WEATHER, GROUND } from './cloud-noise.js';

const v3 = (...a) => ({ value: new THREE.Vector3(...a) }), num = (value) => ({ value });
const one = (v) => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; };
U.uCloudTex = { value: null }; U.uCloudDist = { value: null }; U.uCloudShadow = { value: null };
U.uCloudBox = { value: new THREE.Vector4(0, 0, 1 / 40000, 1) }; // the shade map: its middle (on the sea, along the sun), 1 / its width, the light past its edge
U.uCloudSun = v3(0, 1, 0);                                      // the way the shade falls (never flatter than SHADE_LOW, or it would land beyond the map)
U.uFlash ??= num(0);                                            // lightning, 0 .. 1, if the weather sends any
const SHADE_LOW = 0.24, SHADE_WIDE = 26000;
const BASE = 900, SHAPE = 3300, DETAIL = 270, PUFF = 0.69;      // metres: the clouds' flat feet, how wide the blocks of noise are; PUFF: the noise's middle
const HEAP = 'vec4(1.5, 0.95, 0.52, 0.15)';                    // how far each size of puff swells out
const f = (x) => { const s = String(x); return /[.e]/.test(s) ? s : s + '.0'; };

export const CLOUD_GLSL = /* glsl */`
  #ifndef CLOUDS
  #define CLOUDS
  uniform sampler2D uCloudTex, uCloudDist, uCloudShadow; uniform vec4 uCloudBox; uniform vec3 uCloudSun;
  // how much of the sun reaches a point: only the clouds above it count (the map holds the shade at four heights)
  float cloudShade(vec3 w) {
    vec2 p = ((w.xz - uCloudSun.xz / uCloudSun.y * w.y) - uCloudBox.xy) * uCloudBox.z; vec4 s = texture2D(uCloudShadow, p + 0.5);
    float c = mix(mix(mix(s.r, s.g, clamp((w.y - 250.0) / 220.0, 0.0, 1.0)), s.b, clamp((w.y - 850.0) / 400.0, 0.0, 1.0)), s.a, clamp((w.y - 1250.0) / 450.0, 0.0, 1.0));
    c = mix(c, 1.0, clamp((w.y - 1700.0) / 700.0, 0.0, 1.0));
    return mix(c, uCloudBox.w, smoothstep(0.42, 0.5, max(abs(p.x), abs(p.y))));
  }
  // how much of a cloud (its middle \`mid\` metres away, its near side \`near\`) stands in front of a thing \`dist\` metres away
  float cloudBefore(float dist, float near, float mid) { return smoothstep(near, max(mid * 1.15, near + 30.0), dist); }
  // the light of a glowing or smoky thing (drawn after the clouds) after the clouds in front of it; uv: on the screen
  float cloudVeil(vec2 uv, float dist) { float T = texture2D(uCloudTex, uv).a; vec4 i = texture2D(uCloudDist, uv); return mix(1.0, T, cloudBefore(dist, i.a, i.r)); }
  // the clouds in front of a dot of the picture whose solid thing is \`dist\` metres away (sky: 1e5). Dots whose own thing
  // is about as far count most, so masts and mountains keep clean edges
  vec4 cloudsOver(vec2 uv, float dist) {
    ivec2 sz = textureSize(uCloudTex, 0); vec2 p = uv * vec2(sz) - 0.5, b = floor(p), k = p - b; vec4 sum = vec4(0.0); float tot = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1), q = clamp(ivec2(b) + o, ivec2(0), sz - 1); vec4 c = texelFetch(uCloudTex, q, 0), d = texelFetch(uCloudDist, q, 0);
      vec2 m = mix(1.0 - k, k, vec2(o)); float off = abs(log2(max(d.b, 1.0) / max(dist, 1.0))), w = m.x * m.y / (0.02 + off * off * 4.0) + 1e-5;
      if (d.b > dist * 1.1) { float v = cloudBefore(dist, d.a, d.r); c = vec4(c.rgb * v, mix(1.0, c.a, v)); }
      sum += c * w; tot += w;
    }
    return sum / tot;
  }
  #endif
`;

// ---------- the clouds themselves: how thick they are at any place ----------
const FIELD_GLSL = /* glsl */`
  uniform sampler2D uWeather, uGround; uniform highp sampler3D uShape, uDetail;
  uniform vec4 uSky;    // how high a rim has to be to be a cloud, the same for the mist, how much the far ones tower, the highest top
  uniform vec2 uWind; uniform float uRise; uniform vec3 uEye, uShip; uniform float uHollow, uInside;
  float blurFar = 0.0; // 0 near .. 1 so far off that the smaller puffs are finer than the steps: they're left out, or they'd flicker
  float high = 1.0;    // how many times taller than a plain cloud this one is (its edges are as crisp as any other's)
  float wide = 0.0;    // for long looks towards the sun: how much to soften the cloud, so one look stands for all it passes
  float close = 0.0;   // 1 within some hundred metres of the eye: smaller puffs still
  float crease = 0.0;  // how far out the last place looked at stands among the small puffs (below 0: down in a crease)
  float nearby = 0.0;  // 1 within some kilometres: the shape's own smallest puffs
  float steep = 1.0;   // how much of a step along the ray is up or down
  // p: a place. Gives how deep inside a cloud it is (below 0: outside) before the small puffs;
  // e: metres that are surely clear from here   h: height within the cloud, 0 its foot .. 1 its top   core: how deep, smoothly
  float heap(vec3 p, out float e, out float h, out float core) {
    vec4 w = textureLod(uWeather, (p.xz - uWind) / ${f(WEATHER)}, 0.0);
    float far = smoothstep(6500.0, 14000.0, length(p.xz)) * uSky.z, tall = mix(280.0, 1300.0, w.g) + far * mix(200.0, 4900.0, smoothstep(0.38, 0.98, w.g));
    float q = (w.r - uSky.x) / (1.0 - uSky.x); h = (p.y - ${f(BASE)}) / tall;
    core = q - h * max(h, 0.0) * 0.9;
    core -= max(-core - 0.1, 0.0) * 0.9; float reach = (0.6 + 0.4 * clamp(h * 1.6, 0.0, 1.0)) * mix(1.0, 0.4, clamp((tall - 1300.0) / 2600.0, 0.0, 1.0)) * mix(2.5, 1.0, smoothstep(0.1, 0.5, w.g));
    reach *= mix(1.0, mix(0.4, 1.0, smoothstep(-0.35, 0.05, core)), clamp((tall - 1300.0) / 1300.0, 0.0, 1.0)); high = clamp(tall / 1000.0, 1.0, 4.0);
    e = max(-(core + reach * 0.55) / (0.012 + 3.4 * max(h, 0.0) / tall * max(steep, 0.3)), (${f(BASE)} - p.y) / max(steep, 0.05));
    if (h > 0.7) e = min(e, max(200.0, min((p.y - ${f(BASE)} - 1300.0 - far * 4900.0) / max(steep, 0.01), 1500.0))); // a taller cloud may stand right beside a low one
    e = max(e, w.a / max(sqrt(1.0 - steep * steep), 0.1)); // the map knows how far the nearest cloud is
    if (e > 0.0) return -1.0;
    vec3 s = (p - vec3(uWind.x, uRise, uWind.y)) / ${f(SHAPE)}; vec4 n = textureLod(uShape, s, 0.0);
    float puff = dot(n - ${f(PUFF)}, ${HEAP} * vec4(1.0, 1.0 - 0.5 * blurFar, 1.0 - blurFar, nearby) * vec4(1.0, vec3(1.0 / mix(1.0, high, 0.35))));
    float d = core + puff * reach; core += dot(n.ba - ${f(PUFF)}, vec2(0.3, 0.16)) * reach * (1.0 - blurFar); // (the smallest puffs shade each other less)
    return min(d, (p.y - ${f(BASE)} - 40.0 * n.g) / 170.0);
  }
  float mist(vec3 p, out float e) {
    vec4 w = textureLod(uWeather, (p.xz - uWind * 0.6) / ${f(WEATHER)}, 0.0); float g = textureLod(uGround, p.xz / vec2(${f(GROUND.w)}, ${f(GROUND.h)}) + 0.5, 0.0).r;
    float v = (p.y - 325.0 - 40.0 * (w.b - 0.5)) / 95.0, q = (w.b - uSky.y) * 3.2 + (g - 0.72) * 1.3 - v * v * 1.2;
    e = -(q + 0.95) / (0.0035 + 2.4 * abs(v) / 95.0 * steep); if (e > 0.0) return -1.0;
    vec4 n = textureLod(uShape, (p - vec3(uWind.x, 0.0, uWind.y) * 0.8) * vec3(0.6, 1.9, 1.0) / 2300.0, 0.0);
    return q + dot(n - 0.7, vec4(1.6, 1.1, 0.8, 0.5));
  }
  // clear air round the ship you fly, and from there to the camera
  float hollow(vec3 p) {
    vec3 a = p - uEye, b = uShip - uEye; float k = clamp(dot(a, b) / max(dot(b, b), 1.0), 0.0, 1.0), d = length(a - b * k);
    k = smoothstep(uHollow * 0.5, uHollow * 3.2, d); return mix(0.006, 1.0, k * k);
  }
  // how thick the air is: what part of the light one metre takes. fine: 1 with the small puffs, 0 without
  float thick(vec3 p, float fine, out float e, out float h, out float core) {
    if (p.y < 560.0) { h = 0.4; core = 0.0; return smoothstep(-0.1, 1.9, mist(p, e)) * 0.0055; }
    float d = heap(p, e, h, core); if (d <= 0.0 && e > 0.0) return 0.0;
    // flying inside a cloud: a wide cave opens round the ship, with walls of puffs to see and, here and there, a way out
    if (uInside > 0.0) { vec3 c = p - uShip; c.y *= 1.5; float r = length(c); core -= uInside * 0.9 * (1.0 - smoothstep(130.0, 800.0, r)); d -= uInside * 0.9 * (1.0 - smoothstep(130.0, 800.0, r)); }
    if (fine > 0.0 && d < 0.35) {
      vec3 s = (p - vec3(uWind.x, uRise * 1.6, uWind.y)) / ${f(DETAIL)}; vec4 n = textureLod(uDetail, s, 0.0);
      float top = smoothstep(0.06, 0.3, h); // crisp puffs above, torn threads at the feet
      float in1 = 1.0 - smoothstep(0.2, 0.35, d), puff = n.r - 0.7, thread = n.g - 0.62;
      if (close > 0.0) { n = textureLod(uDetail, s.zxy * 4.3 + n.bar * 0.12, 0.0); puff += (n.r - 0.7) * 0.4 * close; thread += (n.g - 0.62) * 0.45 * close; }
      crease = puff; d += fine * mix(thread * (0.26 + 0.22 * close) + puff * (0.1 + 0.3 * close), puff * 0.5, top) * in1;
    }
    e = max(-d * 150.0 * min(high, 2.0), 0.0);
    return smoothstep(-wide, mix(0.26, 0.085 / sqrt(high), smoothstep(0.02, 0.28, h)) + wide, d) * 0.055;
  }
`;

// the walk along one ray
const WALK_GLSL = /* glsl */`
  varying vec2 vUv; layout(location = 1) out highp vec4 oInfo;
  ${AIR_GLSL} ${FIELD_GLSL}
  uniform highp sampler2D uDepth; uniform mat4 uRay; uniform vec2 uNearFar, uFull; uniform ivec2 uPick; uniform ivec3 uStep; uniform float uFrame, uFine; uniform vec4 uBolt;
  float lobe(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5); }
  // light that has gone through \`tau\` of cloud: once turned it comes out bright ahead and dim behind; light turned many times goes deeper and evens out
  float glow(float tau, vec3 lobes) { return exp(-tau) * lobes.x + 0.55 * exp(-tau * 0.36) * lobes.y + 0.18 * exp(-tau * 0.085) * lobes.z; }
  void main() {
    // this ray's own dot of the full picture
    vec2 dotAt = (floor(gl_FragCoord.xy) * float(uStep.z) + vec2(uPick) + 0.5), uv = dotAt / uFull;
    vec4 r4 = uRay * vec4(uv * 2.0 - 1.0, 1.0, 1.0); vec3 rd = normalize(r4.xyz / r4.w);
    vec4 f4 = uRay * vec4(0.0, 0.0, 1.0, 1.0); float straight = dot(rd, normalize(f4.xyz / f4.w));
    float z = texelFetch(uDepth, clamp(ivec2(uv * vec2(textureSize(uDepth, 0))), ivec2(0), textureSize(uDepth, 0) - 1), 0).r, ndc = z * 2.0 - 1.0;
    float solid = z >= 1.0 ? 1e5 : 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - ndc * (uNearFar.y - uNearFar.x)) / straight;
    // where the ray is between the foot of the mist and the highest top
    float ta = (215.0 - uEye.y) / rd.y, tb = (uSky.w - uEye.y) / rd.y, t0 = max(min(ta, tb), 0.0), t1 = min(max(ta, tb), min(solid, 52000.0));
    vec2 px = floor(gl_FragCoord.xy); float dice = fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))) + uFrame * 0.61803399) - 0.5;
    float sun = dot(rd, uSun); vec3 lobes = vec3(mix(lobe(sun, 0.78), lobe(sun, -0.22), 0.45), mix(lobe(sun, 0.42), lobe(sun, -0.12), 0.45), 1.0); lobes.x = min(lobes.x, 9.0);
    float T = 1.0, t = t0, near = -1.0, last = 0.0, tsum = 0.0; vec3 sumA = vec3(0.0), sumB = vec3(0.0); float wA = 0.0, wB = 0.0; bool rim = false; steep = abs(rd.y);
    // (each of the three places below that ask thick() is written once: Windows takes long to prepare a shader that repeats it)
    float d0 = 0.0, e0 = 0.0, h0 = 0.0, c0 = 0.0;
    if (t1 > t0) for (int i = 0; i < uStep.x; i++) {
      if (t >= t1 || T < 0.012) break;
      close = 1.0 - smoothstep(350.0, 1300.0, t); nearby = 1.0 - smoothstep(2500.0, 6500.0, t); blurFar = clamp((t - 7000.0) / 17000.0, 0.0, 1.0); wide = 0.0;
      vec3 p = uEye + rd * t; float small = (9.0 + t * 0.0075 + t * t * 4e-7) * uFine, fine = 1.0 - smoothstep(1800.0, 6000.0, t), x1, x2, x3, ds;
      float pace = max(t, 150.0) * (pow(t1 / max(t, 150.0), 1.0 / float(uStep.x - i)) - 1.0); // the step that would just reach the end with the steps that are left
      bool clear = d0 <= 0.0;
      if (clear) { // go as far as is surely clear, but never past the gap between the mist and the heaps
        float gap = p.y > 560.0 ? (rd.y < 0.0 ? (p.y - 555.0) / -rd.y : 1e6) : (rd.y > 0.0 ? (865.0 - p.y) / rd.y : 1e6);
        if (p.y > 560.0 && p.y < 865.0 && rd.y > 0.0) e0 = max(e0, (865.0 - p.y) / rd.y);
        ds = max(min(e0, gap + 2.0), max(small, pace * mix(0.5, 1.1, float(i) / float(uStep.x))) * (1.0 + dice * 0.7)); // (uneven, so what a step misses is a soft blur and not stripes)
      } else { ds = min(max(small, pace * 0.5) * (1.0 + 2.5 * (1.0 - T)), t1 - t); if (near < 0.0) near = t; }
      float d1, e1, h1, c1; p = uEye + rd * (t + ds); d1 = thick(p, fine, e1, h1, c1);
      if (clear) {
        t += ds; d0 = d1; e0 = e1; h0 = h1; c0 = c1;
        if (d0 > 0.0) { // just gone in: find the rim itself
          float a = t - ds, b = t; for (int k = 0; k < 6; k++) { float m = (a + b) * 0.5; if (thick(uEye + rd * m, fine, x1, x2, x3) > 0.0) { b = m; h0 = x2; c0 = x3; } else a = m; }
          t = b; d0 = 1e-5; rim = true;
        }
        continue;
      }
      d1 *= hollow(p);
      // how much this step takes away, and where in it the light is caught: at a rim the cloud thickens within some 45 m, further in it's even
      float ramp = rim ? min(ds, 45.0) : 0.0, dm = rim ? d1 : 0.5 * (d0 + d1), gone = dm * (ds - ramp * 0.5), keep = exp(-gone), want = -log(1.0 - (0.5 + dice * mix(0.6, 0.12, smoothstep(1500.0, 8000.0, t))) * (1.0 - keep));
      float s = dm < 1e-6 ? 0.5 * ds : (want < dm * ramp * 0.5 ? sqrt(2.0 * want * ramp / dm) : ramp * 0.5 + want / dm), k0 = clamp(s / ds, 0.0, 1.0), at = t + min(s, ds), h = mix(h0, h1, k0), core = mix(c0, c1, k0);
      t += ds; d0 = d1; e0 = e1; h0 = h1; c0 = c1; rim = false; if (gone < 1e-5) continue;
      // looking round from there: first at the place itself (is it down in a crease?), then towards the sun (how much cloud
      // lies between?), then twice towards the open sky (the hollows of the shaded side stay darker than what stands out)
      p = uEye + rd * at; vec3 sky = normalize(vec3(0.0, 0.9, 0.0) - rd * 0.6); float tau = 0.0, open = 0.0, s0 = 0.0, s1 = 14.0 + at * 0.004, far1 = 34.0 + at * 0.012, dent = 0.0; int looks = uStep.y; float grow = pow(30.0, 1.0 / float(looks - 1)); // (the looks reach equally far however many there are)
     
      for (int k = fine > 0.0 ? -1 : 0; k < looks + 2; k++) {
        vec3 q = p; float f1 = fine; close = 0.0;
        if (k < 0) { close = 1.0 - smoothstep(350.0, 1300.0, at); }
        else if (k < looks) { q += uSun * (s0 + s1) * 0.5; if (q.y > uSky.w) { k = looks - 1; continue; } wide = min((s1 - s0) * 0.0011, 0.22); if (k > 1) f1 = 0.0; }
        else { q += sky * far1 * (k == looks ? 1.0 : 3.5); wide = 0.05 + 0.13 * smoothstep(1000.0, 7000.0, at); f1 = 0.0; }
        float d = thick(q, f1, x1, x2, x3);
        if (k < 0) dent = crease * fine * mix(0.1, 1.0, smoothstep(0.02, 0.3, h)); else if (k < looks) { tau += d * (s1 - s0); s0 = s1; s1 *= grow; } else open += exp(-d * 34.0) * (k == looks ? 0.6 : 0.4);
      }
      core -= dent * 0.5; float deep = smoothstep(-0.32, 0.38, core), up = clamp(h, 0.0, 1.0);
      vec3 L = uSunCol * glow(tau, lobes) * mix(1.0, 1.0 - exp(-dm * 90.0), 0.3 - 0.3 * max(sun, 0.0)) * mix(0.34, 0.11, deep);
      L += mix(uAmbDn * 0.35 + uAir * 0.45, uAmbUp * 0.75 + uZenith * 0.45, up) * mix(0.82, mix(0.5, 0.18, up), deep) * (1.0 - 0.45 * exp(-tau * 0.4)) * (0.55 + 0.65 * open) * clamp(1.0 + dent * 1.4, 0.65, 1.2); // (lit sides keep the sun's colour, shaded ones the sky's)
      vec3 bolt = p - uBolt.xyz; L += vec3(0.62, 0.72, 1.0) * uBolt.w * exp(-dot(bolt, bolt) / 9e5);
      float w = T * (1.0 - keep), u = exp(-at / uAirDist);
      sumA += L * w; sumB += L * w * u; wA += w; wB += w * u; tsum += at * w; last = at; T *= keep;
    }
    if (T < 0.02) T = 0.0;
    vec4 c = vec4(0.0, 0.0, 0.0, 1.0); float mid = 60000.0;
    if (wA > 1e-4) {
      mid = tsum / wA; float edge = 1.0 - smoothstep(30000.0, 50000.0, mid);
      // the air in front: found at the near and the far end of what was seen, and read off in between
      float ua = exp(-near / uAirDist), ub = exp(-max(last, near + 50.0) / uAirDist); vec3 pa = uEye + rd * near, pb = uEye + rd * max(last, near + 50.0);
      vec3 a0 = withAir(vec3(0.0), pa), a1 = withAir(vec3(1.0), pa) - a0, b0 = withAir(vec3(0.0), pb), b1 = withAir(vec3(1.0), pb) - b0;
      vec3 g1 = (a1 - b1) / (ua - ub), f1 = b1 - g1 * ub, g0 = (a0 - b0) / (ua - ub), f0 = b0 - g0 * ub;
      c = vec4(max(sumA * f1 + sumB * g1 + wA * f0 + wB * g0, 0.0) * edge, mix(1.0, T, edge));
    }
    gl_FragColor = c; oInfo = vec4(mid, 1.0, solid, near < 0.0 ? 60000.0 : near);
  }
`;

// putting the picture together: this time's rays, and what was there before
const JOIN_GLSL = /* glsl */`
  varying vec2 vUv; layout(location = 1) out highp vec4 oInfo;
  uniform sampler2D uNew, uNewInfo, uOld, uOldInfo; uniform highp sampler2D uDepth; uniform mat4 uRay, uWas; uniform vec2 uNearFar, uDrift; uniform vec3 uEye; uniform ivec2 uPick; uniform float uKeep;
  float before(float dist, float near, float mid) { return smoothstep(near, max(mid * 1.15, near + 30.0), dist); }
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy), sz = textureSize(uNew, 0), ds = textureSize(uDepth, 0);
    vec4 r4 = uRay * vec4(vUv * 2.0 - 1.0, 1.0, 1.0), f4 = uRay * vec4(0.0, 0.0, 1.0, 1.0); vec3 rd = normalize(r4.xyz / r4.w);
    float z = texelFetch(uDepth, clamp(ivec2(vUv * vec2(ds)), ivec2(0), ds - 1), 0).r, ndc = z * 2.0 - 1.0;
    float solid = z >= 1.0 ? 1e5 : 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - ndc * (uNearFar.y - uNearFar.x)) / dot(rd, normalize(f4.xyz / f4.w));
    vec4 sum = vec4(0.0), info = vec4(0.0), m1 = vec4(0.0), m2 = vec4(0.0); float tot = 0.0, best = 0.0, n = 0.0;
    ivec2 mine = (at - uPick + 1) / 2;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      ivec2 q = clamp(mine + ivec2(x, y), ivec2(0), sz - 1); vec4 c = texelFetch(uNew, q, 0), i = texelFetch(uNewInfo, q, 0);
      vec2 off = vec2(q * 2 + uPick - at); float far = abs(log2(i.b / solid)), same = 1.0 / (1.0 + far * far * 60.0), w = exp(-dot(off, off) * 0.75) * same + 1e-6;
      if (i.b > solid * 1.1) { float v = before(solid, i.a, i.r); c = vec4(c.rgb * v, mix(1.0, c.a, v)); }
      sum += c * w; info += i * w; tot += w; best = max(best, w); float s = same + 0.01; m1 += c * s; m2 += c * c * s; n += s;
    }
    sum /= tot; info /= tot; m1 /= n; vec4 dev = sqrt(max(m2 / n - m1 * m1, 0.0));
    float count = 0.0; vec4 old = sum;
    vec3 w = uEye + rd * min(info.r, 60000.0); w.xz -= uDrift; vec4 p = uWas * vec4(w, 1.0); vec2 uv = p.xy / p.w * 0.5 + 0.5;
    if (uKeep > 0.0 && p.w > 0.0 && all(greaterThan(uv, vec2(0.0))) && all(lessThan(uv, vec2(1.0)))) {
      vec4 oi = texelFetch(uOldInfo, ivec2(uv * vec2(textureSize(uOldInfo, 0))), 0);
      if (abs(log2(oi.b / solid)) < 0.5 || min(oi.b, solid) > 30000.0) { old = textureLod(uOld, uv, 0.0); count = min(oi.g, uKeep); vec4 lo = m1 - dev * 1.5 - 0.004, hi = m1 + dev * 1.5 + 0.004; vec4 held = clamp(old, lo, hi); count *= 1.0 - 0.5 * min(1.0, abs(held.a - old.a) * 6.0); old = held; }
    }
    float k = min(best, 1.0); k = count < 0.5 ? 1.0 : k / (count + k);
    gl_FragColor = mix(old, sum, k); oInfo = vec4(info.r, min(count + max(best, 0.05), 64.0), solid, info.a);
  }
`;

// the shade on the land and sea: how much sun gets down to four heights, over a wide square round the camera
const SHADE_GLSL = /* glsl */`
  varying vec2 vUv; uniform vec4 uCloudBox; uniform vec3 uCloudSun; ${FIELD_GLSL}
  void main() {
    vec3 g = vec3((vUv - 0.5) / uCloudBox.z + uCloudBox.xy, 0.0).xzy, s = uCloudSun / uCloudSun.y; float e, h, core, tau = 0.0; vec4 o;
    for (int i = 0; i < 18; i++) { float y = 2250.0 - 78.0 * (float(i) + 0.5); tau += thick(g + s * y, 0.0, e, h, core) * 78.0; if (i == 6) o.a = tau; if (i == 13) o.b = tau; }
    o.g = tau; for (int i = 0; i < 4; i++) tau += thick(g + s * (430.0 - 60.0 * float(i)), 0.0, e, h, core) * 60.0; o.r = tau;
    gl_FragColor = mix(vec4(0.05), vec4(1.0), exp(-o * 0.4));
  }
`;

export function makeClouds(renderer) {
  const noise = makeNoise(renderer), weather = makeWeather(), ground = makeGround();
  const F = { uWeather: { value: weather.tex }, uGround: { value: ground.tex }, uShape: { value: noise.shape }, uDetail: { value: noise.detail }, uSky: { value: new THREE.Vector4() }, uWind: { value: new THREE.Vector2() }, uRise: num(0), uEye: v3(), uShip: v3(0, -1e5, 0), uHollow: num(60), uInside: num(0) };
  const V = { uRay: { value: new THREE.Matrix4() }, uPick: { value: new THREE.Vector2() }, uFull: { value: new THREE.Vector2(1, 1) } };
  const walk = quad(WALK_GLSL, { ...U, ...F, ...V, uStep: { value: new THREE.Vector3(80, 5, 2) }, uFrame: num(0), uFine: num(1), uBolt: { value: new THREE.Vector4() } });
  const join = quad(JOIN_GLSL, { ...U, ...V, uEye: F.uEye, uNew: { value: null }, uNewInfo: { value: null }, uOld: { value: null }, uOldInfo: { value: null }, uWas: { value: new THREE.Matrix4() }, uDrift: { value: new THREE.Vector2() }, uKeep: num(0) });
  const shade = quad(SHADE_GLSL, { ...F, uInside: num(0), uCloudBox: U.uCloudBox, uCloudSun: U.uCloudSun });
  const shadeRT = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  U.uCloudTex.value = one([0, 0, 0, 255]); U.uCloudDist.value = one([255, 255, 255, 255]); U.uCloudShadow.value = shadeRT.texture;

  const pair = (w, h) => new THREE.WebGLRenderTarget(w, h, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  let W = 2, H = 2, rays = null, whole = null, madeFor = '', flip = 0, frame = 0, shaded = -1e9, fresh = true;
  const was = new THREE.Matrix4(), view = new THREE.Matrix4(), wasEye = new THREE.Vector3(), wasSun = new THREE.Vector3(), wasWind = new THREE.Vector2(), wasQuat = new THREE.Quaternion(), wind = F.uWind.value, sky = F.uSky.value;
  // each quality: how big the finished picture of the clouds is (of the full one), how many steps, looks towards the sun, how fine
  const Q = { high: { size: 1, steps: 128, sun: 5, fine: 1 }, medium: { size: 0.67, steps: 80, sun: 4, fine: 1.35 }, low: { size: 0.5, steps: 60, sun: 3, fine: 1.8 } };
  const FILM = { size: 1, steps: 190, sun: 7, fine: 0.5 };
  const ROUND = [[0, 0, 0], [70, 0, 0], [-70, 0, 0], [0, 0, 70], [0, 0, -70], [0, 60, 0]];
  const PICKS = [[0, 0], [1, 1], [1, 0], [0, 1]];

  function setSky() {
    const c = U.uCloudiness.value, s = U.uStorm.value, t = U.uTime.value;
    sky.set(0.86 - c * 0.92, 0.72 - c * 0.24 - s * 0.05, 0.3 + 0.7 * s, 0); sky.w = BASE + (1300 + 4900 * sky.z) * 1.02;
    wind.set(t * 7, t * 3.2); F.uRise.value = t * 1.1;
    const S = U.uCloudSun.value.copy(U.uSun.value), flat = Math.hypot(S.x, S.z); if (S.y < SHADE_LOW) { const k = Math.sqrt(1 - SHADE_LOW * SHADE_LOW) / Math.max(flat, 1e-4); S.set(S.x * k, SHADE_LOW, S.z * k); }
  }
  // lightning inside the far storm clouds: a soft double flicker every few seconds, somewhere new each time
  const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  const bolt = { n: -1, x: 0, y: 0, z: 0, at: 0 };
  function setBolt() {
    const B = walk.material.uniforms.uBolt.value, t = U.uTime.value / 5.5, n = Math.floor(t), on = Math.max(0, U.uStorm.value - 0.4) / 0.6, flash = typeof U.uFlash.value === 'number' ? U.uFlash.value : 0;
    if (on + flash <= 0) { B.w = 0; return; }
    if (n !== bolt.n) { // a new place: the first of a few tries that is inside a cloud
      bolt.n = n; bolt.at = 0.6 + hash(n) * 3;
      for (let i = 0; i < 9; i++) { const a = hash(n + i * 0.37 + 0.1) * 6.283, r = 6500 + hash(n + i * 0.71 + 0.2) * 7500; bolt.x = F.uShip.value.x + Math.cos(a) * r; bolt.y = 1500 + hash(n + i * 0.13 + 0.3) * 900; bolt.z = F.uShip.value.z + Math.sin(a) * r; if (thickAt(bolt.x, bolt.y, bolt.z) > 0.5) break; }
    }
    const k = (t - n) * 5.5 - bolt.at, own = k > -0.3 && k < 1.2 ? Math.exp(-(((k - 0.12) / 0.07) ** 2)) + 0.7 * Math.exp(-(((k - 0.5) / 0.14) ** 2)) : 0;
    B.set(bolt.x, bolt.y, bolt.z, (own * on + flash) * 12);
  }

  let inside = 0; // how far into a cloud the ship is: the clear air round it opens up then
  function update(dt, camera, target) {
    setSky(); if (target) F.uShip.value.copy(target); setBolt();
    const p = F.uShip.value; let n = 0; for (const [x, y, z] of ROUND) n = Math.max(n, thickAt(p.x + x, p.y + y, p.z + z)); inside += (n - inside) * (dt ? 1 - Math.exp(-dt * 1.4) : 1);
  }
  function resize(w, h) { W = w; H = h; madeFor = ''; }
  function fit(q, film) {
    const w = Math.max(2, Math.round(W * q.size)), h = Math.max(2, Math.round(H * q.size)), key = `${w} ${h} ${film}`;
    if (key === madeFor) return; madeFor = key; fresh = true;
    rays?.dispose(); whole?.forEach((r) => r.dispose()); whole = null;
    rays = film ? pair(w, h) : pair(Math.ceil(w / 2), Math.ceil(h / 2)); if (!film) whole = [pair(w, h), pair(w, h)];
    V.uFull.value.set(w, h);
  }
  function drawShade() {
    const eye = F.uEye.value, S = U.uCloudSun.value, b = U.uCloudBox.value, step = SHADE_WIDE / 512 * 8;
    b.set(Math.round((eye.x - S.x / S.y * eye.y * 0.5) / step) * step, Math.round((eye.z - S.z / S.y * eye.y * 0.5) / step) * step, 1 / SHADE_WIDE, 1 - U.uCloudiness.value * 0.7);
    shade.draw(renderer, shadeRT); shaded = frame;
  }
  function render({ camera, depth, quality = 'high', sub = null }) {
    const film = !!sub, q = film ? FILM : Q[quality] ?? Q.high; fit(q, film);
    setSky(); F.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    const eye = F.uEye.value, ship = F.uShip.value; F.uHollow.value = THREE.MathUtils.clamp(eye.distanceTo(ship) * 0.4, 16, 40) + inside * 20; F.uInside.value = inside < 0.01 ? 0 : inside;
    if (eye.distanceTo(ship) > 900) { ship.copy(eye); F.uInside.value = thickAt(eye.x, eye.y, eye.z); } // the photo camera, far away: its own clear air
    // the ray through each dot, without the camera's place in it, so it stays exact
    view.copy(camera.matrixWorldInverse).setPosition(0, 0, 0); V.uRay.value.multiplyMatrices(camera.projectionMatrix, view).invert();
    if (film ? sub.i === 0 || fresh : frame - shaded >= 4 || fresh || wasSun.distanceToSquared(U.uSun.value) > 1e-5) drawShade();
    const w = walk.material.uniforms; w.uStep.value.set(q.steps, q.sun, film ? 1 : 2); w.uFine.value = q.fine; w.uDepth.value = depth;
    w.uFrame.value = film ? (U.uDice.value * 61) % 64 : (frame >> 2) % 64;
    const pick = PICKS[frame & 3]; V.uPick.value.set(film ? 0 : pick[0], film ? 0 : pick[1]);
    walk.draw(renderer, rays);
    let out = rays;
    if (!film) {
      const cut = fresh || eye.distanceTo(wasEye) > 260 || wasSun.distanceToSquared(U.uSun.value) > 0.01, still = eye.distanceToSquared(wasEye) < 1e-6 && wasQuat.angleTo(camera.quaternion) < 1e-5 && wind.distanceToSquared(wasWind) < 1e-9;
      const j = join.material.uniforms; [j.uNew.value, j.uNewInfo.value] = rays.textures; [j.uOld.value, j.uOldInfo.value] = whole[flip].textures; j.uDepth.value = depth;
      j.uWas.value.copy(was); j.uDrift.value.copy(wind).sub(wasWind); j.uKeep.value = cut ? 0 : still ? 40 : 7;
      flip = 1 - flip; join.draw(renderer, whole[flip]); out = whole[flip];
      j.uOld.value = j.uOldInfo.value = null;
    }
    was.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); wasEye.copy(eye); wasSun.copy(U.uSun.value); wasWind.copy(wind); wasQuat.copy(camera.quaternion);
    [U.uCloudTex.value, U.uCloudDist.value] = out.textures; frame++; fresh = false;
  }

  // ---------- the same clouds for the game's own sums: a little rounder, near enough to hide a raider in ----------
  const grab = (d, w, h, u, v, c, wrap) => { // one number out of a flat picture, between its dots
    const x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, m = (k, n) => (wrap ? ((k % n) + n) % n : Math.min(n - 1, Math.max(0, k)));
    const i0 = m(i, w), i1 = m(i + 1, w), j0 = m(j, h) * w, j1 = m(j + 1, h) * w; return (d[(j0 + i0) * 4 + c] * (1 - a) + d[(j0 + i1) * 4 + c] * a) * (1 - b) + (d[(j1 + i0) * 4 + c] * (1 - a) + d[(j1 + i1) * 4 + c] * a) * b;
  };
  const N = noise.n, S = noise.small, puffAt = (x, y, z, k) => { // the puffs, k: how much of each size
    x = x * N - 0.5; y = y * N - 0.5; z = z * N - 0.5; const i = Math.floor(x), j = Math.floor(y), l = Math.floor(z), a = x - i, b = y - j, c = z - l; let sum = 0;
    for (let q = 0; q < 8; q++) { const u = q & 1, v = (q >> 1) & 1, w = q >> 2, o = ((((l + w) & (N - 1)) * N + ((j + v) & (N - 1))) * N + ((i + u) & (N - 1))) * 4, g = (u ? a : 1 - a) * (v ? b : 1 - b) * (w ? c : 1 - c); sum += (S[o] * k[0] + S[o + 1] * k[1] + S[o + 2] * k[2] + S[o + 3] * k[3]) * g; }
    return sum / 255;
  };
  const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
  const SWELL = [1.5, 0.95, 0.52, 0.15], MIST = [1.6, 1.1, 0.8, 0.5], at = (u, v, c) => grab(weather.data, weather.n, weather.n, u, v, c, true);
  function thickAt(x, y, z) { // 0 .. 1
    if (y < 215 || y > sky.w) return 0;
    if (y < 560) {
      const u = (x - wind.x * 0.6) / WEATHER, v = (z - wind.y * 0.6) / WEATHER, g = grab(ground.data, ground.w, ground.h, x / GROUND.w + 0.5, z / GROUND.h + 0.5, 0, false), up = (y - 325 - 40 * (at(u, v, 2) - 0.5)) / 95;
      const q = (at(u, v, 2) - sky.y) * 3.2 + (g - 0.72) * 1.3 - up * up * 1.2; return q < -0.95 ? 0 : ease(-0.1, 1.9, q + (puffAt((x - wind.x * 0.8) * 0.6 / 2300, y * 1.9 / 2300, (z - wind.y * 0.8) / 2300, MIST) - 0.7 * 4)) * 0.155;
    }
    if (y < BASE) return 0;
    const u = (x - wind.x) / WEATHER, v = (z - wind.y) / WEATHER, g = at(u, v, 1), far = ease(6500, 14000, Math.hypot(x, z)) * sky.z, tall = mix(280, 1300, g) + far * mix(200, 4900, ease(0.38, 0.98, g));
    const h = (y - BASE) / tall, c0 = (at(u, v, 0) - sky.x) / (1 - sky.x) - h * h * 0.9, core = c0 - Math.max(-c0 - 0.1, 0) * 0.9, reach = (0.6 + 0.4 * Math.min(1, Math.max(0, h * 1.6))) * mix(1, 0.4, Math.min(1, Math.max(0, (tall - 1300) / 2600))) * mix(2.5, 1, ease(0.1, 0.5, g)); if (core + reach * 0.55 < 0) return 0;
    const d = Math.min(core + (puffAt((x - wind.x) / SHAPE, (y - F.uRise.value) / SHAPE, (z - wind.y) / SHAPE, SWELL) - PUFF * 3.12) * reach, (y - BASE - 24) / 170);
    return ease(0, mix(0.26, 0.085, ease(0.02, 0.28, h)), d);
  }
  const densityAt = (p) => thickAt(p.x, p.y, p.z);
  function shadowAt(p) {
    const s = U.uCloudSun.value; let tau = 0;
    for (let i = 0, d = 60, last = 0; i < 12; i++, last = d, d *= 1.42) { const m = (d + last) / 2, y = p.y + s.y * m; if (y > 2300) break; tau += thickAt(p.x + s.x * m, y, p.z + s.z * m) * 0.055 * (d - last); if (tau > 9) break; }
    return mix(0.05, 1, Math.exp(-tau * 0.4));
  }
  setSky();
  return { update, resize, render, shadowAt, densityAt };
}
