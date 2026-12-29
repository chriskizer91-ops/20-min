// air.js: the sky, and the air between the eye and everything else. AIR_GLSL is for any shader that needs either: put
// ...U among its uniforms (light.js) and use
//   vec3 skyAt(vec3 dir)                the sky's light from a direction (without the sun's disc)
//   vec3 withAir(vec3 col, vec3 world)  a thing's light after the air between it and the camera: hazier when far or low
import * as THREE from 'three';
import { U } from './light.js';

export const AIR_GLSL = /* glsl */`
  #ifndef AIR
  #define AIR
  uniform vec3 uSun, uSunCol, uAmbUp, uAmbDn, uZenith, uHorizon, uGlow, uAir, uCamPos; uniform float uAirDist, uNight, uStorm, uTime;
  vec3 skyAt(vec3 d) {
    float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
    vec3 c = mix(uHorizon, uZenith, 1.0 - exp(-h * 4.2));
    float low = exp(-h * 5.0);
    c += uGlow * (pow(s, 6.0) * 0.45 * low + pow(s, 48.0) * 0.45 + pow(s, 400.0) * 1.2);
    return c;
  }
  vec4 airTo(vec3 w) {
    vec3 v = w - uCamPos; float d = length(v); vec3 n = v / max(d, 1e-3);
    // thinner with height: the average along the way, a scale height of 1500 m
    float a = max(uCamPos.y, 0.0) / 1500.0, b = max(w.y, 0.0) / 1500.0, k = abs(b - a) < 1e-3 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a);
    float T = exp(-d / uAirDist * k);
    float s = max(dot(n, uSun), 0.0);
    vec3 c = mix(uAir, uHorizon, 0.5) + uGlow * (pow(s, 5.0) * 0.4 + pow(s, 24.0) * 0.4);
    return vec4(c * (1.0 - T), T);
  }
  vec3 withAir(vec3 col, vec3 w) { vec4 a = airTo(w); return col * a.a + a.rgb; }
  #endif
`;

// The sky itself: a ball round the camera, drawn behind everything
export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { ...U },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vDir; ${AIR_GLSL}
      void main() { vec3 d = normalize(vDir); float s = dot(d, uSun);
        gl_FragColor = vec4(skyAt(d) + uSunCol * smoothstep(0.99985, 0.9999, s) * 14.0, 1.0); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  m.frustumCulled = false; m.renderOrder = -10; m.name = 'sky';
  return m;
}

// The light of the whole sky as the ships' brass and glass see it: made again when the light has changed
export function makeReflections(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer), box = new THREE.Scene(); box.add(makeSky());
  let rt = null;
  return { update() { const next = pmrem.fromScene(box, 0.02, 0.1, 10); scene.environment = next.texture; scene.environmentIntensity = 0.9; rt?.dispose(); rt = next; } };
}
