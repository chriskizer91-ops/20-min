// icons.js: the little pictures of the game's face, drawn here as lines: the icons, the six ships from the side, and a
// small sky for each chart. In the page, <i data-icon="hull"></i> is filled in by fillIcons.

// each on a 24 x 24 square, in lines of the text's own colour
const LINE = {
  hull: '<path class="f" d="M2 9.5c3.5 1 7 1.3 11 1 3.2-.3 6-1.2 9.5-3-1 4-3 8.5-6 10.5H7C4 17 2.5 13.5 2 9.5Z"/><path d="M9 9.5V4h4.5v5"/>',
  sails: '<path d="M12 1.5v21"/><path class="f" d="M8 3h8c.9 2 1 4.2.7 6.5-3-1-6.4-1-9.4 0C7 7.2 7.1 5 8 3ZM5.5 11.5h13c1.3 2.8 1.5 5.5 1 8.5-4.8-1.7-10.2-1.7-15 0-.5-3-.3-5.7 1-8.5Z"/>',
  crystals: '<path class="f" d="M12 1.5 17.5 8v8L12 22.5V10.5L17.5 8 12 10.5 6.5 8Z"/><path d="M12 1.5 6.5 8v8l5.5 6.5"/>',
  star: '<path d="M12 3.2 14 10l6.8 2-6.8 2L12 20.8 10 14l-6.8-2L10 10Z"/>',
  gun: '<path d="M3.5 10.2 17 6.8l1.7 5.6L5.6 16.2a3 3 0 0 1-2.1-6Z"/><circle cx="10" cy="17.2" r="3.3"/><path d="m17.2 6.2 2.6-.7 2.2 7-2.6.7"/>',
  shard: '<path d="m13.5 2.5 4.5 7-6 12-6-8.5Z"/><path d="m6 13 6-2 6-1.5M12 11l1.5-8.5M12 11v10.5"/>',
  hold: '<path d="M4 10.5h16V19H4Z"/><path d="M4 10.5C4 7.5 5.5 5.5 8 5.5h8c2.5 0 4 2 4 5M12 9v4.5M10.3 12h3.4v2.8h-3.4Z"/>',
  photo: '<path d="M3.5 8h4l1.6-2.5h5.8L16.5 8h4v11h-17Z"/><circle cx="12" cy="13.3" r="3.4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3.2M12 17.8V21M3 12h3.2M17.8 12H21M5.6 5.6l2.3 2.3M16.1 16.1l2.3 2.3M18.4 5.6l-2.3 2.3M7.9 16.1l-2.3 2.3"/><circle cx="12" cy="12" r="6.2"/>',
  garage: '<circle cx="12" cy="5" r="2"/><path d="M12 7v13.5M8 10h8M4 13.5c.6 4.3 3.6 7 8 7s7.4-2.7 8-7M4 13.5l-1.2 2.3M4 13.5l2.4 1.2M20 13.5l1.2 2.3M20 13.5l-2.4 1.2"/>',
  help: '<rect x="3" y="6.5" width="18" height="11.5" rx="2"/><path d="M6.5 10h.01M10.2 10h.01M13.8 10h.01M17.5 10h.01M8 14.5h8"/>',
  surge: '<path d="M4 7h9.5M2.5 12h9M4 17h9.5"/><path d="m13 4.5 8 7.5-8 7.5"/>',
  double: '<circle cx="8.5" cy="15" r="4.7"/><circle cx="16.5" cy="7.5" r="3.7"/><path d="m12.5 4.5-2-1.8M20.5 11.5l1.5 1.7"/>',
  control: '<path d="M13.5 5.5 5.3 13.7a2.5 2.5 0 0 0 3.5 3.5l8.2-8.2"/><path d="M12.5 3.5 20 11l-2 2-7.5-7.5Z" transform="rotate(-6 16 8)"/><path d="M5 20.5h14"/>',
  ward: '<path d="M12 2.8 19.5 5.5v6c0 4.8-3 8-7.5 9.8-4.5-1.8-7.5-5-7.5-9.8v-6Z"/><path d="m12 7.5 2.8 4.3L12 16.5l-2.8-4.7Z"/>',
  height: '<path d="M12 20V5M7 9.5 12 4.5l5 5"/>',
  flag: '<path d="M6 21V3.5M6 4.5c4-2 7 2 12.5 0v8.5c-5.5 2-8.5-2-12.5 0"/>',
  warn: '<path d="M12 4 21 19.5H3Z"/><path d="M12 10v4.5M12 17v.01"/>',
  ring: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.2"/><path d="M12 1.8v4.4M12 17.8v4.4M1.8 12h4.4M17.8 12h4.4"/>',
  chart: '<path d="M3.5 6 9 4l6 2 5.5-2v14L15 20l-6-2-5.5 2Z"/><path d="M9 4v14M15 6v14"/>',
  tune: '<path d="M6 4v16M12 4v16M18 4v16"/><path d="M3.8 9h4.4M9.8 15h4.4M15.8 7.5h4.4" stroke-width="3"/>',
  captain: '<path d="M3 13.5C5 8 8 6 12 6s7 2 9 7.5c-2.5-1.6-5.5-2.3-9-2.3s-6.5.7-9 2.3Z"/><path d="M6 13c0 4.5 2.5 7 6 7s6-2.5 6-7M12 7.2v2.3"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  tick: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  next: '<path d="M4 12h15M13.5 6.5 19 12l-5.5 5.5"/>',
};
export const icon = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${LINE[name] ?? ''}</svg>`;
export function fillIcons(root = document) {
  for (const el of root.querySelectorAll('i[data-icon]')) { el.outerHTML = icon(el.dataset.icon); }
}

// the six ships from the side, all to one scale of their own: how many masts, how long the hull, how deep
const SIDE = {
  skiff: { len: 46, deep: 9, masts: [[4, 34]] }, cutter: { len: 60, deep: 10, masts: [[-9, 36], [13, 30]] },
  brig: { len: 74, deep: 12, masts: [[-16, 38], [12, 42]] }, frigate: { len: 88, deep: 13, masts: [[-26, 36], [0, 44], [24, 38]] },
  galleon: { len: 92, deep: 18, masts: [[-27, 34], [-1, 44], [25, 38]] }, manowar: { len: 100, deep: 20, masts: [[-32, 36], [-7, 46], [18, 44], [39, 28]] },
};
export function silhouette(id) {
  const S = SIDE[id] ?? SIDE.brig, h = S.len / 2, y = 54, d = S.deep, n = (x) => +x.toFixed(1);
  let out = `<path d="M${-h} ${y - 5}L${n(-h + 7)} ${y - 4}Q0 ${y + 3} ${n(h - 10)} ${y - 3}L${h + 9} ${y - 10}L${n(h - 1)} ${y + 1}Q${n(h - 9)} ${y + d} ${n(h * 0.45)} ${y + d}H${n(-h * 0.6)}Q${n(-h + 4)} ${y + d - 1} ${-h} ${y - 5}Z"/>`;
  for (const [x, t] of S.masts) {
    const top = y - t, w = t * 0.27, sail = (a, b, k) => { const u = y - t * a, v = y - t * b, p = w * k; return `<path d="M${n(x - p * 0.72)} ${n(u)}H${n(x + p * 0.72)}Q${n(x + p * 0.9 + 3)} ${n((u + v) / 2)} ${n(x + p)} ${n(v)}Q${x} ${n(v - 2.5)} ${n(x - p)} ${n(v)}Q${n(x - p * 0.7 + 2)} ${n((u + v) / 2)} ${n(x - p * 0.72)} ${n(u)}Z"/>`; };
    out += `<path d="M${x - 0.5} ${y}V${n(top)}h1V${y}Z"/>${sail(0.96, 0.62, 0.8)}${sail(0.57, 0.16, 1)}`;
  }
  return `<svg class="side" viewBox="-62 6 124 70" aria-hidden="true">${out}</svg>`;
}

// a chart's sky, small: a low gold sun over cloud, a red storm sunset, the moon and stars
const n1 = (x) => Math.round(x * 10) / 10;
const hash = (i) => { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); };
function bank(y, tall, seed, fill, op) { // a bank of cloud, puff by puff
  let d = `M-10 100L-10 ${y}`;
  for (let i = 0, x = -10; x < 330; i++) { const w = 22 + hash(seed + i) * 34, h = tall * (0.4 + hash(seed + i + 40) * 0.8); d += `C${n1(x + w * 0.05)} ${n1(y - h)} ${n1(x + w * 0.95)} ${n1(y - h)} ${n1(x + w)} ${n1(y - hash(seed + i + 9) * 3)}`; x += w; }
  return `<path d="${d}V100Z" fill="${fill}" opacity="${op}"/>`;
}
export function skyArt(id) {
  const g = (name, stops) => `<linearGradient id="${name}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const N = { fair: ['sk-g1', '#fff3cf'], rough: ['sk-g2', '#ffb65a'], black: ['sk-g3', '#9dbcff'] }[id], glow = `<radialGradient id="${N[0]}"><stop offset=".08" stop-color="${N[1]}" stop-opacity=".9"/><stop offset=".4" stop-color="${N[1]}" stop-opacity=".28"/><stop offset="1" stop-color="${N[1]}" stop-opacity="0"/></radialGradient>`;
  let sky, body;
  if (id === 'fair') {
    sky = g('sk-fair', [[0, '#3f74b8'], [0.45, '#9db8cf'], [0.7, '#ffdc9c'], [1, '#f2a95c']]);
    body = `<circle cx="186" cy="38" r="60" fill="url(#sk-g1)"/><circle cx="186" cy="38" r="9" fill="#fffbe8"/>${bank(66, 20, 3, '#fff1d8', 0.75)}${bank(80, 20, 21, '#f3c78f', 0.95)}${bank(92, 14, 57, '#b98a72', 1)}`;
  } else if (id === 'rough') {
    sky = g('sk-rough', [[0, '#2a2347'], [0.42, '#7a3551'], [0.72, '#ef6a34'], [1, '#7c2a2c']]);
    body = `<circle cx="112" cy="50" r="64" fill="url(#sk-g2)"/><circle cx="112" cy="50" r="10" fill="#ffe9b0"/><g transform="translate(0 44) scale(1 -1)">${bank(26, 16, 80, '#1f1a38', 0.9)}</g><path transform="translate(-34 0)" d="M232 20 224 38h8l-7 22 19-28h-9l7-12Z" fill="#fff3cd"/>${bank(76, 20, 12, '#7b2f3c', 0.95)}${bank(90, 18, 33, '#331a35', 1)}`;
  } else {
    sky = g('sk-black', [[0, '#050a1c'], [0.6, '#16264d'], [1, '#33508a']]);
    let stars = ''; for (let i = 0; i < 46; i++) stars += `<circle cx="${n1(hash(i) * 320)}" cy="${n1(hash(i + 70) * 62)}" r="${n1(0.5 + hash(i + 33) * 1.0)}" opacity="${n1(0.4 + hash(i + 5) * 0.6)}"/>`;
    body = `<g fill="#dfe9ff">${stars}</g><circle cx="176" cy="34" r="56" fill="url(#sk-g3)"/><path d="M181 21a14 14 0 1 1-13 22 13 13 0 0 0 13-22Z" fill="#f4f7ff"/>${bank(76, 18, 90, '#2c4377', 0.9)}${bank(90, 16, 44, '#0b1430', 1)}`;
  }
  return `<svg class="sky" viewBox="0 0 320 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${sky}${glow}</defs><rect width="320" height="100" fill="url(#sk-${id})"/>${body}</svg>`;
}
