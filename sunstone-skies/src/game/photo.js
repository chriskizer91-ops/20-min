// photo.js: the photo camera (O). The game stops where it is, the HUD goes, and the camera is free to fly round the
// Captain's ship: drag to swing round her, the mouse wheel (or − and +) to come closer or stand off, Shift and drag to
// move the view, a lens from wide to long, height and tilt, the time of day, the light, and how soft the background
// is. Save picture makes a finished picture out of many (src/look/film.js), 1920 or 3840 dots wide, and keeps it as a
// file; O or Esc goes back to flying.
// (After the photo camera in the version of the game made with ChatGPT that Chris sent.)
import * as THREE from 'three';
import { emit } from './events.js';
import { LOOKS } from '../look/light.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// env: { camera, renderer, scene, stage, light, lens, player(), cam, canFly() (in flight, not in port or going down), pause(on), input }
export function makePhoto(env) {
  const $ = (id) => document.getElementById(id), canvas = env.renderer.domElement, { stage, light, lens } = env;
  let shot = null; // the photo camera, while it's out: where it's looking from, and what to put back after
  const val = (id) => Number($(id).value);

  function enter() {
    if (shot || !env.canFly()) return false;
    const P = env.player(), c = env.camera, target = P.pos.clone(), L = P.ship.recipe.length;
    target.y += L * 0.22 + 2;
    const off = c.position.clone().sub(target), dist = off.length();
    shot = {
      target, dist, L, yaw: Math.atan2(off.x, off.z), pitch: Math.asin(clamp(off.y / Math.max(1, dist), -0.99, 0.99)),
      min: L * 0.3 + 6, drag: null, key: '', since: 0, making: false,
      put: { fov: c.fov, pos: c.position.clone(), q: c.quaternion.clone(), look: light.name, now: { ...light.now }, light: lens.light },
    };
    if (document.pointerLockElement) document.exitPointerLock();
    env.pause(true);
    document.body.classList.add('photo');
    $('photo').hidden = false;
    $('photo-lens').value = String(Math.round(c.fov)); $('photo-lens-n').textContent = `${Math.round(c.fov)}°`;
    $('photo-light').value = String(Math.round(lens.light * 100));
    for (const id of ['photo-height', 'photo-roll', 'photo-soft']) $(id).value = '0';
    $('photo-look').value = LOOKS[light.name] ? light.name : 'golden';
    $('photo-note').textContent = '';
    lens.quick = true; // the clock stands still, so the lens's eye can't take its time
    emit('mode', { mode: 'photo' });
    return true;
  }
  function exit() {
    if (!shot || shot.making) return;
    const c = env.camera, put = shot.put;
    shot = null; stage.held = false;
    c.fov = put.fov; c.updateProjectionMatrix(); c.position.copy(put.pos); c.quaternion.copy(put.q);
    lens.light = put.light; lens.quick = false;
    if ($('photo-look').value !== put.look) { light.set(put.now); if (LOOKS[put.look]) light.go(put.look, 0.5); }
    document.body.classList.remove('photo');
    $('photo').hidden = true;
    env.pause(false);
    emit('mode', { mode: 'flight' });
  }
  // place the camera for the picture
  const at = new THREE.Vector3();
  function place() {
    const c = env.camera, cp = Math.cos(shot.pitch), lift = val('photo-height') / 100 * shot.L * 0.8;
    at.copy(shot.target); at.y += lift;
    c.position.set(at.x + Math.sin(shot.yaw) * cp * shot.dist, Math.max(20, at.y + Math.sin(shot.pitch) * shot.dist), at.z + Math.cos(shot.yaw) * cp * shot.dist);
    c.up.set(0, 1, 0); c.lookAt(at); c.rotateZ(THREE.MathUtils.degToRad(val('photo-roll')));
    c.fov = val('photo-lens'); c.updateProjectionMatrix();
    lens.light = val('photo-light') / 100;
  }
  const soft = () => val('photo-soft') / 100;
  // more pictures in one the softer it is, or the softness would show as a row of ghosts
  const many = (h) => clamp(Math.round((soft() * 0.02 * h / 1.9) ** 2), 16, 144);
  // every frame while it's out. A soft background takes many pictures, so it shows once nothing has moved for a moment
  function frame() {
    if (!shot) return;
    place(); if (shot.making) return;
    const key = [shot.yaw, shot.pitch, shot.dist, ...shot.target.toArray(), ...['photo-height', 'photo-roll', 'photo-lens', 'photo-light', 'photo-soft', 'photo-look'].map((id) => $(id).value), canvas.width, canvas.height].join();
    if (key !== shot.key) { shot.key = key; shot.since = performance.now(); stage.held = false; }
    else if (soft() > 0 && !stage.held && performance.now() - shot.since > 350) {
      const mine = shot; stage.held = true;
      stage.shootSlowly({ w: canvas.width, h: canvas.height, n: Math.min(48, many(canvas.height)), focus: shot.dist, soft: soft(), show: true, pose: place, stop: () => shot !== mine || !stage.held }).catch(() => {});
    }
  }
  const zoom = (k) => { if (shot && !shot.making) shot.dist = clamp(shot.dist * k, shot.min, 4500); };
  // On claude.ai the page can't download a file by itself: it offers the picture and the player says yes or no. Opened
  // as a file of its own, it saves the picture straight into the downloads.
  const onClaude = !!window.claude?.use;
  const downloads = onClaude ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null);
  const note = (text) => { $('photo-note').textContent = text; };
  const cannot = 'The picture couldn\'t be saved here: use your computer\'s screenshot keys.';
  const named = () => `Sunstone Skies ${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`;
  // keep a picture file: bytes, or a link that holds it
  function keep(bytes, url) {
    const name = named();
    if (onClaude) {
      note('Saving…');
      return downloads.then((d) => {
        if (!d) { note(cannot); return; }
        return d.save({ filename: name, data: bytes }).then(
          (r) => note(r?.status === 'delivered' ? 'Picture sent.' : 'Picture saved, into your downloads.'),
          (e) => note(e?.code === 'declined' ? 'Not saved.' : e?.code === 'rate_limited' ? 'One moment, then Save picture again.' : cannot));
      }).catch(() => note(cannot));
    }
    const a = document.createElement('a');
    a.download = name; a.href = url;
    document.body.append(a); a.click(); a.remove();
    note('Picture saved, into your downloads.');
    return Promise.resolve();
  }
  // as on the screen: at once, and handed back. The bigger ones take some seconds: a promise
  function save() {
    if (!shot || shot.making) return null;
    const size = $('photo-size').value;
    if (size === 'screen' && !soft()) {
      try {
        stage.held = false; place(); env.draw(); // the picture is read straight after drawing it
        const url = canvas.toDataURL('image/png'), bin = atob(url.slice(url.indexOf(',') + 1)), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        keep(bytes, url);
        return url;
      } catch { note(cannot); return null; }
    }
    const [w, h] = size === 'screen' ? [canvas.width, canvas.height] : size.split('x').map(Number);
    return finish(w, h);
  }
  async function finish(w, h) {
    const n = many(h), buttons = ['photo-save', 'photo-back'].map($); shot.making = true; stage.held = false;
    while (stage.busy) await new Promise((ok) => setTimeout(ok, 5)); // the soft view on the screen stops first
    for (const b of buttons) b.disabled = true;
    try {
      const pic = await stage.shootSlowly({ w, h, n, focus: shot.dist, soft: soft(), pose: place, tick: (i) => note(`Making the picture: ${Math.round(i / n * 100)}%`) });
      note('Saving…');
      const blob = await new Promise((ok) => pic.toBlob(ok, 'image/png')), url = URL.createObjectURL(blob);
      await keep(new Uint8Array(await blob.arrayBuffer()), url); setTimeout(() => URL.revokeObjectURL(url), 60000);
      return pic;
    } catch { note(cannot); return null; } finally { shot.making = false; shot.key = ''; for (const b of buttons) b.disabled = false; }
  }

  $('btn-photo').addEventListener('click', () => (shot ? exit() : enter()));
  $('photo-back').addEventListener('click', exit);
  $('photo-save').addEventListener('click', save);
  $('photo-in').addEventListener('click', () => zoom(1 / 1.18));
  $('photo-out').addEventListener('click', () => zoom(1.18));
  $('photo-lens').addEventListener('input', () => { $('photo-lens-n').textContent = `${$('photo-lens').value}°`; });
  $('photo-look').addEventListener('change', () => { if (shot) light.set($('photo-look').value); });
  // the mouse flies the photo camera, and nothing else, while it's out
  canvas.addEventListener('pointerdown', (e) => {
    if (!shot) return;
    e.preventDefault(); e.stopImmediatePropagation();
    shot.drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* still works */ }
  }, true);
  canvas.addEventListener('pointermove', (e) => {
    if (!shot) return;
    e.stopImmediatePropagation();
    const d = shot.drag; if (!d || d.id !== e.pointerId) return;
    if (shot.making) return;
    if (e.shiftKey) { // move the view: as far as the mouse goes at the ship's distance
      const k = 2 * shot.dist * Math.tan(THREE.MathUtils.degToRad(val('photo-lens')) / 2) / innerHeight, x = (e.clientX - d.x) * k;
      shot.target.x -= Math.cos(shot.yaw) * x; shot.target.z += Math.sin(shot.yaw) * x; shot.target.y += (e.clientY - d.y) * k;
    } else {
    shot.yaw -= (e.clientX - d.x) * 0.006; shot.pitch = clamp(shot.pitch + (e.clientY - d.y) * 0.004, -0.6, 1.43); }
    d.x = e.clientX; d.y = e.clientY;
  }, true);
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => { if (shot) { e.stopImmediatePropagation(); shot.drag = null; } }, true);
  for (const type of ['mousedown', 'mouseup']) canvas.addEventListener(type, (e) => { if (shot) e.stopImmediatePropagation(); }, true);
  canvas.addEventListener('wheel', (e) => { if (!shot) return; e.preventDefault(); e.stopImmediatePropagation(); zoom(Math.exp(Math.sign(e.deltaY) * 0.1)); }, { capture: true, passive: false });
  addEventListener('keydown', (e) => {
    if (!shot) return;
    const k = e.key.toLowerCase();
    if (/^(input|select)$/i.test(e.target.tagName) && k.startsWith('arrow')) { e.stopImmediatePropagation(); return; } // a slider's own keys
    if (k === 'escape' || k === 'o') { e.preventDefault(); e.stopImmediatePropagation(); exit(); }
    else if (k === '+' || k === '=') { zoom(1 / 1.18); e.stopImmediatePropagation(); }
    else if (k === '-') { zoom(1.18); e.stopImmediatePropagation(); }
    else e.stopImmediatePropagation(); // the game's own keys wait until the photo camera is put away
  }, true);

  return { enter, exit, frame, save, get on() { return !!shot; }, get view() { return shot && { yaw: shot.yaw, pitch: shot.pitch, dist: shot.dist }; } };
}
