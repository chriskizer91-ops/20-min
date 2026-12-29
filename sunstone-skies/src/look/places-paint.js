// places-paint.js: the paint for everything that's built (places-mason.js) and the ground it stands on: stones, tiles,
// planks, plaster with its timbers, windows that light up at night, metal, crystals. All of it by the one light (U).
//   placePaint({ many, depth, snow, lamps })   the material; `many` draws a house many times, each with its own place, size
//   and colours; `depth` only leaves its shape, for the shadows; snow and lamps (0..1): for things drawn once
import * as THREE from 'three';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';
import { SHADE_GLSL } from './places-shade.js';

export const NOISE_GLSL = /* glsl */`
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float n21(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
`;
// how the lamps come on as the night falls: a little in a red evening, all of them in the dark
export const LAMP_GLSL = /* glsl */`float lampsOn() { return smoothstep(0.0, 0.36, uNight); } const vec3 LAMP = vec3(1.0, 0.50, 0.17);`;
// sun and sky on a surface: n its normal, ao how open it is to the sky, sh how much sun gets there
export const LIT_GLSL = /* glsl */`
  vec3 litBy(vec3 n, float ao, float sh) {
    float d = max(dot(n, uSun), 0.0);
    vec3 sky = mix(uAmbDn, uAmbUp, n.y * 0.5 + 0.5) + uAmbDn * max(-n.y, 0.0) * 0.4;
    vec3 back = uSunCol * uSun.y * 0.07 * (1.0 - n.y * 0.6); // sunlight the ground throws back up
    return uSunCol * d * sh * mix(0.75, 1.0, ao) + (sky + back) * ao;
  }`;

export function placePaint({ many = false, depth = false, snow = 0, lamps = 0 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uOwn: { value: new THREE.Vector2(snow, lamps) } }, defines: many ? { MANY: 1 } : {}, colorWrite: !depth,
    vertexShader: /* glsl */`
      attribute vec4 ink, stuff; attribute vec2 surf;
      #ifdef MANY
        attribute vec4 iAt, iSize, iWall, iRoof;    // place and turn; size and dice; the walls' colour and snow; the roof's colour and its stuff
      #endif
      uniform float uTime; uniform vec2 uOwn;
      varying vec3 vW, vN; varying vec4 vInk; varying vec2 vS; varying vec4 vMore; flat varying float vKind;
      void main() {
        vec3 p = position, n = normal; vec3 c = ink.rgb * ink.rgb; float kind = stuff.x, slot = stuff.y, seed = 0.0, snow = 0.0, high = position.y;
        #ifdef MANY
          if (slot > 2.5) { float a = uTime * 0.55 + iSize.w * 40.0, s = sin(a), q = cos(a); p.xy = mat2(q, s, -s, q) * p.xy; n.xy = mat2(q, s, -s, q) * n.xy; p += vec3(0.0, 15.5, 5.2); }
          high = p.y * iSize.y; p *= iSize.xyz; n = normalize(n / iSize.xyz);
          float s = sin(iAt.w), q = cos(iAt.w); mat3 turn = mat3(q, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, q);
          p = turn * p + iAt.xyz; n = turn * n; seed = iSize.w; snow = iWall.w;
          if (slot > 0.5 && slot < 1.5) c *= iWall.rgb * iWall.rgb * 2.0;
          if (slot > 1.5 && slot < 2.5) { c *= iRoof.rgb * iRoof.rgb * 2.0; kind = floor(iRoof.w * 255.0 + 0.5); }
        #else
          vec4 o = modelMatrix * vec4(p, 1.0); p = o.xyz; n = normalize(mat3(modelMatrix) * n);
          seed = fract(modelMatrix[3].x * 0.0137 + modelMatrix[3].z * 0.0071); snow = uOwn.x;
        #endif
        vW = p; vN = n; vInk = vec4(c, ink.a); vS = surf; vMore = vec4(high, seed, snow, stuff.z / 255.0); vKind = kind;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: depth ? 'void main() { gl_FragColor = vec4(1.0); }' : /* glsl */`
      uniform vec2 uOwn; varying vec3 vW, vN; varying vec4 vInk; varying vec2 vS; varying vec4 vMore; flat varying float vKind;
      ${AIR_GLSL} ${CLOUD_GLSL} ${SHADE_GLSL} ${NOISE_GLSL} ${LAMP_GLSL} ${LIT_GLSL}
      #ifdef MANY
        #define TOWNLIGHT 1.0
      #else
        #define TOWNLIGHT uOwn.y
      #endif
      // a soft-edged line where x is near 0, w wide, that melts away when it's thinner than a dot
      float line(float x, float w, float px) { return smoothstep(w + px, w - px, abs(x)) * clamp(w * 2.0 / max(px, 1e-4), 0.0, 1.0); }
      float box2(vec2 p, vec2 h, vec2 px) { vec2 d = smoothstep(h + px, h - px, abs(p)); return d.x * d.y; }
      void main() {
        vec3 n = normalize(vN), eye = uCamPos - vW; float far = length(eye); eye /= far;
        vec3 c = vInk.rgb, glow = vec3(0.0); float ao = vInk.a, shine = 0.0, gloss = 24.0, metal = 0.0, seed = vMore.y, high = vMore.x, on = lampsOn();
        vec2 s = vS, px = fwidth(vS) * 0.75 + 1e-5; float fine = clamp(1.6 - max(px.x, px.y) * 1.6, 0.0, 1.0);
        // big soft blotches and streaks: paint, not plastic
        vec2 q = vec2(dot(vW.xz, vec2(0.8, 0.6)), vW.y);
        float blot = n21(q * 0.11 + seed * 7.0), blot2 = n21(q * vec2(0.45, 0.16) + 11.0), grit = n21(vS * 2.3 + seed * 19.0);
        int k = int(vKind + 0.5);
        if (k == 1 || k == 2) { // walls with windows: s.x counts windows, s.y storeys
          vec2 cell = floor(s), f = fract(s) - 0.5; float r = h21(cell + floor(seed * 57.0) * 3.1), r2 = h21(cell * 1.7 + 9.0 + seed * 31.0);
          vec2 m = s * vec2(2.9, 3.0), mpx = px * vec2(2.9, 3.0);
          float up = step(0.0, s.y);
          if (k == 1) { // plaster between timbers, on a stone foot
            float stone = 1.0 - smoothstep(0.35, 0.40, s.y);
            float beams = max(line(fract(s.y) - 0.03, 0.05, px.y), line(abs(f.x) - 0.5, 0.045, px.x));
            float brace = line(abs(f.x) * 0.9 + f.y * 0.55 - 0.44, 0.035, px.x + px.y) * step(0.45, r2) * step(0.36, abs(f.x));
            beams = max(beams, brace) * (1.0 - stone);
            vec3 st = vec3(0.23, 0.21, 0.19) * (0.7 + 0.6 * h21(floor(m * vec2(0.9, 1.5) + vec2(floor(m.y * 1.5) * 0.5, 0.0))));
            c = mix(c * (0.84 + 0.3 * blot2), st, stone);
            c = mix(c, vec3(0.055, 0.036, 0.024), beams * 0.92);
          } else {        // big square stones
            float row = floor(m.y * 0.9); vec2 b = vec2(m.x * 0.5 + 0.5 * mod(row, 2.0), m.y * 0.9), e = abs(fract(b) - 0.5);
            c *= mix(1.0, (0.80 + 0.42 * h21(floor(b) + 5.0)) * (1.0 - 0.45 * max(line(e.y - 0.5, 0.05, mpx.y * 0.9), line(e.x - 0.5, 0.028, mpx.x * 0.5))), fine);
          }
          // the windows, most of them there; one in the middle of the ground floor may be a door
          float has = step(k == 1 ? 0.16 : 0.42, r) * up, door = step(cell.y, 0.5) * step(0.72, r2) * up;
          vec2 at = door > 0.5 ? f + vec2(0.0, 0.17) : f - vec2(0.0, 0.06), size = door > 0.5 ? vec2(0.2, 0.33) : (k == 1 ? vec2(0.19, 0.21) : vec2(0.13, 0.27));
          float arch = k == 2 ? max(0.0, at.y - size.y + 0.13) : 0.0; vec2 a2 = vec2(at.x * (1.0 + arch * arch * 22.0), at.y);
          float frame = box2(a2, size + vec2(0.05, 0.045), px), pane = box2(a2, size, px); has = max(has, door);
          float bars = max(line(at.x, 0.016, px.x), line(at.y, 0.016, px.y)) * (1.0 - door);
          c = mix(c, k == 1 ? vec3(0.07, 0.045, 0.03) : c * 1.5, frame * has);
          vec3 glass = door > 0.5 ? vec3(0.10, 0.045, 0.02) : mix(vec3(0.015, 0.02, 0.03), skyAt(reflect(-eye, n)) * 0.42, 0.5);
          float lit = step(1.0 - on * (0.30 + 0.35 * h21(vec2(seed * 91.0, 3.0))), h21(cell * 2.3 + seed * 77.0)) * (door > 0.5 ? 0.0 : 1.0);
          float shutter = k == 1 ? box2(vec2(abs(at.x) - 0.30, at.y), vec2(0.075, 0.21), px) * step(0.35, h21(vec2(seed * 13.0, 1.0))) * (1.0 - door) : 0.0;
          c = mix(c, mix(vec3(0.05, 0.10, 0.12), vec3(0.16, 0.04, 0.025), step(0.5, h21(vec2(seed * 29.0, 7.0)))), shutter * has * 0.9);
          c = mix(c, glass, pane * has);
          glow += LAMP * lit * has * pane * (1.0 - bars * 0.75) * on * (1.5 + 2.2 * r2) * (0.75 + 0.5 * smoothstep(-0.25, 0.1, -at.y));
          // a lit window throws a little light on the wall round it
          glow += LAMP * c * lit * has * on * exp(-dot(at, at) * 14.0) * 1.1;
          ao *= 1.0 - 0.25 * frame * has * (1.0 - pane);
        } else if (k == 0) { // stone
          float row = floor(s.y * 0.95); vec2 b = vec2(s.x * 0.52 + 0.5 * mod(row, 2.0), s.y * 0.95), e = abs(fract(b) - 0.5);
          c *= mix(1.0, (0.80 + 0.42 * h21(floor(b) + 5.0)) * (1.0 - 0.42 * max(line(e.y - 0.5, 0.05, px.y * 0.95), line(e.x - 0.5, 0.028, px.x * 0.52))), fine);
        } else if (k == 3 || k == 4 || k == 5) { // tiles, slates, thatch: rows up the roof
          float rows = k == 3 ? 1.7 : k == 4 ? 1.5 : 0.7, row = floor(s.y * rows), fy = fract(s.y * rows);
          vec2 t = vec2(s.x * (k == 3 ? 1.9 : 1.2) + 0.5 * mod(row, 2.0), row); float one = h21(floor(t) + seed * 31.0);
          float near = clamp(1.4 - max(px.y * rows, px.x * 1.9) * 1.7, 0.0, 1.0);
          float patches = n21(s * vec2(0.45, 0.8) + seed * 40.0);
          c *= 0.72 + 0.34 * patches + 0.22 * h21(vec2(row, seed * 9.0)) * clamp(1.5 - px.y * rows, 0.0, 1.0);
          if (k == 5) c *= 0.85 + 0.35 * n21(vec2(s.x * 5.0, s.y * 0.6));
          else { c *= mix(1.0, 0.72 + 0.55 * one, near); c *= 1.0 - 0.45 * near * smoothstep(0.35, 0.0, fy); if (k == 3) c *= mix(1.0, 0.75 + 0.5 * abs(sin(t.x * 3.1416)), near); }
          c = mix(c, vec3(0.055, 0.07, 0.025), smoothstep(0.62, 0.9, blot * 0.6 + patches * 0.5) * 0.55 * (1.0 - vMore.z)); // moss
          shine = k == 5 ? 0.0 : 0.10; gloss = 18.0;
        } else if (k == 6) { // planks
          float b = floor(s.x * 2.2 + 0.3); c *= mix(1.0, 0.72 + 0.5 * h21(vec2(b, seed * 13.0)), fine) * (1.0 - 0.5 * fine * line(fract(s.x * 2.2 + 0.3) - 0.5, 0.0, 0.1)); c *= 0.8 + 0.4 * n21(s * vec2(6.0, 0.5));
        } else if (k == 7) { metal = 1.0; gloss = 60.0; c *= 0.8 + 0.35 * blot2; }
        else if (k == 9) { // rock: beds and cracks
          float bed = n21(vec2(vW.y * 0.32 + blot * 2.0, seed * 9.0)); c *= 0.62 + 0.5 * bed + 0.3 * n21(q * vec2(0.9, 0.35)); 
          c = mix(c, vec3(0.06, 0.09, 0.03), smoothstep(0.55, 0.85, n.y + 0.35 * blot - 0.1) * 0.75 * (1.0 - vMore.z));
        } else if (k == 10) { float g = n21(vW.xz * 0.35) * 0.6 + n21(vW.xz * 1.3 + vW.y) * 0.4; c *= 0.55 + 0.9 * g; }
        else if (k == 12) { float str = step(0.5, fract(s.x * 0.5)); c = mix(c, vec3(0.62, 0.56, 0.44), str * vMore.w * 4.0 > 0.5 ? 0.85 : 0.0); }
        else if (k == 16) { metal = 0.55; gloss = 90.0; n = normalize(n + vec3(n21(vW.xz * 0.6 + uTime * 0.3) - 0.5, 0.0, n21(vW.zx * 0.6 - uTime * 0.25) - 0.5) * 0.12); }
        else if (k == 13) c *= 0.7 + 0.5 * n21(vW.xz * 0.4);
        if (k != 8 && k != 11) {
          // years of rain: darker streaks from above, damp and green at the foot
          if (k < 3) { c *= 0.80 + 0.36 * blot2 * (0.6 + 0.4 * blot); c = mix(c, c * vec3(0.50, 0.55, 0.36), smoothstep(3.2, 0.0, high + blot * 2.0) * 0.6); }
          c *= 0.88 + 0.22 * blot;
          float sn = vMore.z * smoothstep(0.30, 0.62, n.y + 0.22 * (blot2 - 0.5)); c = mix(c, vec3(0.60, 0.65, 0.73) * (0.88 + 0.16 * blot), sn); metal *= 1.0 - sn;
        }
        float foot = 1.0 - 0.5 * exp(-max(high, 0.0) * 0.45) * step(k == 8 || k == 11 ? 2.0 : 0.0, 1.0); ao *= foot;
        float sh = cloudShade(vW) * placeShade(vW, n);
        vec3 H = normalize(eye + uSun); float sp = pow(max(dot(n, H), 0.0), gloss) * max(dot(n, uSun), 0.0);
        vec3 col;
        if (k == 8) { // crystal: light from inside, brighter through its thin edges and along its length
          float rim = pow(1.0 - abs(dot(n, eye)), 1.6), vein = n21(vec2(s.x * 0.5 + seed * 9.0, s.y * 0.09 - uTime * 0.05)), beat = 0.85 + 0.15 * sin(uTime * 0.9 + seed * 40.0 + s.y * 0.05);
          float facet = 0.55 + 0.45 * dot(n, normalize(vec3(0.4, 0.75, 0.35)));
          vec3 pure = c * c / max(max(c.r, c.g), max(c.b, 1e-3)); // its own colour, deeper
          col = c * litBy(n, 1.0, sh) * 0.55 + mix(c, pure, 0.8) * beat * (0.45 + 1.0 * vein * facet + 1.3 * rim) * mix(1.0, 0.62, uNight) * (0.4 + 2.4 * vMore.w) + skyAt(reflect(-eye, n)) * (0.08 + 0.30 * rim) + uSunCol * pow(max(dot(n, H), 0.0), 90.0) * sh * 2.0;
        } else if (k == 11) col = c * litBy(n, 1.0, sh) * 0.6 + c * on * (3.0 + 5.0 * vMore.w);
        else {
          col = c * litBy(n, ao, sh);
          vec3 F = mix(vec3(shine), c, metal);
          col = mix(col, col * 0.45 + skyAt(reflect(-eye, n)) * c * 0.75 * ao, metal) + F * uSunCol * sp * sh * mix(1.0, 2.2, metal);
          // the glow of the street lamps on whatever stands in the street
          col += c * LAMP * on * 0.55 * exp(-max(high, 0.0) * 0.22) * (0.35 + 0.65 * n21(vW.xz * 0.09 + 3.0)) * TOWNLIGHT * (1.0 - max(n.y, 0.0) * 0.6);
          col += glow;
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

// the ground of the towns (places-towns.js paints the picture it reads): cobbled streets, trodden earth, gardens, the dark
// at the foot of the walls, and pools of lamplight. A cloth laid over the land, drawn before the buildings.
export function groundPaint(tex, cells) {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, uTown: { value: tex }, uCells: { value: cells }, uCell: { value: new THREE.Vector2() }, uEarth: { value: new THREE.Color() }, uCobble: { value: new THREE.Color() }, uSnowy: { value: 0 } },
    depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
    vertexShader: /* glsl */`
      varying vec3 vW, vN; varying vec2 vUv; uniform vec3 uCamPos;
      void main() { vUv = uv; vN = normal; vec4 o = modelMatrix * vec4(position, 1.0); vW = o.xyz;
        gl_Position = projectionMatrix * viewMatrix * o;
        // lay it just over the land, whatever shape the land is drawn with from here
        vec3 e = uCamPos - o.xyz; float d = length(e); vec4 q = projectionMatrix * viewMatrix * vec4(o.xyz + e / d * min(d * 0.3, 2.5 + d * 0.006), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }`,
    fragmentShader: /* glsl */`
      varying vec3 vW, vN; varying vec2 vUv; uniform sampler2D uTown; uniform vec2 uCells, uCell; uniform vec3 uEarth, uCobble; uniform float uSnowy;
      ${AIR_GLSL} ${CLOUD_GLSL} ${SHADE_GLSL} ${NOISE_GLSL} ${LAMP_GLSL} ${LIT_GLSL}
      void main() {
        vec2 u = clamp(vUv, 0.004, 0.996), a = (uCell + u) / uCells; vec2 ddx = dFdx(vUv) / uCells, ddy = dFdy(vUv) / uCells;
        vec4 t = textureGrad(uTown, vec2(a.x, a.y * 0.5), ddx, ddy * vec2(1.0, 0.5)), t2 = textureGrad(uTown, vec2(a.x, a.y * 0.5 + 0.5), ddx, ddy * vec2(1.0, 0.5));
        float px = length(fwidth(vW.xz)), fine = clamp(1.5 - px * 0.9, 0.0, 1.0), g1 = n21(vW.xz * 0.13), g2 = n21(vW.xz * 0.7);
        float street = smoothstep(0.25, 0.6, t.r + (g2 - 0.5) * 0.25), yard = smoothstep(0.12, 0.75, t.g + (g1 - 0.5) * 0.5 + (g2 - 0.5) * 0.2) * 0.8;
        vec2 cb = vW.xz * 0.9; float stone = h21(floor(cb + vec2(0.5 * mod(floor(cb.y), 2.0), 0.0)));
        vec3 c = mix(uEarth * (0.7 + 0.6 * g1), uCobble * (0.72 + 0.35 * g1) * mix(1.0, 0.72 + 0.5 * stone, fine), street);
        float bed = smoothstep(0.1, 0.3, t2.g) * (1.0 - street), rows = 0.5 + 0.5 * sin(dot(vW.xz, vec2(cos(t2.g * 9.0), sin(t2.g * 9.0))) * 3.4);
        c = mix(c, mix(vec3(0.085, 0.055, 0.032), mix(vec3(0.05, 0.12, 0.025), vec3(0.16, 0.17, 0.04), fract(t2.g * 7.0)), mix(0.55, rows, fine)), bed);
        c = mix(c, vec3(0.60, 0.65, 0.72), uSnowy * (1.0 - street * 0.55) * (0.65 + 0.35 * g1));
        float cover = max(max(street, yard), bed) , dark = 1.0 - 0.62 * min(t.b * 1.15, 1.0);
        vec3 n = normalize(vN); float sh = cloudShade(vW) * placeShade(vW, vec3(0.0, 1.0, 0.0)); vec3 col = c * litBy(n, 1.0, sh);
        col += mix(vec3(0.07, 0.065, 0.05), c, cover) * LAMP * lampsOn() * t2.r * t2.r * 2.6;
        float k = smoothstep(0.0, 0.03, min(min(vUv.x, vUv.y), min(1.0 - vUv.x, 1.0 - vUv.y)));
        gl_FragColor = vec4((col * cover * dark + (1.0 - cover) * vec3(0.07, 0.065, 0.05) * LAMP * lampsOn() * t2.r * t2.r * 2.6) * k, mix(1.0, (1.0 - cover) * dark, k));
      }`,
  });
}
