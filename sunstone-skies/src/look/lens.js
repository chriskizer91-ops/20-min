// lens.js: from light to a picture. Its ideas are Salt Pan's (Hollow-Creek-, salt-pan/build/s2_3_lens.py):
//   - bright light rolls off towards its own colour, and only the very brightest goes pale in the middle
//   - the glow round bright things is light taken from somewhere: the picture gives what the glow gets
//   - uShade colours whatever isn't bright, so a sunset's browns turn plum
//   - a curve like film's, a little light let into the darks, softer corners, fine grain
// What happens to a picture, in this order:
//   glow      small copies of the picture, each half the last, laid back over each other
//   shafts    the sun's (or moon's) light streaming past sails, peaks and clouds
//   the eye   slowly opens in the dark and closes in the light, within narrow limits; goes by the game's clock
//   develop   all of that together, and from light to colours
//   finish    smooth edges, a little sharpening, grain; also grows a picture drawn small to the screen's size
// render(tex, target, { camera, depth, sub }): camera and depth are for the shafts, the flare and the motion blur.
import * as THREE from 'three';
import { U } from './light.js';
import { quad, sheet } from './quad.js';

const num = (value) => ({ value }), COPIES = 7;
const LUM = 'float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }\n';
// (one broken number would be carried over the whole picture by the glow)
const SOUND = 'vec3 sound(vec3 c) { return any(isnan(c)) || any(isinf(c)) ? vec3(0.0) : max(c, 0.0); }\n';

// half the size. FIRST: a single dazzling dot counts for less than a patch that's bright all over, or it would flicker
const DOWN = (first) => `varying vec2 vUv; uniform sampler2D uSrc; uniform vec2 uPx; ${LUM} ${SOUND}
  vec3 at(float x, float y) { return ${first ? 'min(sound(textureLod(uSrc, vUv + vec2(x, y) * uPx, 0.0).rgb), vec3(60.0))' : 'textureLod(uSrc, vUv + vec2(x, y) * uPx, 0.0).rgb'}; }
  void main() {
    vec3 a = at(-2.0, 2.0), b = at(0.0, 2.0), c = at(2.0, 2.0), d = at(-2.0, 0.0), e = at(0.0, 0.0), f = at(2.0, 0.0), g = at(-2.0, -2.0), h = at(0.0, -2.0), i = at(2.0, -2.0);
    vec3 j = at(-1.0, 1.0), k = at(1.0, 1.0), l = at(-1.0, -1.0), m = at(1.0, -1.0);
    vec3 q0 = (j + k + l + m) * 0.25, q1 = (a + b + d + e) * 0.25, q2 = (b + c + e + f) * 0.25, q3 = (d + e + g + h) * 0.25, q4 = (e + f + h + i) * 0.25;
    ${first ? `float w0 = 0.5 / (1.0 + lum(q0)), w1 = 0.125 / (1.0 + lum(q1)), w2 = 0.125 / (1.0 + lum(q2)), w3 = 0.125 / (1.0 + lum(q3)), w4 = 0.125 / (1.0 + lum(q4));
    gl_FragColor = vec4((q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.0);`
    : 'gl_FragColor = vec4(q0 * 0.5 + (q1 + q2 + q3 + q4) * 0.125, 1.0);'} }`;
// a small copy softly grown and laid over the next bigger one
const UP = `varying vec2 vUv; uniform sampler2D uSmall, uBig; uniform vec2 uPx; uniform float uMore;
  vec3 at(float x, float y) { return textureLod(uSmall, vUv + vec2(x, y) * uPx, 0.0).rgb; }
  void main() { vec3 s = at(0.0, 0.0) * 4.0 + (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0 + at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
    gl_FragColor = vec4(mix(textureLod(uBig, vUv, 0.0).rgb, s / 16.0, uMore), 1.0); }`;
// where the sun's light comes through: open sky, less where a cloud is before it, brightest round the sun
const MASK = `varying vec2 vUv; uniform highp sampler2D uDepth; uniform sampler2D uCloudTex; uniform vec2 uSunAt, uPx; uniform float uWide;
  float open(vec2 uv) { return step(0.9999999, textureLod(uDepth, uv, 0.0).r) * textureLod(uCloudTex, uv, 0.0).a; }
  void main() { vec2 q = (vUv - uSunAt) * vec2(uWide, 1.0); float r = dot(q, q);
    float o = (open(vUv + uPx * vec2(-1.0, -1.0)) + open(vUv + uPx * vec2(1.0, -1.0)) + open(vUv + uPx * vec2(-1.0, 1.0)) + open(vUv + uPx)) * 0.25;
    vec2 e = smoothstep(vec2(0.0), vec2(0.04), vUv) * smoothstep(vec2(0.0), vec2(0.04), 1.0 - vUv);
    gl_FragColor = vec4(o * (0.75 * exp(-r * 30.0) + 0.25 * exp(-r * 5.0)) * e.x * e.y, o, 0.0, 1.0); }`;
// smeared away from the sun: twice, eight steps each, so sixty-four in all
const STREAK = `varying vec2 vUv; uniform sampler2D uSrc; uniform vec2 uSunAt; uniform float uStep;
  void main() { vec2 d = (uSunAt - vUv) * uStep; vec2 s = vec2(0.0); float w = 1.0, sum = 0.0;
    for (int i = 0; i < 8; i++) { s += textureLod(uSrc, vUv + d * float(i), 0.0).rg * w; sum += w; w *= 0.93; }
    gl_FragColor = vec4(s / sum, 0.0, 1.0); }`;
// the eye: how bright the picture is on the whole (the middle counts more, the dazzling less), against how bright this
// time of day usually is. uKeep: how much of what it was a moment ago stays
const EYE = `varying vec2 vUv; uniform sampler2D uSrc, uWas; uniform float uKeep; uniform vec3 uHorizon, uZenith, uAmbUp, uSunCol; ${LUM}
  void main() { float usual = 0.20 * lum(uHorizon) + 0.08 * lum(uZenith) + 0.12 * lum(uAmbUp) + 0.030 * lum(uSunCol), s = 0.0, n = 0.0;
    for (int j = 0; j < 8; j++) for (int i = 0; i < 12; i++) { vec2 q = (vec2(float(i), float(j)) + 0.5) / vec2(12.0, 8.0), c = q - vec2(0.5, 0.45);
      float w = exp(-dot(c, c) * 4.0), l = lum(textureLod(uSrc, q, 0.0).rgb); s += log2(clamp(l, usual * 0.06, usual * 5.0)) * w; n += w; }
    float to = clamp(-(s / n - log2(usual)) * 0.34, -0.42, 0.36);
    gl_FragColor = vec4(mix(to, textureLod(uWas, vec2(0.5), 0.0).r, uKeep), to, 0.0, 1.0); }`;

const LOOKING = `uniform sampler2D uEye; uniform float uExposure, uEyeFix, uEyeOn, uLight; float exposure() { return uExposure * uLight * exp2(uEyeOn > 0.5 ? textureLod(uEye, vec2(0.5), 0.0).r : uEyeFix); }\n`;
const DEVELOP_V = `varying vec2 vUv; varying float vSun, vEx; uniform sampler2D uMask; uniform vec2 uSunAt; uniform float uFlare, uWide; ${LOOKING}
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); vEx = exposure();
    // how much of the sun is unhidden: a few looks round its middle
    vSun = 0.0; if (uFlare > 0.0) { for (int i = 0; i < 12; i++) { float a = float(i) * 2.399963, r = 0.0022 * sqrt(float(i) + 0.5); vSun += textureLod(uMask, uSunAt + vec2(cos(a) / uWide, sin(a)) * r * 1.6, 0.0).g; } vSun *= uFlare / 12.0; } }`;
const DEVELOP = `varying vec2 vUv; varying float vSun, vEx; uniform sampler2D uSrc, uGlowTex, uNearGlow, uWideGlow, uShafts; uniform vec2 uSunAt, uPx;
  uniform vec3 uShade, uSunCol, uGlow, uHorizon; uniform float uContrast, uSat, uShaftK, uFlare, uWide, uGlowK, uSoft, uNight; ${LUM} ${SOUND}
  vec3 aces(vec3 x) { x *= 0.6; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
  // bright light rolls off towards its own colour, not towards white; only the very brightest goes pale in the middle
  vec3 roll(vec3 c) { vec3 a = aces(c); float m = max(max(c.r, c.g), c.b); if (m < 1e-5) return a;
    vec3 h = c / m; float t = aces(vec3(m)).g, pale = smoothstep(0.3, 4.6, log2(max(m, 1e-3))) * 0.84;
    vec3 k = mix(h, vec3(1.0), pale * pale); k = pow(k, vec3(mix(1.0, 0.80, smoothstep(0.2, 2.5, m)))); return mix(a, k * t, 0.85 * smoothstep(0.12, 0.9, m)); }
  vec3 src(vec2 uv) { return sound(textureLod(uSrc, uv, 0.0).rgb); }
  float disc(vec2 p, vec2 at, float r, float soft) { return smoothstep(r, r * (1.0 - soft), length(p - at)); }
  void main() {
    vec2 q = (vUv - 0.5) * vec2(uWide, 1.0); float far = dot(q, q);
    // towards the corners the colours come apart a hair and the picture goes softer, as in a real lens
    vec2 off = q * far * uSoft / vec2(uWide, 1.0); vec3 c = src(vUv);
    if (far > 0.18) { vec2 s = vec2(-off.y * uWide, off.x / uWide) * 0.8; vec3 o = (c * 2.0 + src(vUv + s) + src(vUv - s)) * 0.25; o.r = (o.r + src(vUv + off).r) * 0.5; o.b = (o.b + src(vUv - off).b) * 0.5; c = mix(c, o, smoothstep(0.18, 0.6, far)); }
    // the glow, taken from the picture; and the faint red ring film has round what dazzles
    c = mix(c, textureLod(uGlowTex, vUv, 0.0).rgb, uGlowK) + textureLod(uWideGlow, vUv, 0.0).rgb * 0.012;
    vec3 hb = textureLod(uNearGlow, vUv, 0.0).rgb; float hl = max(max(hb.r, hb.g), hb.b); c += vec3(1.0, 0.30, 0.10) * hb * 0.045 * smoothstep(1.6, 9.0, hl * vEx);
    // the sun's light streaming past things
    vec3 warm = mix(uGlow, uSunCol, 0.35);
    if (uShaftK > 0.0) { float s = textureLod(uShafts, vUv, 0.0).r; c += warm * s * uShaftK; }
    // the flare: a thin line across, a soft ring, a few pale spots on the far side of the middle
    if (vSun > 0.001) { vec2 p = q, s = (uSunAt - 0.5) * vec2(uWide, 1.0), d = p - s; float r = length(d); vec3 f = vec3(0.0);
      f += warm * vec3(0.75, 0.9, 1.25) * (0.050 * exp(-abs(d.y) * 260.0) * exp(-abs(d.x) * 2.6) + 0.020 * exp(-abs(d.y) * 60.0) * exp(-abs(d.x) * 3.6));
      f += warm * vec3(1.0, 0.62, 0.40) * 0.016 * exp(-pow((r - 0.23) * 26.0, 2.0));
      f += warm * (vec3(0.30, 0.75, 0.55) * 0.011 * disc(p, -s * 0.38, 0.035, 0.35) + vec3(0.95, 0.50, 0.25) * 0.008 * disc(p, -s * 0.74, 0.085, 0.25) + vec3(0.45, 0.50, 1.0) * 0.008 * disc(p, -s * 1.22, 0.055, 0.5) + vec3(1.0, 0.8, 0.5) * 0.02 * disc(p, s * 0.42, 0.012, 0.6));
      c += f * vSun * (1.0 - 0.55 * uNight); }
    c *= vEx;
    // a little light is let into the darks
    float yl = max(lum(c), 1e-5); if (yl < 0.18) c *= min(pow(0.18 / yl, 0.06), 1.8);
    c *= mix(1.0, 1.0 / pow(1.0 + 0.9 * far, 2.0), 0.30);
    c = roll(c);
    // whatever isn't bright leans towards the look's own shade
    float ys = lum(c); c = mix(c * uShade / lum(uShade), c, smoothstep(0.05, 0.62, ys));
    // by moonlight the eye sees little colour in the dark, and that little is blue; lamps and crystals keep theirs
    if (uNight > 0.0) { float w = max(c.r - c.b, 0.0) / max(max(c.r, c.g), 1e-4); c = mix(c, ys * vec3(0.62, 0.98, 1.70), uNight * 0.55 * (1.0 - smoothstep(0.03, 0.30, ys)) * (1.0 - smoothstep(0.35, 0.8, w))); }
    c = max(mix(vec3(lum(c)), c, uSat), 0.0);
    c += 0.10 * mix(vec3(0.0085, 0.0080, 0.0100), uHorizon * 0.03, 0.5) * exp(-c * 26.0);
    // film bends where a straight line would cut the dark to black
    { c = clamp(c, 0.0, 1.0); float y = max(lum(c), 1e-5), x = pow(y, 0.4545), g = 1.0 + (uContrast - 1.0) * 1.25 + 0.13, n = x < 0.45 ? 0.45 * pow(x / 0.45, g) : 1.0 - 0.55 * pow((1.0 - x) / 0.55, g); c = min(c * pow(n / x, 2.2), vec3(1.0)); }
    c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    gl_FragColor = vec4(c, dot(c, vec3(0.299, 0.587, 0.114))); }`;

// smooth edges along what's left of the stairs (after Timothy Lottes's FXAA), then a little sharpening where there
// were none; grain and dither at the screen's own dots
const FINISH = `varying vec2 vUv; uniform sampler2D uSrc; uniform vec2 uPx; uniform float uSmooth, uSharp, uGrain, uTurn;
  vec4 at(vec2 uv) { return textureLod(uSrc, uv, 0.0); }
  float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main() {
    vec4 m4 = at(vUv), n4 = at(vUv + vec2(0.0, uPx.y)), s4 = at(vUv - vec2(0.0, uPx.y)), e4 = at(vUv + vec2(uPx.x, 0.0)), w4 = at(vUv - vec2(uPx.x, 0.0));
    float m = m4.a, n = n4.a, s = s4.a, e = e4.a, w = w4.a, hi = max(m, max(max(n, s), max(e, w))), lo = min(m, min(min(n, s), min(e, w))), range = hi - lo;
    vec3 c = m4.rgb; float edge = 0.0;
    if (uSmooth > 0.0 && range > max(0.035, hi * 0.11)) {
      float nw = at(vUv + vec2(-uPx.x, uPx.y)).a, ne = at(vUv + uPx).a, sw = at(vUv - uPx).a, se = at(vUv + vec2(uPx.x, -uPx.y)).a;
      float h = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * m) + abs(ne + se - 2.0 * e), v = abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * m) + abs(sw + se - 2.0 * s);
      bool flat_ = h >= v; float a = flat_ ? s : w, b = flat_ ? n : e, ga = abs(a - m), gb = abs(b - m), stepL = flat_ ? uPx.y : uPx.x; float side = gb >= ga ? b : a, g = max(ga, gb) * 0.25; if (gb < ga) stepL = -stepL;
      vec2 mid = vUv + (flat_ ? vec2(0.0, stepL * 0.5) : vec2(stepL * 0.5, 0.0)), along = flat_ ? vec2(uPx.x, 0.0) : vec2(0.0, uPx.y); float avg = (m + side) * 0.5;
      vec2 p0 = mid - along, p1 = mid + along; float d0 = at(p0).a - avg, d1 = at(p1).a - avg; bool f0 = abs(d0) >= g, f1 = abs(d1) >= g; float len = 1.0;
      for (int i = 0; i < 9; i++) { if (f0 && f1) break; len = i < 3 ? 1.0 : i < 6 ? 2.0 : 4.0;
        if (!f0) { p0 -= along * len; d0 = at(p0).a - avg; f0 = abs(d0) >= g; } if (!f1) { p1 += along * len; d1 = at(p1).a - avg; f1 = abs(d1) >= g; } }
      float l0 = flat_ ? vUv.x - p0.x : vUv.y - p0.y, l1 = flat_ ? p1.x - vUv.x : p1.y - vUv.y; bool near0 = l0 < l1; float dn = near0 ? d0 : d1;
      float shift = ((dn < 0.0) != (m - avg < 0.0)) ? 0.5 - min(l0, l1) / (l0 + l1) : 0.0;
      // a single dot that stands out (a rope thinner than a dot) is only eased a little, or the rigging would be gone
      float sub = clamp(abs((2.0 * (n + s + e + w) + nw + ne + sw + se) / 12.0 - m) / range, 0.0, 1.0); sub = smoothstep(0.0, 1.0, sub); shift = max(shift, sub * sub * 0.30);
      c = at(vUv + (flat_ ? vec2(0.0, shift * stepL) : vec2(shift * stepL, 0.0))).rgb; edge = clamp(shift * 3.0, 0.0, 1.0);
    }
    if (uSharp > 0.0) { vec3 lo3 = min(m4.rgb, min(min(n4.rgb, s4.rgb), min(e4.rgb, w4.rgb))), hi3 = max(m4.rgb, max(max(n4.rgb, s4.rgb), max(e4.rgb, w4.rgb)));
      vec3 d = 4.0 * m4.rgb - n4.rgb - s4.rgb - e4.rgb - w4.rgb; c = clamp(c + d * uSharp * (1.0 - edge), min(lo3, c), max(hi3, c)); }
    float y = dot(c, vec3(0.25, 0.65, 0.10)); vec2 gp = gl_FragCoord.xy + uTurn * vec2(17.0, 31.0);
    float gr = h12(gp) + h12(gp + 131.7) - 1.0; c += gr * uGrain * (0.35 + 2.3 * y * (1.0 - y));
    vec3 di = vec3(h12(gp + 11.3), h12(gp + 27.7), h12(gp + 43.1)) + vec3(h12(gp + 61.9), h12(gp + 79.3), h12(gp + 97.7)) - 1.0;
    gl_FragColor = vec4(c + di / 255.0, 1.0); }`;
// a hint of motion blur, for what's far only: along the way each place went since the last picture, by the camera's own
// turning and flying. The ship you fly and whatever is near stay sharp
const SMEAR = `varying vec2 vUv; uniform sampler2D uSrc; uniform highp sampler2D uDepth; uniform mat4 uInvViewProj, uWas; uniform vec2 uNearFar; uniform float uFrom, uOpen;
  float dist(vec2 uv) { float d = textureLod(uDepth, uv, 0.0).r; return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - (d * 2.0 - 1.0) * (uNearFar.y - uNearFar.x)); }
  void main() { vec3 c = textureLod(uSrc, vUv, 0.0).rgb; float z = dist(vUv), k = smoothstep(uFrom, uFrom * 1.8, z);
    if (k > 0.0) { vec4 p = uInvViewProj * vec4(vec3(vUv, min(textureLod(uDepth, vUv, 0.0).r, 0.999999)) * 2.0 - 1.0, 1.0); p = uWas * vec4(p.xyz / p.w, 1.0); vec2 v = vUv - (p.xy / p.w * 0.5 + 0.5); float l = length(v);
      v *= uOpen * k * (l > 0.03 ? 0.03 / l : 1.0); vec4 s = vec4(c, 1.0);
      for (int i = 0; i < 6; i++) { vec2 q = vUv + v * ((float(i) + 0.5) / 6.0 - 0.5); float w = smoothstep(uFrom, uFrom * 1.3, dist(q)); s += vec4(textureLod(uSrc, q, 0.0).rgb, 1.0) * w; } c = s.rgb / s.a; }
    gl_FragColor = vec4(c, 1.0); }`;

export function makeLens(renderer) {
  const px = () => ({ value: new THREE.Vector2() }), uSunAt = px(), uWide = num(1), uEye = num(null), uEyeFix = num(0), uEyeOn = num(1), uLight = num(1);
  const first = quad(DOWN(true), { uSrc: num(null), uPx: px() }), down = quad(DOWN(false), { uSrc: num(null), uPx: px() });
  const up = quad(UP, { uSmall: num(null), uBig: num(null), uPx: px(), uMore: num(0.6) });
  const mask = quad(MASK, { uDepth: num(null), uCloudTex: U.uCloudTex ?? num(null), uSunAt, uPx: px(), uWide }), streak = quad(STREAK, { uSrc: num(null), uSunAt, uStep: num(0) });
  const eye = quad(EYE, { ...U, uSrc: num(null), uWas: num(null), uKeep: num(0) });
  const develop = quad(DEVELOP, { ...U, uSrc: num(null), uGlowTex: num(null), uNearGlow: num(null), uWideGlow: num(null), uShafts: num(null), uMask: num(null), uEye, uEyeFix, uEyeOn, uLight,
    uSunAt, uWide, uPx: px(), uShaftK: num(0), uFlare: num(0), uGlowK: num(0.1), uSoft: num(0.0014) }, { vertexShader: DEVELOP_V });
  const finish = quad(FINISH, { uSrc: num(null), uPx: px(), uSmooth: num(1), uSharp: num(0.16), uGrain: num(0.016), uTurn: num(0) });
  const smear = quad(SMEAR, { uSrc: num(null), uDepth: num(null), uInvViewProj: U.uInvViewProj, uWas: { value: new THREE.Matrix4() }, uNearFar: U.uNearFar, uFrom: num(200), uOpen: num(0.4) });

  let W = 0, H = 0, T = null, seen = null, blur = null, whenWas = null;
  // the eye is two sheets of one dot: what it is now and what it was
  let eyes = [sheet(1, 1, { sharp: true }), sheet(1, 1, { sharp: true })];
  const dir = new THREE.Vector3(), four = new THREE.Vector4(), size = new THREE.Vector2(), was = new THREE.Matrix4(), dot = new Uint16Array(4);
  let fresh = true;

  const api = {
    // What can be set. light: brighter or darker by hand. eye: null for the eye that opens and closes by itself, or how far
    // it's open (a film's own curve; 0 is the look as it is). quick: the eye doesn't wait (the photo camera, where the
    // clock stands still). glow, flare, shafts, grain: 1 is as it's meant. smear: a hint of motion blur, 0 is off;
    // smearFrom: metres; plain: nothing but the brightness and colour (for the speed test)
    light: 1, eye: null, quick: false, glow: 1, flare: 1, shafts: 1, grain: 1, sharpen: 1, smear: 0, smearFrom: 300, plain: false,
    resize(w, h) {
      if (w === W && h === H) return;
      W = w; H = h; for (const t of T ? [...T.down, ...T.up, T.mask, T.ray, T.ray2, T.toned] : []) t.dispose(); blur?.dispose(); blur = null;
      const at = (i) => [Math.max(2, W >> i), Math.max(2, H >> i)];
      T = { down: [], up: [], mask: sheet(...at(2)), ray: sheet(...at(2)), ray2: sheet(...at(2)), toned: sheet(W, H) };
      for (let i = 1; i <= COPIES; i++) { T.down.push(sheet(...at(i))); if (i < COPIES) T.up.push(sheet(...at(i))); }
    },
    // forget what the eye saw (a cut to another place)
    cut() { fresh = true; },
    // how far the eye would open for the last picture, in stops (reads it back: slow, for the film tool)
    wants() { renderer.readRenderTargetPixels(eyes[0], 0, 0, 1, 1, dot); return THREE.DataUtils.fromHalfFloat(dot[1]); },
    render(tex, target = null, { camera = null, depth = null, sub = null } = {}) {
      if (!T) { renderer.getDrawingBufferSize(size); api.resize(size.x, size.y); }
      const film = !!sub && sub.n >= 4;
      uWide.value = W / H; uLight.value = api.light;
      // a hint of motion blur
      if (api.smear > 0 && camera && depth && !sub) {
        was.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        if (seen) { blur ??= sheet(W, H); const u = smear.u; u.uSrc.value = tex; u.uDepth.value = depth; u.uWas.value.copy(seen); u.uFrom.value = api.smearFrom; u.uOpen.value = api.smear; smear.draw(renderer, blur); tex = blur.texture; }
        (seen ??= new THREE.Matrix4()).copy(was);
      } else seen = null;
      // the glow
      const D = T.down, B = T.up, d = develop.u;
      first.u.uSrc.value = tex; first.u.uPx.value.set(1 / W, 1 / H); first.draw(renderer, D[0]);
      for (let i = 1; i < COPIES; i++) { down.u.uSrc.value = D[i - 1].texture; down.u.uPx.value.set(1 / D[i - 1].width, 1 / D[i - 1].height); down.draw(renderer, D[i]); }
      if (!api.plain) for (let i = COPIES - 2; i >= 0; i--) {
        const small = i === COPIES - 2 ? D[COPIES - 1] : B[i + 1];
        up.u.uSmall.value = small.texture; up.u.uBig.value = D[i].texture; up.u.uPx.value.set(1 / small.width, 1 / small.height); up.u.uMore.value = i < 2 ? 0.72 : 0.62; up.draw(renderer, B[i]);
      }
      // the eye
      const t = U.uTime.value, dt = whenWas === null ? 0 : t - whenWas; if (!sub) whenWas = t;
      const jump = fresh || api.quick || sub || dt < 0 || dt > 1; if (!sub) fresh = false;
      eye.u.uSrc.value = D[4].texture; eye.u.uWas.value = eyes[0].texture; eye.u.uKeep.value = jump ? 0 : Math.exp(-dt * 0.8);
      eye.draw(renderer, eyes[1]); eyes = [eyes[1], eyes[0]];
      uEye.value = eyes[0].texture; uEyeOn.value = api.eye === null ? 1 : 0; uEyeFix.value = api.eye ?? 0;
      // where the sun is in the picture, and how strongly it shines into the lens
      let shine = 0;
      if (camera && depth && !api.plain) {
        dir.copy(U.uSun.value).transformDirection(camera.matrixWorldInverse);
        if (dir.z < -0.08) {
          four.set(dir.x, dir.y, dir.z, 0).applyMatrix4(camera.projectionMatrix); uSunAt.value.set(four.x / four.w * 0.5 + 0.5, four.y / four.w * 0.5 + 0.5);
          const s = uSunAt.value, out = Math.max(0, -s.x, s.x - 1, -s.y, s.y - 1); shine = Math.max(0, 1 - out * 2.2) ** 2;
        }
      }
      if (shine > 0.002) {
        mask.u.uDepth.value = depth; mask.u.uCloudTex.value = U.uCloudTex?.value ?? null; mask.u.uPx.value.set(1 / W, 1 / H); mask.draw(renderer, T.mask);
        streak.u.uSrc.value = T.mask.texture; streak.u.uStep.value = 0.85 / 64; streak.draw(renderer, T.ray2);
        streak.u.uSrc.value = T.ray2.texture; streak.u.uStep.value = 0.85 / 8; streak.draw(renderer, T.ray);
      }
      d.uShaftK.value = shine * 0.17 * api.shafts; d.uFlare.value = shine > 0.002 ? shine * api.flare : 0; d.uMask.value = T.mask.texture; d.uShafts.value = T.ray.texture;
      // all of it together
      d.uSrc.value = sub?.picture ?? tex; d.uGlowTex.value = B[0].texture; d.uNearGlow.value = D[2].texture; d.uWideGlow.value = B[4].texture;
      d.uGlowK.value = api.plain ? 0 : 0.10 * api.glow; d.uPx.value.set(1 / W, 1 / H); develop.draw(renderer, T.toned);
      if (target) size.set(target.width, target.height); else renderer.getDrawingBufferSize(size);
      const grown = size.y / H, f = finish.u;
      f.uSrc.value = T.toned.texture; f.uPx.value.set(1 / W, 1 / H); f.uSmooth.value = film || api.plain ? 0 : 1;
      f.uSharp.value = api.plain ? 0 : (film ? 0.03 : 0.10 + 0.12 * Math.min(1, Math.max(0, grown - 1) * 2)) * api.sharpen;
      f.uGrain.value = 0.014 * api.grain; f.uTurn.value = Math.floor(t * 24) % 97; finish.draw(renderer, target);
    },
  };
  return api;
}
