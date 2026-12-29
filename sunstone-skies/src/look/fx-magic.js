// fx-magic.js: the Captain's abilities, as light. The Sunstone Ward is a shell of six-sided crystal panes round the ship:
// each pane lights by itself, and a hit runs outwards through them. The Surge, Double Shot and Damage Control are made of
// glints, ribbons and puffs (fx.js, fx-trails.js).
import * as THREE from 'three';
import { fxMaterial, PREMUL, makeFx, GLOW, SPARK, RING, STAR } from './fx.js';

// a ball of triangles where every corner is the middle of a pane, so the panes come out six-sided
function panes(detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, n = p.count, A = new Float32Array(n * 3), B = new Float32Array(n * 3), C = new Float32Array(n * 3), W = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) for (let j = 0; j < 3; j++) { for (let k = 0; k < 3; k++) { A[(i + j) * 3 + k] = p.array[i * 3 + k]; B[(i + j) * 3 + k] = p.array[(i + 1) * 3 + k]; C[(i + j) * 3 + k] = p.array[(i + 2) * 3 + k]; } W[(i + j) * 3 + j] = 1; }
  g.setAttribute('aA', new THREE.BufferAttribute(A, 3)); g.setAttribute('aB', new THREE.BufferAttribute(B, 3)); g.setAttribute('aC', new THREE.BufferAttribute(C, 3)); g.setAttribute('aW', new THREE.BufferAttribute(W, 3)); g.deleteAttribute('uv');
  return g;
}

export function makeWard(scene) {
  const fx = makeFx(scene), hits = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 1, 0, -99)); let next = 0;
  const mat = fxMaterial({
    ...PREMUL, side: THREE.DoubleSide, uniforms: { uK: { value: 0 }, uBorn: { value: 0 }, uHits: { value: hits }, uSize: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: `attribute vec3 aA, aB, aC, aW; uniform vec3 uSize; varying vec3 vA, vB, vC, vW, vN, vP;
      void main() { vA = aA; vB = aB; vC = aC; vW = aW; vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; vN = normalize(mat3(modelMatrix) * (position / (uSize * uSize))); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float uK, uBorn; uniform vec4 uHits[4]; varying vec3 vA, vB, vC, vW, vN, vP;
      void main() {
        vec3 w = vW, m = vA; float top = w.x; if (w.y > top) { top = w.y; m = vB; } if (w.z > top) { top = w.z; m = vC; }
        float lo = min(w.x, min(w.y, w.z)), mid = 1.0 - top - lo, edge = top - mid; // 0 where two panes meet
        float wide = fwidth(edge), line = 1.0 - smoothstep(0.012, 0.03 + wide * 1.5, edge), haze = exp(-edge * 9.0);
        m = normalize(m); float id = h11(dot(m, vec3(17.0, 59.0, 131.0)));
        vec3 v = normalize(uCamPos - vP); float f = abs(dot(normalize(vN), v)), rim = pow(clamp(1.0 - f, 0.0, 1.0), 2.6);
        // she comes up from below in a wave of panes, and each keeps its own slow shimmer
        float up = smoothstep(0.0, 0.25, uBorn * 2.6 - (m.y * 0.5 + 0.5) - id * 0.35), front = exp(-pow((uBorn * 2.6 - (m.y * 0.5 + 0.5) - id * 0.35 - 0.12) * 7.0, 2.0));
        float shim = pow(0.5 + 0.5 * sin(uFxTime * (0.8 + id * 1.6) + id * 60.0), 6.0), sweep = pow(0.5 + 0.5 * sin(m.y * 5.0 + m.x * 2.0 - uFxTime * 1.7), 14.0);
        float hot = 0.0, white = 0.0;
        for (int i = 0; i < 4; i++) { float t = uFxTime - uHits[i].w, a = acos(clamp(dot(m, uHits[i].xyz), -1.0, 1.0)); float ring = exp(-pow((a - t * 2.3) * 7.0, 2.0)) * exp(-t * 2.2), spot = exp(-a * a * 16.0) * exp(-t * 3.4); float on = step(0.0, t); hot += on * (ring * 1.2 + spot * 2.6); white += on * spot; }
        vec3 gold = vec3(1.0, 0.50, 0.11), blue = vec3(0.16, 0.50, 1.0);
        float pane = 0.004 + 0.07 * rim + 0.09 * shim * (0.15 + rim) + 0.03 * sweep + front * 0.3 + hot * 0.5;
        vec3 c = mix(gold, blue, clamp(shim * 0.35 + hot * 0.35 + 0.15 * id, 0.0, 0.8)) * (pane + line * (0.02 + 0.5 * rim + 0.14 * sweep + 1.8 * hot + front * 1.4) + haze * (0.006 + 0.14 * rim + 0.4 * hot)) + vec3(1.0, 0.92, 0.8) * white * (0.5 + line);
        // from inside or behind she's fainter, and what's close to the eye fades
        float z = 1.0 / gl_FragCoord.w, k = uK * up * (gl_FrontFacing ? 1.0 : 0.45) * smoothstep(1.0, 9.0, z) * cloudVeil(gl_FragCoord.xy / uRes, z) * mix(1.0, softEdge(0.5), uSoft);
        c *= 1.7 * k * airTo(vP).a; gl_FragColor = vec4(c, clamp(pane * 0.25 * k, 0.0, 0.3));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(panes(5), mat); mesh.visible = false; mesh.renderOrder = 6; mesh.frustumCulled = false; mesh.layers.set(1); mesh.name = 'fx-ward'; scene.add(mesh);
  const q = new THREE.Vector3(), inv = new THREE.Quaternion(); let born = 0, was = 0;
  return {
    mesh,
    // k: how bright (0 is gone); the shell is sized to the ship and rides with her
    update(ship, k, dt) {
      if (k > 0.01 && was <= 0.01) { born = 0; for (const h of hits) h.w = -99; }
      was = k; mesh.visible = k > 0.01; if (!mesh.visible) return; born += dt;
      const L = ship.recipe.length; mesh.position.copy(ship.root.position); mesh.position.y += L * 0.16; mesh.quaternion.copy(ship.root.quaternion); mesh.scale.set(L * 0.36, L * 0.34, L * 0.62);
      mat.uniforms.uSize.value.copy(mesh.scale); mat.uniforms.uK.value = k; mat.uniforms.uBorn.value = born;
    },
    // a shot struck the ward on its way in
    hit(p, from) {
      if (!mesh.visible) return false;
      // where its way in crossed the shell
      q.copy(p); if (from) q.addScaledVector(from, -mesh.scale.x * 0.8); q.sub(mesh.position).applyQuaternion(inv.copy(mesh.quaternion).invert()).divide(mesh.scale).normalize();
      hits[next].set(q.x, q.y, q.z, fx.now); next = (next + 1) % 4;
      q.multiply(mesh.scale).applyQuaternion(mesh.quaternion).add(mesh.position);
      fx.glint(q, { x: 0, y: 0, z: 0 }, { kind: STAR, life: 0.35, size: 7, to: 11, color: [2.5, 3.6, 6] }); fx.lamp(q, { life: 0.35, power: 200, color: [0.5, 0.7, 1] });
      for (let i = 0; i < 16; i++) fx.glint(q, { x: (fx.rnd() - 0.5) * 34, y: (fx.rnd() - 0.4) * 34, z: (fx.rnd() - 0.5) * 34 }, { kind: SPARK, life: 0.3 + fx.rnd() * 0.6, size: 0.05, drag: 2.5, fall: 3, color: fx.rnd() < 0.5 ? [8, 5, 1.8] : [2.5, 5, 9] });
      return true;
    },
  };
}

// The other three, every step: on(id) once when one starts, then update while it runs
export function makePowers(fx, ribbons, first) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), rnd = fx.rnd, run = {}; let clock = 0, spark = 0;
  const hullPoint = (out, ship, y = 0.3) => { const H = ship.hull, R = ship.recipe, z = R.hull.stern + (R.hull.bow - R.hull.stern) * (0.06 + 0.88 * rnd()), s = rnd() < 0.5 ? 1 : -1; out.set(...H.at(z, y * rnd(), s)); out.x += s * 0.3; return out.applyMatrix4(ship.body.matrixWorld); };
  return {
    on(id, player) {
      run[id] = fx.now; const L = player.ship.recipe.length, p = player.pos, v = player.velocity;
      if (id === 'surge') { // a clap of light, and she's away
        const g = fx.gentle(p, L * 2.2); a.copy(p).setY(p.y + L * 0.14);
        fx.glint(a, v, { kind: GLOW, life: 0.5, size: L * 1.1, to: L * 2, color: [1.7 * g, 1.1 * g, 0.42 * g] }); fx.glint(a, v, { kind: RING, life: 0.7, size: L * 0.5, to: L * 2.8, color: [1.6, 0.95, 0.34] }); fx.glint(a, v, { kind: RING, delay: 0.09, life: 0.8, size: L * 0.3, to: L * 3.6, color: [0.3, 0.65, 1.3] });
        fx.lamp(a, { life: 0.8, power: 60 * L, color: [1, 0.7, 0.3], who: 0 }, v);
      } else if (id === 'control') for (let i = 0; i < 30; i++) { hullPoint(a, player.ship); fx.puff(a, b.copy(v).add({ x: 0, y: 3 + rnd() * 3, z: 0 }), { delay: rnd() * 1.6, life: 1.6 + rnd() * 1.6, from: 1.6, to: 5 + L * 0.12, drag: 0.7, rise: 2.5, thick: 0.26, color: [0.92, 0.95, 1], frames: [8, 60] }); } // the pumps: steam off the burning places
    },
    update(dt, player, abilities) {
      if (!player) return; const view = abilities.view(), S = player.ship, L = S.recipe.length, v = player.velocity, M = S.body.matrixWorld; spark -= dt; clock += dt;
      const on = (id) => view.some((x) => x.id === id && x.on) && !player.down;
      if (abilities.surging && !player.down) {
        // a glowing wake from the crystals and the yards, and light rushing past
        const k = Math.min(1, (fx.now - (run.surge ?? -9)) * 3); let i = first;
        for (const cl of S.recipe.clusters.slice(0, 3)) { a.set(0, S.hull.deckY(cl.z) + L * 0.06, cl.z).applyMatrix4(M); ribbons.follow(i++, a, 0.6 * k, L * 0.010 + 0.12, i % 2 ? [2.2, 0.95, 0.16] : [0.25, 0.85, 2.4]); fx.shine(a, v, GLOW, 1.5 * k, 0.95 * k, 0.36 * k, L * 0.32, L * 0.32); }
        for (const s of [-1, 1]) { a.set(s * S.hull.deckHalf(S.recipe.hull.stern * 0.8), S.hull.deckY(S.recipe.hull.stern * 0.8), S.recipe.hull.stern * 0.95).applyMatrix4(M); ribbons.follow(i++, a, 0.6 * k, L * 0.008 + 0.1, [2.2, 0.85, 0.13]); }
        if (spark <= 0) { spark = 0.012; const o = rnd() * 6.283, q = L * (0.32 + 0.5 * rnd()); a.set(Math.cos(o) * q, Math.sin(o) * q * 0.8 + L * 0.15, L * (0.2 + 0.7 * rnd())).applyMatrix4(M); fx.glint(a, c.copy(v).multiplyScalar(-0.35 - rnd() * 0.5), { kind: SPARK, life: 0.35 + rnd() * 0.4, size: 0.055, to: 0.10, drag: 0.02, color: rnd() < 0.6 ? [3.4, 2, 0.7] : [0.9, 1.9, 3.8] }); }
        if (rnd() < dt * 40) { hullPoint(a, S); fx.glint(a, c.copy(v).multiplyScalar(0.55).add({ x: (rnd() - 0.5) * 5, y: (rnd() - 0.3) * 5, z: (rnd() - 0.5) * 5 }), { kind: STAR, life: 0.5 + rnd() * 0.7, size: 0.8, to: 0.3, drag: 1, color: [4, 2.6, 1] }); }
      }
      if (on('double')) { // the gun decks glow, and sparks jump from the ports
        const K = 0.6 + 0.4 * Math.sin(fx.now * 13);
        for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const R = S.recipe, y = R.ports ? [].concat(R.ports.y)[0] : 0, z = R.ports ? R.ports.z[Math.floor((i / 5) * R.ports.z.length)] : (i - 2) * L * 0.12, t = S.hull.tAt(z, y); a.set(...S.hull.at(z, t, s)); a.x += s * 0.7; a.applyMatrix4(M); fx.shine(a, v, GLOW, 1.5 * K, 0.42 * K, 0.08, 2 + L * 0.045, 1); }
        if (rnd() < dt * 26) { hullPoint(a, S, 0.35); fx.glint(a, b.copy(v).add({ x: (rnd() - 0.5) * 9, y: rnd() * 6, z: (rnd() - 0.5) * 9 }), { kind: SPARK, life: 0.5 + rnd() * 0.5, size: 0.05, drag: 1.4, fall: 8, color: [10, 4.4, 1.1] }); }
      }
      if (on('control')) { // motes of crystal light climb her sides and close the holes
        if (rnd() < dt * 60 * (1 + L * 0.01)) { hullPoint(a, S, 0.8); const blue = rnd() < 0.55; fx.glint(a, b.copy(v).add({ x: 0, y: 2.4 + rnd() * 2, z: 0 }), { kind: rnd() < 0.3 ? STAR : GLOW, life: 0.7 + rnd() * 0.8, size: 0.9 + L * 0.014, to: 0.4, drag: 0.05, fall: -0.5, color: blue ? [0.9, 3, 4.6] : [4, 3, 1.2] }); }
      }
    },
  };
}
