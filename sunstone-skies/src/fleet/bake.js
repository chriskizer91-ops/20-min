// bake.js: the light that never changes, worked out once when a ship's model is built and kept in every dot of it:
//   how much of the sky each dot sees (dark under the tops, behind the rails, in the gun ports), from a coarse block
//   model of the ship and what stands in front of each dot in it;
//   how much light reaches it from her lanterns and windows, and from her crystals (the shader colours them and turns
//   them up at night). So her lamps light the whole deck and cost nothing to draw.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function blur(g, X, Y, Z, r) { // a box blur along each axis, twice
  let a = g, b = new Float32Array(g.length); const w = 1 / (2 * r + 1);
  const run = (n1, n2, n, s1, s2, s) => {
    for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) {
      const o = i * s1 + j * s2; let sum = 0;
      for (let k = 0; k <= Math.min(r, n - 1); k++) sum += a[o + k * s];
      for (let k = 0; k < n; k++) { b[o + k * s] = sum * w; if (k + r + 1 < n) sum += a[o + (k + r + 1) * s]; if (k - r >= 0) sum -= a[o + (k - r) * s]; }
    }
    [a, b] = [b, a];
  };
  a = g.slice();
  for (let t = 0; t < 2; t++) { run(Y, Z, X, X, X * Y, 1); run(X, Z, Y, 1, X * Y, X); run(X, Y, Z, 1, X, X * Y); }
  return a;
}

export function bakeLight(groups, { length, glows, lights, level }) {
  const solid = groups.filter((G) => G.key === 'ship' && (!G.fit || G.fit === 'guns-std-lo'));
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const G of solid) for (let i = 0; i < G.pos.n; i += 3) for (let a = 0; a < 3; a++) { const v = G.pos.a[i + a]; if (v < lo[a]) lo[a] = v; if (v > hi[a]) hi[a] = v; }
  // the block model: how much surface there is in each block
  const c = Math.max(0.05, length / (level === 'full' ? 120 : 64)), D = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / c) + 9), [X, Y, Z] = D, o = lo.map((v) => v - 4 * c);
  const g = new Float32Array(X * Y * Z), k = 0.75 / (c * c);
  for (const G of solid) {
    const p = G.pos.a, I = G.index.a, S = G.surf.a;
    for (let t = 0; t < G.index.n; t += 3) {
      const a = I[t], b = I[t + 1], d = I[t + 2], kind = S[a * 4 + 3]; if (kind === 3 || kind === 7 || kind === 8) continue; // not ropes, crystals or crew
      const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2], ux = p[b * 3] - ax, uy = p[b * 3 + 1] - ay, uz = p[b * 3 + 2] - az, vx = p[d * 3] - ax, vy = p[d * 3 + 1] - ay, vz = p[d * 3 + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, area = 0.5 * Math.sqrt(nx * nx + ny * ny + nz * nz);
      const m = Math.min(40, Math.max(1, Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz)) / c))), part = (area * k) / (m * (m + 1) / 2);
      for (let i = 0; i < m; i++) for (let j = 0; j < m - i; j++) { const u = (i + 0.33) / m, v = (j + 0.33) / m; g[Math.floor((ax + ux * u + vx * v - o[0]) / c) + X * (Math.floor((ay + uy * u + vy * v - o[1]) / c) + Y * Math.floor((az + uz * u + vz * v - o[2]) / c))] += part; }
    }
  }
  for (let i = 0; i < g.length; i++) if (g[i] > 1) g[i] = 1;
  const g1 = blur(g, X, Y, Z, 1), g2 = blur(g, X, Y, Z, 3), XY = X * Y;
  const at = (q, x, y, z) => {
    x = clamp((x - o[0]) / c - 0.5, 0, X - 1.01); y = clamp((y - o[1]) / c - 0.5, 0, Y - 1.01); z = clamp((z - o[2]) / c - 0.5, 0, Z - 1.01);
    const i = x | 0, j = y | 0, l = z | 0, a = x - i, b = y - j, d = z - l, n = i + X * j + XY * l;
    return ((q[n] * (1 - a) + q[n + 1] * a) * (1 - b) + (q[n + X] * (1 - a) + q[n + X + 1] * a) * b) * (1 - d) + ((q[n + XY] * (1 - a) + q[n + XY + 1] * a) * (1 - b) + (q[n + XY + X] * (1 - a) + q[n + XY + X + 1] * a) * b) * d;
  };
  // the lamps: lanterns and lit windows; and the crystals
  const lamps = glows.filter((q) => q.flicker || q.chan === 8).map((q) => [q.p.x, q.p.y, q.p.z, q.size * q.size * (q.flicker ? 0.42 : 0.14)]);
  const gems = lights.map((L) => [L.p.x, L.p.y, L.p.z, L.glow]);
  const flat = (l) => new Float32Array(l.flat()), LAMPS = flat(lamps), GEMS = flat(gems);
  const lit = (l, x, y, z, nx, ny, nz) => {
    let e = 0;
    for (let i = 0; i < l.length; i += 4) {
      const dx = l[i] - x, dy = l[i + 1] - y, dz = l[i + 2] - z, s = l[i + 3], d2 = dx * dx + dy * dy + dz * dz; if (d2 > s * 130) continue; // too faint to see
      const w = ((dx * nx + dy * ny + dz * nz) / Math.sqrt(d2 + 1e-4)) * 0.8 + 0.2; if (w > 0) e += w * (s / (d2 + 0.12) - 0.0077);
    }
    return e;
  };
  for (const G of groups) {
    const p = G.pos.a, n = G.nor.a, E = G.extra.a, S = G.surf.a, cloth = G.key === 'cloth';
    for (let i = 0, v = 0; i < G.pos.n; i += 3, v += 4) {
      const x = p[i], y = p[i + 1], z = p[i + 2], nx = n[i], ny = n[i + 1], nz = n[i + 2];
      if (!cloth && S[v + 3] !== 3) {
        const a = Math.min(1, at(g, x + nx * c * 1.7, y + ny * c * 1.7, z + nz * c * 1.7)), b = Math.min(1, 1.5 * at(g1, x + nx * c * 3.6, y + ny * c * 3.6, z + nz * c * 3.6)), d = Math.min(1, 2.0 * at(g2, x + nx * c * 8, y + ny * c * 8, z + nz * c * 8));
        E[v] = Math.round(255 * (1 - 0.55 * a) * (1 - 0.62 * b) * (1 - 0.6 * d));
      }
      // cloth is lit through from either side
      const f = cloth ? 0 : 1, L = lit(LAMPS, x, y, z, nx * f, ny * f, nz * f), M = lit(GEMS, x, y, z, nx * f, ny * f, nz * f);
      E[v + 1] = Math.round(255 * Math.sqrt(Math.min(1, L * (cloth ? 2 : 1) / 4))); E[v + 2] = Math.round(255 * Math.sqrt(Math.min(1, M * (cloth ? 2 : 1) / 4)));
    }
  }
}
