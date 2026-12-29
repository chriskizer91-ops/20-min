// stage.js: how a picture is made, in this order:
//   1. everything solid (layer 0), in linear light, with its depth
//   2. the clouds, drawn against that depth (clouds.js)
//   3. the air laid over what's far, then the clouds over that; the depth is carried along
//   4. what glows or smokes (layer FX): shots, fire, smoke, wakes. They can read the solid things' depth (uDepth) to
//      fade softly where they touch, and lay the air and the clouds over themselves (withAir, cloudVeil)
//   5. the lens (lens.js)
// Everything transparent belongs on layer FX, or the clouds behind it are drawn over it.
//
// For films (tools/film.mjs, later), one picture can be the sum of many: `sub` says which one is being drawn.
import * as THREE from 'three';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';
import { quad } from './quad.js';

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

export function makeStage(renderer, scene, camera, { clouds, lens }) {
  let solid = null, light = null;
  const S = { quality: 'high', sub: null, scale: 1, get light() { return light; }, get solid() { return solid; } };
  const over = quad(`varying vec2 vUv; uniform sampler2D uSrc; ${AIR_GLSL} ${CLOUD_GLSL} ${DEPTH_GLSL}
    void main() { float d = depthAt(vUv); vec3 c = texture2D(uSrc, vUv).rgb;
      if (d < 1.0) c = withAir(c, worldAt(vUv, d));
      vec4 q = cloudsOver(vUv, d < 1.0 ? length(worldAt(vUv, d) - uCamPos) : 1e5); c = c * q.a + q.rgb;
      gl_FragColor = vec4(c, 1.0); gl_FragDepth = d; }`, { ...U, uSrc: { value: null } }, { depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth });

  S.resize = (w, h) => {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (solid && solid.width === w && solid.height === h) return;
    solid?.dispose(); light?.dispose();
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    solid = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: S.quality === 'low' ? 0 : 4, depthTexture, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    light = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    U.uRes.value.set(w, h); clouds.resize(w, h); lens.resize(w, h);
  };
  // draw one picture to `target` (null: the screen)
  S.render = (target = null) => {
    camera.updateMatrixWorld(); U.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    U.uNearFar.value.set(camera.near, camera.far);
    U.uInvViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    const auto = renderer.autoClear;
    U.uDepth.value = null; // it's being drawn into
    camera.layers.set(0); renderer.autoClear = true; renderer.setRenderTarget(solid); renderer.render(scene, camera);
    U.uDepth.value = solid.depthTexture;
    clouds.render({ camera, depth: solid.depthTexture, quality: S.quality, sub: S.sub });
    over.material.uniforms.uSrc.value = solid.texture; over.draw(renderer, light);
    camera.layers.set(FX); renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(light); renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = true; renderer.autoClear = auto; camera.layers.set(0); renderer.setRenderTarget(null);
    lens.render(light.texture, target);
  };
  return S;
}
