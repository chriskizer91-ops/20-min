// check-land.cjs: can anyone fly into the land? Every ship is flown low and fast, with the wheel hard down, over the
// mountains, mesas and coasts from many sides, without drawing. Run: node tools/build.mjs game && node tools/check-land.cjs
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: ['/opt/pw-browsers/chromium'].find(require('fs').existsSync), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 64, height: 36 } });
  p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('file://' + require('path').resolve(__dirname, '../dist/game.html'));
  await p.waitForFunction(() => window.__game?.ready, null, { timeout: 60000 });
  const out = await p.evaluate(() => {
    const g = window.__game; g.begin('explore'); g.stage.render = () => {}; const all = [];
    const spots = [[6000, -4200], [3500, -5200], [8200, -900], [7000, 2500], [-9800, -6900], [1500, -2600], [-5000, 0]];
    for (const id of ['skiff', 'frigate', 'manowar']) {
      g.fly(id); const P = g.player; const r = { id, least: 1e9, jump: 0, bend: 0, slowest: 1e9, top: 0 };
      spots.forEach(([x, z], i) => { for (let k = 0; k < 3; k++) {
        const a = i * 1.3 + k * 2.1;
        P.repair(1); P.pos.set(x - Math.sin(a) * 1800, 0, z - Math.cos(a) * 1800); P.pos.y = Math.max(0, g.heightAt(P.pos.x, P.pos.z)) + 130; P.heading = a; P.sail = 1; P.speed = P.H.vmax; P.vy = 0;
        const c = { turn: 0, climb: -1, sail: 1 }; let vy = 0, vv = 0;
        for (let t = 0; t < 70; t += 1 / 30) {
          P.update(1 / 30, c); const o = P.pos.y - Math.max(0, g.heightAt(P.pos.x, P.pos.z));
          if (o < r.least) { r.least = o; r.at = [Math.round(P.pos.x), Math.round(P.pos.z)]; }
          if (t > 1) { r.jump = Math.max(r.jump, Math.abs(P.vy - vy)); } vy = P.vy; r.top = Math.max(r.top, P.vy); r.slowest = Math.min(r.slowest, P.speed);
        } } });
      all.push(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(1) : v])));
    }
    return all;
  });
  let bad = 0; for (const r of out) { console.log(JSON.stringify(r)); if (r.least < 80) bad++; }
  console.log(bad ? 'some came too close to the land' : 'all good'); await b.close(); process.exit(bad ? 1 : 0);
})();
