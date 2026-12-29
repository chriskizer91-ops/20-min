// places-woods.js: the trees. Ten kinds are grown leaf by leaf when the game opens and each has its picture taken from five
// heights (colour, and which way every leaf faces), and the woods are those pictures, standing where Aethermoor's own map
// of the ground says there's forest, turned to the eye and lit like everything else. Near the eye every tree is there;
// further off fewer and larger ones stand for them, growing in and out so slowly that nothing pops, until only the land's
// own painted woods are left.
//   makeWoods(renderer, { clear, extra }) -> { group, update(camera), shadow(), quality }
//   clear(x, z, r): true where nothing may grow      extra: trees by hand, [[x, z, size, kind, colour, foot], ...]
import * as THREE from 'three';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';
import { SHADE_GLSL } from './places-shade.js';
import { LIT_GLSL, NOISE_GLSL } from './places-paint.js';
import { heightAt, kindAt, MAP } from './land.js';
import { dice, hash, packed } from './places-mason.js';

export const TREE = { oak: 0, ash: 1, birch: 2, round: 3, spruce: 4, fir: 5, scots: 6, palm: 7, dead: 8, bush: 9 };
const KINDS = 10, PITCH = [0, 22, 45, 68, 90], CELL = 256, HALF = 0.62, TAU = Math.PI * 2;

// ---------- growing one tree, 1 high: leaves as little diamonds, wood as thin prisms ----------
function grow(kind) {
  const r = dice(kind * 97 + 31), P = [], N = [], C = [];
  const face = (a, b, c, d, n, k, ao) => { for (const p of [a, b, c, a, c, d]) { P.push(...p); N.push(...n); C.push(k[0], k[1], k[2], ao); } };
  const wood = (a, b, r0, r1, k = [0.30, 0.22, 0.15]) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), u = new THREE.Vector3(d.z, 0, -d.x); if (u.lengthSq() < 1e-6) u.set(1, 0, 0); u.normalize(); const w = new THREE.Vector3().crossVectors(d, u).normalize();
    for (let i = 0; i < 5; i++) { const g = i / 5 * TAU, h = (i + 1) / 5 * TAU, q = (t, o, rr) => [o[0] + (u.x * Math.cos(t) + w.x * Math.sin(t)) * rr, o[1] + (u.y * Math.cos(t) + w.y * Math.sin(t)) * rr, o[2] + (u.z * Math.cos(t) + w.z * Math.sin(t)) * rr], m = (g + h) / 2; face(q(g, a, r0), q(h, a, r0), q(h, b, r1), q(g, b, r1), [u.x * Math.cos(m) + w.x * Math.sin(m), 0.1, u.z * Math.cos(m) + w.z * Math.sin(m)], k, 0.8); } };
  const leaf = (x, y, z, s, n, tone, ao) => { const a = r() * TAU, b = (r() - 0.5) * 1.6, ux = Math.cos(a) * s, uz = Math.sin(a) * s, uy = b * s * 0.5, wx = -Math.sin(a) * s * 0.55, wz = Math.cos(a) * s * 0.55, wy = (r() - 0.3) * s * 0.8; face([x - ux, y - uy, z - uz], [x + wx, y + wy, z + wz], [x + ux, y + uy, z + uz], [x - wx, y - wy, z - wz], n, [tone, tone * (0.97 + r() * 0.06), tone * 0.92], ao); };
  // a puff of leaves: most near its skin; darker inside, underneath and towards the middle of the tree
  const puff = (cx, cy, cz, R, n, s, squash = 0.8, mid = [0, 0.6, 0]) => { const tone0 = 0.78 + r() * 0.26; for (let i = 0; i < n; i++) { const u = r() * 2 - 1, a = r() * TAU, q = Math.sqrt(1 - u * u), rad = R * Math.pow(r(), 0.28), nx = Math.cos(a) * q, nz = Math.sin(a) * q, x = cx + nx * rad, y = cy + u * rad * squash, z = cz + nz * rad;
    const ox = x - mid[0], oy = y - mid[1], oz = z - mid[2], ol = Math.hypot(ox, oy, oz) || 1, m = [nx * 0.62 + ox / ol * 0.5, u * 0.62 + oy / ol * 0.5 + 0.12, nz * 0.62 + oz / ol * 0.5], l = Math.hypot(...m) || 1; leaf(x, y, z, s * (0.7 + r() * 0.6), m.map((v) => v / l), tone0 * (0.85 + r() * 0.3), Math.min(1, 0.22 + 0.5 * Math.pow(rad / R, 2.5) + 0.34 * (u * 0.5 + 0.5))); } };
  if (kind <= TREE.round) {
    const [W, H0, nP, pr, sq] = [[0.47, 0.34, 21, 0.19, 0.70], [0.30, 0.28, 17, 0.17, 0.85], [0.25, 0.24, 21, 0.125, 0.85], [0.40, 0.26, 15, 0.20, 0.78]][kind], top = [0.9, 0.97, 0.97, 0.9][kind];
    const bark = kind === 2 ? [0.72, 0.70, 0.66] : [0.26, 0.20, 0.14]; wood([0, 0, 0], [0.01, 0.5, 0], kind === 0 ? 0.045 : 0.026, 0.02, bark);
    for (let i = 0; i < nP; i++) { const t = (i + 0.5) / nP, a = i * 2.39996 + r() * 0.5, y = H0 + (top - H0) * t, belly = Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.80 * t)), kind === 0 ? 0.55 : 0.75), q = W * belly * (0.45 + 0.62 * r()), R = pr * (0.55 + r() * 0.75) * (1 - 0.2 * t), x = Math.cos(a) * q, z = Math.sin(a) * q; wood([0, Math.max(0.2, y - 0.22), 0], [x * 0.8, y - 0.02, z * 0.8], 0.013, 0.005, bark); puff(x, y - R * 0.15, z, R, Math.round(210 * (0.4 + R / pr * 0.7)), 0.017, sq, [0, H0 + 0.24, 0]); }
    puff(0, 0.58, 0, W * 0.5, 240, 0.02, 1.1, [0, 0.55, 0]);
  } else if (kind <= TREE.fir) { // boughs in tiers, drooping, their tips turned up
    const W = kind === TREE.spruce ? 0.235 : 0.17, tiers = 19; wood([0, 0, 0], [0, 0.97, 0], 0.02, 0.003, [0.22, 0.16, 0.11]);
    for (let t = 0; t < tiers; t++) { const f = t / (tiers - 1), y = 0.09 + f * 0.86, R = W * Math.pow(1 - f, 0.86) * (0.86 + 0.28 * r()) + 0.012, k = Math.max(5, Math.round(13 * (1 - f * 0.65)));
      for (let i = 0; i < k; i++) { const a = (i + r() * 0.6 + t * 0.37) / k * TAU, L = R * (0.75 + 0.45 * r()), tone = 0.72 + r() * 0.4, m = 15; for (let j = 0; j < m; j++) { const s = (j + r()) / m, sag = -0.055 * s * (1 - f * 0.5) + 0.03 * s * s * s, wd = 0.05 * (1 - s * 0.75) * (1.2 - f * 0.5), o = (r() - 0.5) * 2, x = Math.cos(a) * L * s - Math.sin(a) * wd * o, z = Math.sin(a) * L * s + Math.cos(a) * wd * o; const nn = [Math.cos(a) * 0.72 - Math.sin(a) * o * 0.35, 0.62, Math.sin(a) * 0.72 + Math.cos(a) * o * 0.35], l = Math.hypot(...nn); leaf(x, y + sag - Math.abs(o) * 0.012, z, 0.017 * (1.1 - f * 0.35), nn.map((v) => v / l), tone * (0.8 + 0.35 * s), Math.min(1, 0.18 + 0.82 * Math.pow(s, 1.3)) * (0.7 + 0.3 * f)); } } }
  } else if (kind === TREE.scots) { wood([0, 0, 0], [0.03, 0.62, 0.01], 0.022, 0.013, [0.42, 0.24, 0.14]); for (let i = 0; i < 14; i++) { const a = i * 2.4, y = 0.52 + 0.42 * (i / 14), q = 0.24 * Math.sin(Math.PI * (0.25 + 0.7 * i / 14)) * (0.6 + r() * 0.6), x = Math.cos(a) * q, z = Math.sin(a) * q; wood([0.02, y - 0.12, 0], [x, y, z], 0.01, 0.004, [0.42, 0.24, 0.14]); puff(x, y + 0.01, z, 0.12 * (0.8 + r() * 0.5), 190, 0.014, 0.5, [0, 0.62, 0]); } }
  else if (kind === TREE.palm) { let x = 0; for (let i = 0; i < 8; i++) { wood([x, i * 0.1, 0], [x + 0.012, (i + 1) * 0.1, 0], 0.026 - i * 0.0014, 0.0246 - i * 0.0014, [0.42, 0.32, 0.22]); x += 0.012; } for (let i = 0; i < 17; i++) { const a = i / 17 * TAU + r() * 0.2, L = 0.34 + r() * 0.08, up = 0.10 + r() * 0.12; for (let j = 0; j < 44; j++) { const s = (j + 0.5) / 44, y = 0.8 + up * Math.sin(s * 2.4) - 0.34 * s * s, sd = j % 2 ? 1 : -1, w = 0.075 * Math.sin(Math.PI * Math.min(1, s * 0.9 + 0.12)); const px = x + Math.cos(a) * L * s, pz = Math.sin(a) * L * s; face([px, y, pz], [px + Math.cos(a) * 0.012, y, pz + Math.sin(a) * 0.012], [px + Math.cos(a) * 0.05 - Math.sin(a) * w * sd, y - w * 0.6, pz + Math.sin(a) * 0.05 + Math.cos(a) * w * sd], [px + Math.cos(a) * 0.04 - Math.sin(a) * w * sd, y - w * 0.62, pz + Math.sin(a) * 0.04 + Math.cos(a) * w * sd], [Math.cos(a) * 0.45 * s, 0.85, Math.sin(a) * 0.45 * s], [0.85, 0.9, 0.7], 0.5 + 0.5 * s); } } }
  else if (kind === TREE.dead) { const k = [0.40, 0.36, 0.32], limb = (p, a, tilt, L, w, n) => { const q = [p[0] + Math.sin(a) * Math.sin(tilt) * L, p[1] + Math.cos(tilt) * L, p[2] + Math.cos(a) * Math.sin(tilt) * L]; wood(p, q, w, w * 0.6, k); if (n) for (let i = 0; i < 3; i++) limb(q, a + (r() - 0.5) * 3.4, Math.min(1.5, tilt * 0.6 + r() * 0.8), L * (0.55 + r() * 0.25), w * 0.58, n - 1); }; limb([0, 0, 0], 0, 0.05, 0.34, 0.034, 4); }
  else for (let i = 0; i < 9; i++) { const a = i * 2.4, q = 0.26 * Math.sqrt(i / 9); puff(Math.cos(a) * q, 0.22 + 0.12 * r(), Math.sin(a) * q, 0.2, 190, 0.026, 0.8, [0, 0.1, 0]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('ink', new THREE.Float32BufferAttribute(C, 4)); return g;
}

// ---------- their pictures: one sheet of colours, one of which way things face (and how deep in the leaves they are) ----------
function portraits(renderer) {
  const W = KINDS * CELL, H = PITCH.length * CELL, sheet = () => new THREE.WebGLRenderTarget(W, H, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  const colour = sheet(), facing = sheet(), cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 0.1, 10), scene = new THREE.Scene(), was = renderer.getRenderTarget(), auto = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uWay: { value: 0 } }, vertexShader: 'attribute vec4 ink; varying vec4 vI; varying vec3 vN; void main() { vI = ink; vN = mat3(viewMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uWay; varying vec4 vI; varying vec3 vN; void main() { gl_FragColor = uWay < 0.5 ? vec4(sqrt(vI.rgb), 1.0) : vec4(normalize(vN) * 0.5 + 0.5, vI.a); }' });
  renderer.autoClear = false; const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.frustumCulled = false; scene.add(mesh);
  for (const rt of [colour, facing]) { rt.scissorTest = true; mat.uniforms.uWay.value = rt === facing ? 1 : 0; if (rt === colour) renderer.setClearColor(new THREE.Color(0.9, 0.9, 0.87), 0); else renderer.setClearColor(new THREE.Color(0.5, 0.75, 0.9), 0.7); }
  for (let k = 0; k < KINDS; k++) { mesh.geometry = grow(k);
    PITCH.forEach((deg, j) => { const e = deg * Math.PI / 180; cam.position.set(0, 0.5 + Math.sin(e) * 4, Math.cos(e) * 4); cam.up.set(0, Math.cos(e), -Math.sin(e)); cam.lookAt(0, 0.5, 0); cam.updateMatrixWorld();
      for (const rt of [colour, facing]) { mat.uniforms.uWay.value = rt === facing ? 1 : 0; if (rt === colour) renderer.setClearColor(new THREE.Color(0.9, 0.9, 0.87), 0); else renderer.setClearColor(new THREE.Color(0.5, 0.75, 0.9), 0.7); rt.viewport.set(k * CELL, j * CELL, CELL, CELL); rt.scissor.set(k * CELL, j * CELL, CELL, CELL); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); } });
    mesh.geometry.dispose(); }
  renderer.setRenderTarget(was); renderer.setClearColor(cc, ca); renderer.autoClear = auto; mat.dispose();
  return { colour: colour.texture, facing: facing.texture };
}

// ---------- the material ----------
// Ships fly at least 100 m up and the camera is above them, so no tree is seen from nearer than about 60 m.
const FULL = 1250, FAR = 4600, THIN = 2.2, SHADOWS = 1700; // metres: every tree is there up to FULL, then they thin out (THIN: how fast); the last ones go at FAR
const paint = (sheets, depth) => new THREE.ShaderMaterial({
  uniforms: { ...U, uInk: { value: sheets.colour }, uFacing: { value: sheets.facing }, uEye: { value: new THREE.Vector3() }, uReach: { value: new THREE.Vector2(FULL, FAR) } }, defines: depth ? { DEPTH: 1 } : {}, colorWrite: !depth, alphaToCoverage: !depth,
  vertexShader: /* glsl */`
    attribute vec4 iAt, iTint; attribute float iRank; uniform vec3 uEye; uniform vec2 uReach; ${AIR_GLSL} ${CLOUD_GLSL} ${SHADE_GLSL}
    varying vec2 vP; varying vec3 vTint, vRight, vUp, vOut, vW; flat varying vec3 vCell; varying float vSh, vSnow, vNear;
    void main() {
      float d = distance(uEye, iAt.xyz), dense = min(1.4, pow(uReach.x / d, ${THIN.toFixed(2)})) * smoothstep(uReach.y, uReach.y * 0.72, d), here = smoothstep(iRank, iRank * 1.35 + 0.012, dense);
      float k = floor(iTint.a * 255.0 + 0.5), snow = step(31.5, k); k -= snow * 32.0;
      float H = iAt.w * here * (0.55 + 0.45 * here) * clamp(pow(max(dense, 0.02), -0.33), 1.0, 1.75); vec3 mid = iAt.xyz + vec3(0.0, H * 0.5 - 0.4, 0.0);
      #ifdef DEPTH
        vec3 to = uSun; H *= smoothstep(${SHADOWS.toFixed(1)}, ${(SHADOWS * 0.74).toFixed(1)}, d);
      #else
        vec3 to = normalize(cameraPosition - mid);
      #endif
      float el = degrees(asin(clamp(to.y, 0.0, 1.0))); vCell.x = k; vCell.y = el < 22.0 ? 0.0 : el < 45.0 ? 1.0 : el < 68.0 ? 2.0 : 3.0; vCell.z = smoothstep(0.15, 0.85, (el - vCell.y * 22.5) / 22.5);
      vec3 right = normalize(vec3(to.z, 0.0, -to.x) + vec3(1e-4, 0.0, 0.0)), up = cross(to, right);
      float flipX = fract(iAt.x * 0.37) < 0.5 ? -1.0 : 1.0; vP = vec2(position.x * flipX, position.y); vRight = right * flipX; vUp = up; vOut = to; vTint = iTint.rgb * iTint.rgb; vSnow = snow;
      vec3 p = mid + (right * position.x * (0.84 + 0.34 * fract(iAt.x * 1.37)) + up * position.y) * H * ${HALF.toFixed(3)}; float hi = position.y * 0.5 + 0.5; p.xz += vec2(0.9, 0.5) * sin(uTime * 1.1 + iAt.x * 0.05 + iAt.z * 0.03) * 0.012 * H * hi * hi;
      vW = p; vec4 q = viewMatrix * vec4(p, 1.0);
      #ifndef DEPTH
        // how much sun gets to its foot and to its top (measured a little towards the sun, clear of the tree itself)
        vec3 c = mid + vec3(0.0, H * (hi - 0.5) * 0.8, 0.0); vSh = cloudShade(mid) * placeShade(c + uSun * H * 0.42, vec3(0.0)); q.z += H * 0.3;
        vNear = smoothstep(0.7, 1.7, distance(cameraPosition, mid) / H); // one right in front of the eye melts away
        vec4 o = projectionMatrix * viewMatrix * vec4(p, 1.0), z = projectionMatrix * q; o.z = z.z / z.w * o.w; gl_Position = o;
      #else
        gl_Position = projectionMatrix * q;
      #endif
      if (here <= 0.0 || H < 0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`,
  fragmentShader: /* glsl */`
    varying vec2 vP; varying vec3 vTint, vRight, vUp, vOut, vW; flat varying vec3 vCell; varying float vSh, vSnow, vNear; uniform sampler2D uInk, uFacing;
    ${AIR_GLSL} ${NOISE_GLSL} ${LIT_GLSL}
    void main() {
      vec2 u = clamp(vP * 0.5 + 0.5, 0.008, 0.992), a = (vec2(vCell.x, vCell.y) + u) * vec2(${(1 / KINDS).toFixed(5)}, ${(1 / PITCH.length).toFixed(5)}), b = a + vec2(0.0, ${(1 / PITCH.length).toFixed(5)});
      vec4 c = mix(texture2D(uInk, a), texture2D(uInk, b), vCell.z);
      #ifdef DEPTH
        if (c.a < 0.4) discard; gl_FragColor = vec4(1.0);
      #else
        float px = max(fwidth(vP.x), fwidth(vP.y)), cut = mix(0.45, 0.26, clamp(px * 8.0, 0.0, 1.0)), al = clamp((c.a - cut) / max(fwidth(c.a), 0.12) + 0.5, 0.0, 1.0) * vNear; if (al < 0.05) discard;
        vec4 f = mix(texture2D(uFacing, a), texture2D(uFacing, b), vCell.z); vec3 m = f.xyz * 2.0 - 1.0, n = normalize(vRight * m.x + vUp * m.y + vOut * m.z);
        vec3 k = c.rgb * c.rgb * vTint; float ao = mix(0.35, 1.0, f.a) * mix(0.7, 1.0, smoothstep(-1.0, 0.5, vP.y)); k = mix(k, k * vec3(1.18, 1.10, 0.72), 0.4 * f.a);
        k = mix(k, vec3(0.60, 0.66, 0.74), vSnow * smoothstep(0.35, 0.8, n.y + 0.35 * (c.r - 0.75)) * 0.75);
        k = mix(k, vec3(dot(k, vec3(0.3, 0.5, 0.2))), uNight * 0.5); vec3 v = -vOut; float back = pow(max(dot(v, uSun), 0.0), 3.0);
        vec3 col = k * (litBy(n, ao, vSh * mix(0.55, 1.0, f.a)) + uAmbUp * ao * 0.45) + k * vec3(1.25, 1.05, 0.45) * uSunCol * vSh * f.a * (0.10 + 0.55 * back);
        gl_FragColor = vec4(col, al);
      #endif
    }`,
});

// ---------- where they stand ----------
const GREENS = [0x55702c, 0x486528, 0x62782f, 0x3e5a28, 0x6f7f34, 0x52692c], GOLD = [0xb08a30, 0xa86c26, 0x96461f, 0xb59a3c], BLOSSOM = [0xe0a0b4, 0xc894d0, 0xe8b8c0, 0xb48ad0], PINE = [0x47684a, 0x50724c, 0x3f5e46, 0x5c7a48, 0x486a56], DRY = [0x8a8444, 0x7a7a40, 0x9a8c50];
// quick dice for a spot: whole numbers in, 0..1 out; and soft noise made of them
const dot = (a, b, k) => { let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(k, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h = Math.imul(h ^ (h >>> 15), 2654435761); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, z, s, k) => { const u = x / s, v = z / s, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, f = a * a * (3 - 2 * a), g = b * b * (3 - 2 * b); return (dot(i, j, k) * (1 - f) + dot(i + 1, j, k) * f) * (1 - g) + (dot(i, j + 1, k) * (1 - f) + dot(i + 1, j + 1, k) * f) * g; };
const pick = (a, h) => a[Math.floor(h * a.length * 0.9999)];
const STEP = 11.5, SMALL = 960, BIG = 1920, NEAR = 1850, ROWS = 14; // ROWS: how much of a patch is planted in one picture
const denseAt = (d) => Math.min(1, Math.pow(FULL / Math.max(1, d), THIN)), CUT = denseAt(NEAR);
// what grows at a spot, or null: [height, kind, colour, snowy]
function treeAt(x, z, h1, h2, h3) {
  const wob = (vn(x, z, 46, 3) - 0.5) * 44, kd = kindAt(x + wob, z - wob); if (kd < 3 || kd === 8) return null;
  const small = vn(x, z, 130, 12), y = heightAt(x, z); if (y < 1.2) return null;
  const like = kd === 3 || kd === 4 ? (small > 0.86 ? 0.25 : 1) : kd === 5 ? (small > 0.70 ? 0.55 : 0.011) : kd === 6 ? 0.02 : kd === 7 ? (small > 0.6 ? 0.22 : 0.04) : kd === 9 ? 0.004 : kd === 10 ? (small > 0.72 ? 0.10 : 0.01) : kd === 11 ? (small > 0.55 && y < 760 ? 0.30 : 0.02) : small > 0.6 && y < 950 ? 0.10 : 0.005;
  if (h1 > like) return null; const steep = Math.hypot(heightAt(x + 9, z) - heightAt(x - 9, z), heightAt(x, z + 9) - heightAt(x, z - 9)) / 18, big = vn(x, z, 620, 11); if (steep > 0.95 + h2 * 0.5) return null;
  const snowy = kd === 12 || (kd === 11 && y > 520) || (kd === 3 && y > 640);
  if (kd === 3 || kd === 11 || kd === 12) { if (kd === 3 && h2 < 0.10 + (big > 0.7 ? 0.15 : 0)) return [13 + h3 * 6, h3 < 0.5 ? TREE.birch : TREE.ash, pick(big > 0.66 ? GOLD : GREENS, h2 * 10 % 1), snowy]; const k = h2 < 0.52 ? TREE.spruce : h2 < 0.86 ? TREE.fir : TREE.scots; return [(kd === 3 ? 19 : 12) + h3 * 10, k, pick(PINE, hash(h2, h3)), snowy]; }
  if (kd === 7) return h2 < 0.5 ? [9 + h3 * 7, TREE.dead, 0x8f8878] : [7 + h3 * 8, h3 < 0.5 ? TREE.round : TREE.bush, pick(DRY, h2 * 7 % 1)];
  if (kd === 9) return h3 < 0.6 ? [5 + h3 * 4, TREE.bush, pick(DRY, h2)] : [11 + h3 * 4, TREE.palm, 0x74823a]; if (kd === 10) return [4 + h3 * 5, TREE.bush, pick(DRY, h2)];
  // the leafy woods: greens, with whole groves turned gold or, here and there, in blossom
  const mood = vn(x, z, 420, 21), home = x < -8300 && z > 5000 ? 0.16 : 0, tint = mood > 0.80 - home && h2 < 0.75 ? pick(BLOSSOM, h3) : mood < 0.23 && h2 < 0.7 ? pick(GOLD, h3) : pick(GREENS, (h2 * 3 + big) % 1);
  return [13 + h3 * 9, h2 < 0.34 ? TREE.oak : h2 < 0.62 ? TREE.round : h2 < 0.86 ? TREE.ash : TREE.birch, tint];
}

export function makeWoods(renderer, { clear = () => false, extra = [] } = {}) {
  const sheets = portraits(renderer), mat = paint(sheets, false), dark = paint(sheets, true), group = new THREE.Group(), chunks = new Map(), jobs = new Map(); group.name = 'woods';
  const corner = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3), index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1), byHand = new Map();
  for (const t of extra) { const k = Math.floor(t[0] / SMALL) + ',' + Math.floor(t[1] / SMALL); if (!byHand.has(k)) byHand.set(k, []); byHand.get(k).push(t); }
  // plants one patch; waits after every ROWS rows, so flying on never makes a picture late
  function* chunk(ci, cj, size) {
    const n = Math.round(size / STEP), list = [], x0 = ci * size, z0 = cj * size, most = size === BIG ? CUT * 1.02 : 1; let lo = 1e9, hi = -1e9;
    const add = (x, z, H, k, tint, snow, rank, up) => { const y = up ?? heightAt(x, z), c = packed(tint), v = 0.80 + 0.36 * hash(x, z, 5), warm = 0.93 + 0.14 * hash(z, x, 6); lo = Math.min(lo, y); hi = Math.max(hi, y + H); list.push([rank, x, y, z, H, Math.min(255, c[0] * v * warm), Math.min(255, c[1] * v), Math.min(255, c[2] * v / warm), k + (snow ? 32 : 0)]); };
    const gi = Math.round(x0 / STEP), gj = Math.round(z0 / STEP);
    for (let j = 0; j < n; j++) { if (j && j % ROWS === 0) yield; for (let i = 0; i < n; i++) { const a = gi + i, b = gj + j, rank = dot(a, b, 1); if (rank > most) continue; const x = (a + 0.5 + (dot(a, b, 2) - 0.5) * 0.95) * STEP, z = (b + 0.5 + (dot(a, b, 3) - 0.5) * 0.95) * STEP; if (Math.abs(x) > MAP.w / 2 || Math.abs(z) > MAP.h / 2) continue; const t = treeAt(x, z, dot(a, b, 4), dot(a, b, 6), dot(a, b, 7)); if (t && !clear(x, z, t[0] * 0.3)) add(x, z, t[0], t[1], t[2], t[3], rank); } }
    const m = size / SMALL; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) for (const t of byHand.get((ci * m + i) + ',' + (cj * m + j)) ?? []) { const rank = hash(t[0], t[1], 1) * 0.5; if (rank < most) add(t[0], t[1], 16 * t[2], t[3] ?? TREE.round, t[4] ?? pick(GREENS, hash(t[1], t[0])), false, rank, t[5]); }
    if (!list.length) return { mesh: null };
    list.sort((p, q) => p[0] - q[0]); const N = list.length, at = new Float32Array(N * 4), tint = new Uint8Array(N * 4), rank = new Float32Array(N); list.forEach((t, i) => { rank[i] = t[0]; at.set([t[1], t[2], t[3], t[4]], i * 4); tint.set(t.slice(5), i * 4); });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', corner); g.setIndex(index); g.setAttribute('iAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 4, true)); g.setAttribute('iRank', new THREE.InstancedBufferAttribute(rank, 1)); g.instanceCount = N;
    g.boundingBox = new THREE.Box3(new THREE.Vector3(x0 - 20, lo, z0 - 20), new THREE.Vector3(x0 + size + 20, hi, z0 + size + 20)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    const mesh = new THREE.Mesh(g, mat); mesh.matrixAutoUpdate = false; mesh.renderOrder = 2; mesh.name = 'trees'; group.add(mesh); return { mesh, rank, box: g.boundingBox };
  }
  const get = (i, j, size, budget) => { const k = size + ':' + i + ',' + j; let c = chunks.get(k); if (!c) { let job = jobs.get(k); if (!job) jobs.set(k, job = chunk(i, j, size)); while (budget.n > 0) { budget.n--; const q = job.next(); if (q.done) { c = q.value; chunks.set(k, c); jobs.delete(k); break; } } } return c; };
  const show = [], was = new THREE.Vector3(1e9, 0, 0); let scale = 1;
  const api = {
    group, sheets, get standing() { return show.reduce((n, c) => n + (c.mesh.visible ? c.mesh.geometry.instanceCount : 0), 0); }, get scale() { return scale; }, set scale(v) { scale = v; was.x = 1e9; mat.uniforms.uReach.value.set(FULL * v, FAR * v); dark.uniforms.uReach.value.set(FULL * v, FAR * v); },
    update(eye) {
      mat.uniforms.uEye.value.copy(eye); dark.uniforms.uEye.value.copy(eye);
      const jump = was.distanceTo(eye) > 900, budget = { n: jump ? 1e9 : 1 }; was.copy(eye); show.length = 0; const far = FAR * scale, split = NEAR * scale;
      const near = (x, z, s) => Math.hypot(Math.max(x - eye.x, 0, eye.x - x - s), Math.max(z - eye.z, 0, eye.z - z - s));
      for (let j = Math.floor((eye.z - far - BIG) / BIG); j <= Math.floor((eye.z + far + BIG) / BIG); j++) for (let i = Math.floor((eye.x - far - BIG) / BIG); i <= Math.floor((eye.x + far + BIG) / BIG); i++) {
        const d = near(i * BIG, j * BIG, BIG); if (d > far + 500 || Math.abs(i * BIG + BIG / 2) > MAP.w / 2 + BIG || Math.abs(j * BIG + BIG / 2) > MAP.h / 2 + BIG) continue;
        // near by: four small patches with every tree, made ready a little before they're needed; until all four are, the big one stays
        let ready = d < split; if (d < split + 450) for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) if (!get(i * 2 + u, j * 2 + v, SMALL, budget)) ready = false;
        if (!ready) { const c = get(i, j, BIG, budget); if (c?.mesh && d < far) show.push(c); continue; }
        for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { const c = get(i * 2 + u, j * 2 + v, SMALL, budget); if (c?.mesh) show.push(c); } }
      for (const c of chunks.values()) if (c.mesh) c.mesh.visible = false;
      for (const c of show) { const b = c.box, d = b.distanceToPoint(eye), most = Math.min(1, Math.pow(FULL * scale / Math.max(1, d), THIN)); let lo = 0, hi = c.rank.length; while (lo < hi) { const m = (lo + hi) >> 1; if (c.rank[m] < most) lo = m + 1; else hi = m; } c.mesh.geometry.instanceCount = lo; c.mesh.visible = lo > 0; }
      if (chunks.size > 420) for (const [k, c] of chunks) { if (chunks.size < 330) break; if (c.mesh && c.box.distanceToPoint(eye) < far + 1500) continue; if (c.mesh) { group.remove(c.mesh); for (const n of ['iAt', 'iTint', 'iRank']) c.mesh.geometry.deleteAttribute(n); c.mesh.geometry.dispose(); } chunks.delete(k); }
    },
    // for the shadows: only the trees close by, by their shapes; hands back how to undo it
    shadow() { const m = group.children.map((c) => [c, c.visible, c.frustumCulled]); for (const [c] of m) { c.material = dark; c.visible = c.visible && c.geometry.boundingBox.distanceToPoint(mat.uniforms.uEye.value) < SHADOWS; c.frustumCulled = false; } return () => { for (const [c, v, f] of m) { c.material = mat; c.visible = v; c.frustumCulled = f; } }; },
  };
  return api;
}
