// the picture's size while flying (src/look/pace.js), against pretend laptops
import test from 'node:test';
import assert from 'node:assert/strict';
import { makePace } from '../src/look/pace.js';

// fly for some seconds: cost(dots in millions, seconds) gives the ms a picture takes; the screen shows one every `beat` ms
function fly(cost, seconds, { want = 'high', beat = 1000 / 60, w = 1910, h = 870 } = {}) {
  let size = [w, h], sheets = 0; const S = { quality: 'high', busy: false, sheets: (...s) => { size = s; sheets++; }, setQuality: (q) => { S.quality = q; } };
  const P = makePace(S); P.screen(w, h); P.set(want); const seen = [];
  for (let t = 0, now = 0; t < seconds;) { const ms = cost(size[0] * size[1] / 1e6, t, S.quality), gap = Math.ceil(ms / beat - 1e-6) * beat; now += gap; t = now / 1000; P.beat(now); seen.push([t, P.scale, S.quality]); }
  return { P, S, sheets, seen, changes: seen.filter((x, i) => i && x[1] !== seen[i - 1][1]).length };
}

test('a laptop that keeps up is left alone, on a 60 and a 144 Hz screen', () => {
  for (const beat of [1000 / 60, 1000 / 144]) { const r = fly(() => 11, 120, { beat }); assert.equal(r.P.scale, 1); assert.equal(r.changes, 0); }
});
test('one hitch now and then changes nothing', () => {
  const r = fly((_, t) => (t % 2 < 0.02 ? 60 : 9), 120); assert.equal(r.changes, 0);
});
test('too many dots: it comes down until it is smooth, and does not pump', () => {
  const r = fly((m) => 2 + m * 11, 600); assert.ok(r.P.scale < 1 && r.P.scale >= 0.6); // 20 ms at full size
  const late = r.seen.filter(([t]) => t > 300); assert.ok(late.filter((x, i) => i && x[1] !== late[i - 1][1]).length <= 4, 'at most a try or two in five minutes');
});
test('a slow processor: fewer dots do not help, so the picture stays sharp', () => {
  const r = fly(() => 25, 60); assert.equal(r.P.scale, 1);
});
test('trouble that passes: the sharpness comes back', () => {
  const r = fly((m, t) => (t < 30 ? 2 + m * 11 : 6), 200); assert.equal(r.P.scale, 1);
});
test('a weak computer on Auto goes down in quality', () => {
  const r = fly((m, _, q) => 3 + m * { high: 40, medium: 22, low: 9 }[q], 200, { want: 'auto' }); assert.notEqual(r.S.quality, 'high');
});
test('a screen with very fine dots is not drawn dot for dot', () => {
  const r = fly(() => 5, 5, { w: 3820, h: 1740 }), [w, h] = r.P.size(); assert.ok(w * h < 2.9e6 && Math.abs(w / h - 3820 / 1740) < 0.01);
});
