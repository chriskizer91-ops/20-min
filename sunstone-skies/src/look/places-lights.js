// places-lights.js: what glows or drifts round the places (layer FX): lamps in the streets, the shine round crystals and
// lit towers, the altars' tall beams, the lighthouse's turning light, and smoke from the chimneys. Three draws in all.
//   makePlaceLights({ halos: [[x, y, z, colour, size, strength, always]], beams: [...], smokes: [[x, y, z, dice]] })
import * as THREE from 'three';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';
import { DEPTH_GLSL, FX } from './stage.js';
import { LAMP_GLSL, NOISE_GLSL } from './places-paint.js';

const FXMAT = { transparent: true, depthWrite: false, side: THREE.DoubleSide };
const many = (attrs, n) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [k, [a, s]] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), s)); g.instanceCount = n; return g; };
const put = (geo, mat, name, order) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.layers.set(FX); m.renderOrder = order; m.name = name; return m; };
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

export function makePlaceLights({ halos, beams, smokes }) {
  const out = [];
  if (halos.length) out.push(put(many({ iAt: [halos.flatMap((h) => [h[0], h[1], h[2], h[4]]), 4], iTint: [halos.flatMap((h) => [...lin(h[3]), h[5]]), 4], iOn: [halos.map((h) => h[6] ?? 0), 1] }, halos.length), new THREE.ShaderMaterial({ ...FXMAT, blending: THREE.AdditiveBlending, uniforms: { ...U },
    vertexShader: /* glsl */`attribute vec4 iAt, iTint; attribute float iOn; varying vec2 vP; varying vec3 vC; varying float vD; uniform vec2 uRes; ${AIR_GLSL} ${LAMP_GLSL}
      void main() { vec4 v = viewMatrix * vec4(iAt.xyz, 1.0); float d = -v.z, on = mix(lampsOn(), 1.0, iOn * (0.22 + 0.78 * uNight));
        // never smaller than a dot or two, but fainter then
        float px = iAt.w * projectionMatrix[1][1] * uRes.y * 0.5 / max(d, 1.0), least = 2.2 * uRes.y / 1080.0 + 0.6, k = max(least / max(px, 1e-3), 1.0);
        vP = position.xy; vD = length(iAt.xyz - uCamPos); vC = iTint.rgb * iTint.a * on * airTo(iAt.xyz).a / (k * mix(k, 1.0, 0.45)) * (0.93 + 0.07 * sin(uTime * 5.0 + iAt.x)) * smoothstep(9000.0, 5000.0, d * (1.0 - iOn));
        v.xy += position.xy * iAt.w * k; v.z += min(iAt.w * 0.35, d * 0.3); gl_Position = on < 0.004 || d < 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v; }`,
    fragmentShader: /* glsl */`varying vec2 vP; varying vec3 vC; varying float vD; ${AIR_GLSL} ${CLOUD_GLSL} ${DEPTH_GLSL}
      void main() { float r = dot(vP, vP); if (r > 1.0) discard; float f = (1.0 - r) * (1.0 - r); gl_FragColor = vec4(vC * (f * f * 0.55 + 1.6 * exp(-r * 40.0)) * cloudVeil(gl_FragCoord.xy / uRes, vD), 1.0); }` }), 'lamps', 2));
  // iFrom: where and how long; iWay: which way, and how fast it turns; iTint; iWide: at the foot, at the end, by day, and whether it's a sweeping light
  if (beams.length) out.push(put(many({ iFrom: [beams.flatMap((b) => [...b.at, b.long]), 4], iWay: [beams.flatMap((b) => [...b.way, b.spin ?? 0]), 4], iTint: [beams.flatMap((b) => [...lin(b.color), b.power]), 4], iWide: [beams.flatMap((b) => [b.w0, b.w1, b.day, b.spin ? 1 : 0]), 4] }, beams.length), new THREE.ShaderMaterial({ ...FXMAT, blending: THREE.AdditiveBlending, uniforms: { ...U },
    vertexShader: /* glsl */`attribute vec4 iFrom, iWay, iTint, iWide; varying vec2 vP; varying vec3 vC, vW; varying float vSweep; ${AIR_GLSL} ${LAMP_GLSL}
      void main() { float a = uTime * iWay.w, s = sin(a), c = cos(a); vec3 w = iWay.xyz; w.xz = mat2(c, s, -s, c) * w.xz; float t = position.y * 0.5 + 0.5; vec3 p = iFrom.xyz + w * iFrom.w * t, e = iFrom.xyz + w * iFrom.w * mix(0.12, t, iWide.w) - uCamPos;
        vec3 side = normalize(cross(w, e)); p += side * position.x * mix(iWide.x, iWide.y, t); vP = vec2(position.x, t); vW = p; vSweep = iWide.w; float along = dot(normalize(e), -w);
        vC = iTint.rgb * iTint.a * mix(iWide.z, 1.0, mix(lampsOn(), uNight, 0.4)) * mix(1.0, 1.0 + 7.0 * pow(max(along, 0.0), 24.0), iWide.w); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: /* glsl */`varying vec2 vP; varying vec3 vC, vW; varying float vSweep; ${AIR_GLSL} ${CLOUD_GLSL} ${DEPTH_GLSL} ${NOISE_GLSL}
      void main() { float x = abs(vP.x), core = exp(-x * x * 26.0) * 0.8 + exp(-x * x * 4.5) * 0.35; float t = vP.y, fade = mix(smoothstep(0.0, 0.012, t) * pow(1.0 - t, 1.7), smoothstep(0.0, 0.004, t) * pow(1.0 - t, 2.2) * 1.3, vSweep);
        float drift = 0.7 + 0.6 * n21(vec2(vP.x * 2.0 + vW.x * 0.01, t * 34.0 - uTime * 0.35)); core *= smoothstep(1.0, 0.7, x);
        gl_FragColor = vec4(vC * core * fade * mix(drift, 1.0, vSweep) * airTo(vW).a * softEdge(25.0) * cloudVeil(gl_FragCoord.xy / uRes, distance(vW, uCamPos)), 1.0); }` }), 'beams', 1));
  const PUFFS = 11;
  if (smokes.length) out.push(put(many({ iAt: [smokes.flatMap((s) => Array.from({ length: PUFFS }, (_, i) => [s[0], s[1], s[2], (i + s[3]) / PUFFS]).flat()), 4] }, smokes.length * PUFFS), new THREE.ShaderMaterial({ ...FXMAT, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U },
    vertexShader: /* glsl */`attribute vec4 iAt; varying vec2 vP; varying float vA, vN; varying vec3 vW; uniform float uTime; uniform vec3 uCamPos;
      void main() { float t = fract(iAt.w + uTime * 0.035), far = distance(iAt.xyz, uCamPos); vec3 p = iAt.xyz + vec3(0.86, 0.0, 0.5) * (t * 26.0 + t * t * 30.0) + vec3(0.0, 24.0 * sqrt(t), 0.0); p.x += sin(t * 9.0 + iAt.w * 50.0) * 2.0 * t;
        vP = position.xy; vN = fract(iAt.w * 91.7); vA = smoothstep(0.0, 0.08, t) * (1.0 - t) * (1.0 - t) * 0.24 * smoothstep(2600.0, 1500.0, far); vec4 v = viewMatrix * vec4(p, 1.0); v.xy += position.xy * (1.6 + 12.0 * t); vW = p; gl_Position = vA < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v; }`,
    fragmentShader: /* glsl */`varying vec2 vP; varying float vA, vN; varying vec3 vW; ${AIR_GLSL} ${CLOUD_GLSL} ${DEPTH_GLSL} ${NOISE_GLSL}
      void main() { float r = dot(vP, vP); if (r > 1.0) discard; float a = vA * (1.0 - r) * (0.55 + 0.9 * n21(vP * 2.2 + vN * 30.0)) * softEdge(3.0) * cloudVeil(gl_FragCoord.xy / uRes, distance(vW, uCamPos));
        vec3 c = vec3(0.72, 0.72, 0.75) * (uAmbUp * 0.8 + uAmbDn * 0.3 + uSunCol * 0.30 * cloudShade(vW) * (0.7 + 0.5 * dot(vec3(vP, 0.3), mat3(viewMatrix) * uSun))); gl_FragColor = vec4(withAir(c, vW) * a, a); }` }), 'chimney smoke', 3));
  return out;
}
