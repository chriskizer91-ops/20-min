// pace.js: how many dots of the picture are drawn, so the game stays smooth. The screen's own size at most, and never
// more than a laptop can use (a screen with very fine dots would ask for four times as many); down to 0.6 of it each
// way when pictures come late. It goes only by pictures that really came late, not by how long the computer says one
// took: that time holds the wait in the queue too, and once kept Salt Pan at its lowest for nothing (its SPEED.md).
// It changes in few, small steps, and slowly: down after three seconds of trouble, up after a long quiet while, and a step
// up that didn't work isn't tried again for much longer. If fewer dots don't help, dots weren't the trouble (the
// processor was), and it leaves them alone.
// On Auto the quality steps down too, once the dots are at their lowest and pictures still come late.
const STEPS = [1, 0.92, 0.84, 0.76, 0.68, 0.6];
const MOST = { high: 2.8e6, medium: 1.9e6, low: 1.15e6 }; // dots
const LATE = 21.5;   // ms from one picture to the next: past this, 60 a second is missed
const LOOK = 150;    // pictures looked at together

export function makePace(S) {
  let W = 2, H = 2, step = 0, want = 'auto', resting = false, last = null, gaps = [], bad = 0, quiet = 0, wait = 12, raised = false, before = null, stuck = 0, pause = 60, skip = 60;
  const log = { gap: new Float32Array(1800), work: new Float32Array(1800), i: 0, n: 0 }; // the last half minute or so of flying
  const mid = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
  const go = (to) => { step = to; gaps = []; skip = 20; if (!S.busy) S.sheets(...api.size()); };
  const drop = () => { if (want === 'auto' && S.quality !== 'low') { step = 0; bad = 0; quiet = 0; before = null; S.setQuality(S.quality === 'high' ? 'medium' : 'low'); skip = 90; gaps = []; } };
  // once for every so many pictures: is it smooth?
  function judge() {
    const late = gaps.filter((g) => g > LATE).length / gaps.length, usual = mid(gaps), took = gaps.reduce((a, b) => a + b, 0) / 1000; gaps = [];
    if (stuck > 0) { stuck -= took; return; }
    if (late > 0.12) {
      quiet = 0;
      // a step up that didn't work: back at once, and a good while until the next try
      if (raised) { raised = false; wait = Math.min(300, wait * 3); before = null; go(step + 1); return; }
      if (!before) { if (++bad < 2) return; bad = 0; before = { usual, late, step }; } // twice in a row: it's no accident
      // (a screen shows a picture at its own beat or one beat later, so a small step down can seem to do nothing: go on down
      // before judging whether it helps)
      if (step < STEPS.length - 1) { go(Math.min(STEPS.length - 1, step + 2)); return; }
      const helped = usual < before.usual * 0.9 || late < before.late * 0.7, was = before; before = null;
      if (!helped && was.step < step) { stuck = pause; pause = Math.min(600, pause * 3); go(was.step); } else drop();
    } else {
      bad = 0; before = null; if (late > 0.02) { quiet = 0; return; }
      quiet += took; if (quiet > 8) raised = false;
      if (step > 0 && quiet > wait) { quiet = 0; raised = true; go(step - 1); }
    }
  }
  const api = {
    get scale() { return STEPS[step]; }, get want() { return want; }, log,
    screen(w, h) { W = w; H = h; },
    size() { const k = Math.min(1, Math.sqrt(MOST[S.quality] / (W * H))) * STEPS[step]; return [Math.round(W * k), Math.round(H * k)]; },
    // what the player asked for in the settings
    set(q) { if (q === want) return; want = q; step = 0; bad = quiet = stuck = 0; before = null; wait = 12; pause = 60; raised = false; skip = 60; gaps = []; S.setQuality(q === 'auto' ? 'high' : q); },
    // the game is paused, in port, or behind a menu: that isn't flying, so nothing is judged by it
    rest(on) { resting = on; last = null; gaps = []; skip = 30; },
    // a picture is about to be drawn
    beat(now) {
      const gap = last === null ? 0 : now - last; last = now;
      if (resting || gap <= 0 || gap > 250) return; // (a quarter of a second: the page was hidden, or something loaded)
      if (skip > 0) { skip--; return; }
      const k = log.i; log.gap[k] = gap; log.work[k] = work; log.i = (k + 1) % log.gap.length; log.n = Math.min(log.gap.length, log.n + 1);
      gaps.push(gap); if (gaps.length >= LOOK) judge();
    },
    // and it's handed to the graphics card: what the processor took for it, the game's own thinking too
    done(ms) { work = ms; },
    // how the flying went lately: pictures a second, the slowest one in a hundred, the processor's part (ms)
    lately(many = 1800) {
      const n = Math.min(many, log.n); if (n < 30) return null;
      const g = [], w = []; for (let j = 1; j <= n; j++) { const k = (log.i - j + log.gap.length) % log.gap.length; g.push(log.gap[k]); w.push(log.work[k]); }
      const sum = g.reduce((a, b) => a + b, 0); g.sort((a, b) => b - a); w.sort((a, b) => a - b);
      return { fps: 1000 * n / sum, slow: g[Math.floor(n * 0.01)], late: g.filter((x) => x > LATE).length / n, work: w[n >> 1], pictures: n };
    },
  };
  let work = 0;
  return api;
}
