// minimap-page.js: draws the whole land from straight above, for minimap.mjs
import * as THREE from 'three';
import { U } from '../../src/look/light.js';
import '../../src/look/clouds.js';
import { makeLand, MAP } from '../../src/look/land.js';
import { quad } from '../../src/look/quad.js';

(async () => {
  const W = 3072, H = 2048, renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('canvas'), preserveDrawingBuffer: true }); renderer.setSize(W, H, false);
  const land = await makeLand(renderer), scene = new THREE.Scene(); scene.add(land.group);
  const cam = new THREE.OrthographicCamera(-MAP.w / 2, MAP.w / 2, MAP.h / 2, -MAP.h / 2, 1, 40000); cam.position.set(0, 2500, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  // a clear noon light from the north-west, as maps have it
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; U.uCloudShadow.value = white;
  U.uSun.value.set(-0.62, 0.52, -0.5).normalize(); U.uSunCol.value.set(2.5, 2.25, 1.85); U.uAmbUp.value.set(0.50, 0.60, 0.78); U.uAmbDn.value.set(0.26, 0.26, 0.22);
  U.uZenith.value.set(0.05, 0.14, 0.30); U.uHorizon.value.set(0.3, 0.4, 0.5); U.uGlow.value.set(0, 0, 0); U.uNight.value = 0; U.uStorm.value = 0; U.uTime.value = 30; U.uCamPos.value.set(0, 90000, 0);
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
  land.update(cam, 0); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
  quad(`varying vec2 vUv; uniform sampler2D uT; void main() { vec3 c = texture2D(uT, vUv).rgb * 0.95; c = c / (1.0 + c * 0.45) * 1.25; c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); c = mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 1.08); gl_FragColor = vec4(c, 1.0); }`, { uT: { value: rt.texture } }).draw(renderer);
  window.done = document.querySelector('canvas').toDataURL('image/png');
})().catch((e) => { window.done = 'error ' + (e.stack || e); });
