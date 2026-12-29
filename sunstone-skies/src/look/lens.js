// lens.js: from light to a picture: brightness, glow, the way bright light rolls off, colour, softer corners. A
// stand-in for now. render(tex, target) takes the finished light (linear) and draws the picture (sRGB) to the screen.
import * as THREE from 'three';
import { U } from './light.js';
import { quad } from './quad.js';

export function makeLens(renderer) {
  const Q = quad(`uniform sampler2D uSrc; uniform float uExposure, uContrast, uSat; uniform vec3 uShade; varying vec2 vUv;
    vec3 aces(vec3 x) { x *= 0.6; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main() { vec3 c = aces(texture2D(uSrc, vUv).rgb * uExposure);
      gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)), 1.0); }`, { ...U, uSrc: { value: null } });
  return { resize() {}, render(tex, target = null) { Q.material.uniforms.uSrc.value = tex; Q.draw(renderer, target); } };
}
