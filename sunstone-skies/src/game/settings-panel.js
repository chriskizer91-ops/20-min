// settings-panel.js: the settings, from the start, in port or in flight (the gear button, or Esc). In flight the
// voyage waits while it's open. Sound and music and their volumes, how fast the mouse swings the view, how much the
// camera shakes, the size of the HUD, the flight guide, and the picture: how fine it is, and a speed test whose card
// can be sent as a screenshot. Changes keep by themselves.
// (After the settings in the version of the game made with ChatGPT that Chris sent.)
import { settings, setSettings } from './settings.js';
import { on } from './events.js';
import { speedTest } from '../look/speed.js';

const SHOW = {
  volume: (x) => `${Math.round(x * 100)}%`, musicVolume: (x) => `${Math.round(x * 100)}%`, sensitivity: (x) => `${x.toFixed(1)}×`,
  shake: (x) => (x === 0 ? 'off' : `${Math.round(x * 100)}%`), hudScale: (x) => `${Math.round(x * 100)}%`,
};

// env: { stage, land, renderer (for the picture and its speed test), pause(on), flying(), guideAgain(), testSound() }
export function makeSettingsPanel(env) {
  const $ = (id) => document.getElementById(id), box = $('settings');
  let paused = false, before = null;

  function fill() {
    for (const el of box.querySelectorAll('[data-set]')) {
      const k = el.dataset.set;
      if (el.type === 'checkbox') el.checked = !!settings[k]; else el.value = String(settings[k]);
    }
    for (const el of box.querySelectorAll('[data-show]')) el.textContent = SHOW[el.dataset.show](settings[el.dataset.show]);
  }
  function open() {
    if (!box.hidden) return;
    before = document.activeElement;
    if (document.pointerLockElement) document.exitPointerLock();
    paused = env.flying(); if (paused) env.pause(true);
    fill(); box.hidden = false; document.body.classList.add('settings-open');
    $('settings-done').focus({ preventScroll: true });
  }
  function close() {
    if (box.hidden) return;
    box.hidden = true; document.body.classList.remove('settings-open');
    if (paused) env.pause(false);
    paused = false;
    before?.focus?.({ preventScroll: true });
  }
  for (const b of document.querySelectorAll('[data-settings]')) b.addEventListener('click', open);
  $('settings-done').addEventListener('click', close);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  box.addEventListener('input', (e) => {
    const el = e.target.closest('[data-set]'); if (!el) return;
    setSettings({ [el.dataset.set]: el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : Number(el.value) });
    fill();
  });
  $('settings-guide-again').addEventListener('click', () => { env.guideAgain(); setSettings({ guide: true }); fill(); $('settings-guide-again').textContent = 'The guide will show next time you fly'; });
  $('settings-test').addEventListener('click', () => env.testSound());
  // ---------- the speed test: some seconds of measuring, then a card ----------
  const card = $('speed-card'), n1 = (x) => x.toFixed(1), WORDS = { high: 'High', medium: 'Medium', low: 'Low' };
  const PARTS = { things: 'Ships, land and towns', clouds: 'Clouds', shade: 'Soft shade', air: 'Air', glow: 'Smoke and fire', lens: 'Lens' };
  let testing = false;
  function show(r) {
    const line = (a, b) => `<div><dt>${a}</dt><dd>${b}</dd></div>`, F = r.flown;
    $('speed-lines').innerHTML = [
      line('Pictures a second, here', `<b>${Math.round(r.fps)}</b>, the slowest took ${n1(r.slow)} ms`),
      F ? line('While you were flying', `<b>${Math.round(F.fps)}</b>, the slowest one in a hundred ${n1(F.slow)} ms, late ${(F.late * 100).toFixed(1)}%`) : line('While you were flying', 'nothing yet: fly a while first'),
      F ? line('Of that the processor', `${n1(F.work)} ms`) : '',
      line('The graphics card, one picture', `<b>${n1(r.ms)} ms</b> of the 16.7 there are`),
      ...Object.entries(PARTS).map(([k, name]) => line(`· ${name}`, `${n1(r.parts[k] ?? 0)} ms`)),
      ...Object.entries(r.saved).map(([k, ms]) => line(`Without the ${k}`, `${ms >= 0 ? '−' : '+'}${n1(Math.abs(ms))} ms`)),
      line('Picture', `${WORDS[r.quality]}${r.want === 'auto' ? ' (Auto)' : ''}, ${r.drawn.join(' × ')} dots, ${Math.round(r.scale * 100)}% sharp`),
      line('Screen', `${r.screen.join(' × ')}`), line('Graphics card', r.card.replace(/[<>&]/g, '')), line('Clock', `${r.exact ? 'exact' : 'rough'}, ${r.day}`),
    ].join('');
  }
  async function test() {
    if (testing) return;
    testing = true; box.hidden = true; card.hidden = false; card.classList.add('busy'); $('speed-lines').innerHTML = ''; env.stage.pace.rest(true);
    try { show(await speedTest(env, (text) => { $('speed-now').textContent = text; })); $('speed-now').textContent = 'Take a screenshot of this card and send it.'; }
    catch (e) { $('speed-now').textContent = `The test couldn't finish: ${e.message}`; }
    testing = false; card.classList.remove('busy');
  }
  $('settings-speed').addEventListener('click', test);
  $('speed-back').addEventListener('click', () => { if (testing) return; card.hidden = true; box.hidden = false; env.stage.pace.rest(paused); $('settings-done').focus({ preventScroll: true }); });
  // the speed in a corner, while flying
  const corner = $('speed-corner');
  setInterval(() => {
    corner.hidden = !settings.showSpeed; if (corner.hidden) return;
    const f = env.stage.pace.lately(120); if (f) corner.textContent = `${Math.round(f.fps)} a second · slowest ${Math.round(f.slow)} ms · ${Math.round(env.stage.scale * 100)}% sharp`;
  }, 500);
  const blur = () => { env.stage.smear(settings.blur ? 0.4 : 0); };
  on('settings', blur); blur();
  // while it's open, Esc closes it, and the game doesn't see the keys (the sliders and Tab still work: stopping the
  // key on its way down doesn't stop what it does)
  addEventListener('keydown', (e) => {
    if (!card.hidden) { e.stopImmediatePropagation(); if (e.key === 'Escape') { e.preventDefault(); $('speed-back').click(); } return; }
    if (box.hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  }, true);
  // the HUD's size follows the setting
  const size = () => document.documentElement.style.setProperty('--hud', String(settings.hudScale));
  on('settings', size); size();

  return { open, close, get on() { return !box.hidden || !card.hidden; }, test };
}
