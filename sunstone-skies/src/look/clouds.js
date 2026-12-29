// clouds.js: the clouds. A stand-in for now: a clear sky.
//   render({ camera, depth, quality, sub })  draws them into U.uCloudTex (rgb: their light, a: how much of what's behind comes through)
//   shadowAt(p), densityAt(p)                for the game: how much sun reaches a point, and how thick the cloud is there
import * as THREE from 'three';
import { U } from './light.js';

U.uCloudTex = { value: null }; U.uCloudDist = { value: null }; U.uCloudShadow = { value: null }; U.uCloudBox = { value: new THREE.Vector4(0, 0, 1 / 40000, 0) };
const one = (v) => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; };

export const CLOUD_GLSL = /* glsl */`
  #ifndef CLOUDS
  #define CLOUDS
  uniform sampler2D uCloudTex, uCloudDist, uCloudShadow; uniform vec4 uCloudBox;
  // how much of the sun reaches a point under the clouds
  float cloudShade(vec3 w) { return texture2D(uCloudShadow, ((w.xz - uSun.xz / max(uSun.y, 0.05) * w.y) - uCloudBox.xy) * uCloudBox.z + 0.5).r; }
  // the light of a glowing or smoky thing (drawn after the clouds) after the clouds in front of it; uv: on the screen
  float cloudVeil(vec2 uv, float dist) { float T = texture2D(uCloudTex, uv).a, d = texture2D(uCloudDist, uv).r; return mix(1.0, T, smoothstep(d * 0.8, d * 1.2, dist)); }
  #endif
`;
export function makeClouds() {
  U.uCloudTex.value = one([0, 0, 0, 255]); U.uCloudDist.value = one([255, 255, 255, 255]); U.uCloudShadow.value = one([255, 255, 255, 255]);
  return { update() {}, resize() {}, render() {}, shadowAt: () => 1, densityAt: () => 0 };
}
