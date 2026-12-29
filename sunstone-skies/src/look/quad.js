// quad.js: a shader over the whole picture. quad(fragment, uniforms, options) -> { material, draw(renderer, target) }
import * as THREE from 'three';

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export function quad(fragmentShader, uniforms = {}, options = {}) {
  const material = new THREE.ShaderMaterial({
    uniforms, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', ...options,
  });
  const mesh = new THREE.Mesh(geo, material); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  return {
    material, mesh,
    draw(renderer, target = null, clear = false) {
      const was = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = clear;
      renderer.setRenderTarget(target); renderer.render(scene, cam); renderer.setRenderTarget(was); renderer.autoClear = auto;
    },
  };
}
