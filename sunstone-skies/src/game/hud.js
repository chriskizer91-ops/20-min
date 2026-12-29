// hud.js: the drawn parts of what you read in flight: the compass across the top, the round chart in the corner (and
// the big one, M), the dial's arcs, and the sight in the middle with its lock and lead. main.js says what's true, these
// draw it. Sizes are in the HUD's own pixels; `ui` is how much the whole HUD is scaled.
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const GOLD = '#f2cf8a', CREAM = '#fbf1dc', FOE = '#ff7f63', AETHER = '#a8ecf4', DARK = 'rgba(6, 9, 18, 0.85)';

// an arc of a circle as an SVG path, clockwise; 0 is up
export const arc = (r, from, to) => { const p = (a) => { const t = (a - 90) * Math.PI / 180; return `${(Math.cos(t) * r).toFixed(2)} ${(Math.sin(t) * r).toFixed(2)}`; }; return `M${p(from)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${p(to)}`; };
// how far an arc is filled, 0 to 1 (its path has pathLength 100)
export const fill = (el, x) => { el.style.strokeDashoffset = (100 * (1 - clamp(x, 0, 1))).toFixed(1); };

// ---------- the speed dial: how fast she goes, outside, and the sail she's set to, inside ----------
const FROM = -135, SWEEP = 270;
export function makeDial() {
  $('speed-track').setAttribute('d', arc(60, FROM, FROM + SWEEP)); $('speed-arc').setAttribute('d', arc(60, FROM, FROM + SWEEP));
  $('sail-track').setAttribute('d', arc(53, FROM, FROM + SWEEP)); $('sail-bar').setAttribute('d', arc(53, FROM, FROM + SWEEP));
  let d = '';
  for (let i = 0; i <= 20; i++) { const t = (FROM + SWEEP * i / 20 - 90) * Math.PI / 180, a = 64.5, b = i % 5 ? 66 : 68.5; d += `M${(Math.cos(t) * a).toFixed(1)} ${(Math.sin(t) * a).toFixed(1)}L${(Math.cos(t) * b).toFixed(1)} ${(Math.sin(t) * b).toFixed(1)}`; }
  $('dial-ticks').setAttribute('d', d);
  return (speed, sail) => { fill($('speed-arc'), speed); fill($('sail-bar'), sail); $('speed-pin').setAttribute('transform', `rotate(${(FROM + SWEEP * clamp(sail, 0, 1)).toFixed(1)})`); };
}

// ---------- the compass: a tape of bearings, the way you look in the middle ----------
const NAMES = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
const off = (a, b) => ((a - b + 540) % 360) - 180; // degrees from b to a, the short way
export function makeCompass() {
  const c = $('compass').querySelector('canvas'), g = c.getContext('2d'), W = 460, H = 46, PX = 4.1;
  let was = '';
  return (view, bow, marks, ui) => { // marks: [{ at: bearing, kind: 'foe' | 'captain' | 'locked' | 'way' }]
    const k = ui * devicePixelRatio, now = `${view.toFixed(1)} ${bow.toFixed(1)} ${k.toFixed(2)} ${marks.map((m) => m.at.toFixed(1) + m.kind).join()}`;
    if (now === was) return; was = now;
    if (c.width !== Math.round(W * k)) { c.width = Math.round(W * k); c.height = Math.round(H * k); }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const text = (s, x, y, colour) => { g.strokeStyle = DARK; g.lineWidth = 3; g.strokeText(s, x, y); g.fillStyle = colour; g.fillText(s, x, y); };
    const line = (x, a, b, w, colour) => { g.fillStyle = DARK; g.fillRect(x - w / 2 - 1, a - 1, w + 2, b - a + 2); g.fillStyle = colour; g.fillRect(x - w / 2, a, w, b - a); };
    g.fillStyle = 'rgba(242, 207, 138, 0.75)'; g.fillRect(0, 30, W, 1);
    const half = W / 2 / PX, first = Math.ceil((view - half) / 5) * 5;
    for (let d = first; d <= view + half; d += 5) {
      const x = W / 2 + (d - view) * PX, n = ((d % 360) + 360) % 360;
      if (NAMES[n] !== undefined) { g.font = n % 90 ? '21px "Pirata One"' : '28px "Pirata One"'; text(NAMES[n], x, 15, n % 90 ? CREAM : GOLD); }
      else if (n % 15 === 0) { g.font = '700 13px "Alegreya Sans"'; text(String(n), x, 16, '#f3e8d0'); line(x, 25, 30, 1.2, CREAM); }
      else line(x, 26.5, 30, 1, 'rgba(251, 241, 220, 0.6)');
    }
    // where her bow points
    const b = clamp(off(bow, view) * PX, -W / 2 + 46, W / 2 - 46) + W / 2;
    g.beginPath(); g.moveTo(b, 31); g.lineTo(b + 4.5, 40); g.lineTo(b, 37.5); g.lineTo(b - 4.5, 40); g.closePath(); g.strokeStyle = DARK; g.lineWidth = 2.5; g.stroke(); g.fillStyle = GOLD; g.fill();
    // raiders and the way to go, held at the ends when they're further round
    for (const m of marks) {
      const x = clamp(off(m.at, view) * PX, -W / 2 + 40, W / 2 - 40) + W / 2, s = m.kind === 'foe' ? 4 : 5.2;
      g.beginPath(); g.moveTo(x, 30.5 - s); g.lineTo(x + s, 30.5); g.lineTo(x, 30.5 + s); g.lineTo(x - s, 30.5); g.closePath();
      g.strokeStyle = DARK; g.lineWidth = 3; g.stroke(); g.fillStyle = m.kind === 'way' ? AETHER : m.kind === 'foe' ? FOE : '#ffcf6a'; g.fill();
    }
    // the middle
    g.beginPath(); g.moveTo(W / 2 - 5, 0); g.lineTo(W / 2 + 5, 0); g.lineTo(W / 2, 6); g.closePath(); g.strokeStyle = DARK; g.lineWidth = 2; g.stroke(); g.fillStyle = CREAM; g.fill();
  };
}

// ---------- the chart ----------
// the painted map turned into an engraved chart, once: warmer and quieter, with thin lines across it
export function paintMap(img) {
  const c = document.createElement('canvas'), W = c.width = img.naturalWidth, H = c.height = img.naturalHeight, g = c.getContext('2d');
  g.filter = 'saturate(0.62) contrast(1.05)'; g.drawImage(img, 0, 0); g.filter = 'none';
  g.globalCompositeOperation = 'soft-light'; g.fillStyle = 'rgba(255, 214, 140, 0.75)'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(226, 206, 170, 0.75)'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over'; g.strokeStyle = 'rgba(255, 236, 196, 0.13)'; g.lineWidth = 1.2;
  g.beginPath(); for (let i = 1; i < 12; i++) { g.moveTo(W * i / 12, 0); g.lineTo(W * i / 12, H); } for (let i = 1; i < 8; i++) { g.moveTo(0, H * i / 8); g.lineTo(W, H * i / 8); } g.stroke();
  return c;
}
// the brass round the small chart, once
export function ringArt() {
  let t = ''; for (let i = 0; i < 72; i++) { const a = i * 5 * Math.PI / 180, r = i % 18 === 0 ? 0 : i % 6 === 0 ? 84.5 : 86; if (r) t += `M${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}L${(Math.cos(a) * 88.5).toFixed(1)} ${(Math.sin(a) * 88.5).toFixed(1)}`; }
  return `<circle r="85.5" fill="none" stroke="#0b101c" stroke-opacity=".82" stroke-width="9"/><circle r="90" fill="none" stroke="url(#brass)" stroke-width="2.6"/><circle r="81.5" fill="none" stroke="url(#brass)" stroke-width="1.4"/><path d="${t}" stroke="#e8c480" stroke-opacity=".75" fill="none"/>
    <circle cy="-85.5" r="11" fill="#0b101c" stroke="url(#brass)" stroke-width="1.6"/><text y="-80.6" text-anchor="middle" style="font:15px 'Pirata One';fill:#f2cf8a">N</text>
    ${[90, 180, 270].map((a) => `<path transform="rotate(${a})" d="M0-90l3.2 4.5-3.2 4.5-3.2-4.5Z" fill="#e8c480"/>`).join('')}`;
}
const PLACES = [['The Verdant Wilds', 0.3, 0.2], ['The Gloamwood', 0.17, 0.56], ['The Gloomfen', 0.36, 0.78], ['The Hearthsea', 0.5, 0.45], ['The Ironspire Peaks', 0.72, 0.2], ['The Sunscorch Wastes', 0.76, 0.66]];
// s: { art, MAP, at: her place, heading, look: the way the camera looks, foes: [{ x, z, locked, captain }], big, extra(ctx, W, H, big, size) }
export function drawChart(g, w, h, s) {
  const { MAP, big } = s, px = big ? w / 900 : w / 164; // one of the chart's own pixels
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1d3a4c'; g.fillRect(0, 0, w, h);
  // small: 9 km across, with her in the middle; big: all of it
  const W = big ? w : w * MAP.w / 9000, H = W * MAP.h / MAP.w, ox = big ? 0 : w / 2 - (s.at.x / MAP.w + 0.5) * W, oy = big ? 0 : h / 2 - (s.at.z / MAP.h + 0.5) * H;
  g.imageSmoothingQuality = 'high'; g.drawImage(s.art, ox, oy, W, H);
  // darker towards the rim
  const v = g.createRadialGradient(w / 2, h / 2, h * (big ? 0.42 : 0.32), w / 2, h / 2, big ? w * 0.6 : h * 0.5);
  v.addColorStop(0, 'rgba(18, 12, 10, 0)'); v.addColorStop(1, big ? 'rgba(18, 12, 10, 0.45)' : 'rgba(10, 12, 20, 0.62)'); g.fillStyle = v; g.fillRect(0, 0, w, h);
  g.translate(ox, oy);
  const at = (x, z) => [(x / MAP.w + 0.5) * W, (z / MAP.h + 0.5) * H], [x, y] = at(s.at.x, s.at.z);
  if (big) {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${28 * px}px "Pirata One"`; g.lineJoin = 'round';
    for (const [name, u, v] of PLACES) { g.strokeStyle = 'rgba(24, 18, 14, 0.8)'; g.lineWidth = 4.5 * px; g.strokeText(name, u * W, v * H); g.fillStyle = '#ffefca'; g.fillText(name, u * W, v * H); }
  }
  // the way you look
  const a = Math.PI / 2 - s.look, r = (big ? 90 : 66) * px, light = g.createRadialGradient(x, y, 0, x, y, r);
  light.addColorStop(0, 'rgba(255, 240, 205, 0.55)'); light.addColorStop(1, 'rgba(255, 240, 205, 0)');
  g.fillStyle = light; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a - 0.5, a + 0.5); g.closePath(); g.fill();
  s.extra?.(g, W, H, big, (big ? 9 : 6) * px);
  for (const f of s.foes) {
    let [fx, fy] = at(f.x, f.z);
    if (!big) { const dx = fx - x, dy = fy - y, d = Math.hypot(dx, dy), m = w / 2 - 9 * px; if (d > m) { fx = x + dx / d * m; fy = y + dy / d * m; } } // off the small chart: at its rim
    const q = (f.captain ? 5.5 : 4.2) * px;
    g.beginPath(); g.moveTo(fx, fy - q); g.lineTo(fx + q, fy); g.lineTo(fx, fy + q); g.lineTo(fx - q, fy); g.closePath();
    g.strokeStyle = DARK; g.lineWidth = 2.6 * px; g.stroke(); g.fillStyle = f.locked || f.captain ? '#ffcf6a' : FOE; g.fill();
  }
  g.save(); g.translate(x, y); g.rotate(-s.heading + Math.PI);
  const q = (big ? 9 : 7.5) * px;
  g.beginPath(); g.moveTo(0, -q * 1.35); g.lineTo(q * 0.8, q); g.lineTo(0, q * 0.5); g.lineTo(-q * 0.8, q); g.closePath(); g.strokeStyle = DARK; g.lineWidth = 3 * px; g.lineJoin = 'round'; g.stroke(); g.fillStyle = '#fff0c4'; g.fill();
  g.restore();
}

// ---------- the sight: the ring that fills as the guns reload, the corners round the raider they're on, and the lead ----------
export function makeSight(camera) {
  const aim = $('aim'), bar = $('reload-bar'), lock = $('lock'), lead = $('lead'), p = new THREE.Vector3(), q = new THREE.Vector3();
  let cls = '', box = null, loaded = true;
  const at = (v) => { p.copy(v).project(camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight, front: p.z < 1 }; };
  // s: { guns, wait (0 ready .. 1 just fired), target: the raider locked on, reach, aimPoint }
  return (dt, s) => {
    const ready = s.guns > 0 && s.wait <= 0, now = `${s.guns ? '' : 'none '}${s.target ? 'locked ' : ''}${s.target && !s.reach ? 'far ' : ''}${ready ? 'ready' : ''}`.trim();
    if (now !== cls || (ready && !loaded)) { const pop = ready && !loaded; aim.className = now + (pop ? ' pop' : aim.classList.contains('pop') && now === cls ? ' pop' : ''); cls = now; }
    loaded = ready;
    fill(bar, s.guns ? 1 - s.wait : 0);
    const T = s.target;
    let on = false;
    if (T) {
      const L = T.R.length, m = at(q.copy(T.f.pos).setY(T.f.pos.y + L * 0.18)), size = clamp(L * 0.62 * innerHeight / (Math.tan(camera.fov * Math.PI / 360) * camera.position.distanceTo(T.f.pos)), 40, innerHeight * 0.7);
      if (m.front) {
        const k = box ? 1 - Math.exp(-dt * 16) : 1; box ??= { x: m.x, y: m.y, w: size * 1.7 };
        box.x += (m.x - box.x) * k; box.y += (m.y - box.y) * k; box.w += (size - box.w) * (1 - Math.exp(-dt * 11));
        lock.style.width = `${box.w.toFixed(1)}px`; lock.style.height = `${(box.w * 0.8).toFixed(1)}px`;
        lock.style.transform = `translate(${(box.x - box.w / 2).toFixed(1)}px, ${(box.y - box.w * 0.4).toFixed(1)}px)`;
        on = true;
      }
    } else box = null;
    lock.className = on ? (s.reach ? 'on' : 'on far') : '';
    const showLead = on && s.reach && s.guns > 0;
    if (showLead) { const m = at(s.aimPoint); lead.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`; }
    lead.className = showLead ? 'on' : '';
  };
}
