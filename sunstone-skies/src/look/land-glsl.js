// land-glsl.js: how the ground and the water are coloured and lit, dot by dot. land.js draws the land with it.
// What the baked land gives (land-data.js) decides what grows where; the patterns of land-tiles.js give the detail, at
// several sizes at once so nothing is seen to repeat, and each fades to its own average before it gets too small to see.
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';
import { GRID } from './land-data.js';
import { TILES_GLSL } from './land-tiles.js';
import { SEA_GLSL } from './sea.js';

const f = (x) => (Number.isInteger(x) ? x + '.0' : String(x));
// For any shader that wants to know the land (needs ...U among its uniforms, after makeLand has run):
//   float landHeight(vec2 xz)   the ground, in metres, as drawn close by (the sea bed is negative)
//   float landWater(vec2 xz)    the level the water would stand at there (0 but for lakes and rivers): it shows where that's above the ground
//   float landSun(vec3 w)       how much of the sun the mountains let through to a point: 0 in their shade .. 1 (LAND_SUN_GLSL)
export const LAND_GLSL = /* glsl */`
  #ifndef LAND
  #define LAND
  uniform highp isampler2D uLandH, uLandL; uniform sampler2D uLandSun;
  float landCell(ivec2 c) { return c.x < 0 || c.y < 0 || c.x >= ${GRID.w} || c.y >= ${GRID.h} ? ${f(GRID.deep)} : float(texelFetch(uLandH, c, 0).r) / 16.0; }
  float landHeight(vec2 xz) { vec2 p = (xz - vec2(${f(GRID.x0)}, ${f(GRID.z0)})) / ${f(GRID.cell)}, i = floor(p), k = p - i; ivec2 c = ivec2(i);
    return mix(mix(landCell(c), landCell(c + ivec2(1, 0)), k.x), mix(landCell(c + ivec2(0, 1)), landCell(c + ivec2(1, 1)), k.x), k.y); }
  float landLevel(ivec2 c) { return c.x < 0 || c.y < 0 || c.x >= ${GRID.w / 2} || c.y >= ${GRID.h / 2} ? 0.0 : float(texelFetch(uLandL, c, 0).r) / 16.0; }
  float landWater(vec2 xz) { vec2 p = (xz - vec2(${f(GRID.x0)}, ${f(GRID.z0)})) / ${f(GRID.cell * 2)}, i = floor(p), k = p - i; ivec2 c = ivec2(i);
    return mix(mix(landLevel(c), landLevel(c + ivec2(1, 0)), k.x), mix(landLevel(c + ivec2(0, 1)), landLevel(c + ivec2(1, 1)), k.x), k.y); }
  // where a point is in the land's own pictures
  vec2 landUv(vec2 xz) { return ((xz - vec2(${f(GRID.x0)}, ${f(GRID.z0)})) / ${f(GRID.cell)} + 0.5) / vec2(${f(GRID.w)}, ${f(GRID.h)}); }
  vec2 landUvHalf(vec2 xz) { return ((xz - vec2(${f(GRID.x0)}, ${f(GRID.z0)})) / ${f(GRID.cell * 2)} + 0.5) / vec2(${f(GRID.w / 2)}, ${f(GRID.h / 2)}); }
  float landSunAt(vec2 xz, float above) { vec2 s = textureLod(uLandSun, landUvHalf(xz), 0.0).rg; float soft = 1.2 + s.g * 0.010; return smoothstep(-soft, soft, above - s.r); }
  #endif
`;
export const LAND_SUN_GLSL = LAND_GLSL + /* glsl */`
  float landSun(vec3 w) { return landSunAt(w.xz, w.y - max(landHeight(w.xz), landWater(w.xz))); }
`;

export const GROUND_GLSL = /* glsl */`
  ${AIR_GLSL} ${CLOUD_GLSL} ${LAND_GLSL} ${TILES_GLSL}
  uniform sampler2D uShape, uTraces, uWildA, uWildB; uniform highp sampler2DArray uTiles;
  varying vec3 vW;
  vec2 gDx, gDy, gUp; float gPx, gWide; // how far one dot on the screen reaches over the ground (and up it): for patterns, and the longest way
  vec4 tile(float layer, vec2 p, float size) { return textureGrad(uTiles, vec3(p / size, layer), gDx / size, gDy / size); }
  const mat2 TURN = mat2(0.809, 0.588, -0.588, 0.809), TURN2 = mat2(0.436, -0.900, 0.900, 0.436);
  vec4 tileTurned(float layer, vec2 p, float size) { return textureGrad(uTiles, vec3(TURN * p / size + 0.37, layer), TURN * gDx / size, TURN * gDy / size); }
  float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 43.7); }
  ${SEA_GLSL}

  // fields: strips and blocks that follow the lie of the land, hedges between, lanes along some.
  // gives the crop's colour, and how much hedge and lane there is
  vec3 fields(vec2 p, vec4 n1, vec4 n2, out float hedge, out float lane, out float rows) {
    vec2 q = p + (n1.ba - 0.5) * 620.0 + (n2.rg - 0.5) * 60.0, big = floor(q / 1150.0); float a = floor(hash(big + 7.0) * 6.0) * 0.5236 + 0.2;
    vec2 e0 = abs(fract(q / 1150.0) - 0.5) * 1150.0; float edge = 575.0 - max(e0.x, e0.y);
    vec2 r = mat2(cos(a), sin(a), -sin(a), cos(a)) * q; float high = 92.0 + 46.0 * hash(big);
    float y = r.y / high, row = floor(y), wide = mix(110.0, 260.0, hash(vec2(row, 3.0) + big)), x = r.x / wide + hash(vec2(row, 9.0) + big) * 7.0, col = floor(x);
    vec2 g = vec2(fract(x) * wide, fract(y) * high); vec2 e = min(g, vec2(wide, high) - g);
    vec2 id = vec2(col, row) + big * 31.0; float h = hash(id), h2 = hash(id + 17.0), h3 = hash(id + 41.0);
    if (h3 > 0.62) { float half_ = wide * 0.5; e.x = min(e.x, abs(g.x - half_)); if (g.x > half_) { h = fract(h * 7.3 + 0.31); h2 = fract(h2 * 5.1 + 0.17); } }
    float d = min(min(e.x, e.y), edge), w = max(gWide * 0.7, 0.6);
    float thick = 2.0 + 2.6 * step(0.35, h3);
    hedge = (1.0 - smoothstep(thick - w, thick + w, d)) * min(1.0, thick * 1.5 / w) * smoothstep(0.22, 0.42, n2.b + h2 * 0.35);
    float ln = abs(min(edge, e.y) - 7.5); lane = (1.0 - smoothstep(1.7 - w * 0.5, 1.7 + w, ln)) * min(1.0, 2.5 / w) * step(0.6, hash(vec2(row, 5.0) + big));
    vec3 c = h < 0.34 ? mix(vec3(0.36, 0.245, 0.075), vec3(0.45, 0.32, 0.11), h2) : h < 0.52 ? mix(vec3(0.27, 0.215, 0.085), vec3(0.33, 0.27, 0.14), h2)
      : h < 0.74 ? mix(vec3(0.090, 0.135, 0.030), vec3(0.17, 0.20, 0.055), h2) : h < 0.86 ? mix(vec3(0.098, 0.070, 0.047), vec3(0.155, 0.115, 0.078), h2) : mix(vec3(0.13, 0.155, 0.05), vec3(0.20, 0.19, 0.075), h2);
    float dir = step(0.5, h2) > 0.5 ? r.x : r.y; float s1 = 0.5 + 0.5 * sin(dir * 6.2832 / 2.6), s2 = smoothstep(0.86, 0.95, abs(fract(dir / 19.0) - 0.5) * 2.0);
    rows = mix(s1, 0.5, smoothstep(0.5, 1.3, gWide)); c *= 0.80 + 0.40 * rows; c = mix(c, c * 0.72 + vec3(0.02, 0.014, 0.008), s2 * (1.0 - smoothstep(2.0, 5.0, gWide)) * 0.8);
    c *= 0.84 + 0.32 * n2.a + 0.18 * (n1.r - 0.5);
    c = mix(vec3(0.235, 0.190, 0.075), c, smoothstep(0.0, w * 1.3, d)); // far off, two fields run into each other instead of flickering
    return mix(c, vec3(0.34, 0.27, 0.17), lane);
  }

  // rock at whatever size suits the distance: the pattern grows as it gets further off, so cliffs are broken up near and far
  vec4 rockAt(vec2 q, vec2 dx, vec2 dy) {
    float l = max(log2(max(gPx, 0.02) * 3.0) * 0.5, -0.5), k = floor(l), a = 1.0 / (118.0 * exp2(2.0 * k)), b = a * 0.25;
    return mix(textureGrad(uTiles, vec3(q * a, ROCK), dx * a, dy * a), textureGrad(uTiles, vec3(q * b + 0.3, ROCK), dx * b, dy * b), smoothstep(0.2, 0.8, l - k));
  }

  // treetops: how high they stand over a point (0..1), their slope and number. The eye's slant pushes them over, so near
  // ones hide what's behind them
  vec4 treetops(float pine, vec2 p, vec3 v, float near) {
    float size = mix(214.0, 236.0, pine), layer = pine;
    vec2 q = p, lean = v.xz / max(v.y, 0.22) * 6.5; vec4 c = tile(layer, q, size);
    if (near > 0.0) { // down through the leaves until they're met
      float at = 1.0; vec2 was = q; float hw = c.r, aw = 1.0;
      q = p + lean * near; vec2 st = lean * near / 7.0; float h = tile(layer, q, size).r;
      for (int i = 0; i < 7; i++) if (h < at) { was = q; hw = h; aw = at; q -= st; at -= 1.0 / 7.0; h = tile(layer, q, size).r; }
      float k = clamp((aw - hw) / max((aw - hw) + (h - at), 1e-3), 0.0, 1.0); c = tile(layer, mix(was, q, k), size); c.r = max(c.r, mix(aw, at, k)); // where it was met is never down a gap
    }
    return c;
  }

  vec3 landLight(vec3 w, vec3 v, float dist) {
    vec2 p = w.xz, uv = landUv(p), uh = landUvHalf(p); gDx = dFdx(p); gDy = dFdy(p); gUp = vec2(dFdx(w.y), dFdy(w.y));
    float ga = length(gDx), gb = length(gDy); gWide = max(ga, gb); gPx = max(min(ga, gb), gWide * 0.16);
    // close dots only: under a ship the patterns are finer than the picture can show, further off they're averaged
    vec4 shape = texture2D(uShape, uv), tr = texture2D(uTraces, uh); float deep = shape.b, edge = max(fwidth(deep) * 0.6, 0.02);
    vec4 n1 = tile(NOISE, p, 6100.0), n2 = tileTurned(NOISE, p, 1370.0), n3 = tile(NOISE, p + 311.0, 293.0);
    vec2 away = max(abs(p) - vec2(${f(GRID.w * GRID.cell / 2 - 60)}, ${f(GRID.h * GRID.cell / 2 - 60)}), 0.0); if (away.x + away.y > 0.0) { deep = ${f(-GRID.deep)}; shape = vec4(0.0, 0.0, deep, 0.0); tr = vec4(0.0, 0.0, 0.0, 1.0); }
    float wet = smoothstep(-edge, edge, deep), shore = (tr.b * 255.0 - 128.0) * 4.0, flow = tr.r, scree = tr.g, ao = clamp(tr.a * 1.22, 0.0, 1.15);
    float sun = landSunAt(p, 0.0) * cloudShade(w);
    vec4 wa = texture2D(uWildA, uh), wb = texture2D(uWildB, uh); float murk = smoothstep(0.03, 0.22, textureLod(uWildA, uh, 4.0).a) * (1.0 - smoothstep(3.5, 9.0, deep));
    vec3 col = vec3(0.0);

    if (wet < 0.999) {
      // the borders between one kind of ground and another wander a little
      vec2 wander = ((n3.rg - 0.5) * 46.0 + (n2.ba - 0.5) * 70.0) / vec2(${f(GRID.w * GRID.cell)}, ${f(GRID.h * GRID.cell)});
      wa = textureLod(uWildA, uh + wander, 0.0); wb = textureLod(uWildB, uh + wander, 0.0);
      float pine = wa.r, leafy = wa.g, farm = wa.b, fen = wa.a, desert = wb.r, mesa = wb.g, crag = wb.b, snowy = wb.a, beach = smoothstep(0.36, 0.56, shape.a + (n3.g - 0.5) * 0.5 + (tile(SOIL, p, 61.0).r - 0.5) * 0.45) * (1.0 - smoothstep(5.0, 16.0, -deep));
      vec2 g = shape.rg; float steep = length(g), high = w.y; vec3 up = normalize(vec3(-g.x, 1.0, -g.y));
      float dry = smoothstep(0.25, 0.6, desert + mesa), above = -deep;
      vec4 soil = tile(SOIL, p, 61.0), soil2 = tileTurned(SOIL, p, 17.0);
      vec2 bump = (soil.gb - 0.5) * 1.3 + (soil2.gb - 0.5) * 0.8;
      // grass and heath
      vec3 c = mix(vec3(0.066, 0.104, 0.028), vec3(0.168, 0.170, 0.058), smoothstep(0.30, 0.75, n2.r * 0.55 + n1.g * 0.35 + (n3.a - 0.5) * 0.5 + 0.05));
      c = mix(c, vec3(0.205, 0.165, 0.078), smoothstep(0.60, 0.78, n3.g * 0.5 + n2.a * 0.5) * 0.7); c = mix(c, vec3(0.070, 0.066, 0.034), smoothstep(0.58, 0.72, n3.r * 0.55 + n1.a * 0.45) * 0.55); // hay and heather
      c = mix(c, vec3(0.062, 0.098, 0.024), smoothstep(0.40, 0.75, flow) * 0.7);
      c = mix(c, vec3(0.150, 0.125, 0.070), smoothstep(300.0, 760.0, high + n2.g * 200.0) * 0.8);
      c *= 0.72 + 0.34 * soil.r + 0.30 * soil2.r;
      float cover = clamp((pine + leafy) * 1.25 - 0.06, 0.0, 1.0), hedge = 0.0, lane = 0.0, rows;
      // single trees and copses in the open, where it isn't dry or high
      float open = (1.0 - cover) * (1.0 - dry) * (1.0 - smoothstep(0.1, 0.4, crag * smoothstep(250.0, 560.0, w.y) + snowy + fen + beach));
      cover = max(cover, open * (0.10 + 0.55 * smoothstep(0.42, 0.70, n2.b * 0.55 + n3.r * 0.45)) * (1.0 - farm * 0.8));
      if (farm > 0.02) { vec3 fc = fields(p, n1, n2, hedge, lane, rows); float k = smoothstep(0.30, 0.55, farm + (n3.r - 0.5) * 0.3); fc *= 0.86 + 0.28 * soil.r; c = mix(c, fc, k); cover = max(cover * (1.0 - k * 0.9), hedge * k * mix(0.76, 0.40, smoothstep(1.5, 5.0, gPx))); lane *= k; }
      if (fen > 0.02) { float reed = smoothstep(0.35, 0.65, n3.a * 0.6 + n2.r * 0.4); vec3 m = mix(vec3(0.072, 0.066, 0.030), vec3(0.165, 0.128, 0.052), reed); m = mix(m, vec3(0.080, 0.110, 0.030), smoothstep(0.55, 0.75, n2.g) * 0.8);
        m *= 0.55 + 0.7 * soil.r + 0.3 * soil2.r; m = mix(m * 0.45, m, smoothstep(0.05, 0.6, above)); c = mix(c, m, smoothstep(0.2, 0.6, fen)); }
      // sand and red ground
      float rust = smoothstep(0.15, 0.7, mesa + (n2.g - 0.5) * 0.5);
      if (dry > 0.0) {
        vec4 rip = tile(SAND, TURN2 * p, 88.0), rip2 = tile(SAND, TURN2 * p + 40.0, 19.0); float sandy = smoothstep(0.42, 0.62, n1.r * 0.6 + n2.a * 0.5) * (1.0 - rust);
        vec3 d = mix(vec3(0.300, 0.150, 0.068), vec3(0.435, 0.262, 0.118), smoothstep(0.3, 0.7, n2.r * 0.55 + n1.b * 0.5)); d = mix(d, vec3(0.255, 0.092, 0.046), rust * 0.85);
        vec4 stones = rockAt(p + 23.0, gDx, gDy); d *= 0.62 + 0.26 * soil.a + 0.22 * n3.g + 0.42 * stones.r * (1.0 - sandy); d = mix(d, d * vec3(0.80, 0.74, 0.70), smoothstep(0.35, 0.7, flow)); // dry beds
        d = mix(d, d * (0.86 + 0.28 * rip.r), sandy);
        float shrub = smoothstep(0.80, 0.92, tile(LEAFY, p, 390.0).r) * smoothstep(0.42, 0.66, n2.b + flow * 0.4) * (1.0 - sandy); d = mix(d, vec3(0.085, 0.080, 0.036), shrub * 0.75);
        bump = mix(bump, ((rip.gb - 0.5) * 1.6 + (rip2.gb - 0.5) * 0.8) * TURN2, sandy * dry) + (stones.gb - 0.5) * 2.0 * (1.0 - sandy) * dry; c = mix(c, d, dry);
      }
      float low = 1.0 - smoothstep(0.35, 0.95 + n3.r * 0.5, above); // where the waves have been
      if (beach > 0.0) { vec3 s = mix(vec3(0.46, 0.375, 0.245), vec3(0.56, 0.48, 0.34), n2.r) * (0.86 + 0.22 * soil.a); s = mix(s, s * vec3(0.48, 0.46, 0.45), low); c = mix(c, s, beach); bump *= mix(1.0, 0.35, beach); }
      float meadow = (1.0 - dry) * (1.0 - smoothstep(180.0, 620.0, high + (n2.r - 0.5) * 420.0)) * (1.0 - smoothstep(0.75, 1.15, steep)); // green up to where it gets too high or steep
      // bare rock: where it's steep, and on the crags
      float bare = smoothstep(0.62, 0.98, steep + (n3.b - 0.4) * 0.45 + crag * 0.38 + dry * 0.18 - (pine + leafy) * 0.10 - meadow * 0.30);
      bare = max(bare, smoothstep(0.35, 0.7, crag + (n3.g - 0.5) * 0.7 + steep * 0.35 - 0.12 - meadow * 0.55)); bare *= 1.0 - beach;
      bare = max(bare, smoothstep(0.6, 1.0, steep) * smoothstep(3.0, 14.0, above) * (1.0 - smoothstep(70.0, 130.0, shore)) * step(0.0, shore)); // sea cliffs
      vec2 rockBump = vec2(0.0); float shineK = 0.0;
      if (bare > 0.01) {
        // three ways onto it, so cliffs aren't smeared
        vec3 aw = abs(up); aw = pow(aw, vec3(3.0)); aw.y *= 1.4; aw /= aw.x + aw.y + aw.z;
        vec2 dyx = gUp.xx, dyy = gUp.yy; vec4 r1 = rockAt(p, gDx, gDy), r2 = tileTurned(ROCK, p, 41.0);
        float lay = mix(1.35, 2.5, dry); gUp *= lay; dyx = gUp.xx; dyy = gUp.yy; vec2 sx = vec2(p.y, w.y * lay), sz = vec2(p.x + 57.0, w.y * lay);
        vec4 rx = rockAt(sx, vec2(gDx.y, dyx.x), vec2(gDy.y, dyy.x)), rz = rockAt(sz, vec2(gDx.x, dyx.x), vec2(gDy.x, dyy.x));
        // streaks and flutes running down the steep faces
        vec2 fx = vec2(1.0 / 230.0, 1.0 / 2300.0); float flute = textureGrad(uTiles, vec3(sx * fx, NOISE), vec2(gDx.y, dyx.x) * fx, vec2(gDy.y, dyy.x) * fx).g * aw.x + textureGrad(uTiles, vec3(sz * fx, NOISE), vec2(gDx.x, dyx.x) * fx, vec2(gDy.x, dyy.x) * fx).g * aw.z;
        flute = mix(0.5, flute / max(aw.x + aw.z, 1e-3), smoothstep(0.1, 0.5, aw.x + aw.z));
        float rh = r1.r * aw.y + rx.r * aw.x + rz.r * aw.z, old = r1.a * aw.y + rx.a * aw.x + rz.a * aw.z;
        // beds of rock, one on another, tilted a little
        float bed = w.y + (n1.r - 0.5) * 120.0 + (n2.r - 0.5) * 26.0, wideBed = (abs(gUp.x) + abs(gUp.y)) / lay + gWide * 0.02;
        vec4 b1 = textureGrad(uTiles, vec3(bed / 420.0, 0.31, NOISE), vec2(wideBed / 420.0, 0.0), vec2(0.0, wideBed / 420.0)), b2 = textureGrad(uTiles, vec3(bed / 97.0, 0.77, NOISE), vec2(wideBed / 97.0, 0.0), vec2(0.0, wideBed / 97.0));
        vec3 k = mix(vec3(0.074, 0.079, 0.090), vec3(0.232, 0.232, 0.236), clamp(b1.r * 0.55 + b2.g * 0.35 + (n2.a - 0.5) * 0.9 + (flute - 0.5) * 1.3, 0.0, 1.0)); k = mix(k, vec3(0.172, 0.150, 0.124), smoothstep(0.50, 0.78, n1.a * 0.7 + n2.g * 0.3) * 0.55); k = mix(k, vec3(0.165, 0.112, 0.082), smoothstep(0.62, 0.8, b2.r) * 0.30);
        k *= 1.0 - 0.50 * smoothstep(0.16, 0.50, flow) * (1.0 - scree * 0.7); // wet gullies
        vec3 red = mix(vec3(0.215, 0.066, 0.034), vec3(0.420, 0.180, 0.088), smoothstep(0.30, 0.70, b1.g)); red = mix(red, vec3(0.500, 0.330, 0.205), smoothstep(0.58, 0.72, b2.r) * 0.75); red = mix(red, vec3(0.125, 0.044, 0.032), smoothstep(0.60, 0.74, b2.b * 0.6 + b1.b * 0.5) * 0.7);
        red *= 0.72 + 0.56 * flute; vec4 around = textureLod(uWildB, uh, 4.0); k = mix(k, red, max(dry, smoothstep(0.30, 0.55, around.r + around.g))); // grey rock doesn't stand among red
        k *= mix(0.52 + 0.78 * rh, mix(0.40 + 1.00 * rh, 0.62 + 0.55 * rh, smoothstep(2.0, 12.0, gPx)), smoothstep(0.15, 0.6, gPx)) + 0.30 * (r2.r - 0.5) * (1.0 - smoothstep(0.6, 2.0, gPx)); k = mix(k, k * 1.16 + 0.012, old * 0.6);
        k = mix(k, mix(vec3(0.21, 0.195, 0.18), red * 0.8 + vec3(0.05, 0.03, 0.02), dry) * (0.7 + 0.5 * soil.r), scree * 0.55 * (1.0 - smoothstep(0.75, 1.15, steep))); // scree
        k = mix(k, k * vec3(0.75, 0.86, 0.62) + vec3(0.0, 0.006, 0.0), (1.0 - dry) * smoothstep(0.45, 0.7, n3.r) * (1.0 - smoothstep(420.0, 800.0, high)) * 0.7); // moss
        k = mix(k, k * vec3(0.42, 0.42, 0.44), (1.0 - smoothstep(0.6, 2.4 + n3.g * 2.0, above)) * step(-400.0, shore)); // wet at the waterline
        float side = 1.0 - aw.y; rockBump = (r1.gb - 0.5) * 3.4 * aw.y + (r2.gb - 0.5) * 1.5 * (0.4 + 0.6 * aw.y);
        vec2 along = normalize(vec2(-g.y, g.x) + 1e-4), downhill = normalize(g + 1e-4); vec4 rs = mix(rx, rz, aw.z / max(aw.x + aw.z, 1e-3));
        rockBump += (along * (rs.g - 0.5) - downhill * (rs.b - 0.5)) * 3.8 * side;
        c = mix(c, k, bare); bump = mix(bump, rockBump, bare); ao *= mix(1.0, 0.62 + 0.55 * rh, bare);
      }
      // snow lies on whatever isn't too steep, higher up and in the gullies
      float cold = smoothstep(0.18, 0.62, snowy + (n3.r - 0.5) * 0.35 + (n2.g - 0.5) * 0.3); cold = max(cold, smoothstep(560.0, 900.0, high + (n2.g - 0.5) * 420.0 + flow * 110.0) * smoothstep(0.1, 0.5, crag + snowy)); cold *= smoothstep(60.0, 300.0, high + (n3.g - 0.5) * 160.0); // never down by the sea
      float lies = 1.0 - smoothstep(0.92, 1.38, steep + (tile(ROCK, p, 172.0).r - 0.45) * -0.9 + (n3.b - 0.4) * 0.5 - flow * 0.35 - 0.2 * smoothstep(900.0, 1300.0, high)), snow = cold * lies;
      float melt = min(gWide * 0.008, 0.14); snow = smoothstep(0.32 - melt, 0.60 + melt, snow + (soil.r - 0.5) * 0.12);
      if (snow > 0.0) { vec4 drift = tile(SAND, TURN * p, 140.0); vec3 s = vec3(0.80, 0.835, 0.875) * (0.95 + 0.07 * soil.a); c = mix(c, s, snow); bump = mix(bump, (drift.gb - 0.5) * 0.45 * TURN + (soil.gb - 0.5) * 0.35, snow * 0.92); ao = mix(ao, ao * 0.7 + 0.3, snow); cover *= 1.0 - snow * 0.75; }
      // the trees over all of it
      cover *= 1.0 - smoothstep(0.95, 1.45, steep); cover *= 1.0 - beach * 0.9; cover *= smoothstep(0.4, 1.6, above);
      cover *= mix(smoothstep(0.20, 0.46, n3.a * 0.50 + n2.a * 0.42 + n3.r * 0.10), 1.0, max(hedge, 1.0 - smoothstep(0.5, 0.9, cover))); // clearings
      float tree = 0.0, crown = 0.0, leafLight = 0.0; vec2 sl = g;
      if (cover > 0.01) {
        float isPine = smoothstep(0.40, 0.60, pine / max(pine + leafy, 0.02) * 0.9 + (n3.a - 0.5) * 0.5 + smoothstep(250.0, 600.0, high) * 0.5 - hedge); isPine = isPine > 0.5 ? 1.0 : 0.0;
        float near = 1.0 - smoothstep(0.55, 1.6, gPx); vec4 t = treetops(isPine, p, v, near), far = tileTurned(LEAFY, p, 1720.0), mid = tile(LEAFY, TURN2 * p, 640.0);
        float need = 1.0 - cover * 1.12, soft = max(0.10, min(gPx * 0.12, 0.5)); tree = smoothstep(need - soft, need + soft, t.r * 0.86 + 0.16); tree = mix(tree, cover, smoothstep(2.5, 7.0, gPx));
        float flat_ = smoothstep(1.2, 5.0, gPx); crown = t.r;
        float who = mix(t.a, 0.5, flat_) * 0.55 + mid.a * 0.25 + far.a * 0.20 + (n2.r - 0.5) * 0.7;
        vec3 lf = mix(vec3(0.022, 0.044, 0.010), vec3(0.080, 0.104, 0.026), smoothstep(0.15, 0.95, who)); lf = mix(lf, vec3(0.112, 0.088, 0.024), smoothstep(0.84, 1.0, who + (n1.b - 0.5) * 0.4) * 0.7);
        vec3 pn = mix(vec3(0.015, 0.035, 0.020), vec3(0.042, 0.073, 0.031), smoothstep(0.1, 0.9, who)); vec3 tc = mix(lf, pn, isPine);
        float gap = mix(0.18 + 1.05 * smoothstep(0.10, 0.85, crown), 0.80, flat_); // dark between the crowns
        gap *= 0.52 + 0.56 * smoothstep(0.05, 0.8, mid.r) + 0.24 * smoothstep(0.0, 0.8, far.r);
        vec2 tb = (t.gb - 0.5) * mix(6.4, 8.0, isPine) + (mid.gb - 0.5) * 5.4 * TURN2 + (far.gb - 0.5) * 4.6 * TURN;
        c = mix(c, tc * gap, tree); bump = mix(bump, tb, tree); ao *= mix(1.0, 0.72 + 0.50 * mix(crown, 0.7, flat_), tree); leafLight = tree;
        // its shade on the ground beside it
        float lean = tile(isPine, p + uSun.xz * 7.0, mix(214.0, 236.0, isPine)).r * 0.86 + 0.16; c *= 1.0 - (1.0 - tree) * smoothstep(need - 0.1, need + 0.1, lean) * 0.45 * (1.0 - flat_);
      }
      // the light on it
      float fade = 1.0 / (1.0 + gPx * 0.02); sl = g + bump * fade; vec3 n = normalize(vec3(-sl.x, 1.0, -sl.y));
      float nl = max(dot(n, uSun), 0.0), nm = max(dot(up, uSun), 0.0); // leaves let some light round and through
      float round_ = max(dot(n, uSun) * 0.80 + 0.20, 0.0); nl = mix(nl, round_ * mix(1.0, smoothstep(-0.12, 0.10, dot(up, uSun)), 0.8), leafLight);
      nl = mix(nl, nl * smoothstep(-0.02, 0.06, dot(up, uSun)), 0.6);
      float back = pow(max(dot(-v, uSun), 0.0), 3.0) * leafLight * (0.3 + 0.7 * crown);
      vec3 sky = mix(uAmbDn, uAmbUp, n.y * 0.5 + 0.5) * ao; vec3 bounce = uSunCol * 0.055 * (1.0 - n.y) * ao;
      col = c * (uSunCol * sun * (nl + back * 1.4) + sky + bounce);
      col += snow * vec3(0.02, 0.045, 0.09) * uAmbUp * (1.0 - sun * nl); // snow is blue in the shade
      // wet sand and rock shine a little
      float gloss = beach * low * (1.0 - tree); if (gloss > 0.0) { vec3 r = reflect(-v, normalize(vec3(-g.x * 0.3, 1.0, -g.y * 0.3))); r.y = abs(r.y); col += skyAt(r) * (0.03 + 0.5 * pow(1.0 - max(v.y, 0.0), 5.0)) * gloss; }
    }
    if (wet > 0.001) {
      float shelter = smoothstep(0.8, 7.0, textureLod(uShape, uv, 5.0).b), dw = max(-shore, 0.0), level = landWater(p), inland = max(smoothstep(0.3, 1.5, level), murk), open = smoothstep(20.0, 700.0, dw) * (1.0 - murk);
      float gust = 0.45 + 1.1 * smoothstep(0.25, 0.75, tile(NOISE, p - vec2(6.0, 2.2) * uTime, 3700.0).a) + 0.35 * (n2.r - 0.5);
      vec2 slope, rough; waterShape(p, gDx, gDy, max(open, 0.10), gust * mix(1.0, 0.55, max(murk, smoothstep(0.3, 1.5, level))), slope, rough);
      // foam: lines that roll in and break, lace along the shore, and white caps in a blow
      float lace = tile(NOISE, p + slope * 6.0 + vec2(1.2, 0.5) * uTime, 47.0).b * 0.6 + tileTurned(NOISE, p - vec2(0.6, 0.9) * uTime, 21.0).b * 0.6, seen = 1.0 - smoothstep(2.0, 9.0, gPx);
      lace = mix(0.42, lace, seen);
      float wild_ = smoothstep(0.38, 0.62, n2.r * 0.7 + n3.a * 0.3); float roll = dw / 27.0 + uTime * 0.055 + (n2.g + n3.r * 0.5) * 2.4, line = fract(roll); line = smoothstep(0.55, 0.97, line) * (1.0 - smoothstep(0.97, 1.0, line));
      float surf = exp(-dw / 34.0) * (1.0 - inland) * (0.12 + 0.55 * wild_ + 0.55 * uStorm) * shelter, wash = (1.0 - smoothstep(0.0, 0.55 + 0.4 * n3.g, deep)) * (1.0 - inland) * mix(0.35, 0.9, seen) * (0.25 + 0.75 * shelter);
      float foam = smoothstep(0.42, 0.85, lace + line * 0.75 * smoothstep(0.02, 0.35, surf) + surf * 0.35 - 0.22) * smoothstep(0.03, 0.25, surf) * mix(0.30, 0.85, seen); foam = max(foam, wash * smoothstep(0.25, 0.6, lace + 0.18));
      float cap = tile(NOISE, (p - vec2(7.0, 2.6) * uTime) * vec2(1.0, 1.0), 520.0).b, blow = smoothstep(0.25, 1.0, uStorm) * open; 
      float caps = smoothstep(0.86 - 0.20 * blow, 1.02 - 0.12 * blow, cap * 0.75 + lace * 0.45 + dot(slope, vec2(0.86, 0.5)) * 0.9 + (gust - 1.0) * 0.12) * blow; foam = max(foam, mix(0.022 * blow, caps * 0.75, 1.0 - smoothstep(3.0, 14.0, gPx)));
      // rivers go white where they run steeply, and fall
      if (level > 0.3) { vec2 down = vec2(landWater(p - vec2(12.0, 0.0)) - landWater(p + vec2(12.0, 0.0)), landWater(p - vec2(0.0, 12.0)) - landWater(p + vec2(0.0, 12.0))) / 24.0; float fall = smoothstep(0.08, 0.50, length(down));
        vec2 way = normalize(down + 1e-6), side = vec2(-way.y, way.x), at = vec2(dot(p, side) / 23.0, dot(p, way) / 120.0 - uTime * 0.07);
        float run = textureGrad(uTiles, vec3(at, NOISE), vec2(dot(gDx, side) / 23.0, dot(gDx, way) / 120.0), vec2(dot(gDy, side) / 23.0, dot(gDy, way) / 120.0)).g; foam = max(foam, 0.78 * smoothstep(0.30, 1.05, (run - 0.5) * 2.6 + 0.42 + lace * 0.35) * fall); }
      vec3 bed = mix(vec3(0.40, 0.335, 0.215), vec3(0.17, 0.16, 0.12), smoothstep(0.45, 0.6, n2.a * 0.6 + n3.g * 0.4)); bed = mix(bed, vec3(0.10, 0.085, 0.05), max(murk, inland * 0.6));
      vec3 wc = waterLight(v, slope, rough, max(deep, 0.02), sun, murk * 0.9 + inland * (1.0 - murk) * 0.25, clamp(foam, 0.0, 1.0), bed, ao);
      col = mix(col, wc, wet);
    }
    // by moonlight the eye sees little colour
    return mix(col, dot(col, vec3(0.25, 0.60, 0.15)) * vec3(0.78, 1.0, 1.32), uNight * 0.38);
  }
`;
