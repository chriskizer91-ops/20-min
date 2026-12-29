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
  const over = quad(`varying vec2 vUv; uniform sampler2D uSrc; ${AIR_GLSL} ${CLOUD_GLSL} ${DEPTH_GLSL} ${SHADE_GLSL}
    void main() { float d = depthAt(vUv); vec3 c = texture2D(uSrc, vUv).rgb;
      if (d < 1.0) c = shadeIn(c, vUv, viewDist(d));
      if (d < 1.0) c = withAir(c, worldAt(vUv, d));
      vec4 q = texture2D(uCloudTex, vUv); c = c * q.a + q.rgb;
      gl_FragColor = vec4(c, 1.0); gl_FragDepth = d; }`, { ...U, ...shade.uniforms, uSrc: { value: null } }, { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth });

  // the sheets a picture is drawn on, w x h dots. (Many pictures added up smooth their own edges)
  function sheets(w, h) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    const samples = S.quality === 'low' || (S.sub && S.sub.n >= 8) ? 0 : 4, k = `${w}x${h}x${samples}`;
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
    over.material.uniforms.uSrc.value = solid.texture; over.draw(renderer, light);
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
