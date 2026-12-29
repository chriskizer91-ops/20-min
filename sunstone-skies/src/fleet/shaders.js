// shaders.js: how a ship is drawn. Two materials, both three.js's own lit material with our insides:
//   `ship`   everything solid: planks, brass, iron, rope, glass, crystals and crew, told apart by what each dot carries
//            (rig.js, materials.js) and dressed from the painted surfaces (paint.js)
//   `cloth`  sails and pennants: they fill, crease and flutter, and the sun shines through them
// What they show besides:
//   the working parts turn, slide and furl (RIG); sails torn by shot, with scorched edges; the hull charred, holed and
//   smouldering as its health falls; the gun strake in the Captain's plum (or a raider's black); crystals going dark one
//   by one; pulses of light in the conduits, as bright as the share of crystal power each system gets.
// The numbers they read live in one set of uniforms per ship, so each ship shows its own damage.
import * as THREE from 'three';
import { U as LOOK } from '../look/light.js';
import { CHANNELS } from './rig.js';

// a shadow picture of nothing, until the ship has one of her own (the shader always wants one there)
export const NO_SHADOW = new THREE.DepthTexture(1, 1); NO_SHADOW.compareFunction = THREE.LessEqualCompare; NO_SHADOW.needsUpdate = true;

export function shipUniforms() {
  return {
    uTime: { value: 0 },
    uRig: { value: Array.from({ length: CHANNELS }, () => new THREE.Vector3()) },
    uSailDmg: { value: 0 }, uHullDmg: { value: 0 }, uCrystal: { value: 1 },
    uPow: { value: new THREE.Vector3(1 / 3, 1 / 3, 1 / 3) },
    uStrake: { value: new THREE.Vector4(-0.9, -2.7, 1, 0) }, uStrake2: { value: new THREE.Vector4(0, 0, 0, 0) },
    uPaint: { value: new THREE.Color() }, uLampCol: { value: new THREE.Color() }, uGemCol: { value: new THREE.Color() }, uCrest: { value: new THREE.Color() },
    uCloth: { value: new THREE.Color(1, 1, 1) }, uDark: { value: 0 }, // the sailcloth's own colour, and 1 for a raider's black and crimson sails
    uWind: { value: new THREE.Vector4(0.7, 0.5, 0.5, 0) },            // how full the sails are, how hard they flutter, how fast the air goes by, and the lean of a turn
    uOwnShadow: { value: NO_SHADOW }, uOwnShadowM: { value: new THREE.Matrix4() }, uOwnShadowK: { value: 0 }, // her own shadow picture (shadow.js)
  };
}

const NOISE = /* glsl */`
  float fh3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float fvn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(fh3(i), fh3(i + vec3(1, 0, 0)), f.x), mix(fh3(i + vec3(0, 1, 0)), fh3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(fh3(i + vec3(0, 0, 1)), fh3(i + vec3(1, 0, 1)), f.x), mix(fh3(i + vec3(0, 1, 1)), fh3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  float ffbm(vec3 p) { return fvn(p) * 0.58 + fvn(p * 2.13 + 7.1) * 0.29 + fvn(p * 4.7 + 3.3) * 0.13; }`;

// ---------- where each dot goes ----------
const MOVE = /* glsl */`
  uniform float uTime; uniform vec4 uWind; uniform vec3 uRig[${CHANNELS}];
  attribute vec4 surf, extra;
  #ifdef RIG
    attribute float rig; attribute vec3 rigP, rigA, rigF;
    vec3 rigRot(vec3 v, vec3 a, float t) { float c = cos(t), s = sin(t); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
  #endif
  #ifdef CLOTH
    attribute vec4 sail; // how far it bellies (m), which panel, how far out from the root, and 0 a sail, 1 a furled roll, 2 a pennant
    attribute vec2 crest;
  #endif
  // p, n: a dot and which way it faces, as built; out come the same as the ship moves
  void moveShip(inout vec3 p, inout vec3 n) {
    float furl = 0.0;
    #ifdef RIG
      float k = floor(rig + 0.0005), w = 1.0 - (rig - k) / 0.999; vec3 rs = uRig[int(k)]; furl = rs.z;
    #endif
    #ifdef CLOTH
      if (sail.w > 1.5) { // a pennant: waves run out along it, faster and tighter the faster she flies
        float t = sail.z, f = 5.0 + uWind.z * 9.0, a = sail.x * (0.022 + 0.055 * t) * (1.25 - 0.45 * uWind.z), ph = t * 11.0 - uTime * f, p2 = t * 5.3 - uTime * f * 0.43;
        float env = smoothstep(0.0, 0.25, t); p.x += env * a * (sin(ph) + 0.9 * sin(p2 + 1.0)); p.y += env * a * 0.35 * sin(p2 * 1.3 + 2.0) - t * t * sail.x * (0.34 - 0.30 * uWind.z);
        float d = env * a * (cos(ph) * 11.0 + 0.9 * cos(p2 + 1.0) * 5.3) / sail.x; n = normalize(vec3(1.0, 0.12, d));
      } else if (sail.w < 0.5) { // a sail: full with speed, shivering at its edge, creased when slack
        float open = 1.0 - furl, lee = sail.z * sail.z * sail.z, s = uTime * (2.6 + uWind.y * 3.0), q = sail.y * 2.1 + position.y * 0.5;
        float breath = 0.05 * sin(uTime * 0.9 + position.z * 0.21) + 0.035 * sin(uTime * 2.1 + position.y * 0.6 + position.x * 0.3);
        float wave = sin(q * 1.7 - s * 1.9) * 0.6 + sin(q * 3.1 - s * 2.7 + 1.3) * 0.4, amp = lee * uWind.y * 0.10;
        p += normal * open * (sail.x * (uWind.x - 0.8 + breath) + amp * wave);
        float slope = amp * (cos(q * 1.7 - s * 1.9) * 1.02 + cos(q * 3.1 - s * 2.7 + 1.3) * 1.24) * open;
        vec3 side = normalize(vec3(0.0, 1.0, 0.0) - n * n.y); n = normalize(n - side * slope);
      }
    #endif
    if (surf.w > 7.5) { // the crew: shifting their weight, looking about; uv is (their own number, height above their feet)
      float t = uTime * (0.7 + fract(uv.x * 7.3) * 0.5) + uv.x * 40.0, h = uv.y; p.x += sin(t) * h * 0.022; p.z += sin(t * 0.63 + 1.0) * h * 0.03; p.y += sin(t * 1.7) * 0.008 * smoothstep(0.4, 0.8, h);
    }
    #ifdef RIG
      p += rigF * furl; p = rigP + rigRot(p - rigP, rigA, rs.x * w) + rigA * rs.y * w; n = rigRot(n, rigA, rs.x * w);
    #endif
  }
`;
const VERT_HEAD = /* glsl */`
  attribute vec4 tint;
  varying vec3 vRest, vEye, vTint; varying vec2 vUv2; varying vec4 vExtra, vOwn; flat varying vec4 vSurf; varying float vOne;
  uniform mat4 uOwnShadowM; uniform vec2 uRes;
  #ifdef CLOTH
    varying vec4 vSail; varying vec2 vCrest;
  #endif
  ${MOVE}
  vec3 shipP, shipN;
`;
const NORMAL_V = /* glsl */`
  shipP = position; shipN = normal; moveShip(shipP, shipN);
  vec3 objectNormal = shipN;
`;
const BEGIN_V = /* glsl */`
  vec3 transformed = shipP;
  vRest = position; vTint = tint.rgb; vOne = tint.a; vUv2 = uv; vSurf = surf; vExtra = extra;
  #ifdef CLOTH
    vSail = sail; vCrest = crest;
  #endif
  // from the dot to the eye, in the ship's own frame
  vec3 camO = (cameraPosition - modelMatrix[3].xyz) * mat3(modelMatrix); vEye = camO - transformed;
  // a rope or thin rail never gets thinner than about a dot of the picture, so it doesn't sparkle far away
  if ((surf.w > 1.5 && surf.w < 3.5) && extra.w > 0.0) { float r = extra.w * 0.1, want = 0.5 * 2.0 * length(vEye) / (projectionMatrix[1][1] * (uRes.y < 2.0 ? 900.0 : uRes.y)); transformed += shipN * clamp(want - r, 0.0, r * 2.2); }
  vOwn = uOwnShadowM * vec4(transformed + shipN * 0.05, 1.0);
`;
// cloth is thin and lit from both sides: step off it towards the light, whichever way it faces
const SHADOW_V = THREE.ShaderChunk.shadowmap_vertex.replace('vec4 shadowWorldPosition;', /* glsl */`vec4 shadowWorldPosition;
  #if defined(CLOTH) && defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  { vec3 l = -normalize(vec3(directionalShadowMatrix[0][0].z, directionalShadowMatrix[0][1].z, directionalShadowMatrix[0][2].z)); shadowWorldNormal = l * 4.0; vOwn = uOwnShadowM * vec4(transformed + l * mat3(modelMatrix) * 0.16, 1.0); }
  #endif`);

// ---------- what each dot looks like ----------
const FRAG_HEAD = /* glsl */`
  varying vec3 vRest, vEye, vTint; varying vec2 vUv2; varying vec4 vExtra, vOwn; flat varying vec4 vSurf; varying float vOne;
  uniform highp sampler2DArray uPaintA, uPaintB; uniform highp sampler2DShadow uOwnShadow; uniform float uOwnShadowK;
  uniform float uTime, uSailDmg, uHullDmg, uCrystal, uNight, uDark, uStorm; uniform vec3 uPow, uPaint, uLampCol, uGemCol, uCrest, uCloth, uAmbDn, uAmbUp; uniform vec4 uStrake, uStrake2, uWind;
  #ifdef CLOTH
    varying vec4 vSail; varying vec2 vCrest;
  #endif
  ${NOISE}
  float sRough = 0.7, sMetal = 0.0, sAo = 1.0, sSun = 1.0, sThin = 0.0; vec3 sGlow = vec3(0.0), sLit = vec3(0.0); vec2 sBump = vec2(0.0), sDux, sDuy; bool sFacet = false;
  float grow(float a, float b, float x) { return clamp((x - a) / (b - a), 0.0, 1.0); }
  float strakeAt(vec4 s, float y, float e) { return smoothstep(s.y - e, s.y + e, y) * (1.0 - smoothstep(s.x - e, s.x + e, y)) * s.z; }
  float ownShadow() {
    if (uOwnShadowK <= 0.0) return 1.0;
    vec3 p = vOwn.xyz; if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
    p.z -= 0.0012; vec2 t = vec2(0.9 / 1024.0);
    float s = textureLod(uOwnShadow, p, 0.0) * 2.0 + textureLod(uOwnShadow, vec3(p.xy + t * vec2(1.0, 0.4), p.z), 0.0) + textureLod(uOwnShadow, vec3(p.xy + t * vec2(-0.4, 1.0), p.z), 0.0) + textureLod(uOwnShadow, vec3(p.xy - t * vec2(1.0, 0.4), p.z), 0.0) + textureLod(uOwnShadow, vec3(p.xy + t * vec2(0.4, -1.0), p.z), 0.0);
    return mix(1.0, s / 6.0, uOwnShadowK);
  }
  // the light of a sunstone crystal: a deep amber body, broken by planes inside it, round a white-hot heart
  vec3 gemLight(vec3 n, float size, float up, float heat, float round_) {
    vec3 v = -normalize(vEye), r = refract(v, n, 0.62), p = vRest * (2.6 / size) + r * 1.3; float t = uTime * 0.35 + vOne * 20.0;
    vec3 a = abs(fract(vec3(dot(p, vec3(0.71, 0.32, 0.63)), dot(p, vec3(-0.55, 0.42, 0.72)), dot(p, vec3(0.15, -0.61, 0.78))) + vOne * 3.0) - 0.5) * 2.0;
    float shard = smoothstep(0.30, 0.33, a.x) * 0.42 + smoothstep(0.52, 0.545, a.y) * 0.33 + a.z * 0.25, vein = smoothstep(0.93, 1.0, max(a.x, a.y));
    float facet = 0.62 + 0.76 * fract(dot(n, vec3(3.1, 1.7, 4.3)) + vOne), breath = 0.92 + 0.08 * sin(uTime * 2.4 + vOne * 30.0);
    float heart = pow(round_, 5.0) * (1.0 - smoothstep(0.10, 0.80, up)) * smoothstep(-0.10, 0.16, up) * (0.45 + 0.75 * shard);
    vec3 deep = uGemCol * uGemCol * uGemCol, mid = uGemCol, hot = mix(uGemCol, vec3(1.0, 0.80, 0.50), 0.5);
    vec3 c = deep * 0.30 * facet + mid * (0.10 + 1.25 * shard * shard * facet) * mix(0.75, 1.15, round_) * mix(1.15, 0.65, up) + hot * (heart * 4.0 + vein * 0.55 * facet);
    float edge = pow(max(0.0, 1.0 - abs(dot(v, n))), 3.0); c += mid * edge * 0.45;
    return c * heat * breath * mix(1.0, 0.8, uNight);
  }
`;
const SURFACE_F = /* glsl */`
  vec3 dpx = dFdx(vRest), dpy = dFdy(vRest), flatN = normalize(cross(dpx, dpy) + vec3(1e-12)); if (dot(flatN, vEye) < 0.0) flatN = -flatN;
  float kind = floor(vSurf.w + 0.5), layer = floor(vSurf.x + 0.5); vec2 suv = vUv2; sDux = dFdx(vUv2); sDuy = dFdy(vUv2);
  sMetal = vSurf.y / 255.0; sRough = vSurf.z / 255.0; sAo = vExtra.x; float tag = vExtra.w, night = uNight;
  vec3 own = vTint * vTint; // the piece's own colour
  // grime: soft blotches everywhere, and long runs down the sides
  vec3 G = texture(uPaintA, vec3(vRest.z * 0.13, (vRest.y + vRest.x * 0.7) * 0.13, 8.0)).rgb; G *= G * 2.0;
  float run = texture(uPaintA, vec3((vRest.z + vRest.x * 0.3) * 0.055, vRest.y * 0.045 + 0.31, 8.0)).b; run *= run * 2.0;
  float fine = (abs(dpx.y) + abs(dpy.y)) * 0.7 + 0.006, strand = fwidth(vUv2.x) * 3.0;
  #ifdef CLOTH
  float wSail = fwidth(vSail.y) + 1e-4, wCrest = fwidth(length(vCrest)) + 0.01; vec2 fold = texture(uPaintB, vec3(vSail.y * 0.33, vSail.z * 0.42 + vOne, 8.0)).xy - 0.5;
  {
    // ---------- sailcloth ----------
    bool flag = vSail.w > 1.5;
    if (uSailDmg > 0.02 && !flag) { float n = ffbm(vRest * 0.6), t = 0.19 + uSailDmg * 0.40; if (n < t) discard; float c = 1.0 - smoothstep(t, t + 0.06, n); own = mix(own, vec3(0.012, 0.008, 0.006), c * 0.92); sGlow += vec3(1.0, 0.16, 0.02) * (1.0 - smoothstep(t, t + 0.012, n)) * smoothstep(0.35, 0.8, uSailDmg) * 1.6; }
    vec4 A = textureGrad(uPaintA, vec3(suv, layer), sDux, sDuy), B = textureGrad(uPaintB, vec3(suv, layer), sDux, sDuy); vec3 c = A.rgb * A.rgb * 2.0;
    sBump = (B.xy - 0.5) * 0.8; sRough = 0.9; sThin = 1.0 - B.a * 0.45;
    if (flag) { sThin = 0.8; diffuseColor.rgb = own * mix(vec3(1.0), c, 0.6); }
    else {
      // creases fanning out from the root between the battens, deeper when the sail is slack
      sBump += fold * vec2(1.0, 0.5) * mix(1.3, 0.45, uWind.x) * smoothstep(0.03, 0.2, vSail.z);
      float p = fract(vSail.y), edge = min(p, 1.0 - p), odd = mod(floor(vSail.y + 0.0001), 2.0), w = wSail;
      if (uDark > 0.5 && vSail.w < 0.5) { // a raider's: black cloth with crimson between
        float red = mix(odd, 0.0, smoothstep(0.85, 0.87, vSail.z)); c = mix(c, vec3(dot(c, vec3(0.33))), 0.4) * mix(1.0, 0.72 + 0.5 * G.y, 0.8); own = own * mix(vec3(0.045, 0.036, 0.038), vec3(0.46, 0.022, 0.017), red); sThin *= mix(0.35, 0.8, red);
      }
      float crestM = 0.0;
      if (abs(vCrest.x) < 1.2 && abs(vCrest.y) < 1.2) { // the crest: the Captain's star, or a raider's slashes
        float r = length(vCrest), a = atan(vCrest.x, vCrest.y), e = wCrest;
        if (uDark < 0.5) { // eight points, the four long ones over the four short, in a ring
          vec2 q = abs(vCrest), h = abs(vec2(vCrest.x + vCrest.y, vCrest.y - vCrest.x)) * 0.7071; float t4 = max(q.x, q.y), m4 = min(q.x, q.y), t8 = max(h.x, h.y), m8 = min(h.x, h.y);
          crestM = max(1.0 - smoothstep(-e, e, m4 - (0.86 - t4) * 0.24), 1.0 - smoothstep(-e, e, m8 - (0.58 - t8) * 0.34)); crestM *= smoothstep(0.17 - e, 0.17 + e, r) + 1.0 - smoothstep(0.10 - e, 0.10 + e, r);
          crestM = max(crestM, 1.0 - smoothstep(0.035, 0.035 + e, abs(r - 0.98))); }
        else { float s = 9.0; for (int i = 0; i < 3; i++) { float o = (float(i) - 1.0) * 0.46; vec2 q = vec2(vCrest.x + vCrest.y * 0.34 - o, vCrest.y); s = min(s, abs(q.x) - 0.10 * (1.0 - q.y * q.y * 1.15)); } crestM = 1.0 - smoothstep(-e, e, s); }
        crestM *= 0.90 - 0.35 * smoothstep(0.35, 0.75, G.y);
      }
      float mildew = smoothstep(0.80, 1.0, vSail.z) * 0.10 + (1.0 - smoothstep(0.0, 0.25, vSail.z)) * 0.16;
      own = mix(own * uCloth, uCrest, crestM); sThin *= 1.0 - crestM * 0.35;
      diffuseColor.rgb = own * mix(vec3(0.95), c, 0.75) * mix(1.0, 0.80 + 0.35 * G.x, 0.35) * (1.0 - mildew * (0.5 + G.y)) * (1.0 - 0.18 * (1.0 - smoothstep(0.0, 0.05 + w, edge)) * step(vSail.w, 0.5));
    }
    sLit = uLampCol * vExtra.y * vExtra.y * 4.0 * mix(0.25, 1.0, night) + uGemCol * vExtra.z * vExtra.z * 4.0 * mix(0.35, 1.0, night) * grow(0.0, 0.5, uCrystal);
  }
  #else
  if (kind == 2.0) { vec3 a = abs(flatN); // metal: laid on from whichever side it faces most
    if (a.x > a.y && a.x > a.z) { suv = vRest.zy; sDux = dpx.zy; sDuy = dpy.zy; } else if (a.y > a.z) { suv = vRest.xz; sDux = dpx.xz; sDuy = dpy.xz; } else { suv = vRest.xy; sDux = dpx.xy; sDuy = dpy.xy; }
    suv = suv * 0.9 + vOne * 5.0; sDux *= 0.9; sDuy *= 0.9; }
  vec4 A = textureGrad(uPaintA, vec3(suv, layer), sDux, sDuy), B = textureGrad(uPaintB, vec3(suv, layer), sDux, sDuy);
  vec3 tex = A.rgb * A.rgb * 2.0; sBump = (B.xy - 0.5) * 2.0;
  float dark = 0.0, flick = 0.93 + 0.05 * sin(uTime * 11.0 + vOne * 60.0) + 0.04 * sin(uTime * 6.3 + vOne * 90.0);
  if (kind == 7.0) { // ---------- a sunstone crystal ----------
    float dead = step(uCrystal, tag), size = max(vSurf.z / 50.0, 0.04); sFacet = true; sRough = 0.07; sMetal = 0.0; float heat = vSurf.y / 255.0;
    float round_ = abs(dot(normalize(vNormal), normalize(vViewPosition)));
    vec3 lit = gemLight(flatN, size, suv.y, heat, round_);
    diffuseColor.rgb = mix(uGemCol * uGemCol * 0.25, vec3(0.035, 0.028, 0.045), dead);
    sGlow = mix(lit, vec3(0.30, 0.13, 0.55) * pow(0.5 + 0.5 * sin(uTime * 9.0 + vRest.y * 6.0 + tag * 40.0), 12.0) * 0.5, dead); sAo = mix(1.0, sAo, 0.5);
  } else if (kind == 5.0) { // ---------- the conduits ----------
    float share = tag < 0.17 ? uPow.x : tag < 0.5 ? uPow.y : uPow.z, pulse = pow(0.5 + 0.5 * sin(vUv2.x * 6.2831 - uTime * (1.5 + share * 9.0)), 5.0);
    float f = abs(dot(normalize(vNormal), normalize(vViewPosition))), swirl = 0.55 + 0.9 * smoothstep(0.3, 0.7, G.y) * (0.5 + 0.5 * sin(vUv2.x * 40.0 + vUv2.y * 12.6 - uTime * 3.0));
    diffuseColor.rgb = uGemCol * 0.03; sRough = 0.10; sBump = vec2(0.0); sGlow = uGemCol * (0.12 + 0.88 * f * f * f) * swirl * (0.14 + share * 1.9) * (0.16 + pulse * 2.0) * smoothstep(0.0, 0.25, uCrystal) * mix(0.8, 0.65, night) + vec3(1.0, 0.7, 0.4) * pow(pulse, 4.0) * f * f * share * 1.6 * step(0.02, uCrystal);
  } else if (kind == 4.0) { // ---------- lantern glass ----------
    diffuseColor.rgb = uLampCol * 0.10; sRough = 0.12; sBump *= 0.3; float f = abs(dot(normalize(vNormal), normalize(vViewPosition)));
    sGlow = mix(uLampCol, vec3(1.0, 0.72, 0.42), 0.25 * f * (1.0 - uDark)) * (0.35 + 0.65 * f * f) * flick * mix(0.95 + 0.6 * uStorm, 5.5, night);
  } else if (kind == 6.0) { // ---------- windows, hatches, furnace doors ----------
    diffuseColor.rgb = tex * (0.8 + 0.4 * G.x); sRough = B.b; sMetal = (1.0 - smoothstep(0.52, 0.70, B.b)) * smoothstep(0.20, 0.30, B.b); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.55, 0.42), sMetal);
    float glass = 1.0 - smoothstep(0.20, 0.30, B.b); diffuseColor.rgb *= 1.0 - 0.8 * max(glass, B.a);
    { float room = 0.45 + 0.9 * fract(sin(dot(floor(vRest * vec3(0.8, 0.5, 0.8)), vec3(12.9, 78.2, 37.7))) * 43758.5); sGlow = uLampCol * B.a * flick * room * mix(0.42 + 0.4 * uStorm, 2.0, night); } sBump *= 0.9;
  } else {
    diffuseColor.rgb = own * tex; float cavity = A.a;
    if (kind == 1.0) { // ---------- the hull's planks (or plates) ----------
      float deep = tag, y = vRest.y; sRough = mix(sRough, B.b, 0.7);
      float lum = dot(tex, vec3(0.3, 0.59, 0.11));
      float s = max(strakeAt(uStrake, y, fine), strakeAt(uStrake2, y, fine)), worn = layer == 4.0 ? smoothstep(0.55, 0.9, B.a * 0.75 + G.z * 0.35) * 0.8 : smoothstep(0.74, 0.96, B.a * 0.50 + G.y * 0.70 + run * 0.12) * 0.75;
      vec3 paint_ = uPaint * (0.45 + 0.62 * lum) * (0.82 + 0.4 * G.x); diffuseColor.rgb = mix(diffuseColor.rgb, mix(paint_, own * tex * 1.2, worn * 0.85), s); sRough = mix(sRough, mix(0.42 + 0.2 * G.y, 0.7, worn), s); sMetal *= 1.0 - s * 0.8;
      if (layer == 4.0) { float rust = smoothstep(0.42, 0.85, B.a * 0.7 + run * 0.35 + (0.5 - cavity) * 0.4); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105, 0.040, 0.018) * (0.5 + tex), rust * 0.6 * (1.0 - s * 0.5)); sMetal *= 1.0 - rust; sRough = mix(sRough, 0.85, rust); }
      // long runs of wet under the deck's edge and the ports, green damp and dark below
      float wet = smoothstep(0.52, 0.95, run + G.x * 0.25) * (1.0 - smoothstep(0.0, 0.75, deep) * 0.45); diffuseColor.rgb *= 1.0 - wet * 0.55; sRough = mix(sRough, 0.36, wet * 0.45);
      float low = smoothstep(0.25, 0.85, deep + (G.y - 0.5) * 0.35); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.50, 0.56, 0.48) + vec3(0.004, 0.006, 0.003), low * 0.8);
      float salt = smoothstep(0.72, 1.0, G.z * 0.5 + G.y * 0.6) * (1.0 - s); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.4))) + vec3(0.03, 0.028, 0.025), salt * 0.35);
    } else if (kind == 2.0) { // ---------- metal: polish where hands and weather reach it, patina and rust where they don't ----------
      float hid = clamp((1.0 - sAo) * 0.9 + (0.55 - cavity) * 0.5, 0.0, 1.0); float age = layer == 7.0 ? B.a * 0.85 : smoothstep(0.50, 1.10, B.a * 0.62 + hid * 0.85 + (G.y - 0.5) * 0.35 + (run - 0.5) * 0.2);
      bool iron = own.r < own.b * 1.3; vec3 old = iron ? vec3(0.115, 0.042, 0.017) * (0.6 + G.y) : mix(vec3(0.045, 0.032, 0.018), vec3(0.042, 0.085, 0.066), smoothstep(0.55, 0.85, G.x) * 0.8);
      sRough = clamp(sRough + (B.b - 0.42) * 0.6 + age * 0.35, 0.16, 0.95); diffuseColor.rgb = mix(diffuseColor.rgb, old * (0.7 + 0.6 * tex.r), age * (iron ? 0.75 : 0.82)); sMetal *= 1.0 - age * 0.85; if (layer != 7.0) sBump *= 0.45;
    } else if (kind == 3.0) { // ---------- rope ----------
      sRough = 0.92; sBump *= (1.0 - smoothstep(0.02, 0.25, strand)); sAo = 0.85;
    } else if (kind == 8.0) { // ---------- the crew ----------
      sRough = 0.85; sBump *= 0.3; diffuseColor.rgb = own * (0.85 + 0.3 * tex);
    } else { // ---------- decks, spars, boxes ----------
      sRough = mix(sRough, B.b, 0.65); float foot = smoothstep(0.35, 0.9, G.x) * step(0.5, flatN.y); diffuseColor.rgb *= mix(1.0, 0.74, foot * 0.6) * mix(1.0, 0.72 + 0.4 * G.y, 0.7);
      float wet = smoothstep(0.62, 0.95, G.y) * 0.5; sRough = mix(sRough, 0.4, wet * 0.5);
    }
    diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.1, 0.9, sAo)); // dirt gathers where nothing reaches
    sSun = mix(0.72, 1.0, smoothstep(0.12, 0.45, cavity));
    // charred by shot, then holed, with embers round the holes
    if (uHullDmg > 0.02 && kind < 2.0 && kind != 3.0) { float n = ffbm(vRest * 0.7 + 2.0), t = 0.19 + uHullDmg * 0.40, c = 1.0 - smoothstep(t - 0.05, t + 0.03, n), hole = 1.0 - smoothstep(t - 0.13, t - 0.1, n);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.010, 0.008, 0.007) * (0.6 + tex), c * 0.93); diffuseColor.rgb *= 1.0 - hole * 0.95; sMetal *= 1.0 - c; sRough = mix(sRough, 0.95, c); sSun *= 1.0 - hole * 0.9;
      float ember = smoothstep(t - 0.12, t - 0.1, n) * (1.0 - smoothstep(t - 0.095, t - 0.07, n)); sGlow += vec3(1.0, 0.17, 0.02) * ember * smoothstep(0.35, 0.8, uHullDmg) * (0.6 + 0.4 * sin(uTime * 7.0 + vRest.z * 3.0)) * (0.4 + tex.r) * 5.0; }
  }
  // her own lamps and crystals on her decks and masts
  sLit = uLampCol * vExtra.y * vExtra.y * 4.0 * flick * mix(0.22, 1.0, night) + uGemCol * vExtra.z * vExtra.z * 4.0 * mix(0.35, 1.0, night) * grow(0.0, 0.5, uCrystal);
  #endif
`;
const NORMAL_F = /* glsl */`
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  if (sFacet) { normal = normalize(cross(q0, q1) + vec3(1e-12)); if (dot(normal, vViewPosition) < 0.0) normal = -normal; }
  else { // lean the surface by the picture's slope
    vec3 a1 = cross(q1, normal), a0 = cross(normal, q0), T = a1 * sDux.x + a0 * sDuy.x, Bt = a1 * sDux.y + a0 * sDuy.y;
    float det = max(dot(T, T), dot(Bt, Bt)), sc = det == 0.0 ? 0.0 : inversesqrt(det); vec2 b = sBump * 1.0; normal = normalize(T * (b.x * sc) + Bt * (b.y * sc) + normal);
  }
`;
// the sun on it, through her own shadow; through a sail, the light goes on out of the other side
const LIGHT_F = /* glsl */`
  float sShade = 1.0;
  void RE_Direct_Ship(const in IncidentLight l, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 cn, const in PhysicalMaterial m, inout ReflectedLight o) {
    IncidentLight q = l; q.color *= sShade; RE_Direct_Physical(q, p, n, v, cn, m, o);
    #ifdef CLOTH
      float back = clamp(-dot(n, l.direction) * 0.85 + 0.15, 0.0, 1.0), ahead = pow(clamp(dot(-v, l.direction), 0.0, 1.0), 4.0); vec3 tone = m.diffuseColor / max(max(m.diffuseColor.r, m.diffuseColor.g), max(m.diffuseColor.b, 0.05));
      o.directDiffuse += q.color * back * sThin * m.diffuseColor * mix(vec3(1.0), tone * vec3(1.0, 0.76, 0.46), 0.95) * (0.36 + 0.95 * ahead);
    #endif
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Ship
`;
const AMBIENT_F = /* glsl */`
  vec3 iblIrradiance = vec3(0.0);
  { vec3 wn = inverseTransformDirection(geometryNormal, viewMatrix);
    irradiance *= 2.2 * sAo;
    #ifdef CLOTH
      irradiance = irradiance * 0.65 + (hemisphereLights[0].skyColor + hemisphereLights[0].groundColor) * 0.28; // the sky's light comes through it as well
    #endif
    irradiance += sLit * 3.1416;
    vec3 rv = reflect(-geometryViewDir, geometryNormal), wr = inverseTransformDirection(normalize(mix(rv, geometryNormal, material.roughness * material.roughness)), viewMatrix);
    // the land and cloud below are darker than the sky the reflections were made of
    vec3 below = uAmbDn * 1.15; float up = smoothstep(-0.30 - material.roughness * 0.3, 0.22, wr.y);
    #ifdef USE_ENVMAP
      radiance += mix(below, getIBLRadiance(geometryViewDir, geometryNormal, material.roughness), up);
    #else
      radiance += mix(below, uAmbUp, up);
    #endif
    radiance = radiance * mix(1.0, 0.75, material.metalness) + sLit * 0.55; }
`;
const AO_F = /* glsl */`
  reflectedLight.indirectSpecular *= computeSpecularOcclusion(saturate(dot(geometryNormal, geometryViewDir)), sAo * mix(0.7, 1.0, sSun), material.roughness);
`;

const pick = ({ uNight, uStorm, uAmbDn, uAmbUp, uRes }) => ({ uNight, uStorm, uAmbDn, uAmbUp, uRes });
// Dress a MeshStandardMaterial. u: the ship's uniforms; paint: { A, B }; defines: CLOTH, RIG
export function patch(mat, u, paint, defines) {
  mat.defines = { ...(mat.defines ?? {}), ...Object.fromEntries(defines.map((k) => [k, ''])) };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, pick(LOOK), u, { uPaintA: { value: paint.A }, uPaintB: { value: paint.B } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <beginnormal_vertex>', NORMAL_V).replace('#include <begin_vertex>', BEGIN_V).replace('#include <shadowmap_vertex>', SHADOW_V);
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FRAG_HEAD}\n${LIGHT_F}`)
      .replace('#include <color_fragment>', SURFACE_F).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = sRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', NORMAL_F).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = sGlow; sShade = sSun * ownShadow() * mix(0.6, 1.0, sAo);')
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('vec3 iblIrradiance = vec3( 0.0 );', '')).replace('#include <lights_fragment_maps>', AMBIENT_F).replace('#include <aomap_fragment>', AO_F);
  };
  mat.customProgramCacheKey = () => 'ship:' + defines.join(',');
  return mat;
}

// How far each dot is, for shadows: the moving parts' shadows move with them, and light falls through torn sails
export function depthFor(u, defines, own = false) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }); d.colorWrite = !own;
  d.defines = Object.fromEntries(defines.map((k) => [k, '']));
  d.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying float vSort;\n${MOVE}`)
      .replace('#include <begin_vertex>', `vec3 transformed = position, shipN = normal; moveShip(transformed, shipN); vRest = position; vSort = 0.0;
        #ifdef CLOTH
          vSort = sail.w;
        #endif`);
    if (defines.includes('CLOTH')) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; varying float vSort; uniform float uSailDmg;\n${NOISE}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uSailDmg > 0.02 && vSort < 1.5 && ffbm(vRest * 0.6) < 0.19 + uSailDmg * 0.40) discard;');
  };
  d.customProgramCacheKey = () => 'ship-depth:' + defines.join(',') + own;
  return d;
}
