// land.js: Aethermoor itself. The land is Chris's own 3D Aethermoor (the Tidemark world, from the Thariea-system-maps
// repository: a height and a kind of ground for every 40 m), at half its size, which is the size this game's map always
// had: 23 x 15 km, with peaks near 1,360 m. A stand-in for now: the plain heights, coloured by their kind.
//   makeLand(renderer) -> { group, update(camera, dt) }
//   heightAt(x, z)  metres above the sea (below it: negative)      kindAt(x, z)  0 sea .. 12 snow (KINDS)
import * as THREE from 'three';
import heightUrl from '../../assets/land/height.png';
import kindsUrl from '../../assets/land/kinds.png';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';

export const MAP = { w: 23040, h: 15360 }; // metres; x runs east, z runs south, the map's centre at the origin
export const KINDS = ['sea', 'river', 'lake', 'pine', 'leafy', 'grass', 'farm', 'fen', 'beach', 'desert', 'mesa', 'crag', 'snow'];
const GW = 1152, GH = 768, SCALE = 0.5;
let H = null, K = null;

const pixels = async (url) => {
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' }); g.drawImage(im, 0, 0);
  return g.getImageData(0, 0, im.width, im.height).data;
};
export function heightAt(x, z) {
  if (!H) return -40;
  const u = Math.max(0, Math.min(GW - 1.001, (x / MAP.w + 0.5) * GW - 0.5)), v = Math.max(0, Math.min(GH - 1.001, (z / MAP.h + 0.5) * GH - 0.5));
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * GW + i;
  return (H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + GW] * (1 - a) + H[o + GW + 1] * a) * b;
}
export function kindAt(x, z) {
  const i = Math.floor((x / MAP.w + 0.5) * GW), j = Math.floor((z / MAP.h + 0.5) * GH);
  return !K || i < 0 || j < 0 || i >= GW || j >= GH ? 0 : K[j * GW + i];
}

export async function makeLand() {
  const [h, k] = await Promise.all([pixels(heightUrl), pixels(kindsUrl)]);
  H = new Float32Array(GW * GH); K = new Uint8Array(GW * GH);
  for (let i = 0; i < GW * GH; i++) { H[i] = (256 * h[i * 4] + h[i * 4 + 1] - 1000 + h[i * 4 + 2] / 256) * SCALE; K[i] = k[i * 4]; }
  const group = new THREE.Group(), geo = new THREE.PlaneGeometry(MAP.w, MAP.h, GW / 2, GH / 2).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  const COL = [0x0e3a5c, 0x1f5c78, 0x1c5a70, 0x1e3d22, 0x3c5a24, 0x6f7f3a, 0x9c8a42, 0x4b4d2a, 0xc9b27e, 0xb98548, 0x8f4a30, 0x6d6a66, 0xe8eef4];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i); pos.setY(i, Math.max(0, heightAt(x, z)));
    c.set(COL[kindAt(x, z)]); col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexColors: true,
    vertexShader: 'varying vec3 vC, vN, vW; void main() { vC = color; vN = normal; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }',
    fragmentShader: `varying vec3 vC, vN, vW; ${AIR_GLSL} ${CLOUD_GLSL} void main() { vec3 n = normalize(vN); gl_FragColor = vec4(vC * (uSunCol * max(dot(n, uSun), 0.0) * cloudShade(vW) + mix(uAmbDn, uAmbUp, n.y * 0.5 + 0.5)), 1.0); }` });
  group.add(new THREE.Mesh(geo, mat));
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(200000, 200000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0e3a5c })); sea.position.y = -3; group.add(sea);
  return { group, update() {} };
}
