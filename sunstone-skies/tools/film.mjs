// film.mjs: makes a film out of the game. How to write a shot list, in plain words: docs/film.md
//   node tools/film.mjs films/example.cjs                 the finished film: every picture out of many, 1920 x 1080
//   node tools/film.mjs films/example.cjs --rough         a quick rough: small, one picture each
//   more: --only name,name (some of its shots)  --size 3840x2160  --n 32  --fps 30  --seconds 2 (only the start of each shot)
//         --stills 5 (five single pictures of each shot, no film)  --gpu (use this computer's graphics card)  --again (forget what's there)
// Pictures go to shots/film/<film>[-rough]/<shot>/, and the film beside them as an .mp4. Stopped halfway, the same
// command carries on where it was. A shot that was changed is made again from its start.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, renameSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve, basename, join } from 'node:path';

const require = createRequire(import.meta.url), root = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2), file = args.find((a, i) => !a.startsWith('--') && !['--only', '--size', '--n', '--fps', '--seconds', '--stills', '--game'].includes(args[i - 1]));
const flag = (name) => args.includes(`--${name}`), opt = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args[i + 1]; };
if (!file) { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\nimport')[0].replace(/^\/\/ ?/gm, '')); process.exit(1); }
const film = /\.json$/.test(file) ? JSON.parse(readFileSync(file, 'utf8')) : require(resolve(file));
const rough = flag('rough'), size = (opt('size') ?? (rough ? '640x360' : film.size ?? '1920x1080')).split('x').map(Number), n = Number(opt('n') ?? (rough ? 1 : film.n ?? 24)), fps = Number(opt('fps') ?? film.fps ?? 24);
if (size.length !== 2 || size.some((x) => !(x > 1) || x % 2) || !(n >= 1) || !(fps > 0)) { console.error('The size has to be like 1920x1080 (even numbers), and --n and --fps whole numbers.'); process.exit(1); }
const name = (film.name ?? basename(file).replace(/\.\w+$/, '')).replace(/[^\w-]+/g, '-'), out = join(root, 'shots/film', name + (rough ? '-rough' : ''));
const game = resolve(opt('game') ?? join(root, 'dist/game.html'));
if (!existsSync(game)) { console.error('Build the game first: node tools/build.mjs game'); process.exit(1); }
const only = opt('only')?.split(','), shots = film.shots.map((s, i) => ({ name: `shot-${i + 1}`, ...s, ...(opt('seconds') ? { seconds: Math.min(s.seconds, Number(opt('seconds'))) } : {}) })).filter((s) => !only || only.includes(s.name));
if (!shots.length) { console.error(`No such shot. This film has: ${film.shots.map((s, i) => s.name ?? `shot-${i + 1}`).join(', ')}`); process.exit(1); }

// a shot as text the page can read back, its functions too
const text = (v) => (typeof v === 'function' ? (/^(async\s+)?(function|\(|[\w$]+\s*=>)/.test(v.toString()) ? `(${v})` : `(function ${v})`) : Array.isArray(v) ? `[${v.map(text).join(',')}]` : v && typeof v === 'object' ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}:${text(x)}`).join(',')}}` : v === undefined ? 'undefined' : JSON.stringify(v));

async function browser() {
  const { chromium } = require('playwright'), mesa = '/usr/share/glvnd/egl_vendor.d/50_mesa.json';
  const how = flag('gpu') ? { headless: false, args: ['--ignore-gpu-blocklist', '--window-size=500,300'] }
    : existsSync(mesa) ? { env: { ...process.env, __EGL_VENDOR_LIBRARY_FILENAMES: mesa, LIBGL_ALWAYS_SOFTWARE: '1', EGL_PLATFORM: 'surfaceless' }, args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] }
      : { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
  try { return await chromium.launch(how); } catch (e) { // no browser of its own: the computer's Chrome or Edge
    for (const channel of ['chrome', 'msedge']) try { return await chromium.launch({ ...how, channel }); } catch { /* the next */ }
    const at = process.env.CHROME_PATH; if (at && existsSync(at)) return chromium.launch({ ...how, executablePath: at });
    throw e;
  }
}
// a page with the game open and its clock in our hands: nothing moves unless the film says so
async function open(b, shot) {
  const p = await b.newPage({ viewport: { width: 480, height: 270 } });
  p.on('pageerror', (e) => console.log('  the page says:', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('  the page says:', m.text().slice(0, 600)); });
  await p.addInitScript(() => { window.__now = 1000; performance.now = () => window.__now; window.requestAnimationFrame = () => 0; let a = 1; Math.random = () => { a = (a * 48271) % 2147483647; return a / 2147483647; }; try { localStorage.clear(); } catch { /* none */ } });
  await p.goto(`file://${game}`);
  for (const t = Date.now(); !(await p.evaluate(() => !!window.__game?.ready || !document.getElementById('error').hidden));) { if (Date.now() - t > 300000) throw new Error('the game did not open'); await new Promise((ok) => setTimeout(ok, 200)); }
  const wrong = await p.evaluate(() => document.getElementById('error').textContent); if (wrong) throw new Error(wrong);
  await p.evaluate(`window.__shot = ${text(shot)}; __game.stage.film.begin(__game, window.__shot, ${fps})`);
  return p;
}

const time = (s) => (s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
if (flag('again')) rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const k of ['SIGINT', 'SIGTERM']) process.on(k, () => { console.log('Stopped. The same command carries on from here.'); process.exit(1); });
const b = await browser(), parts = [], stills = Number(opt('stills') ?? 0);
try {
  for (const shot of shots) {
    const dir = join(out, shot.name + (stills ? '-stills' : '')), frames = Math.round(shot.seconds * fps), pic = (k) => join(dir, `${String(k).padStart(5, '0')}.png`);
    // what the shot was when its pictures were made: if anything changed, they're made again
    const mark = createHash('sha1').update(text(shot) + [size, n, fps].join() + createHash('sha1').update(readFileSync(game)).digest('hex')).digest('hex'), markAt = join(dir, 'shot.txt');
    if (!existsSync(markAt) || readFileSync(markAt, 'utf8') !== mark) { rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); writeFileSync(markAt, mark); }
    const all = stills ? Array.from({ length: stills }, (_, i) => Math.round((i + 0.5) / stills * (frames - 1))) : Array.from({ length: frames }, (_, k) => k), todo = all.filter((k) => !existsSync(pic(k)));
    parts.push({ dir, frames });
    if (!todo.length) { console.log(`${shot.name}: already there`); continue; }
    // first how far the lens's eye is open all along the shot, then the pictures
    const eyesAt = join(dir, 'eyes.json');
    if (!existsSync(eyesAt) && typeof shot.eye !== 'number') { const p = await open(b, shot); writeFileSync(eyesAt, JSON.stringify(await p.evaluate(() => window.__game.stage.film.eyes()))); await p.close(); }
    const p = await open(b, shot); if (existsSync(eyesAt)) await p.evaluate((c) => window.__game.stage.film.useEyes(c), JSON.parse(readFileSync(eyesAt, 'utf8')));
    const t0 = Date.now(); let made = 0;
    for (const k of todo) {
      const url = await p.evaluate(([k, w, h, n]) => window.__game.stage.film.frame(k, { w, h, n }).toDataURL('image/png'), [k, ...size, n]);
      writeFileSync(pic(k) + '.part', Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')); renameSync(pic(k) + '.part', pic(k)); // (a half-written picture is never taken for a whole one)
      made++; if (made === 1 || made % 12 === 0 || made === todo.length) console.log(`${shot.name}: ${all.length - todo.length + made} of ${all.length}, ${time((Date.now() - t0) / 1000 / made * (todo.length - made))} to go`);
    }
    await p.close();
  }
} finally { await b.close(); }
if (stills) { console.log(`Stills in ${out}`); process.exit(0); }
// and all of it into one film
const mp4 = join(out, `${name}${only ? '-' + only.join('-') : ''}.mp4`), inputs = parts.flatMap((p) => ['-framerate', String(fps), '-i', join(p.dir, '%05d.png')]);
const made = spawnSync(process.env.FFMPEG ?? 'ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', `${parts.map((_, i) => `[${i}:v]`).join('')}concat=n=${parts.length}:v=1:a=0,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]`, '-map', '[v]', '-c:v', 'libx264', '-crf', rough ? '20' : '14', '-preset', rough ? 'veryfast' : 'slow', '-tune', 'film',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
if (made.error || made.status) { console.error(`The pictures are all there, but ffmpeg couldn't join them${made.error ? ' (is it installed?)' : ''}: ${out}`); process.exit(1); }
console.log(`The film: ${mp4}  (${size.join(' x ')}, ${fps} a second, ${(parts.reduce((a, p) => a + p.frames, 0) / fps).toFixed(1)} s, each picture out of ${n})`);
