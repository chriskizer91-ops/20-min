// speed.js: how long the graphics card takes for a picture, and for each part of it (the settings' speed test).
// makeClock(renderer) -> { mark(name), take() }: stage.js calls mark() where a part begins, and mark(null) at the end.
// With the browser's own graphics clock it's exact; without it, the clock waits after every part until the card is
// done, which is close enough to compare.
// speedTest(env) looks at the picture there is now, for some seconds, and says what it found.
import * as THREE from 'three';

export function makeClock(renderer) {
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), one = new Uint8Array(4);
  const tiny = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const finish = () => { const was = renderer.getRenderTarget(); renderer.setRenderTarget(tiny); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); renderer.setRenderTarget(was); };
  let open = null, waiting = [], sums = {}, pictures = 0, at = 0;
  const put = (name, ms) => { sums[name] = (sums[name] ?? 0) + ms; };
  return {
    exact: !!ext,
    mark(name) {
      if (ext) {
        if (open) gl.endQuery(ext.TIME_ELAPSED_EXT);
        if (name) { const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); waiting.push({ name, q }); }
      } else { finish(); const now = performance.now(); if (open) put(open, now - at); at = now; }
      open = name; if (!name) pictures++;
    },
    // the answers come some pictures later: ms for each part of one picture, or null when there are none yet
    async take() {
      for (let i = 0; waiting.length && i < 200; i++) {
        const w = waiting[0];
        if (!gl.getQueryParameter(w.q, gl.QUERY_RESULT_AVAILABLE)) { await new Promise((ok) => setTimeout(ok, 10)); continue; }
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) put(w.name, gl.getQueryParameter(w.q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(w.q); waiting.shift();
      }
      for (const w of waiting) gl.deleteQuery(w.q); waiting = [];
      const out = Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, v / Math.max(1, pictures)])), n = pictures; sums = {}; pictures = 0;
      return n ? { parts: out, all: Object.values(out).reduce((a, b) => a + b, 0) } : null;
    },
    dispose() { tiny.dispose(); },
  };
}

const next = () => new Promise((ok) => requestAnimationFrame(ok));
const middle = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1] ?? 0; };

// env: { stage, land, renderer }. tell(line) hears what's being measured
export async function speedTest({ stage, land, renderer }, tell = () => {}) {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), flown = stage.pace.lately();
  const gaps = []; let last = null;
  tell('Looking at how steadily the pictures come…');
  for (const until = performance.now() + 3500; performance.now() < until;) { const now = await next(); if (last !== null) gaps.push(now - last); last = now; }
  const clock = makeClock(renderer);
  const measure = async (what) => { tell(`Measuring ${what}…`); stage.probe = null; for (let i = 0; i < 6; i++) await next(); stage.probe = clock; const from = performance.now(); let n = 0; while (n < 60 && (n < 5 || performance.now() - from < 1200)) { await next(); n++; } stage.probe = null; return clock.take(); };
  const all = await measure('the whole picture'); const without = {};
  try {
    for (const [name, off, on] of [
      ['clouds', () => { stage.off.clouds = true; }, () => { stage.off.clouds = false; }],
      ['land, sea and towns', () => { land.group.visible = false; }, () => { land.group.visible = true; }],
      ['lens', () => { stage.off.lens = true; }, () => { stage.off.lens = false; }],
    ]) { off(); try { without[name] = await measure(`it without the ${name}`); } finally { on(); } }
  } finally { stage.probe = null; clock.dispose(); }
  gaps.sort((a, b) => b - a); const sum = gaps.reduce((a, b) => a + b, 0), size = new THREE.Vector2(); renderer.getDrawingBufferSize(size);
  return {
    card: info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)).replace(/^ANGLE \((.*)\)$/, '$1').replace(/Direct3D.*$/, '').replace(/^[^,]*, /, '').replace(/[, ]+$/, '') : 'unknown',
    screen: [size.x, size.y], drawn: stage.pace.size(), quality: stage.quality, want: stage.pace.want, scale: stage.scale, exact: clock.exact, day: new Date().toISOString().slice(0, 10),
    fps: 1000 * gaps.length / Math.max(1, sum), slow: gaps[0] ?? 0, usual: middle(gaps), flown, ms: all?.all ?? 0, parts: all?.parts ?? {},
    saved: Object.fromEntries(Object.entries(without).map(([k, v]) => [k, (all?.all ?? 0) - (v?.all ?? 0)])),
  };
}
