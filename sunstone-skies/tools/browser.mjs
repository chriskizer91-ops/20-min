// browser.mjs: the browser the tools use: the one this computer has ready, or Playwright's own.
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
const ready = [process.env.CHROME_PATH, '/opt/pw-browsers/chromium'].find((p) => p && existsSync(p));
// Without a graphics card, Mesa draws several times faster than the browser's own software drawing
const mesa = '/usr/share/glvnd/egl_vendor.d/50_mesa.json', fast = !process.env.SLOW_DRAWING && existsSync(mesa) && existsSync('/usr/lib/x86_64-linux-gnu/libEGL_mesa.so.0');
export const browser = { launch: (o = {}) => chromium.launch({ ...(ready ? { executablePath: ready } : {}), ...o,
  ...(fast ? { args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'], env: { ...process.env, __EGL_VENDOR_LIBRARY_FILENAMES: mesa, LIBGL_ALWAYS_SOFTWARE: '1', EGL_PLATFORM: 'surfaceless' } } : {}) }) };
// The game's clock runs on, but it draws only the pictures that are asked for: __draw says how many more
export const drawOnlyWhenAsked = (page) => page.evaluate(() => {
  const S = window.__game.stage, draw = S.render; window.__draw = 1;
  S.render = (target) => { if (target || window.__draw > 0) { window.__draw--; draw(target); } };
});
export const freshPicture = async (page) => { await page.evaluate(() => { if (window.__draw != null) window.__draw = 2; }); await page.waitForFunction(() => !(window.__draw > 0), null, { timeout: 120000 }); };
