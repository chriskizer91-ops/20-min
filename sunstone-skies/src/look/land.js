// land.js: Aethermoor itself, land and water. The land is Chris's own 3D Aethermoor (the Tidemark world, from the
// Thariea-system-maps repository), at half its size: 23 x 15 km, with peaks near 1,360 m. tools/land/bake.py works out
// what lies between his squares (gullies, cliffs, dunes, beds) and land-data.js reads that.
//   makeLand(renderer) -> { group, update(camera, dt), quality }   quality: 'high', 'medium' or 'low'
//   heightAt(x, z)  metres above the sea (below it: negative; on a lake or river, its water)
//   groundAt(x, z)  the same without the water       waterAt(x, z)  the water's level, or null on dry ground
//   kindAt(x, z)    0 sea .. 12 snow (KINDS)         LAND_GLSL, LAND_SUN_GLSL  the land for other shaders (land-glsl.js)
//
// How it's drawn: squares of 32 x 32 cells, small near the camera and twice as big every time the distance doubles, out
// to the horizon. The corners take their height from the land's numbers on the graphics card, and glide into the next
// coarser square's shape before it takes over, so nothing pops and nothing cracks. Colour and light are land-glsl.js.
import * as THREE from 'three';
import { U } from './light.js';
import { quad } from './quad.js';
import { loadLand, bounds, GRID } from './land-data.js';
import { LAND_GLSL, GROUND_GLSL } from './land-glsl.js';
import { makeTiles } from './land-tiles.js';
import { makeWaves } from './sea.js';
export { MAP, KINDS, heightAt, groundAt, waterAt, kindAt } from './land-data.js';
export { LAND_GLSL, LAND_SUN_GLSL } from './land-glsl.js';

const N = 32, LEVELS = 10, SIDE = N * GRID.cell; // cells a side, sizes of square, metres a side of the smallest
const REACH = { high: 1900, medium: 1200, low: 900 }; // metres the smallest squares reach
for (const k of ['uLandH', 'uLandL', 'uLandSun']) U[k] = { value: null };

const ints = (data, w, h, format, type, internal) => {
  const t = new THREE.DataTexture(data, w, h, format, type); t.internalFormat = internal; t.unpackAlignment = 1;
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t;
};
const target = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, ...o });

// the pictures the shaders need, worked out from the baked numbers on the graphics card
function makePictures(renderer, { heights, kinds, levels, traces }) {
  const W = GRID.w, H = GRID.h, w2 = W / 2, h2 = H / 2, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  U.uLandH.value = ints(heights, W, H, THREE.RedIntegerFormat, THREE.ShortType, 'R16I'); U.uLandH.value.unpackAlignment = 2;
  U.uLandL.value = ints(levels, w2, h2, THREE.RedIntegerFormat, THREE.ShortType, 'R16I'); U.uLandL.value.unpackAlignment = 2;
  const uK = { value: ints(kinds, W, H, THREE.RedIntegerFormat, THREE.UnsignedByteType, 'R8UI') }, uT = { value: new THREE.DataTexture(traces, w2, h2) }; uT.value.needsUpdate = true;
  const own = { uLandH: U.uLandH, uLandL: U.uLandL, uLandSun: { value: null }, uK, uT };
  const kindsAt = 'uniform highp usampler2D uK; int kind(ivec2 p) { return int(texelFetch(uK, clamp(p, ivec2(0), ivec2(' + (W - 1) + ',' + (H - 1) + ')), 0).r); }';
  // slopes, how deep the water is (below nothing: how high the ground is over it), beach
  const shape = target(W, H, { type: THREE.HalfFloatType, anisotropy: aniso });
  const A = quad(`${LAND_GLSL} ${kindsAt} void main() { ivec2 p = ivec2(gl_FragCoord.xy);
      #define AT(x, y) landCell(clamp(p + ivec2(x, y), ivec2(0), ivec2(${W - 1}, ${H - 1})))
      float a = AT(-1, -1), b = AT(0, -1), c = AT(1, -1), d = AT(-1, 0), e = AT(1, 0), f = AT(-1, 1), g = AT(0, 1), h = AT(1, 1);
      vec2 s = vec2((c + 2.0 * e + h) - (a + 2.0 * d + f), (f + 2.0 * g + h) - (a + 2.0 * b + c)) / ${(8 * GRID.cell).toFixed(1)};
      float sand = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) sand += kind(p + ivec2(x, y)) == 8 ? 1.0 / 9.0 : 0.0;
      gl_FragColor = vec4(s, landWater(vec2(p) * ${GRID.cell.toFixed(1)} + vec2(${GRID.x0.toFixed(1)}, ${GRID.z0.toFixed(1)})) - AT(0, 0), sand); }`, own);
  A.draw(renderer, shape);
  // where water runs, scree, the shore, and how much of the sky each place sees
  const half = target(w2, h2, { anisotropy: aniso });
  const B = quad(`${LAND_GLSL} uniform sampler2D uT; void main() { ivec2 p = ivec2(gl_FragCoord.xy), q = p * 2; float h0 = max(landCell(q), 0.0), sum = 0.0;
      for (int k = 0; k < 8; k++) { float a = (float(k) + 0.25) * 0.7853982; vec2 d = vec2(cos(a), sin(a)); float t = 0.0;
        for (int i = 0; i < 5; i++) { float r = 3.0 * pow(2.15, float(i)); t = max(t, (landCell(q + ivec2(d * r)) - h0) / (r * ${GRID.cell.toFixed(1)})); }
        sum += 1.0 - t / sqrt(1.0 + t * t); }
      float a1 = 0.0, a2 = 0.0; for (int k = 0; k < 8; k++) { float a = float(k) * 0.7853982; vec2 d = vec2(cos(a), sin(a)); a1 += max(landCell(q + ivec2(d * 3.5)), 0.0); a2 += max(landCell(q + ivec2(d * 10.0)), 0.0); }
      float crest = clamp(0.5 + (h0 - a1 / 8.0) / 28.0 * 1.3 + (h0 - a2 / 8.0) / 80.0 * 1.1, 0.0, 1.0); // hollows darker, crests lighter
      gl_FragColor = vec4(texelFetch(uT, p, 0).rgb, pow(sum / 8.0, 1.1) * (0.52 + 0.60 * crest)); }`, own);
  B.draw(renderer, half);
  // what grows or lies there, two pictures of four kinds
  const wild = [0, 1].map((i) => { const t = target(w2, h2, { anisotropy: aniso }); const q = quad(`${kindsAt} void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 2; vec4 s = vec4(0.0); float n = 0.0;
      for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { int k = kind(p + ivec2(x, y)); float w = float(3 - abs(x)) * float(3 - abs(y)); n += w;
        s += w * ${i ? 'vec4(k == 9, k == 10, k == 11, k == 12)' : 'vec4(k == 3, k == 4, k == 6, k == 7)'}; }
      gl_FragColor = s / n; }`, own); q.draw(renderer, t); q.material.dispose(); return t; });
  uK.value.dispose(); uT.value.dispose(); A.material.dispose(); B.material.dispose();
  return { uShape: { value: shape.texture }, uTraces: { value: half.texture }, uWildA: { value: wild[0].texture }, uWildB: { value: wild[1].texture } };
}

// The mountains' shade: for every 16 m, how high above the ground it reaches (below nothing: it's in the sun, by that
// much), and how far off what throws it is. Looking twice as far in each round, eleven rounds see 25 km. Made again
// only when the sun has moved.
function makeShade(renderer) {
  const w = GRID.w / 2, h = GRID.h / 2, o = { type: THREE.HalfFloatType, format: THREE.RGFormat, minFilter: THREE.LinearFilter, generateMipmaps: false }, two = [target(w, h, o), target(w, h, o)];
  const Q = quad(`${LAND_GLSL} uniform sampler2D uWas; uniform vec3 uTo; uniform float uFar; uniform bool uFirst;
    float top(vec2 xz) { return max(landHeight(xz), 0.0); }
    void main() { vec2 xz = gl_FragCoord.xy * ${(GRID.cell * 2).toFixed(1)} + vec2(${(GRID.x0 - GRID.cell).toFixed(1)}, ${(GRID.z0 - GRID.cell).toFixed(1)}), q = xz + uTo.xz * uFar; float here = top(xz), there = top(q);
      if (uFirst) { gl_FragColor = vec4(there - here - uFar * uTo.y, uFar, 0.0, 1.0); return; }
      vec2 a = texelFetch(uWas, ivec2(gl_FragCoord.xy), 0).rg, b = textureLod(uWas, landUvHalf(q), 0.0).rg; vec2 e = abs(q); if (e.x > ${(-GRID.x0).toFixed(1)} || e.y > ${(-GRID.z0).toFixed(1)}) b.r = -1000.0;
      b = vec2(b.r + there - here - uFar * uTo.y, b.g + uFar); gl_FragColor = vec4(a.r >= b.r ? a : b, 0.0, 1.0); }`,
  { uLandH: U.uLandH, uLandL: U.uLandL, uLandSun: { value: null }, uWas: { value: null }, uTo: { value: new THREE.Vector3() }, uFar: { value: 12 }, uFirst: { value: true } });
  const last = new THREE.Vector3(), u = Q.material.uniforms;
  return () => {
    const s = U.uSun.value; if (last.angleTo(s) < 0.004 && last.lengthSq()) return;
    last.copy(s); const flat = Math.max(Math.hypot(s.x, s.z), 1e-3); u.uTo.value.set(s.x / flat, Math.max(s.y, 0.01) / flat, s.z / flat);
    let a = 0; u.uFirst.value = true; u.uFar.value = 12;
    for (let i = 0; i < 12; i++) { u.uWas.value = two[1 - a].texture; Q.draw(renderer, two[a]); if (i) u.uFar.value *= 2; u.uFirst.value = false; a = 1 - a; }
    U.uLandSun.value = two[1 - a].texture;
  };
}

// a square of n x n cells, a corner's place counted in cells of the finest kind of its size (0..N)
function sheet(n) {
  const at = new Float32Array((n + 1) * (n + 1) * 2), ix = []; let k = 0;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { at[k++] = i * N / n; at[k++] = j * N / n; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * (n + 1) + i; ix.push(o, o + n + 1, o + 1, o + 1, o + n + 1, o + n + 2); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * (n + 1) * 3), 3)); g.setAttribute('aAt', new THREE.BufferAttribute(at, 2)); g.setIndex(ix);
  return g;
}

export async function makeLand(renderer) {
  const data = await loadLand();
  const pictures = makePictures(renderer, data), shade = makeShade(renderer), waves = makeWaves(renderer);
  const uniforms = { ...U, ...pictures, uTiles: { value: makeTiles(renderer, matchMedia('(pointer: coarse)').matches ? 512 : 1024) }, uWaves: { value: waves.texture }, uEye: { value: new THREE.Vector3() }, uReach: { value: REACH.high } };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: `${LAND_GLSL}
    attribute vec2 aAt; attribute vec4 aSquare; varying vec3 vW; uniform vec3 uEye; uniform float uReach; // aSquare: its corner, metres a cell, its size's number
    float top(vec2 xz) { return max(landHeight(xz), landWater(xz)); }
    void main() {
      float cell = aSquare.z; vec2 xz = aSquare.xy + aAt * cell; float y = top(xz);
      // towards the end of its reach each corner glides to where the next bigger squares have it
      float far = uReach * exp2(aSquare.w), k = smoothstep(0.91, 0.99, length(vec3(xz.x - uEye.x, uEye.y, xz.y - uEye.z)) / far);
      vec2 odd = mod(aAt, 2.0); if (k > 0.0 && odd.x + odd.y > 0.0) { vec2 d = vec2(odd.x, -odd.y) * cell; if (odd.x < 0.5) d = vec2(0.0, cell); y = mix(y, 0.5 * (top(xz - d) + top(xz + d)), k); }
      vW = vec3(xz.x, y, xz.y); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    }`,
  fragmentShader: `${GROUND_GLSL}
    void main() { vec3 e = uCamPos - vW; float d = length(e); gl_FragColor = vec4(min(landLight(vW, e / d, d), vec3(400.0)), 1.0); }` });
  // two sheets: a fine one for land, and a coarse one for open water, which is flat
  const MAX = 900, group = new THREE.Group(); group.name = 'land';
  const meshes = [sheet(N), sheet(4)].map((g) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aSquare', a); g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; group.add(m); return { m, g, a };
  });

  // how low and high each square of each size is
  const small = bounds(N), tree = [small];
  for (let l = 1; l < LEVELS; l++) {
    const p = tree[l - 1], w = Math.ceil(p.w / 2), h = Math.ceil(p.h / 2), q = { w, h, lo: new Float32Array(w * h).fill(1e9), hi: new Float32Array(w * h).fill(-1e9) };
    for (let j = 0; j < p.h; j++) for (let i = 0; i < p.w; i++) { const o = (j >> 1) * w + (i >> 1), s = j * p.w + i; q.lo[o] = Math.min(q.lo[o], p.lo[s]); q.hi[o] = Math.max(q.hi[o], p.hi[s]); }
    tree.push(q);
  }
  const frustum = new THREE.Frustum(), M = new THREE.Matrix4(), box = new THREE.Box3(), eye = uniforms.uEye.value;
  const S = { group, quality: 'high', material: mat, squares: 0,
    update(camera) {
      shade(); waves.update(U.uTime.value);
      camera.updateMatrixWorld(); const c = camera.matrixWorld.elements, reach = uniforms.uReach.value = REACH[S.quality] ?? REACH.high;
      eye.set(c[12], Math.max(0, c[13] - near(c[12], c[14])) * 0.85, c[14]);
      M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(M);
      const n = [0, 0], put = (l, i, j, flat) => { const { a } = meshes[flat ? 1 : 0], k = n[flat ? 1 : 0]++, s = GRID.cell * 2 ** l; if (k < MAX) a.array.set([GRID.x0 + i * SIDE * 2 ** l, GRID.z0 + j * SIDE * 2 ** l, s, l], k * 4); };
      const within = (l, i, j, r) => { const s = SIDE * 2 ** l, x = GRID.x0 + i * s, z = GRID.z0 + j * s, dx = Math.max(x - eye.x, 0, eye.x - x - s), dz = Math.max(z - eye.z, 0, eye.z - z - s); return dx * dx + dz * dz + eye.y * eye.y < r * r; };
      const visit = (l, i, j) => {
        const s = SIDE * 2 ** l, x = GRID.x0 + i * s, z = GRID.z0 + j * s, T = tree[l], inside = i >= 0 && j >= 0 && i < T.w && j < T.h, lo = inside ? Math.min(T.lo[j * T.w + i], 0) : 0, hi = inside ? Math.max(T.hi[j * T.w + i], 0) : 0;
        box.min.set(x, lo, z); box.max.set(x + s, hi, z + s); if (!frustum.intersectsBox(box)) return;
        const flat = hi <= 0;
        if (l === 0 || !within(l, i, j, reach * 2 ** (l - 1))) { put(l, i, j, flat); return; }
        // nearest first, so what's behind is left undrawn
        const mx = eye.x > x + s / 2 ? 1 : 0, mz = eye.z > z + s / 2 ? 1 : 0;
        for (const [a, b] of [[mx, mz], [1 - mx, mz], [mx, 1 - mz], [1 - mx, 1 - mz]]) visit(l - 1, i * 2 + a, j * 2 + b);
      };
      const L = LEVELS - 1; for (const [i, j] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) visit(L, i, j);
      meshes.forEach(({ g, a }, i) => { g.instanceCount = Math.min(n[i], MAX); a.clearUpdateRanges(); a.addUpdateRange(0, g.instanceCount * 4); a.needsUpdate = true; });
      S.squares = n[0] + n[1];
    } };
  // the highest ground about a point, roughly
  const near = (x, z) => { const i = Math.floor((x - GRID.x0) / SIDE), j = Math.floor((z - GRID.z0) / SIDE); return i < 0 || j < 0 || i >= small.w || j >= small.h ? 0 : Math.max(0, small.hi[j * small.w + i]); };
  return S;
}
