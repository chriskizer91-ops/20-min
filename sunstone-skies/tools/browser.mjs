// browser.mjs: the browser the tools use: the one this computer has ready, or Playwright's own.
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
const ready = [process.env.CHROME_PATH, '/opt/pw-browsers/chromium'].find((p) => p && existsSync(p));
export const browser = { launch: (o = {}) => chromium.launch(ready ? { executablePath: ready, ...o } : o) };
