// dump.cjs: takes the real landmark models out of Chris's 3D Aethermoor page (Thariea-system-maps,
// playable/Aethermoor-Tidemark.html), by opening it without a screen, standing next to each one and copying it.
//   node tools/places/dump.cjs <Aethermoor-Tidemark.html> <folder>     then tools/places/pack.mjs
// Writes one .bin per model (corners: position, colour, kind; three per triangle, metres) and models.json (what and where).
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const [,, page, out] = process.argv; fs.mkdirSync(out, { recursive: true });
(async () => {
  // the page keeps its engine to itself: hand THREE out
  const tmp = path.join(out, 'page.html'); fs.writeFileSync(tmp, fs.readFileSync(page, 'utf8').replace('await AetherEngine.start(THREE,{canvas', 'window.THREE=THREE;await AetherEngine.start(THREE,{canvas').replace('uniform sampler2D waves,depthMap,hRockN', 'uniform highp sampler2D depthMap;uniform sampler2D waves,hRockN'));
  const b = await chromium.launch({ env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', EGL_PLATFORM: 'surfaceless' }, args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 320, height: 200 } });
  p.on('pageerror', (e) => console.log('page:', e.message));
  await p.addInitScript(() => { let q = []; const real = performance.now.bind(performance); window.F = { now: 1000, real }; window.requestAnimationFrame = (f) => { q.push(f); return q.length; }; performance.now = () => F.now; F.tick = (ms) => { F.now += ms; const r = q; q = []; for (const f of r) f(F.now); }; F.waiting = () => q.length; });
  await p.goto('file://' + path.resolve(tmp)); await p.waitForFunction(() => window.AETHER && AETHER.ui && F.waiting() > 0, null, { timeout: 120000, polling: 200 });
  const n = await p.evaluate(() => { const A = AETHER; A.cancel(); A.steadiness = null; A.tape.before = A.tape.after = () => {}; A.draw = () => {};
    F.b64 = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
    F.take = (k, near) => { const a = A.anchors[k], V = A.camera.position.constructor, y = Math.max(A.groundY(a.x, a.z), A.waterY(a.x, a.z));
      A.tape.pose = { eye: new V(a.x + (near ? 6 : 120), y + (near ? 6 : 60), a.z + (near ? 6 : 120)), aim: null, yaw: 0, pitch: 0, range: Infinity, airborne: true };
      let o = null; for (let i = 0; i < 60 && !(o = near ? a.high : a.low); i++) F.tick(33);
      if (!o) return null; const g = o.geometry.attributes, parts = [];
      const c = new THREE.Color();
      o.updateMatrixWorld(true);
      o.traverse((m) => { if (!m.isMesh || m === o) return; const G = m.geometry, P = G.attributes.position, D = G.attributes.pigment, R = G.attributes.region, M = new THREE.Matrix4().copy(o.matrixWorld).invert().multiply(m.matrixWorld), v = new V();
        const ix = G.index, first = G.drawRange.start, last = Math.min(ix ? ix.count : P.count, first + G.drawRange.count), pos = new Float32Array((last - first) * 3), col = new Float32Array((last - first) * 4);
        for (let i = first; i < last; i++) { const j = ix ? ix.getX(i) : i; v.fromBufferAttribute(P, j).applyMatrix4(M); pos.set([v.x, v.y, v.z], (i - first) * 3); col.set(D ? [D.getX(j), D.getY(j), D.getZ(j), D.getW(j)] : [R ? R.getX(j) : 0, 0, 0, 1], (i - first) * 4); }
        const u = m.material.uniforms, hex = (q) => q && q.value.getHexString(); parts.push({ type: D ? 'objects' : R ? 'canopy' : 'stone', n: last - first, pos: F.b64(pos), col: F.b64(col), dark: hex(u.darkStone), light: hex(u.lightStone), brass: hex(u.brass) }); });
      return { id: a.p.id, name: a.p.name, i: a.i, j: a.j, x: a.x, y: a.y, z: a.z, ground: y, tris: g.position.count / 3, pos: F.b64(new Float32Array(g.position.array)), ink: F.b64(new Float32Array(g.ink.array)), kind: F.b64(Uint8Array.from(g.kind.array)), parts }; };
    return A.anchors.length; });
  const list = [];
  for (let k = 0; k < n; k++) for (const near of [false, true]) { const r = await p.evaluate(([k, near]) => F.take(k, near), [k, near]); if (!r) { console.log('no model', k, near); continue; }
    if (r.i !== 46 && r.j > 3) continue;
    const f = `${r.i}-${r.j}-${near ? 'near' : 'far'}`; fs.writeFileSync(`${out}/${f}.bin`, Buffer.concat([r.pos, r.ink, r.kind].map((s) => Buffer.from(s, 'base64'))));
    r.parts.forEach((q, i) => { fs.writeFileSync(`${out}/${f}-p${i}.bin`, Buffer.concat([q.pos, q.col].map((s) => Buffer.from(s, 'base64')))); delete q.pos; delete q.col; });
    delete r.pos; delete r.ink; delete r.kind; list.push({ file: f, near, ...r }); }
  fs.writeFileSync(`${out}/models.json`, JSON.stringify(list)); fs.rmSync(tmp); console.log(list.length, 'models'); await b.close();
})();
