// atmosphere.js: the light of the sky, worked out from what air really does. Sunlight comes down through 80 km of it:
// the air itself scatters blue, haze scatters forward (the glow round the sun), and ozone high up takes out some orange,
// which is what makes an evening sky violet. A small picture of the whole sky (AZ x EL dots) is worked out here, in
// plain numbers and only when the light has changed (about 2 ms), and every shader reads it (skyAt in air.js).
// After that comes some paint: colours a look asks for on top of the truth.
//
//   paintSky(look, out)  look: see LOOKS in light.js. out: Float32Array(AZ * EL * 4)
// Across the picture: how far round from the sun (sin of half the angle: 0 towards it, 1 away from it).
// Up the picture: 0.5 is level, 1 overhead, 0 straight down; a square root gives the horizon most of the dots.
export const AZ = 64, EL = 128;

const R = 6360, TOP = 80, H0 = 0.9;                            // km: the planet, the top of the air, where the eye is
const RAY = [0.005802, 0.013558, 0.0331], MIE = 0.003996, MIEX = 0.00444, OZO = [0.00065, 0.001881, 0.000085]; // per km
const HR = 8, HM = 1.2, PI = Math.PI;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x), soft = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ozoneAt = (h) => Math.max(0, 1 - Math.abs(h - 25) / 15);

// how much air, haze and ozone lie between a height and space, for every slant: worked out once
const NH = 32, NX = 64, COL = new Float32Array(NH * NX * 3);
let ready = false;
function columns() {
  for (let j = 0; j < NH; j++) {
    const h = TOP * (j / (NH - 1)) ** 2, r = R + h, muH = -Math.sqrt(Math.max(0, 1 - (R / r) ** 2));
    for (let i = 0; i < NX; i++) {
      const mu = muH + (1 - muH) * (i / (NX - 1)) ** 2, b = r * mu, far = -b + Math.sqrt(Math.max(0, b * b - r * r + (R + TOP) ** 2)), n = 160;
      let a = 0, m = 0, o = 0;
      for (let s = 0; s < n; s++) {
        const t0 = far * (s / n) ** 2, t1 = far * ((s + 1) / n) ** 2, t = (t0 + t1) / 2, d = t1 - t0, y = Math.max(0, Math.sqrt(r * r + t * t + 2 * t * b) - R);
        a += Math.exp(-y / HR) * d; m += Math.exp(-y / HM) * d; o += ozoneAt(y) * d;
      }
      COL.set([a, m, o], (j * NX + i) * 3);
    }
  }
  ready = true;
}
// what's left of the sun's light at a height, for a slant; into S
const S = new Float32Array(3);
let ray = 1, mie = 1, ozo = 1;
function sunAt(h, mu) {
  const r = R + h, muH = -Math.sqrt(Math.max(0, 1 - (R / r) ** 2)), up = soft(-0.007, 0.007, mu - muH);
  if (up <= 0) { S[0] = S[1] = S[2] = 0; return; }
  const y = Math.sqrt(clamp(h / TOP, 0, 1)) * (NH - 1), x = Math.sqrt(clamp((mu - muH) / (1 - muH), 0, 1)) * (NX - 1);
  const j = Math.min(NH - 2, y | 0), i = Math.min(NX - 2, x | 0), v = y - j, u = x - i, o = (j * NX + i) * 3, q = o + NX * 3;
  const w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
  const a = (COL[o] * w0 + COL[o + 3] * w1 + COL[q] * w2 + COL[q + 3] * w3) * ray, m = (COL[o + 1] * w0 + COL[o + 4] * w1 + COL[q + 1] * w2 + COL[q + 4] * w3) * mie * MIEX, z = (COL[o + 2] * w0 + COL[o + 5] * w1 + COL[q + 2] * w2 + COL[q + 5] * w3) * ozo;
  for (let c = 0; c < 3; c++) S[c] = up * Math.exp(-(a * RAY[c] + m + z * OZO[c]));
}

// light that has bounced more than once, the same from every side: a small table by height and by how high the sun is
const MH = 8, MS = 20, MANY = new Float32Array(MH * MS * 3);
let manyFor = '';
const heightOf = (j) => 30 * (j / (MH - 1)) ** 2, slantOf = (i) => { const t = (i / (MS - 1)) * 2 - 0.6; return 0.72 * t * Math.abs(t); }; // sharper round level
function bounce() {
  for (let j = 0; j < MH; j++) for (let i = 0; i < MS; i++) {
    const h = heightOf(j) + 0.05, mu = Math.min(1, slantOf(i)), side = Math.sqrt(1 - mu * mu), r = R + h, L = [0, 0, 0], F = [0, 0, 0];
    for (let q = 0; q < 14; q++) {
      const y = 1 - (q + 0.5) / 7, k = Math.sqrt(1 - y * y), a = q * 2.399963, sun = y * mu + k * Math.cos(a) * side; // directions spread evenly
      const b = r * y, down = b < 0 && b * b - r * r + R * R > 0, far = down ? -b - Math.sqrt(b * b - r * r + R * R) : -b + Math.sqrt(b * b - r * r + (R + TOP) ** 2);
      let T0 = 1, T1 = 1, T2 = 1;
      for (let s = 0; s < 10; s++) {
        const t0 = far * (s / 10) ** 2, t1 = far * ((s + 1) / 10) ** 2, t = (t0 + t1) / 2, d = t1 - t0, p = Math.sqrt(r * r + t * t + 2 * t * b), z = Math.max(0, p - R);
        sunAt(z, (r * mu + t * sun) / p);
        const dr = Math.exp(-z / HR) * ray, dm = Math.exp(-z / HM) * mie, dz = ozoneAt(z) * ozo;
        for (let c = 0; c < 3; c++) {
          const sc = dr * RAY[c] + dm * MIE, ex = dr * RAY[c] + dm * MIEX + dz * OZO[c], tr = Math.exp(-ex * d), T = c === 0 ? T0 : c === 1 ? T1 : T2, g = T * sc * (1 - tr) / Math.max(ex, 1e-9);
          L[c] += g * S[c] / (4 * PI); F[c] += g; if (c === 0) T0 *= tr; else if (c === 1) T1 *= tr; else T2 *= tr;
        }
      }
      if (down) { sunAt(0, mu); const g = Math.max(0, mu) * 0.2 / PI; L[0] += T0 * S[0] * g; L[1] += T1 * S[1] * g; L[2] += T2 * S[2] * g; }
    }
    for (let c = 0; c < 3; c++) MANY[(j * MS + i) * 3 + c] = L[c] / 14 / (1 - Math.min(0.95, F[c] / 14));
  }
}
const M = new Float32Array(3);
function manyAt(h, mu) {
  const y = Math.sqrt(clamp(h / 30, 0, 1)) * (MH - 1), t = Math.sign(mu) * Math.sqrt(Math.abs(mu) / 0.72), x = clamp((t + 0.6) / 2, 0, 1) * (MS - 1);
  const j = Math.min(MH - 2, y | 0), i = Math.min(MS - 2, x | 0), v = y - j, u = x - i, o = (j * MS + i) * 3, q = o + MS * 3;
  for (let c = 0; c < 3; c++) M[c] = (MANY[o + c] * (1 - u) + MANY[o + 3 + c] * u) * (1 - v) + (MANY[q + c] * (1 - u) + MANY[q + 3 + c] * u) * v;
}

const AROUND = 9, STEPS = 22, w = new Float64Array(3), A1 = new Float32Array(AROUND * 3), A2 = new Float32Array(AROUND * 3), A3 = new Float32Array(AROUND * 3);
// a smooth curve through the few sides worked out (it's the same left and right of the sun): which four, and how much of each
const SIDE = new Uint8Array(AZ * 4), HOW = new Float64Array(AZ * 4);
for (let i = 0; i < AZ; i++) {
  const x = Math.acos(clamp(1 - 2 * (i / (AZ - 1)) ** 2, -1, 1)) / PI * (AROUND - 1), n = Math.min(AROUND - 2, x | 0), f = x - n, w = [f * (-1 + f * (2 - f)) / 2, 1 + f * f * (-5 + 3 * f) / 2, f * (1 + f * (4 - 3 * f)) / 2, f * f * (f - 1) / 2];
  for (let q = 0; q < 4; q++) { const k = n - 1 + q; SIDE[i * 4 + q] = (k < 0 ? -k : k > AROUND - 1 ? 2 * (AROUND - 1) - k : k) * 3; HOW[i * 4 + q] = w[q]; }
}
const between = (A, i, c) => { const o = i * 4; return Math.max(0, A[SIDE[o] + c] * HOW[o] + A[SIDE[o + 1] + c] * HOW[o + 1] + A[SIDE[o + 2] + c] * HOW[o + 2] + A[SIDE[o + 3] + c] * HOW[o + 3]); };

export function paintSky(look, out) {
  if (!ready) columns();
  ray = look.ray; mie = look.mie; ozo = look.ozone;
  const key = `${ray.toFixed(2)} ${mie.toFixed(1)} ${ozo.toFixed(1)}`;
  if (key !== manyFor) { manyFor = key; bounce(); }
  const l = Math.hypot(...look.sun), sy = look.sun[1] / l, sh = Math.sqrt(Math.max(0, 1 - sy * sy)), g = look.haloG, E = look.bright, r0 = R + H0;
  const { tint, rich, low, lowTall, mid, midAt, midWide, high, anti, dust } = look;
  for (let j = 0; j < EL; j++) {
    const v = (j / (EL - 1)) * 2 - 1, y = Math.sign(v) * v * v, k = Math.sqrt(1 - y * y), up = Math.min(1, 0.5 * (y + Math.sqrt(y * y + 0.0009))), kk = Math.sqrt(1 - up * up);
    // below level it's the light of the haze itself that's kept: the same long way through the air, seen from that side
    if (up > 0.0008 || !j) {
      A1.fill(0); A2.fill(0); A3.fill(0);
      const b = r0 * up, far = -b + Math.sqrt(b * b - r0 * r0 + (R + TOP) ** 2);
      let T0 = 1, T1 = 1, T2 = 1;
      for (let s = 0; s < STEPS; s++) {
        const t0 = far * (s / STEPS) ** 2, t1 = far * ((s + 1) / STEPS) ** 2, t = (t0 + t1) / 2, d = t1 - t0, p = Math.sqrt(r0 * r0 + t * t + 2 * t * b), z = Math.max(0, p - R);
        const dr = Math.exp(-z / HR) * ray, dm = Math.exp(-z / HM) * mie, dz = ozoneAt(z) * ozo;
        for (let c = 0; c < 3; c++) { const ex = dr * RAY[c] + dm * MIEX + dz * OZO[c], tr = Math.exp(-ex * d), T = c === 0 ? T0 : c === 1 ? T1 : T2; w[c] = T * (1 - tr) / Math.max(ex, 1e-9); if (c === 0) T0 *= tr; else if (c === 1) T1 *= tr; else T2 *= tr; }
        for (let a = 0; a < AROUND; a++) {
          const mu = ((r0 + t * up) * sy + t * kk * sh * Math.cos(PI * a / (AROUND - 1))) / p; sunAt(z, mu); manyAt(z, mu);
          for (let c = 0; c < 3; c++) { const q = a * 3 + c; A1[q] += w[c] * dr * RAY[c] * S[c]; A2[q] += w[c] * dm * MIE * S[c]; A3[q] += w[c] * (dr * RAY[c] + dm * MIE) * M[c]; }
        }
      }
    }
    for (let i = 0; i < AZ; i++) {
      const u = i / (AZ - 1), ca = 1 - 2 * u * u, cs = y * sy + k * sh * ca;
      const pr = 3 / (16 * PI) * (1 + cs * cs), pm = 3 / (8 * PI) * (1 - g * g) * (1 + cs * cs) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * cs, 1.5));
      let c0 = 0, c1 = 0, c2 = 0;
      for (let c = 0; c < 3; c++) { const q = E * tint[c] * (between(A1, i, c) * pr + between(A2, i, c) * pm * dust[c] + between(A3, i, c)); if (c === 0) c0 = q; else if (c === 1) c1 = q; else c2 = q; }
      // richer or paler, then the paint: a band low towards the sun, one above it, the colour overhead and the one opposite the sun
      const lum = c0 * 0.25 + c1 * 0.6 + c2 * 0.15, e = Math.max(y, 0), toward = Math.pow(0.5 + 0.5 * ca, 2.2) , dn = y < 0 ? Math.exp(y * 2.5) : 1;
      const b1 = Math.exp(-e / lowTall) * (0.06 + 0.94 * toward) * dn, x2 = (e - midAt) / midWide, b2 = Math.exp(-x2 * x2) * (0.3 + 0.7 * toward) * dn, b3 = 1 - Math.exp(-e * 3), x4 = (e - 0.13) / (e < 0.13 ? 0.26 : 0.11), b4 = Math.exp(-x4 * x4) * (1 - toward) ** 2;
      const o = (j * AZ + i) * 4;
      out[o] = Math.max(0, lum + (c0 - lum) * rich) + low[0] * b1 + mid[0] * b2 + high[0] * b3 + anti[0] * b4;
      out[o + 1] = Math.max(0, lum + (c1 - lum) * rich) + low[1] * b1 + mid[1] * b2 + high[1] * b3 + anti[1] * b4;
      out[o + 2] = Math.max(0, lum + (c2 - lum) * rich) + low[2] * b1 + mid[2] * b2 + high[2] * b3 + anti[2] * b4;
      out[o + 3] = 1;
    }
  }
  return out;
}
// the colour the sun has left after the air, at a height in km (1, 1, 1: none lost), for sun height sy (its sine)
export function sunThrough(look, sy, km = H0) { if (!ready) columns(); ray = look.ray; mie = look.mie; ozo = look.ozone; sunAt(km, sy); return [S[0], S[1], S[2]]; }
// read the picture in one direction: up (y of the direction) and the cosine of the angle round from the sun
export function readSky(out, y, ca) {
  const X = Math.sqrt(clamp((1 - ca) / 2, 0, 1)) * (AZ - 1), Y = (0.5 + 0.5 * Math.sign(y) * Math.sqrt(Math.abs(y))) * (EL - 1), i = Math.min(AZ - 2, X | 0), j = Math.min(EL - 2, Y | 0), u = X - i, v = Y - j, o = (j * AZ + i) * 4, q = o + AZ * 4;
  return [0, 1, 2].map((c) => (out[o + c] * (1 - u) + out[o + 4 + c] * u) * (1 - v) + (out[q + c] * (1 - u) + out[q + 4 + c] * u) * v);
}
