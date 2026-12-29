// shadow.js: the shadow a ship throws on herself. The Captain's ship has the game's big shadow picture (light.js); every
// other ship within a few hundred metres gets a small one of her own, drawn in her own frame, so it hardly changes from
// one moment to the next: each is redrawn every sixth picture, taking turns.
import * as THREE from 'three';
import { U } from '../look/light.js';

const NEAR = 520, FAR = 680, SIZE = 1024, EVERY = 6, MOST = 8;
const pool = []; let born = 0, clock = 0; // the shadow pictures, passed on from ships that are gone or far away
function lend(S) {
  let t = pool.find((q) => q.for === S);
  if (!t && pool.length < MOST) {
    const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthTexture: new THREE.DepthTexture(SIZE, SIZE, THREE.UnsignedIntType), generateMipmaps: false }), d = rt.depthTexture;
    d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; pool.push(t = { rt });
  }
  t ??= pool.reduce((x, y) => (y.used < x.used ? y : x));
  const fresh = t.for !== S; if (fresh && t.for) t.for.t = null;
  t.for = S; t.used = ++clock; S.t = t; return fresh;
}
const _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

// meshes: the ship's; depthOf(mesh): the material that draws only how far each is; u: her uniforms
export function ownShadow(body, meshes, depthOf, bounds, u) {
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), copies = [];
  scene.matrixWorldAutoUpdate = false;
  for (const m of meshes) { const c = new THREE.Mesh(m.geometry, depthOf(m)); c.frustumCulled = false; c.matrixAutoUpdate = false; copies.push([c, m]); scene.add(c); }
  const mid = bounds.getCenter(new THREE.Vector3()), r = bounds.getSize(new THREE.Vector3()).length() / 2 + 0.5;
  Object.assign(cam, { left: -r, right: r, top: r, bottom: -r, near: 0, far: r * 2 }); cam.updateProjectionMatrix();
  const S = { t: null, wait: born++ % EVERY };
  function draw(renderer) {
    // towards the light, in the ship's own frame
    body.matrixWorld.decompose(_d, _q, new THREE.Vector3()); _d.copy(U.uSun.value).applyQuaternion(_q.invert());
    cam.position.copy(mid).addScaledVector(_d, r); cam.up.set(0, Math.abs(_d.y) > 0.95 ? 0 : 1, Math.abs(_d.y) > 0.95 ? 1 : 0); cam.lookAt(mid); cam.updateMatrixWorld();
    for (const [c, m] of copies) c.visible = m.visible;
    const was = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), auto = renderer.shadowMap.autoUpdate, clear = renderer.autoClear;
    renderer.shadowMap.autoUpdate = false; renderer.autoClear = true;
    renderer.setRenderTarget(S.t.rt); renderer.render(scene, cam); renderer.setRenderTarget(was, face, mip);
    renderer.shadowMap.autoUpdate = auto; renderer.autoClear = clear;
    u.uOwnShadowM.value.multiplyMatrices(_m.multiplyMatrices(BIAS, cam.projectionMatrix), cam.matrixWorldInverse);
  }
  // called as the ship is about to be drawn
  return (renderer) => {
    const k = THREE.MathUtils.clamp((FAR - _d.setFromMatrixPosition(body.matrixWorld).distanceTo(U.uCamPos.value)) / (FAR - NEAR), 0, 1);
    u.uOwnShadowK.value = k;
    if (k <= 0) return;
    const fresh = lend(S); u.uOwnShadow.value = S.t.rt.depthTexture;
    if (fresh || ++S.wait >= EVERY) { S.wait = fresh ? S.wait : 0; draw(renderer); }
  };
}
