// film.js: finished pictures, for films (tools/film.mjs, docs/film.md) and the photo camera. The idea is Salt Pan's
// (Hollow-Creek-, salt-pan/studio/src/optic.js): one picture is drawn many times, each time through another corner of
// a dot, another place on the lens and another moment of the open shutter, and all of it is added up as light. That
// gives whole edges, true motion blur and a soft background.
//   stage.shoot({ w, h, n, pose, ... })   one finished picture out of n, as a canvas (or on the screen: show: true)
//       pose(x)   called n times, x going through the time the shutter is open (0 to 1): puts the game and the camera there
//       focus     metres to what's sharp;  soft: 0 all sharp .. 1 a very soft background
//       eye       how far the lens's eye is open, in stops (left out: it looks at the picture and decides)
//       only drawn once: n = 1 is a quick rough
//   stage.shootSlowly({ ..., tick(i, n) })  the same, but it lets the page breathe in between (a promise)
//   stage.film   runs the shots of a film (what's in a shot: docs/film.md)
import * as THREE from 'three';
import { U } from './light.js';
import { quad, sheet } from './quad.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// numbers that go evenly through 0 to 1 over the n pictures, in an order of their own for every k
const turns = (n, k = 0.618) => { let m = Math.max(1, Math.round(n * k)); while (gcd(m, n) > 1) m++; return Array.from({ length: n }, (_, i) => ((i * m) % n + 0.5) / n); };
// where in the dot each picture looks: a little over its edges, as a lens draws
const tent = (u) => 0.8 * (u < 0.5 ? Math.sqrt(2 * u) - 1 : 1 - Math.sqrt(2 - 2 * u));
const corners = (n) => { if (n === 1) return [[0, 0]]; const L = Array.from({ length: n }, (_, i) => [tent((0.5 + (i + 1) * 0.7548776662466927) % 1), tent((0.5 + (i + 1) * 0.5698402909980532) % 1)]); for (const k of [0, 1]) { const m = L.reduce((a, p) => a + p[k], 0) / n; for (const p of L) p[k] -= m; } return L; };

export function makeFilm(S, { renderer, scene, camera, lens, sheets, size }) {
  // Light is added up twice. As light, for the glow and the eye. And for the picture itself as it will look: the same
  // as light up to a third of white, and above that less and less more. Otherwise one dot in ten of a dazzling sky
  // would be as white as ten in ten, and every rope before the sun a staircase.
  const LOOKS = `uniform float uGain; float big(vec3 c) { return max(max(c.r, max(c.g, c.b)), 1e-9); }
    vec3 toLook(vec3 c) { c *= uGain; float m = big(c), t = m - 0.3; return t > 0.0 ? c * ((0.3 + t / (1.0 + t)) / m) : c; }
    vec3 toLight(vec3 c) { float m = big(c), t = m - 0.3; return (t > 0.0 ? c * ((0.3 + t / max(1.0 - t, 2e-3)) / m) : c) / uGain; }\n`;
  const opt = { glslVersion: THREE.GLSL3 }, gain = { value: 0.6 }, val = (value) => ({ value });
  const TWO = 'layout(location = 0) out highp vec4 oS; layout(location = 1) out highp vec4 oL;';
  const add = quad(`${TWO} uniform highp sampler2D uSrc, uS, uL; uniform float uW, uGo; ${LOOKS}
    void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec3 c = texelFetch(uSrc, p, 0).rgb; if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0); c = clamp(c, 0.0, 3e4);
      oS = vec4(c * uW, 1.0); oL = vec4(toLook(c) * uW, 1.0); if (uGo > 0.5) { oS.rgb += texelFetch(uS, p, 0).rgb; oL.rgb += texelFetch(uL, p, 0).rgb; } }`,
  { uSrc: val(null), uS: val(null), uL: val(null), uW: val(1), uGo: val(0), uGain: gain }, opt);
  const sum = quad(`${TWO} uniform highp sampler2D uS, uL; ${LOOKS}
    void main() { ivec2 p = ivec2(gl_FragCoord.xy); oS = vec4(texelFetch(uS, p, 0).rgb, 1.0); oL = vec4(toLight(texelFetch(uL, p, 0).rgb), 1.0); }`, { uS: val(null), uL: val(null), uGain: gain }, opt);

  // wait until the graphics card has done all it was given, or hundreds of pictures would queue up
  const tiny = sheet(1, 1, { sharp: true, type: THREE.UnsignedByteType }), one = new Uint8Array(4);
  const wait = () => renderer.readRenderTargetPixels(tiny, 0, 0, 1, 1, one);

  function* making({ w = 1920, h = 1080, n = 16, pose = null, focus = 200, soft = 0, eye = null, show = false }) {
    n = Math.max(1, Math.round(n)); w = Math.round(w); h = Math.round(h);
    const put = { aspect: camera.aspect, view: camera.view?.enabled, eye: lens.eye, dice: U.uDice.value, sub: S.sub };
    const C = corners(n), dice = turns(n), order = turns(n, 0.382), disc = turns(n, 0.29), right = new THREE.Vector3(), up = new THREE.Vector3(), from = new THREE.Vector3();
    let heap = null, whole = null, canvas = null;
    S.busy = true;
    try {
      if (n > 1) { heap = [0, 1].map(() => sheet(w, h, { sharp: true, type: THREE.FloatType, count: 2 })); whole = sheet(w, h, { count: 2 }); }
      gain.value = 0.6 * U.uExposure.value;
      for (let i = 0; i < n; i++) {
        S.sub = { i, n }; U.uDice.value = n > 1 ? dice[i] : 0; sheets(w, h);
        const d = pose?.((i + 0.5) / n) ?? {}, F = Math.max(1, d.focus ?? focus), a = d.soft ?? soft;
        if (put.view) camera.view.enabled = false;
        camera.aspect = w / h; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        const e = camera.projectionMatrix.elements; from.copy(camera.position);
        e[8] += 2 * C[i][0] / w; e[9] += 2 * C[i][1] / h;
        if (a > 0 && n > 1) { // another place on the lens, turned so that what's in focus stays where it is
          const R = a * 0.02 * 2 * F / e[5], r = R * Math.sqrt(order[i]), t = disc[i] * Math.PI * 2, x = Math.cos(t) * r, y = Math.sin(t) * r;
          right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
          camera.position.addScaledVector(right, x).addScaledVector(up, y); e[8] -= e[0] * x / F; e[9] -= e[5] * y / F;
        }
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        S.draw(); camera.position.copy(from);
        if (n > 1) {
          const u = add.u; u.uSrc.value = S.light.texture; u.uW.value = 1 / n; u.uGo.value = i ? 1 : 0; u.uS.value = heap[0].textures[0]; u.uL.value = heap[0].textures[1];
          add.draw(renderer, heap[1]); heap.reverse(); wait();
        }
        if (i < n - 1) yield i + 1;
      }
      // and then the lens, once
      let light = S.light.texture; const last = { i: n - 1, n };
      if (n > 1) { sum.u.uS.value = heap[0].textures[0]; sum.u.uL.value = heap[0].textures[1]; sum.draw(renderer, whole); light = whole.textures[0]; last.picture = whole.textures[1]; }
      lens.eye = eye ?? put.eye; lens.plain = false;
      const to = { camera, depth: S.solid.depthTexture, sub: last };
      if (show) lens.render(light, null, to);
      else {
        const out = sheet(w, h, { type: THREE.UnsignedByteType }); lens.render(light, out, to);
        const px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(out, 0, 0, w, h, px); out.dispose();
        canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
        const g = canvas.getContext('2d'), im = g.createImageData(w, h); // (read from the bottom up)
        for (let y = 0; y < h; y++) im.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
        for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255;
        g.putImageData(im, 0, 0);
      }
    } finally {
      for (const t of [...(heap ?? []), whole]) t?.dispose();
      S.busy = false; S.sub = put.sub; U.uDice.value = put.dice; lens.eye = put.eye;
      camera.aspect = put.aspect; if (put.view) camera.view.enabled = true; camera.updateProjectionMatrix();
    }
    return canvas;
  }
  // a picture of its own size leaves the sheets that big: put them back for the game
  const back = () => { S.sub = null; sheets(...size()); };
  function shoot(o) { const m = making(o); let r; do r = m.next(); while (!r.done); if (!o.keep) back(); return r.value; }
  async function shootSlowly(o) {
    const m = making(o); let r;
    try { for (;;) { r = m.next(); if (r.done) break; o.tick?.(r.value, o.n); await new Promise((ok) => setTimeout(ok, 0)); if (o.stop?.()) { m.return(); break; } } } finally { back(); }
    return r.value ?? null;
  }

  return { shoot, shootSlowly, film: makeShots({ S, lens, camera, shoot }) };
}

// ---------- a film's shots ----------
// The game goes in small even steps (TICKS to a picture, half of them while the shutter is open), always the same ones
// whether a picture is drawn or not, and with its dice thrown from the shot's own seed: so any picture can be made
// again by itself, a rough and the finished film are the same flight, and a film can carry on where it stopped.
const TICKS = 8;
const dice = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// one number (or list of them) along its keys, smooth through all of them
function along(keys, t, name, plain) {
  const K = keys.filter((k) => k[name] !== undefined); if (!K.length) return plain;
  const list = Array.isArray(K[0][name]), at = (k) => (list ? k[name] : [k[name]]);
  const give = (a) => (list ? a : a[0]);
  if (K.length === 1 || t <= K[0].t) return give(at(K[0]));
  if (t >= K[K.length - 1].t) return give(at(K[K.length - 1]));
  let i = 0; while (K[i + 1].t < t) i++;
  const a = K[i], b = K[i + 1], h = b.t - a.t, u = (t - a.t) / h, slope = (j, c) => {
    const p = K[Math.max(0, j - 1)], q = K[Math.min(K.length - 1, j + 1)]; return K[j].ease ? 0 : (at(q)[c] - at(p)[c]) / Math.max(1e-6, q.t - p.t); };
  return give(at(a).map((x, c) => { const y = at(b)[c], u2 = u * u, u3 = u2 * u; return x * (2 * u3 - 3 * u2 + 1) + slope(i, c) * h * (u3 - 2 * u2 + u) + y * (3 * u2 - 2 * u3) + slope(i + 1, c) * h * (u3 - u2); }));
}

function makeShots({ S, lens, camera, shoot }) {
  let g = null, shot = null, fps = 24, done = 0, curve = null, home = null, warm = false;
  const eye = new THREE.Vector3(), look = new THREE.Vector3();
  const tick = () => {
    const dt = 1 / (fps * TICKS), t = done * dt; Math.random = dice((shot.seed ?? 1) * 7919 + done * 104729 + 13);
    for (const e of shot.at ?? []) if (e.t >= t - 1e-9 && e.t < t + dt - 1e-9) e.do(g);
    stand(t); // (the raiders look at where the camera is: it has to be the film's, whether this moment is drawn or not)
    let hold = {}; for (const o of shot.orders ?? []) if (t >= o.t - 1e-9) hold = o; // the last order given
    const { t: _, sail, ...controls } = hold; if (sail !== undefined) controls.sailTo = sail;
    g.step(dt, controls, dt); done++; };
  const go = (to) => { while (done < to) tick(); };
  // a place [right, up, ahead] in metres, seen from what the camera goes with
  function place(p, out) {
    if (shot.camera.from === 'world') return out.set(...p);
    const foe = shot.camera.of !== undefined ? g.raiders.list[shot.camera.of]?.f : null, f = foe ?? g.player;
    const a = shot.camera.from === 'ship' ? f.heading : home, s = Math.sin(a), c = Math.cos(a);
    return out.set(f.pos.x - p[0] * c + p[2] * s, f.pos.y + p[1], f.pos.z + p[0] * s + p[2] * c);
  }
  // put the camera where it belongs at a moment; what it's focused on
  function stand(t) {
    const K = shot.camera.keys; place(along(K, t, 'eye', [30, 12, -40]), eye); place(along(K, t, 'look', [0, 6, 0]), look);
    const h = shot.camera.hand ?? 0; // a hand that holds the camera is never quite still
    if (h) { const d = eye.distanceTo(look) * 0.012 * h, w = (k, p) => Math.sin(t * k + p) + 0.6 * Math.sin(t * k * 1.7 + p * 2.3) + 0.3 * Math.sin(t * k * 3.1 + p * 4.1); look.x += d * w(1.3, 1); look.y += d * 0.7 * w(1.1, 4); look.z += d * w(1.2, 2); }
    eye.y = Math.max(eye.y, Math.max(0, g.heightAt(eye.x, eye.z)) + 6);
    camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(look); camera.rotateZ(THREE.MathUtils.degToRad(along(K, t, 'roll', 0)));
    camera.fov = along(K, t, 'fov', 40); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const soft = along(K, t, 'soft', 0), focus = along(K, t, 'focus', 0) || Math.max(2, eye.distanceTo(look)); // sharp where it looks
    return { soft, focus };
  }
  // and the clouds, the land and the light for a camera that stands there
  const aim = (t) => { const d = stand(t); g.look?.(0); return d; };
  const eyeAt = (t) => { if (typeof shot.eye === 'number') return shot.eye; if (!curve?.length) return null; const x = clamp(t * 2, 0, curve.length - 1), i = Math.floor(x); return curve[i] + ((curve[i + 1] ?? curve[i]) - curve[i]) * (x - i); };
  const pose = (k) => (x) => { go(k * TICKS + Math.round(x * TICKS / 2)); return aim((k + x / 2) / fps); };
  const api = {
    get frames() { return Math.round(shot.seconds * fps); },
    // put everything in its place for a shot. game: window.__game
    begin(game, s, f = 24) {
      g = game; shot = s; fps = f; done = 0; curve = null; warm = false; Math.random = dice((s.seed ?? 1) * 7919 + 5);
      g.begin('free'); document.getElementById('help').hidden = true; g.guide?.skip?.();
      g.raiders.clear(); g.waves.state = 'calm'; g.waves.timer = 1e9; if (s.ship) g.fly(s.ship);
      const P = g.player; P.repair(1); P.pos.set(...(s.pos ?? [0, 900, 0])); P.heading = THREE.MathUtils.degToRad(s.heading ?? 0); P.sail = s.sail ?? 0.8; P.speed = P.H.vmax * P.sail;
      g.light.set(s.look ?? 'golden'); s.setup?.(g); home = P.heading; lens.cut();
      go(0); return api.frames;
    },
    // go through the shot looking twice a second, and write down how far the eye should be open all along it. It
    // knows what's coming, so it neither lags nor pumps. (The shot has to be begun again after this, on a new page)
    eyes() {
      const seen = []; const many = Math.floor(shot.seconds * 2) + 1;
      for (let i = 0; i <= many; i++) { const t = Math.min(i / 2, shot.seconds); go(Math.round(t * fps * TICKS)); shoot({ w: 320, h: 180, n: 1, keep: true, pose: () => aim(t) }); seen.push(lens.wants()); }
      return seen.map((_, i) => { let s = 0, n = 0; seen.forEach((v, j) => { const w = Math.exp(-((i - j) ** 2) / 4.5); s += v * w; n += w; }); return +(s / n).toFixed(4); });
    },
    useEyes(c) { curve = c; },
    // picture k of the shot, as a canvas
    // (the very first picture a page draws comes out a little different, so one is thrown away before it: a film that
    // carries on halfway mustn't show the joint)
    frame(k, { w = 1920, h = 1080, n = 16 } = {}) {
      if (!warm) { warm = true; const j = Math.max(0, k - 1); go(j * TICKS); shoot({ w, h, n: 1, keep: true, pose: () => aim(j / fps) }); }
      go(k * TICKS); return shoot({ w, h, n, keep: true, eye: eyeAt(k / fps), pose: pose(k) });
    },
  };
  return api;
}
