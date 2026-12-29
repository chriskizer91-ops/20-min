// fx-wind.js: what shows how fast she's going and which way the air moves: vapour off the yards in a hard turn, motes
// and wisps of cloud streaming past, rain when the weather's bad, and now and then a flock of birds near a coast.
import * as THREE from 'three';
import { U } from './light.js';
import { AIR_GLSL } from './air.js';
import { CLOUD_GLSL } from './clouds.js';
import { heightAt } from './land.js';
import { fxMaterial, FXU, FX_GLSL, WIND, dice } from './fx.js';

const V = () => new THREE.Vector3();

// Streaks in a box that goes along with the eye and wraps round: the same streaks, always there, never made or thrown away
function streaks(fx, many) {
  const g = new THREE.InstancedBufferGeometry(), sq = new THREE.PlaneGeometry(1, 1), q = dice(41), S = new Float32Array(many * 4); g.index = sq.index; g.setAttribute('position', sq.attributes.position);
  for (let i = 0; i < many * 4; i++) S[i] = q(); g.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 4)); g.instanceCount = 0;
  const own = { uBox: { value: 60 }, uGone: { value: V() }, uPast: { value: V() }, uWide: { value: 0.02 }, uLong: { value: 0.02 }, uStrength: { value: 0 }, uRain: { value: 0 } };
  const m = new THREE.Mesh(g, fxMaterial({
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true, uniforms: own,
    vertexShader: `attribute vec4 iS; uniform float uBox, uWide, uLong, uStrength, uRain; uniform vec3 uGone, uPast; varying vec2 vQ; varying vec4 vC;
      void main() {
        vec3 at = iS.xyz * uBox + uGone * (uRain > 0.5 ? 0.85 + 0.3 * iS.w : 1.0); if (uRain < 0.5) at += vec3(sin(uFxTime * 0.7 + iS.w * 40.0), sin(uFxTime * 0.9 + iS.x * 30.0), cos(uFxTime * 0.6 + iS.z * 50.0)) * 0.9;
        vec3 o = mod(at - uCamPos, uBox) - uBox * 0.5, w = uCamPos + o; float dist = length(o);
        vec3 d = uPast; float sp = max(length(d), 0.01); d /= sp; vec3 to = -o / max(dist, 0.01), s = cross(d, to); float sl = max(length(s), 1e-3); s /= sl;
        float px = 2.0 * dist / (projectionMatrix[1][1] * uRes.y), wid = uWide * (0.6 + 0.8 * iS.w), th = max(wid, px * 0.8), len = max(sp * uLong, th * 1.5);
        vec3 p = w + s * position.x * 2.0 * th + d * position.y * len; vQ = position.xy * 2.0;
        float a = uStrength * wid / th * smoothstep(2.0, uBox * 0.14, dist) * smoothstep(uBox * 0.5, uBox * 0.33, dist);
        float sun = pow(max(dot(-to, uSun), 0.0), 6.0); // caught by the light when it's behind them
        vec3 c = uRain > 0.5 ? (uAmbUp * 0.9 + uHorizon * 0.45 + uSunCol * (0.04 + 0.5 * sun)) : (uSunCol * (0.22 + 1.4 * sun) + uAmbUp * 0.5);
        vC = vec4(c * a, a); gl_Position = a < 0.003 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `varying vec2 vQ; varying vec4 vC;
      void main() { float x = 1.0 - abs(vQ.x), y = 1.0 - vQ.y * vQ.y, a = x * y * mix(1.0, softEdge(0.6), uSoft) * cloudVeil(gl_FragCoord.xy / uRes, 1.0 / gl_FragCoord.w); gl_FragColor = vC * a;
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false; m.layers.set(1); m.renderOrder = 7; m.visible = false; fx.scene.add(m);
  return { m, g, own, max: many };
}

// A flock: gulls, each a body and two wings that bend in the middle, wheeling round a slow point
function flock(fx, many) {
  // half a bird, twice: x out along the wing, z forwards; three strips so the wing can bend
  const P = [], I = []; const add = (...v) => { P.push(...v); return P.length / 3 - 1; };
  for (const s of [1, -1]) { const row = [[0, 0.16, -0.16], [0.30, 0.17, -0.10], [0.62, 0.10, -0.09], [1.0, -0.12, -0.16]].map(([x, f, b]) => [add(x * s, 0, f), add(x * s, 0, b)]); for (let i = 0; i < 3; i++) I.push(row[i][0], row[i][1], row[i + 1][0], row[i][1], row[i + 1][1], row[i + 1][0]); }
  const nose = add(0, 0.0, 0.42), l = add(-0.055, 0.02, 0.1), r = add(0.055, 0.02, 0.1), tl = add(-0.09, 0, -0.42), tr = add(0.09, 0, -0.42), top = add(0, 0.06, 0.08); I.push(nose, l, top, nose, top, r, l, tl, top, top, tr, r, top, tl, tr);
  const g = new THREE.InstancedBufferGeometry(), q = dice(9), S = new Float32Array(many * 4); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); for (let i = 0; i < many * 4; i++) S[i] = q(); g.setAttribute('iS', new THREE.InstancedBufferAttribute(S, 4)); g.instanceCount = many;
  const own = { uMid: { value: V() }, uWay: { value: 0 }, uRound: { value: 60 }, uShow: { value: 0 }, uBorn: { value: 0 } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...U, ...FXU, ...own }, side: THREE.DoubleSide,
    vertexShader: `${AIR_GLSL} ${CLOUD_GLSL} ${FX_GLSL} attribute vec4 iS; uniform vec3 uMid; uniform float uWay, uRound, uShow, uBorn; varying vec3 vW, vP; varying float vShade;
      vec3 road(float a) { return vec3(cos(a) * uRound, 7.0 * sin(a * 1.7 + 1.0), sin(a) * uRound * 0.72); }
      void main() {
        float t = uFxTime - uBorn, a = uWay + t * 10.5 / uRound - iS.x * 26.0 / uRound; // they follow one another round
        vec3 c = road(a), f = normalize(road(a + 0.03) - c), side = normalize(cross(vec3(0.0, 1.0, 0.0), f)), off = vec3(0.0);
        off = side * (iS.y - 0.5) * 24.0 + vec3(0.0, (iS.z - 0.5) * 9.0, 0.0) + side * sin(t * 0.5 + iS.w * 9.0) * 2.0 + vec3(0.0, sin(t * 0.8 + iS.y * 20.0) * 0.8, 0.0);
        float glide = smoothstep(-0.2, 0.5, sin(t * 0.55 + iS.w * 30.0)), beat = sin(t * (7.0 + iS.z * 2.0) + iS.w * 40.0), flap = mix(0.16, beat * 0.62 + 0.12, glide), tip = mix(0.05, sin(t * (7.0 + iS.z * 2.0) + iS.w * 40.0 - 1.1) * 0.55, glide);
        vec3 p = position; float x = abs(p.x); p.y += x * flap + max(x - 0.4, 0.0) * tip; p.x *= 1.0 - 0.18 * abs(flap); p *= 1.5 * uShow; // great white gulls, three metres from tip to tip
        vec3 bank = normalize(side + vec3(0.0, 0.42, 0.0)), up = cross(f, bank); vec3 w = uMid + c + off + bank * p.x + up * p.y + f * p.z;
        vW = w; vP = position; vShade = cloudShade(w); gl_Position = uShow < 0.01 ? vec4(0.0, 0.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `${AIR_GLSL} varying vec3 vW, vP; varying float vShade;
      void main() { vec3 n = normalize(cross(dFdx(vW), dFdy(vW))), v = normalize(uCamPos - vW); if (dot(n, v) < 0.0) n = -n;
        float x = abs(vP.x); vec3 c = mix(vec3(0.86), vec3(0.52, 0.54, 0.58), smoothstep(0.1, 0.4, x) * step(0.0, n.y)); c = mix(c, vec3(0.035), smoothstep(0.84, 0.92, x));
        float s = dot(n, uSun); c *= uSunCol * 0.33 * (max(s, 0.0) + 0.45 * max(-s, 0.0)) * vShade + mix(uAmbDn, uAmbUp, n.y * 0.5 + 0.5) * 0.75; // light comes through a wing
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  m.frustumCulled = false; m.visible = false; m.name = 'fx-birds'; fx.scene.add(m);
  return { m, own };
}

export function makeWind(fx, ribbons) {
  const motes = streaks(fx, 260), rain = streaks(fx, 2600), birds = flock(fx, 13), a = V(), b = V(), past = V(), was = V(); motes.m.name = 'fx-motes'; rain.m.name = 'fx-rain';
  const q = dice(77); let first = true, wisp = 0, look = 6, flockT = -1;
  // the tips of the biggest yards, one a side for every mast (three masts at most)
  const tips = new Map();
  function tipsOf(ship) {
    if (tips.has(ship.recipe.id)) return tips.get(ship.recipe.id);
    const R = ship.recipe, out = []; for (const M of R.masts.slice(0, 3)) { const T = M.tiers.reduce((x, y) => (y.span > x.span ? y : x)); for (const s of [1, -1]) out.push(new THREE.Vector3(s * T.span * 1.03, ship.hull.deckY(M.z) + T.at * M.height + T.rise, M.z - T.sweep)); }
    tips.set(R.id, out); return out;
  }
  return {
    birds, rain, motes,
    // dt, the Captain's flyer, the raiders (for their yards' vapour)
    update(dt, player, camera, raiders = []) {
      if (!player || !camera) return; const v = player.velocity, L = player.ship.recipe.length, speed = v.length(), eye = fx.cam;
      if (first) { was.copy(v); first = false; } was.lerp(v, 1 - Math.exp(-dt * 4));
      // vapour off the yards: in a hard turn, and thinly at full speed
      const turn = Math.min(1, Math.abs(player.turn) * Math.min(1, speed / (player.H.vmax * 0.5))), fast = Math.max(0, speed / player.H.vmax - 0.82) * 1.6, k = player.down ? 0 : Math.min(1, Math.max(0, turn - 0.45) * 1.3 + fast);
      tipsOf(player.ship).forEach((p, i) => ribbons.follow(i, a.copy(p).applyMatrix4(player.ship.body.matrixWorld), k * 0.27 * (i % 2 === (player.turn > 0 ? 0 : 1) ? 1 : 0.7), 0.10 + L * 0.0035));
      // the three nearest raiders, from their foremost yards
      let n = 6; for (const r of raiders) { if (n >= 12) break; if (r.f.down || r.f.pos.distanceTo(eye) > 700) continue; const s = Math.min(1, Math.max(0, Math.abs(r.f.turn) - 0.5) * 1.4 + Math.max(0, r.f.speed / r.f.H.vmax - 0.85)); for (const p of tipsOf(r.ship).slice(0, 2)) ribbons.follow(n++, a.copy(p).applyMatrix4(r.ship.body.matrixWorld), s * 0.3, 0.12 + r.R.length * 0.0035); }

      // motes (salt, spray, dust, a little cloud): how they go past is the wind's speed less ours
      const fxK = fx.detail; past.copy(WIND).sub(was); const M = motes.own; M.uGone.value.addScaledVector(WIND, dt);
      M.uBox.value = 90; M.uPast.value.copy(past); M.uWide.value = 0.016; M.uLong.value = 0.03; M.uStrength.value = Math.min(0.42, 0.08 + speed * 0.007); motes.g.instanceCount = Math.round(motes.max * fxK); motes.m.visible = true;
      // rain, when the storm is up
      const wet = Math.min(1, Math.max(0, (U.uStorm.value - 0.42) / 0.3)), Q = rain.own; rain.m.visible = wet > 0.01;
      if (rain.m.visible) { b.set(WIND.x * 2.2, -24, WIND.z * 2.2); Q.uGone.value.addScaledVector(b, dt); Q.uBox.value = 70; Q.uRain.value = 1; Q.uPast.value.copy(b).sub(was); Q.uWide.value = 0.011; Q.uLong.value = 0.035; Q.uStrength.value = 0.34 * wet; rain.g.instanceCount = Math.round(rain.max * wet * fxK); }

      // now and then a wisp of cloud goes by, off to the side of where she's heading
      if ((wisp -= dt) <= 0 && speed > 12) {
        wisp = (1.1 + q() * 2.2) / fxK; const s = q() < 0.5 ? -1 : 1, o = 26 + L * 0.7 + q() * 70; b.copy(v).normalize();
        a.copy(player.pos).addScaledVector(b, 120 + q() * 130).add({ x: b.z * s * o, y: (q() - 0.55) * 60, z: -b.x * s * o });
        const z = 11 + q() * 12; for (let i = 0; i < 4; i++) fx.puff({ x: a.x + (q() - 0.5) * z * 4, y: a.y + (q() - 0.5) * z * 0.6, z: a.z + (q() - 0.5) * z * 4 }, WIND, { life: 7 + q() * 5, from: z * 0.7, to: z * 1.3, drag: 1, rise: 0, thick: 0.08 + q() * 0.07, color: [0.95, 0.96, 0.98], frames: [22, 50], spin: 0, long: 2.4 + q() * 2 });
      }
      // birds: where the sea meets the land, by day, if she isn't too high
      const B = birds.own;
      if (flockT < 0) {
        if ((look -= dt) <= 0) { look = 5;
          if (U.uNight.value < 0.5 && player.pos.y < 1100) { const h = heightAt(player.pos.x + v.x * 9, player.pos.z + v.z * 9), h2 = heightAt(player.pos.x + v.x * 9 + 900, player.pos.z + v.z * 9), h3 = heightAt(player.pos.x + v.x * 9, player.pos.z + v.z * 9 + 900); const coast = Math.min(h, h2, h3) < 0 && Math.max(h, h2, h3) > 0; if (coast && q() < 0.45) this.release(player, q); } }
      } else { flockT += dt; B.uShow.value = Math.min(1, flockT * 0.5) * Math.min(1, Math.max(0, (46 - flockT) * 0.5)); if (flockT > 46 || B.uMid.value.distanceTo(player.pos) > 1600) { flockT = -1; birds.m.visible = false; look = 25 + q() * 40; } }
    },
    // let a flock go, ahead and to one side
    release(player, r = q) {
      const v = player.velocity, B = birds.own; b.copy(v).setY(0); if (b.lengthSq() < 1) b.set(0, 0, 1); b.normalize(); const s = r() < 0.5 ? -1 : 1, o = 40 + player.ship.recipe.length + r() * 45;
      B.uMid.value.copy(player.pos).addScaledVector(b, 120 + r() * 90).add({ x: b.z * s * o, y: -14 + r() * 24, z: -b.x * s * o }); B.uMid.value.y = Math.max(B.uMid.value.y, heightAt(B.uMid.value.x, B.uMid.value.z) + 40);
      B.uRound.value = 42 + r() * 34; B.uWay.value = r() * 6.28; B.uBorn.value = fx.now; B.uShow.value = 0; flockT = 0; birds.m.visible = true;
    },
    clear() { flockT = -1; birds.m.visible = false; first = true; },
  };
}
