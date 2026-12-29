// stage.js: how a picture is made, in this order:
//   1. everything solid (layer 0), in linear light, with its depth
//   2. the clouds, drawn against that depth (clouds.js)
//   3. the air laid over what's far, then the clouds over that; the depth is carried along
//   4. what glows or smokes (layer FX): shots, fire, smoke, wakes. They can read the solid things' depth (uDepth) to
//      fade softly where they touch, and lay the air and the clouds over themselves (withAir, cloudVeil)
//   5. the lens (lens.js)
// Everything transparent belongs on layer FX, or the clouds behind it are drawn over it.
//
// Between 1 and 3, the shade in corners and creases is worked out from the depth (ao.js) and laid on in 3.
// For films and photos one picture can be the sum of many (film.js): `sub` says which one is being drawn.
//
// quality: 'high', 'medium' or 'low'; every shader can read it as U.uQuality (2, 1, 0), and onQuality(fn) tells the
// rest. picture('auto' | 'high' | 'medium' | 'low') is what the player chose; on auto, pace.js brings it down if the
// computer can't keep up. The picture may be drawn a little smaller than the screen, never larger (pace.js).
import * as THREE from 'three';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';
import { quad } from './quad.js';
import { makeShade, SHADE_GLSL } from './ao.js';
import { makePace } from './pace.js';
import { makeFilm } from './film.js';

U.uQuality = { value: 2 };

export const FX = 1;
// depth to world position, for any shader over the whole picture (needs ...U)
export const DEPTH_GLSL = /* glsl */`
  #ifndef DEPTHS
  #define DEPTHS
  uniform highp sampler2D uDepth; uniform mat4 uInvViewProj; uniform vec2 uRes, uNearFar;
  float depthAt(vec2 uv) { return texture2D(uDepth, uv).r; }                       // as stored, 1 is the sky
  vec3 worldAt(vec2 uv, float d) { vec4 p = uInvViewProj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  float viewDist(float d) { return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - (d * 2.0 - 1.0) * (uNearFar.y - uNearFar.x)); } // metres in front of the camera
  // 0 where a glowing or smoky dot touches something solid, 1 when it's \`soft\` metres clear of it (in a fragment shader)
  float softEdge(float soft) { return clamp((viewDist(depthAt(gl_FragCoord.xy / uRes)) - viewDist(gl_FragCoord.z)) / soft, 0.0, 1.0); }
  #endif
`;

const TIERS = { high: 2, medium: 1, low: 0 };

export function makeStage(renderer, scene, camera, { clouds, lens }) {
  let solid = null, light = null, kind = '', scaleWas = 0;
  const told = [], mark = (name) => S.probe?.mark(name);
  // `off`: parts left out for the speed test (clouds, shade, lens). `probe`: its clock (speed.js)
  const S = { quality: 'high', sub: null, off: {}, probe: null, busy: false, held: false, shade: 1, get light() { return light; }, get solid() { return solid; }, get scale() { return pace.scale; }, pace: null };
  const shade = makeShade(renderer);
  // A dot on the edge of a thing holds some of it and some of what's far behind, but only one depth. With the air of
  // that one depth on both, every ridge and sail before the haze would have a dark line round it. So such a dot is
  // taken apart: how much of the near one, how much of the far one, each with its own air. And they're put together
  // as they will look, not as light: a rope over half a dot of dazzling sky should be half as dark, not hardly seen.
  const over = quad(`varying vec2 vUv; uniform sampler2D uSrc; uniform float uMixed, uExposure; ${AIR_GLSL} ${CLOUD_GLSL} ${DEPTH_GLSL} ${SHADE_GLSL}
    vec3 src(vec2 uv) { return textureLod(uSrc, uv, 0.0).rgb; }
    float deep(vec2 uv) { return textureLod(uDepth, uv, 0.0).r; }
    vec3 aired(vec3 c, vec2 uv, float d) { return d < 1.0 ? withAir(shadeIn(c, uv, viewDist(d)), worldAt(uv, d)) : c; }
    float big(vec3 c) { return max(c.r, max(c.g, c.b)); }
    vec3 both(vec3 far, vec3 near, float a) { float g = uExposure * 0.6; vec3 y = mix(far / (1.0 + big(far) * g), near / (1.0 + big(near) * g), a); return y / max(1.0 - big(y) * g, 1e-3); }
    // how much of the far one there is at most in a rope's dot: as much as its colour allows
    float share(vec3 c, vec3 F) { vec3 r = c / max(F, vec3(1e-5)); return clamp(min(r.r, min(r.g, r.b)) * 0.9, 0.0, 0.8); }
    bool beyond(vec2 uv, float zn) { float e = deep(uv); return e >= 1.0 || viewDist(e) > zn * 1.25 + 300.0; }
    void main() { float d = deep(vUv); vec3 c = src(vUv); vec2 px = 1.0 / uRes, un = vUv, uf = vUv; float dn = d, df = d; bool two = false, thin = false;
      if (uMixed > 0.5) {
        for (int i = 0; i < 4; i++) { vec2 q = vUv + px * (i < 2 ? vec2(float(i * 2 - 1), 0.0) : vec2(0.0, float(i * 2 - 5))); float e = deep(q); if (e < dn) { dn = e; un = q; } if (e > df) { df = e; uf = q; } }
        float zn = viewDist(dn), zf = df < 1.0 ? viewDist(df) : 1e6; two = zf > 1200.0 && zf > zn * 1.25;
        if (two) { // is the near one a rope, with the far one on both its sides?
          vec2 x = vec2(px.x, 0.0), y = vec2(0.0, px.y);
          if (d < 1.0 && viewDist(d) < zn * 1.25) { thin = (beyond(vUv - x, zn) && beyond(vUv + x, zn)) || (beyond(vUv - y, zn) && beyond(vUv + y, zn)); un = vUv; dn = d; if (!thin) { vec2 o = 2.0 * vUv - uf; if (!beyond(o, zn)) { un = o; dn = deep(o); } } }
          else { thin = beyond(2.0 * un - vUv, zn); vec2 o = 2.0 * vUv - un; if (beyond(o, zn)) { uf = o; df = deep(o); } } } }
      if (two) { vec3 N = src(un), F = src(uf); float a;
        if (un == vUv) { a = 1.0 - share(c, F); c = both(aired(F, uf, df), aired(max(c - F * (1.0 - a), 0.0) / a, un, dn), a); }
        else { if (thin) { float s = share(N, F); N = max(N - F * s, 0.0) / (1.0 - s); } vec3 q = N - F; a = clamp(dot(c - F, q) / max(dot(q, q), 1e-7), 0.0, 1.0);
          c = max(both(aired(F, uf, df), aired(N, un, dn), a) + (c - mix(F, N, a)) * airTo(worldAt(un, dn)).a, 0.0); } }
      else if (uMixed > 0.5 && d >= 1.0) { // open sky, but a little darker than on both sides: a rope that missed the middle
        vec3 F = max(min(src(vUv - vec2(px.x, 0.0)), src(vUv + vec2(px.x, 0.0))), min(src(vUv - vec2(0.0, px.y)), src(vUv + vec2(0.0, px.y)))); float a = 1.0 - big(c) / max(big(F), 1e-5); if (a > 0.04) c = both(F, max(c - F * (1.0 - a), 0.0), a); }
      else c = aired(c, vUv, d);
      vec4 q = cloudsOver(vUv, d < 1.0 ? length(worldAt(vUv, d) - uCamPos) : 1e5); c = c * q.a + q.rgb;
      gl_FragColor = vec4(c, 1.0); gl_FragDepth = d; }`, { ...U, ...shade.uniforms, uSrc: { value: null }, uMixed: { value: 1 } }, { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth });

  // the sheets a picture is drawn on, w x h dots. (Many pictures added up smooth their own edges)
  function sheets(w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    const samples = S.sub && S.sub.n >= 8 ? 0 : S.quality === 'low' ? 2 : 4, k = `${w}x${h}x${samples}`;
    if (k === kind) return;
    kind = k; solid?.depthTexture.dispose(); solid?.dispose(); light?.dispose();
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    solid = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthTexture, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    light = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    U.uRes.value.set(w, h); shade.resize(w, h); clouds.resize(w, h); lens.resize(w, h);
  }
  S.sheets = sheets;
  // the screen's size in dots; how many of them are drawn is up to pace.js
  S.resize = (w, h) => { pace.screen(w, h); if (!S.busy) sheets(...pace.size()); };
  S.onQuality = (fn) => { told.push(fn); fn(S.quality); };
  S.setQuality = (q) => { if (!(q in TIERS)) return; const same = q === S.quality; S.quality = q; U.uQuality.value = TIERS[q]; if (same) return; for (const fn of told) fn(q); if (!S.busy) sheets(...pace.size()); };
  S.picture = (want) => pace.set(want);
  S.smear = (k) => { lens.smear = k; }; // a hint of motion blur on what's far (0: none)
  const pace = S.pace = makePace(S);

  // glowing dots are sized in dots of the picture, so they have to know how tall it is
  function dots() {
    const scale = solid.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)); camera.userData.pixelScale = scale;
    if (Math.abs(scale - scaleWas) < scaleWas * 0.002) return;
    scaleWas = scale; scene.traverse((o) => { const u = o.material?.uniforms?.uScale; if (u) u.value = scale; });
  }
  // everything up to the finished light (S.light). The camera's own matrices are used as they are
  S.draw = () => {
    camera.updateMatrixWorld(); U.uCamPos.value.setFromMatrixPosition(camera.matrixWorld); dots();
    U.uNearFar.value.set(camera.near, camera.far);
    U.uInvViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    const auto = renderer.autoClear;
    mark('things');
    U.uDepth.value = null; // it's being drawn into
    camera.layers.set(0); renderer.autoClear = true; renderer.setRenderTarget(solid); renderer.render(scene, camera);
    renderer.setRenderTarget(null); U.uDepth.value = solid.depthTexture;
    mark('clouds');
    if (!S.off.clouds) clouds.render({ camera, depth: solid.depthTexture, quality: S.quality, sub: S.sub });
    mark('shade');
    shade.render(solid.depthTexture, camera, { quality: S.quality, sub: S.sub, amount: S.off.shade ? 0 : S.shade });
    mark('air');
    over.u.uSrc.value = solid.texture; over.u.uMixed.value = solid.samples ? 1 : 0; over.draw(renderer, light);
    mark('glow');
    camera.layers.set(FX); renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(light); renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = true; renderer.autoClear = auto; camera.layers.set(0); renderer.setRenderTarget(null);
  };
  // draw one picture to `target` (null: the screen)
  S.render = (target = null) => {
    if (S.busy || S.held) return; // a finished picture is being made, or stands on the screen (the photo camera)
    const timed = !target && !S.probe && !S.sub; if (timed) pace.beat(performance.now());
    if (S.sub) sheets(solid.width, solid.height);
    S.draw(); mark('lens');
    lens.plain = !!S.off.lens;
    lens.render(light.texture, target, { camera, depth: solid.depthTexture, sub: S.sub });
    mark(null); if (timed) pace.done(performance.now() - (document.timeline?.currentTime ?? performance.now()));
  };
  Object.assign(S, makeFilm(S, { renderer, scene, camera, lens, sheets, size: () => pace.size() }));
  return S;
}
