// places-shade.js: the shadows of buildings and trees, on each other and on the land. The sun looks at everything built
// within REACH of the eye, once every so often (nothing there moves), and remembers how far it saw.
//   placeShade(world, normal)   in a shader: how much of the sun gets past the buildings and trees, 0..1
//   the ground: a pass over the picture (layer FX, before the smoke) darkens whatever ground lies in a shadow, so the
//   land's own shader needn't know about any of this
import * as THREE from 'three';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';
import { DEPTH_GLSL, FX } from './stage.js';
import { heightAt, MAP } from './land.js';

const REACH = 1900;
const none = () => { const t = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType); t.compareFunction = THREE.LessEqualCompare; return t; };
U.uPlaceMap = { value: none() }; U.uPlaceMat = { value: new THREE.Matrix4() }; U.uPlaceInfo = { value: new THREE.Vector4(0, 0, 1, 0) }; U.uPlaceTexel = { value: 1 / 2048 };

export const SHADE_GLSL = /* glsl */`
  #ifndef PLACESHADE
  #define PLACESHADE
  uniform highp sampler2DShadow uPlaceMap; uniform mat4 uPlaceMat; uniform vec4 uPlaceInfo; uniform float uPlaceTexel; // info: the middle (x, z), how far it reaches, on or off
  float placeShade(vec3 w, vec3 n) {
    float edge = uPlaceInfo.w * (1.0 - smoothstep(0.8, 0.97, distance(w.xz, uPlaceInfo.xy) / uPlaceInfo.z));
    if (edge <= 0.0) return 1.0;
    vec4 p = uPlaceMat * vec4(w + n * 1.4, 1.0); vec3 q = p.xyz; float t = uPlaceTexel;
    if (q.z >= 1.0 || q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0) return 1.0;
    float s = textureLod(uPlaceMap, q, 0.0) * 2.0;
    s += textureLod(uPlaceMap, q + vec3(t, t * 0.4, 0.0), 0.0) + textureLod(uPlaceMap, q + vec3(-t * 0.4, t, 0.0), 0.0) + textureLod(uPlaceMap, q + vec3(-t, -t * 0.4, 0.0), 0.0) + textureLod(uPlaceMap, q + vec3(t * 0.4, -t, 0.0), 0.0);
    return mix(1.0, s / 6.0, edge);
  }
  #endif
`;

export function makeShade(renderer, group) {
  const size = Math.min(4096, renderer.capabilities.maxTextureSize), cam = new THREE.OrthographicCamera(-REACH, REACH, REACH, -REACH, 0, 9000);
  const depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); depthTexture.compareFunction = THREE.LessEqualCompare; depthTexture.minFilter = depthTexture.magFilter = THREE.LinearFilter;
  const rt = new THREE.WebGLRenderTarget(size, size, { depthTexture, format: THREE.RedFormat, generateMipmaps: false });
  U.uPlaceMap.value = depthTexture; U.uPlaceTexel.value = 1.1 / size;
  const half = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5 - 0.00012, 0, 0, 0, 1);
  const was = new THREE.Vector3(1e9, 0, 0), sunWas = new THREE.Vector3(), at = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), dir = new THREE.Vector3(), flat = new THREE.Vector3(0, 1, 0);

  // the height of the land, for telling ground from walls and roofs
  const GW = 576, GH = 384, H = new Float32Array(GW * GH);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) H[j * GW + i] = Math.max(0, heightAt(((i + 0.5) / GW - 0.5) * MAP.w, ((j + 0.5) / GH - 0.5) * MAP.h));
  const lay = new THREE.DataTexture(Float32Array.from(H), GW, GH, THREE.RedFormat, THREE.HalfFloatType);
  { const h = new Uint16Array(GW * GH); for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(H[i]); lay.image.data = h; } lay.minFilter = lay.magFilter = THREE.LinearFilter; lay.needsUpdate = true;

  const ground = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), new THREE.ShaderMaterial({
    uniforms: { ...U, uLay: { value: lay } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendEquation: THREE.AddEquation,
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv; uniform sampler2D uLay; ${AIR_GLSL} ${CLOUD_GLSL} ${SHADE_GLSL} ${DEPTH_GLSL}
      float layAt(vec2 p) { return textureLod(uLay, p / vec2(${MAP.w.toFixed(1)}, ${MAP.h.toFixed(1)}) + 0.5, 0.0).r; }
      float groundness(vec3 w) { return 1.0 - smoothstep(4.0, 9.0, w.y - layAt(w.xz)); }
      void main() {
        float d = depthAt(vUv), isGround = 0.0; vec3 w = worldAt(vUv, d);
        if (d < 1.0) { if (distance(w.xz, uPlaceInfo.xy) > uPlaceInfo.z * 1.4) discard; isGround = groundness(w); }
        // the edge of a leaf or a roof: part of the dot is the ground behind it, so ask the dots round it
        if (isGround < 0.9) { vec2 e = 1.0 / uRes; for (int i = 0; i < 4; i++) { vec2 q = vUv + (i == 0 ? vec2(e.x, 0.0) : i == 1 ? vec2(-e.x, 0.0) : i == 2 ? vec2(0.0, e.y) : vec2(0.0, -e.y)); float d2 = textureLod(uDepth, q, 0.0).r; if (d2 < 1.0) { vec3 w2 = worldAt(q, d2); float g = groundness(w2); if (g > 0.5) { w = w2; isGround += 0.22; } } } isGround = min(isGround, 1.0); }
        if (isGround <= 0.0) discard;
        float sh = placeShade(w, vec3(0.0, 1.0, 0.0)); if (sh > 0.995) discard;
        vec3 n = normalize(vec3(layAt(w.xz - vec2(30.0, 0.0)) - layAt(w.xz + vec2(30.0, 0.0)), 60.0, layAt(w.xz - vec2(0.0, 30.0)) - layAt(w.xz + vec2(0.0, 30.0))));
        vec3 sun = uSunCol * max(dot(n, uSun), 0.0) * cloudShade(w), sky = mix(uAmbDn, uAmbUp, n.y * 0.5 + 0.5);
        float m = dot(sky, vec3(0.3, 0.6, 0.1)) / max(dot(sky + sun, vec3(0.3, 0.6, 0.1)), 1e-4); m = mix(1.0, m, (1.0 - sh) * isGround);
        vec4 air = airTo(w), cl = texture2D(uCloudTex, vUv);
        gl_FragColor = vec4((1.0 - m) * (air.rgb * cl.a + cl.rgb), m);
      }`,
  }));
  ground.frustumCulled = false; ground.renderOrder = -50; ground.layers.set(FX); ground.name = 'shadows on the ground'; ground.visible = false;

  return {
    ground, lay,
    // look again from the sun, when the eye has moved on or the sun has turned; before(at, reach) shows what stands there
    update(eye, before, after) {
      const S = U.uSun.value; if (Math.hypot(eye.x - was.x, eye.z - was.z) < 60 && S.distanceToSquared(sunWas) < 2e-6) return false;
      was.copy(eye); sunWas.copy(S); dir.copy(S); if (dir.y < 0.07) { dir.y = 0.07; dir.normalize(); }
      right.crossVectors(flat, dir).normalize(); up.crossVectors(dir, right).normalize();
      // keep to whole dots of the map, so edges don't crawl as the eye moves
      const step = 2 * REACH / size; at.set(eye.x, heightAt(eye.x, eye.z), eye.z); at.y = Math.max(0, at.y);
      const a = Math.round(at.dot(right) / step) * step, b = Math.round(at.dot(up) / step) * step, c = at.dot(dir);
      at.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c + 4500);
      cam.position.copy(at); cam.matrixAutoUpdate = false; cam.matrix.makeBasis(right, up, dir).setPosition(at); cam.updateMatrixWorld(true);
      U.uPlaceMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).premultiply(half);
      U.uPlaceInfo.value.set(eye.x, eye.z, REACH, 1); ground.visible = false;
      const undo = before(eye, REACH), t = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt); renderer.clear(); renderer.render(group, cam); renderer.setRenderTarget(t); renderer.shadowMap.autoUpdate = auto; undo(); ground.visible = true;
      return true;
    },
    stop() { was.x = 1e9; U.uPlaceInfo.value.w = 0; ground.visible = false; },
  };
}
