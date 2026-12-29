// minimap.mjs: makes assets/map/minimap.webp (1536 x 1024), the corner map: the game's own land, drawn by the game's own
// shader from straight above. Run it after bake.py, or when the land's colours change:   node tools/land/minimap.mjs
// (CHROME=path uses that browser instead of Playwright's own)
import { build } from 'esbuild';
import { chromium } from 'playwright';
import sharp from 'sharp';
import { writeFileSync, rmSync, mkdirSync } from 'node:fs';

const here = new URL('.', import.meta.url).pathname, root = here + '../../';
const out = await build({ entryPoints: [here + 'minimap-page.js'], bundle: true, format: 'iife', write: false, loader: { '.webp': 'dataurl' }, logLevel: 'error' });
mkdirSync(root + 'shots', { recursive: true });
const page = root + 'shots/minimap.html'; writeFileSync(page, `<!doctype html><meta charset="utf-8"><canvas></canvas><script>${out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script>`);
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'], env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: '1', EGL_PLATFORM: 'surfaceless', __EGL_VENDOR_LIBRARY_FILENAMES: '/usr/share/glvnd/egl_vendor.d/50_mesa.json' } });
try {
  const p = await b.newPage(); p.on('console', (m) => console.log(m.text().slice(0, 800))); await p.goto('file://' + page);
  await p.waitForFunction(() => window.done, null, { timeout: 300000 }); const png = await p.evaluate(() => window.done);
  if (!png.startsWith('data:')) throw new Error(png);
  const i = await sharp(Buffer.from(png.split(',')[1], 'base64')).resize(1536, 1024, { kernel: 'lanczos3' }).sharpen({ sigma: 0.6 }).webp({ quality: 84 }).toFile(root + 'assets/map/minimap.webp');
  console.log(`assets/map/minimap.webp: ${(i.size / 1024).toFixed(0)} KB`);
} finally { await b.close(); rmSync(page, { force: true }); }
