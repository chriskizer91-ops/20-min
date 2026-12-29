// paint.js: what the ships are made of, painted by the graphics card when the game opens: planks, deck boards, grain,
// metal, iron plates, rope, sailcloth, the carved band, grime, and the windows, hatches and furnace doors. Every one is a
// layer of two pictures (texture arrays), so a whole ship is drawn with one material:
//   A  colour (its square root, halved: 0.5 is "as the piece's own colour") and, in alpha, how high the surface is
//   B  the slope of the surface (red, green), how rough it is (blue), and a mask (alpha): worn, patina, rust, or lamplight
import * as THREE from 'three';
import { quad } from '../look/quad.js';

const LAYERS = ['planks', 'deck', 'grain', 'metal', 'plates', 'rope', 'canvas', 'band', 'grime', 'parts'];
export const LAYER = Object.fromEntries(LAYERS.map((n, i) => [n, i]));
// how many metres one tile covers (along, across), and how deep its relief is in metres
export const TILE = { planks: [4.8, 1.92], deck: [3.2, 1.92], grain: [2.4, 1.2], metal: [1, 1], plates: [3.2, 1.6], rope: [0.36, 1], canvas: [2.8, 2.8], band: [1.5, 0.45], grime: [8, 8], parts: [2, 2] };
const DEEP = { planks: 0.02, deck: 0.011, grain: 0.008, metal: 0.007, plates: 0.02, rope: 0.05, canvas: 0.012, band: 0.03, grime: 0.9, parts: 0.05 };
// where each picture sits in the `parts` layer (v down from the top, as ship/kit.js toRect wants it); w, h: its shape
export const RECTS = {
  windows3: { u0: 0, u1: 1, v0: 0, v1: 0.48, w: 156, h: 76 },
  windows2: { u0: 0, u1: 0.5, v0: 0.5, v1: 0.74, w: 342, h: 164 },
  furnace: { u0: 0.52, u1: 1, v0: 0.5, v1: 0.98, w: 163, h: 157 },
  hatch: { u0: 0, u1: 0.5, v0: 0.76, v1: 0.99, w: 146, h: 110 },
};

const HEAD = /* glsl */`
  varying vec2 vUv; uniform int uLayer;
  float h1(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
  float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  // noise that repeats every \`per\` cells, so the tiles join up
  float n(vec2 p, vec2 per) { vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f); vec2 a = mod(i, per), b = mod(i + 1.0, per);
    return mix(mix(h2(a), h2(vec2(b.x, a.y)), f.x), mix(h2(vec2(a.x, b.y)), h2(b), f.x), f.y); }
  float fbm(vec2 p, vec2 per) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p * per + float(i) * 7.0, per); per *= 2.0; a *= 0.5; } return s / 0.97; }
  float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
  float up(float d, float w) { return 1.0 - smoothstep(0.0, w, d); } // 1 inside a shape, falling to 0 over w outside it
`;
const PAINT = /* glsl */`
  // boards: rows of them across, each cut in two along its length, with grain, nails and dark seams
  void boards(vec2 p, float rows, vec2 size, float seam, float seed, out vec3 c, out float h, out float r, out float m) {
    float row = floor(p.y * rows), y = fract(p.y * rows), x = fract(p.x + h1(row + seed)), cut = 0.42 + 0.2 * h1(row + seed + 9.0);
    float id = row * 2.0 + step(cut, x) + seed, t = h1(id), wide = size.y / rows;
    float dy = min(y, 1.0 - y) * wide, dx = min(min(x, 1.0 - x), abs(x - cut)) * size.x, d = min(dx * 0.9, dy);
    vec2 s = vec2(floor(h1(id + 1.0) * 60.0), floor(h1(id + 2.0) * 60.0));
    float warp = n(p * vec2(5.0, rows * 2.0) + s, vec2(5.0, rows * 2.0)), slow = n(p * vec2(11.0, rows * 3.0) + s, vec2(11.0, rows * 3.0));
    float rings = 0.5 + 0.5 * sin((y * (3.0 + 5.0 * t) + warp * 3.6 + slow * 1.4) * 6.2832);
    float fibre = n(p * vec2(22.0, rows * 40.0) + s, vec2(22.0, rows * 40.0)) * 0.6 + n(p * vec2(48.0, rows * 21.0) + s, vec2(48.0, rows * 21.0)) * 0.4;
    float split = smoothstep(0.80, 0.93, n(p * vec2(9.0, rows * 12.0) + s, vec2(9.0, rows * 12.0))) * step(0.35, t);
    float joint = smoothstep(seam * 0.35, seam, d), round_ = smoothstep(0.0, wide * 0.22, dy);
    // nails: two to a board at every frame, and either side of a cut
    vec2 q = vec2((fract(p.x * 6.0) - 0.5) * size.x / 6.0, (abs(y - 0.5) - 0.26) * wide); float nail = up(length(q) - 0.008, 0.005), ring = up(abs(length(q) - 0.013), 0.005);
    float big = fbm(p, vec2(3.0, 3.0));
    c = vec3(0.62 + 0.62 * t) * mix(vec3(1.08, 0.97, 0.86), vec3(0.93, 1.0, 1.06), h1(id + 5.0));
    c *= 0.72 + 0.34 * rings + 0.30 * (fibre - 0.5); c *= 1.0 - split * 0.55; c *= mix(0.72, 1.12, big);
    c *= mix(0.10, 1.0, joint) * mix(0.8, 1.0, round_); c = mix(c, vec3(0.16, 0.13, 0.12), nail * 0.85); c *= 1.0 - ring * 0.35;
    h = joint * 0.62 + round_ * 0.2 + rings * 0.05 + fibre * 0.09 - split * 0.22 - nail * 0.18;
    r = 0.60 + 0.22 * fibre + 0.1 * (1.0 - rings) + (1.0 - joint) * 0.2;
    m = clamp((1.0 - round_) * 0.55 + fibre * 0.35 + big * 0.35 - 0.1, 0.0, 1.0);
  }
  // one arched window in its frame; q: metres-ish from its middle, w, h: half its width and height
  void window(vec2 q, float w, float h_, float seed, inout vec3 c, inout float h, inout float r, inout float m) {
    float arch = h_ - w; vec2 a = vec2(q.x, max(q.y - arch, 0.0)); float d = max(length(a) - w, -q.y - h_); // a round top, a flat foot
    if (d < 0.034) { float k = smoothstep(0.034, 0.026, d); c = mix(c, vec3(0.85, 0.56, 0.24), k); h = mix(h, 0.85 - 0.25 * smoothstep(0.004, 0.0, abs(d - 0.017)), k); r = mix(r, 0.34, k); m = mix(m, 0.0, k); }
    if (d < 0.0) {
      // panes between thin leads
      vec2 g = vec2(q.x / w * 1.5 + 1.5, (q.y + h_) / (2.0 * h_) * 5.0), i = floor(g), f = fract(g) - 0.5; float lead = min((0.5 - abs(f.x)) * w * 0.66, (0.5 - abs(f.y)) * h_ * 0.4);
      float pane = smoothstep(0.004, 0.010, lead) * smoothstep(0.0, -0.012, d), t = h2(i + seed * 7.0);
      float inside = exp(-dot(q + vec2(0.0, h_ * 0.35), q + vec2(0.0, h_ * 0.35)) / (h_ * h_) * 1.7), curtain = smoothstep(0.55, 0.95, abs(q.x) / w) * smoothstep(-h_, h_, q.y);
      c = mix(vec3(0.10, 0.065, 0.04), vec3(0.07, 0.05, 0.035) * (0.5 + t), pane); h = mix(0.55, 0.32 + 0.1 * (1.0 - dot(f, f) * 2.0) + t * 0.05, pane); r = mix(0.5, 0.12 + 0.12 * t, pane);
      m = pane * (0.25 + 0.75 * inside) * (0.62 + 0.38 * t) * (1.0 - curtain * 0.75); }
  }
  // a brass border round a panel: d is how far inside its edge
  void frame_(float d, float w, vec2 along, inout vec3 c, inout float h, inout float r, inout float m) {
    float k = 1.0 - smoothstep(w * 0.88, w, d); vec2 q = vec2(fract(along.x / 0.17) - 0.5, 0.0) * 0.17; q.y = along.y;
    float rivet = up(length(q) - 0.014, 0.006);
    c = mix(c, vec3(0.62, 0.40, 0.17), k); h = mix(h, 0.75 + rivet * 0.25 - 0.15 * smoothstep(0.012, 0.0, abs(d - w * 0.5) - 0.0), k); r = mix(r, 0.34, k); m = mix(m, 0.0, k);
  }
  void paint(vec2 p, out vec3 c, out float h, out float r, out float m) {
    c = vec3(1.0); h = 0.5; r = 0.6; m = 0.0;
    if (uLayer == 0) boards(p, 8.0, vec2(4.8, 1.92), 0.011, 0.0, c, h, r, m);
    else if (uLayer == 1) { boards(p, 12.0, vec2(3.2, 1.92), 0.009, 40.0, c, h, r, m); c = mix(vec3(dot(c, vec3(0.333))), c, 0.85); }
    else if (uLayer == 2) {
      float warp = n(p * vec2(3.0, 5.0), vec2(3.0, 5.0)), slow = n(p * vec2(7.0, 12.0), vec2(7.0, 12.0));
      float rings = 0.5 + 0.5 * sin((p.y * 11.0 + warp * 3.2 + slow * 1.3) * 6.2832), fibre = n(p * vec2(14.0, 260.0), vec2(14.0, 260.0)) * 0.6 + n(p * vec2(34.0, 130.0), vec2(34.0, 130.0)) * 0.4;
      float split = smoothstep(0.86, 0.95, n(p * vec2(5.0, 60.0), vec2(5.0, 60.0))), big = fbm(p, vec2(4.0, 4.0));
      c = vec3(0.70 + 0.30 * rings + 0.36 * (fibre - 0.5)) * mix(vec3(1.06, 0.97, 0.88), vec3(0.96, 1.0, 1.02), big) * mix(0.75, 1.2, big) * (1.0 - split * 0.6);
      h = 0.6 + rings * 0.12 + fibre * 0.16 - split * 0.4; r = 0.52 + 0.22 * fibre + 0.12 * big; m = clamp(big * 0.7 + fibre * 0.3, 0.0, 1.0);
    } else if (uLayer == 3) {
      float a = fbm(p, vec2(4.0, 4.0)), b = fbm(p + 0.31, vec2(9.0, 9.0)), f = n(p * vec2(190.0, 24.0), vec2(190.0, 24.0)), g = n(p * vec2(20.0, 170.0), vec2(20.0, 170.0));
      // hammered: the nearest of a scatter of shallow dents
      vec2 q = p * 14.0, i = floor(q); float d = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), w = mod(i + o, 14.0); d = min(d, length(i + o + vec2(h2(w), h2(w + 31.0)) - q)); }
      float pit = smoothstep(0.66, 0.86, n(p * 60.0, vec2(60.0)));
      c = vec3(0.82 + 0.36 * b) * (1.0 - pit * 0.12) * (0.93 + 0.14 * f * g); h = 0.5 + d * 0.32 - pit * 0.08 + (a - 0.5) * 0.3; r = clamp(0.35 + 0.42 * (a - 0.35) + 0.12 * f + pit * 0.2, 0.0, 1.0); m = clamp(a * 0.75 + b * 0.5 - 0.12 + pit * 0.2, 0.0, 1.0);
    } else if (uLayer == 4) {
      float row = floor(p.y * 2.0), y = fract(p.y * 2.0), x = fract(p.x * 2.0 + row * 0.5), col = floor(p.x * 2.0 + row * 0.5), t = h2(vec2(mod(col, 2.0), row) + 3.0);
      vec2 e = vec2(min(x, 1.0 - x) * 1.6, min(y, 1.0 - y) * 0.8); float d = min(e.x, e.y), gap = smoothstep(0.006, 0.026, d);
      // rivets round each plate, two rows deep at the ends
      vec2 a = vec2((fract(x * 14.0) - 0.5) * 1.6 / 14.0, e.y - 0.05), b = vec2(e.x - 0.05, (fract(y * 7.0) - 0.5) * 0.8 / 7.0); float rv = min(length(a) + step(e.x, 0.02), length(b)), rivet = sqrt(max(0.0, 1.0 - rv * rv / 0.00062));
      float big = fbm(p, vec2(5.0, 5.0)), f = n(p * vec2(120.0, 60.0), vec2(120.0, 60.0)), run = n(p * vec2(70.0, 3.0), vec2(70.0, 3.0));
      c = vec3(0.50 + 0.80 * t) * (0.65 + 0.7 * big) * mix(0.15, 1.0, gap) * (0.9 + 0.2 * f) * (1.0 + rivet * 0.6); h = gap * (0.5 + t * 0.12) + rivet * 0.5 + big * 0.12 + f * 0.03;
      r = 0.42 + 0.35 * big + 0.1 * f; m = clamp(big * 0.8 + run * 0.45 - 0.25 + (1.0 - smoothstep(0.0, 0.05, d)) * 0.3, 0.0, 1.0);
    } else if (uLayer == 5) {
      float s = fract(p.x * 3.0 + p.y * 2.0), k = sin(s * 3.1416), f = n(vec2(p.x * 24.0 - p.y * 12.0, p.y * 40.0 + p.x * 8.0) , vec2(24.0, 40.0));
      c = vec3(0.45 + 0.75 * k) * (0.8 + 0.4 * f); h = k; r = 0.9; m = f;
    } else if (uLayer == 6) {
      // sailcloth: four strips to a tile with doubled seams, a weave, old stains, soft creases
      float s = p.x * 4.0, t = h1(floor(s) + 2.0), e = min(fract(s), 1.0 - fract(s)) * 0.7, seam = up(e - 0.016, 0.004), stitch = up(abs(e - 0.020), 0.003) * step(0.45, fract(p.y * 90.0));
      float weave = (sin(p.x * 6.2832 * 170.0) * sin(p.y * 6.2832 * 170.0)) * 0.5 + 0.5, slub = n(p * vec2(14.0, 230.0), vec2(14.0, 230.0)) * 0.5 + n(p * vec2(230.0, 14.0), vec2(230.0, 14.0)) * 0.5;
      float big = fbm(p, vec2(3.0, 3.0)), crease = fbm(p + vec2(big * 0.06, 0.0), vec2(9.0, 2.0));
      c = vec3(0.93 + 0.09 * t) * (0.9 + 0.16 * slub) * mix(vec3(0.86, 0.80, 0.70), vec3(1.05), smoothstep(0.25, 0.65, big)) * (1.0 - seam * 0.12) * (1.0 - stitch * 0.4); h = 0.4 + crease * 0.55 + seam * 0.22 + weave * 0.03 + slub * 0.05 - stitch * 0.12;
      r = 0.86; m = seam; // light comes through a doubled seam less
    } else if (uLayer == 7) {
      // the carved band: beaded edges, and a running vine with leaves and flowers standing proud of a dark ground
      vec2 q = vec2(p.x * 1.5, (p.y - 0.5) * 0.45); float e = 0.225 - abs(q.y), wv = 6.2832 / 0.75;
      float y = 0.075 * sin(q.x * wv), dv = abs(q.y - y) / sqrt(1.0 + pow(0.075 * wv * cos(q.x * wv), 2.0)) - 0.011, orn = up(dv, 0.007);
      float cell = floor(q.x / 0.375), lx = q.x - (cell + 0.5) * 0.375, sg = mod(cell, 2.0) < 0.5 ? 1.0 : -1.0;
      vec2 f = vec2(lx, q.y + sg * 0.028); float an = atan(f.y, f.x), petal = length(f) - 0.05 * (0.72 + 0.28 * cos(an * 6.0)); orn = max(orn, up(petal, 0.007) * (0.75 + 0.25 * smoothstep(0.0, 0.03, length(f))));
      orn = max(orn, up(length(f) - 0.016, 0.004) * 1.15);
      for (int i = 0; i < 4; i++) { float k = float(i) - 1.5; vec2 g = vec2(lx - k * 0.085, q.y - sg * (0.055 + 0.03 * cos(k * 1.6))); float ca = cos(0.9 * k * sg), sa = sin(0.9 * k * sg); g = vec2(ca * g.x - sa * g.y, sa * g.x + ca * g.y); orn = max(orn, up(length(g * vec2(1.0, 2.3)) - 0.036, 0.007) * (0.8 + 0.2 * smoothstep(0.0, 0.006, abs(g.y)))); }
      float edge = max(up(abs(e - 0.026) - 0.016, 0.006), up(abs(e - 0.056) - 0.004, 0.004)), bead = sqrt(max(0.0, 1.0 - dot(vec2((fract(q.x / 0.05) - 0.5) * 0.05, e - 0.026), vec2((fract(q.x / 0.05) - 0.5) * 0.05, e - 0.026)) / 0.00028)); float proud = max(orn * step(0.065, e), max(edge * 0.8, bead));
      float a = fbm(p, vec2(12.0, 4.0)), b = n(p * vec2(160.0, 48.0), vec2(160.0, 48.0));
      c = mix(vec3(0.30, 0.22, 0.19), vec3(1.25, 1.15, 1.0), proud) * (0.8 + 0.4 * a) * (0.92 + 0.16 * b); h = 0.12 + proud * 0.8 + b * 0.03; r = mix(0.78, 0.34, proud) + (a - 0.5) * 0.25; m = 1.0 - proud;
    } else if (uLayer == 8) {
      // grime: soft blotches, finer blotches, and long runs (stretched when it's read)
      float a = fbm(p, vec2(4.0, 4.0)), b = fbm(p + 0.4, vec2(16.0, 16.0)), s = fbm(p + 0.7, vec2(40.0, 4.0)); c = vec3(a, b, s); h = a * 0.8 + b * 0.2; r = b; m = s;
    } else {
      vec2 q = vec2(p.x, 1.0 - p.y); vec3 bc; float bh, br, bm; // v down, as the pictures are laid out
      boards(p * vec2(1.0, 1.0), 14.0, vec2(2.0, 2.0), 0.010, 80.0, bc, bh, br, bm); c = bc * vec3(0.34, 0.24, 0.17); h = bh * 0.35; r = 0.80; m = 0.0;
      if (q.y < 0.49) { // three windows
        vec2 s = vec2(q.x * 2.0, (0.24 - q.y) * 2.0); float i = floor(q.x * 3.0), x = s.x - (i + 0.5) * 0.6667;
        window(vec2(x, s.y + 0.0), 0.215, 0.375, i + 1.0, c, h, r, m);
        float px = min(abs(x + 0.3333), abs(x - 0.3333)); if (px < 0.05) { float k = smoothstep(0.05, 0.044, px); c = mix(c, vec3(0.62, 0.40, 0.17), k); h = mix(h, 0.7 + 0.2 * smoothstep(0.03, 0.0, px), k); r = mix(r, 0.34, k); m *= 1.0 - k; }
        frame_(0.48 - abs(s.y), 0.05, vec2(s.x, 0.48 - abs(s.y) - 0.025), c, h, r, m);
      } else if (q.y < 0.75 && q.x < 0.51) { // two windows
        vec2 s = vec2(q.x * 2.0, (0.62 - q.y) * 2.0); float i = floor(q.x * 4.0), x = s.x - (i + 0.5) * 0.5;
        window(vec2(x, s.y + 0.005), 0.135, 0.185, i + 5.0, c, h, r, m);
        float e = min(0.24 - abs(s.y), min(s.x, 1.0 - s.x)); frame_(e, 0.032, vec2(s.x, e - 0.016), c, h, r, m);
      } else if (q.x >= 0.51) { // the furnace: iron doors with slots of fire behind them
        vec2 s = vec2((q.x - 0.76) * 2.0, (0.74 - q.y) * 2.0); float a = fbm(p, vec2(24.0, 24.0));
        c = vec3(0.13, 0.105, 0.09) * (0.6 + 0.8 * a); h = 0.5 + a * 0.1; r = 0.56 + a * 0.2;
        float x = abs(s.x) - 0.23, d = max(length(vec2(x, max(s.y - 0.12, 0.0))) - 0.17, -s.y - 0.33);
        float rim = up(abs(d - 0.02) - 0.016, 0.006); c = mix(c, vec3(0.80, 0.52, 0.22), rim); h = mix(h, 0.95, rim); r = mix(r, 0.36, rim);
        if (d < 0.0) { float bar = min(abs(fract(s.y * 8.0) - 0.5) / 8.0, abs(x) + 0.0), hot = smoothstep(0.012, 0.022, bar) * smoothstep(0.0, -0.014, d); float fire = fbm(p + 0.13, vec2(14.0, 9.0)); c = vec3(0.07, 0.05, 0.04); h = mix(0.7, 0.1, hot); r = mix(0.5, 0.3, hot); m = hot * (0.45 + 0.9 * fire) * (0.6 + 0.4 * smoothstep(0.25, -0.35, s.y)); }
        vec2 rq = vec2(fract(s.x * 7.0) - 0.5, 0.0) / 7.0; rq.y = abs(s.y) - 0.42; float rivet = up(length(rq) - 0.018, 0.006); h += rivet * 0.4; c *= 1.0 + rivet * 0.8;
      } else { // the hatch's grating
        vec2 s = vec2(q.x * 2.0 - 0.5, (0.875 - q.y) * 2.0); vec2 g = abs(fract(s * 14.0) - 0.5) / 14.0; float hole = smoothstep(0.016, 0.020, 0.0357 - max(g.x, g.y)); hole = 1.0 - smoothstep(0.020, 0.024, max(g.x, g.y));
        c = mix(vec3(0.26, 0.17, 0.10) * (0.75 + 0.5 * fbm(p, vec2(30.0, 30.0))), vec3(0.02, 0.015, 0.012), hole); h = mix(0.8, 0.0, hole); r = 0.78;
        float e = min(0.23 - abs(s.y), 0.5 - abs(s.x)); frame_(e, 0.03, vec2(s.x, e - 0.015), c, h, r, m);
      }
    }
  }
`;

// paintShips(renderer) -> { A, B }: the two texture arrays
export function paintShips(renderer, size = 1024) {
  const opts = { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) };
  const make = () => { const rt = new THREE.WebGLArrayRenderTarget(size, size, LAYERS.length, opts); rt.texture.colorSpace = THREE.NoColorSpace; return rt; };
  const A = make(), B = make(), uLayer = { value: 0 }, uSlope = { value: new THREE.Vector2() }, uSrc = { value: null };
  const tmp = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const rough = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const first = quad(`${HEAD}${PAINT} void main() { vec3 c; float h, r, m; paint(vUv, c, h, r, m); gl_FragColor = vec4(c, h); }`, { uLayer });
  const second = quad(`${HEAD}${PAINT} void main() { vec3 c; float h, r, m; paint(vUv, c, h, r, m); gl_FragColor = vec4(clamp(r, 0.0, 1.0), clamp(m, 0.0, 1.0), 0.0, 1.0); }`, { uLayer });
  const outA = quad('varying vec2 vUv; uniform sampler2D uSrc; void main() { vec4 t = texture2D(uSrc, vUv); gl_FragColor = vec4(sqrt(clamp(t.rgb * 0.5, 0.0, 1.0)), clamp(t.a, 0.0, 1.0)); }', { uSrc });
  const outB = quad(`varying vec2 vUv; uniform sampler2D uSrc, uRough; uniform vec2 uSlope; float h(ivec2 p) { ivec2 s = textureSize(uSrc, 0); return texelFetch(uSrc, (p + s) % s, 0).a; }
    void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec2 g = vec2(h(p + ivec2(1, 0)) - h(p - ivec2(1, 0)), h(p + ivec2(0, 1)) - h(p - ivec2(0, 1))) * uSlope;
      vec3 n = normalize(vec3(-g, 1.0)); vec2 rm = texelFetch(uRough, p, 0).rg; gl_FragColor = vec4(n.xy * 0.5 + 0.5, rm); }`, { uSrc, uSlope, uRough: { value: rough.texture } });
  uSrc.value = tmp.texture;
  const was = renderer.getRenderTarget();
  for (const [i, name] of LAYERS.entries()) {
    uLayer.value = i; uSlope.value.set(DEEP[name] * size / (2 * TILE[name][0]), DEEP[name] * size / (2 * TILE[name][1]));
    A.texture.generateMipmaps = B.texture.generateMipmaps = i === LAYERS.length - 1; // once, when they're all painted
    first.draw(renderer, tmp); second.draw(renderer, rough);
    into(A, i, outA); into(B, i, outB);
  }
  function into(rt, layer, q) { const auto = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(rt, layer); renderer.render(q.mesh.parent, CAM); renderer.autoClear = auto; }
  renderer.setRenderTarget(was); tmp.dispose(); rough.dispose();
  for (const q of [first, second, outA, outB]) q.material.dispose();
  return { A: A.texture, B: B.texture };
}
const CAM = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
