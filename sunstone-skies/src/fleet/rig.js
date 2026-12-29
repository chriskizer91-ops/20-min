// rig.js: joins a ship's thousands of pieces into a few meshes, whatever they're made of, and makes her working parts.
// Every dot of a mesh carries what it's made of (materials.js says what each key means), so planks, brass, rope and glass
// are all drawn at once with one material (shaders.js): a ship is a handful of draw calls.
// A piece can move: it carries a channel (which control moves it), a pivot and an axis, and the shader turns it round
// that axis or slides it along it. So the wing sails fold back and furl, the gun-port lids swing open, the guns run out
// and kick back, the rudder, wheel and belly fins answer the helm.
//   channel 0 never moves; a piece's weight (0..1) scales its channel's turn, so a rope tied between a moving yard
//   and the fixed rail bends instead of tearing off the rail.
// Pieces can also belong to a fitting (armour, racing canvas, ...): each fitting's pieces are their own meshes, shown
// or hidden as the garage fits them.
import * as THREE from 'three';

export const CHANNELS = 40;
// what the shader does with a piece
export const KIND = { plain: 0, hull: 1, metal: 2, rope: 3, lamp: 4, flow: 5, window: 6, gem: 7, crew: 8 };

// a list of numbers that grows
class Grow {
  constructor(Type, n) { this.a = new Type(n); this.n = 0; }
  room(k) { if (this.n + k > this.a.length) { const b = new this.a.constructor(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } return this.a; }
  done() { return this.a.slice(0, this.n); }
}
const hash = (i) => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3(), _box = new THREE.Box3();

export class RigBatch {
  // still: a far-off ship's parts never move, so they all join the fixed meshes. surfaces: what each key is made of
  constructor({ still = false, surfaces }) { this.parts = new Map(); this.names = ['fixed']; this.still = still; this.surfaces = surfaces; this.count = 0; this.zones = {}; this.triangles = {}; }
  // a channel's number, made on first use
  ch(name) { let i = this.names.indexOf(name); if (i < 0) { i = this.names.length; this.names.push(name); } if (i >= CHANNELS) throw new Error('too many channels'); return i; }
  // key: what it's made of; matrix: where the piece goes (in the ship's frame);
  // o: { ch, pivot, axis, weight(p), furl(p), tag, fit, uv: 'keep' (its own, already in tiles), color, tile }
  add(key, g, matrix, o = {}) {
    const S = this.surfaces[key]; if (!S) throw new Error(`no surface called ${key}`);
    const A = g.attributes, P = A.position, count = P.count, moving = o.ch > 0 && !this.still, cloth = S.mesh === 'cloth';
    if (!A.normal) g.computeVertexNormals();
    const N = g.attributes.normal, id = `${S.mesh}|${o.fit ?? ''}|${moving ? 'rig' : ''}`;
    let G = this.parts.get(id);
    if (!G) this.parts.set(id, G = { key: S.mesh, fit: o.fit ?? null, moving, pos: new Grow(Float32Array, 4096), nor: new Grow(Float32Array, 4096), uv: new Grow(Float32Array, 4096), col: new Grow(Uint8Array, 4096),
      surf: new Grow(Uint8Array, 4096), extra: new Grow(Uint8Array, 4096), index: new Grow(Uint32Array, 8192), rig: moving ? new Grow(Float32Array, 4096) : null, sail: cloth ? new Grow(Float32Array, 4096) : null, crest: cloth ? new Grow(Float32Array, 4096) : null });
    const first = G.pos.n / 3, piece = this.count++, tone = 0.9 + 0.2 * hash(piece);
    const pos = G.pos.room(count * 3), nor = G.nor.room(count * 3); let k = G.pos.n;
    if (matrix) _nm.getNormalMatrix(matrix);
    for (let i = 0; i < count; i++, k += 3) {
      _p.fromBufferAttribute(P, i); _n.fromBufferAttribute(N, i);
      if (matrix) { _p.applyMatrix4(matrix); _n.applyMatrix3(_nm).normalize(); }
      pos[k] = _p.x; pos[k + 1] = _p.y; pos[k + 2] = _p.z; nor[k] = _n.x; nor[k + 1] = _n.y; nor[k + 2] = _n.z;
    }
    G.pos.n = G.nor.n = k;
    const index = g.index, ni = index ? index.count : count, idx = G.index.room(ni);
    for (let i = 0; i < ni; i++) idx[G.index.n + i] = first + (index ? index.array[i] : i);
    G.index.n += ni; this.triangles[key] = (this.triangles[key] ?? 0) + ni / 3;
    const layer = this.lay(S, g, G, o, piece);
    // the piece's colour (its square root: finer steps in the dark), what it's made of, and room for the baked light
    const c = o.color ?? S.color, col = G.col.room(count * 4), surf = G.surf.room(count * 4), extra = G.extra.room(count * 4), C = S.tint ? A.color : null, jitter = S.even ? 1 : tone;
    const own = byte(hash(piece * 7 + 3) * 255), metal = byte((o.heat ?? S.metal ?? 0) * 255), kind = S.kind ?? 0, size = kind === KIND.gem ? this.size : 0, rough = byte(size ? size * 50 : (S.rough ?? 0.6) * 255), tag = byte((o.tag ?? (S.thin && g.parameters?.radius < 0.075 ? g.parameters.radius * 10 : o.thin ? o.thin * 10 : 0)) * 255);
    const shade = (q, i) => byte(Math.sqrt(Math.min(1, c[q] * jitter * (C ? C.getComponent(i, q) : 1))) * 255); let r0 = shade(0, 0), g0 = shade(1, 0), b0 = shade(2, 0);
    for (let i = 0, j = G.col.n; i < count; i++, j += 4) {
      if (C) { r0 = shade(0, i); g0 = shade(1, i); b0 = shade(2, i); }
      col[j] = r0; col[j + 1] = g0; col[j + 2] = b0;
      col[j + 3] = own;
      surf[j] = layer; surf[j + 1] = metal; surf[j + 2] = rough; surf[j + 3] = kind;
      extra[j] = 255; extra[j + 1] = extra[j + 2] = 0; extra[j + 3] = tag;
    }
    if (o.tags) for (let i = 0; i < count; i++) extra[G.extra.n + i * 4 + 3] = byte(o.tags(pos[first * 3 + i * 3], pos[first * 3 + i * 3 + 1], pos[first * 3 + i * 3 + 2]) * 255);
    G.col.n = G.surf.n = G.extra.n = G.col.n + count * 4;
    if (cloth) {
      const s = G.sail.room(count * 4), r = G.crest.room(count * 2);
      for (let i = 0; i < count; i++) { for (let q = 0; q < 4; q++) s[G.sail.n + i * 4 + q] = A.sail ? A.sail.getComponent(i, q) : 0; r[G.crest.n + i * 2] = A.crest ? A.crest.getX(i) : 9; r[G.crest.n + i * 2 + 1] = A.crest ? A.crest.getY(i) : 9; }
      G.sail.n += count * 4; G.crest.n += count * 2;
    }
    if (moving) {
      const rig = G.rig.room(count * 10), axis = o.axis.clone().normalize();
      for (let i = 0, j = G.rig.n; i < count; i++, j += 10) {
        const f = (first + i) * 3; _p.set(pos[f], pos[f + 1], pos[f + 2]);
        const w = o.weight ? Math.min(1, Math.max(0, o.weight(_p))) : 1;
        rig[j] = o.ch + (1 - w) * 0.999; rig[j + 1] = o.pivot.x; rig[j + 2] = o.pivot.y; rig[j + 3] = o.pivot.z; rig[j + 4] = axis.x; rig[j + 5] = axis.y; rig[j + 6] = axis.z;
        if (o.furl) { const t = o.furl(_p, i); rig[j + 7] = t.x - pos[f]; rig[j + 8] = t.y - pos[f + 1]; rig[j + 9] = t.z - pos[f + 2]; } else rig[j + 7] = rig[j + 8] = rig[j + 9] = 0;
      }
      G.rig.n += count * 10;
    }
    // the pieces the game asks about by name, to know where a shot lands (game/damage.js)
    if (['canvas', 'gem', 'hull', 'band', 'deck'].includes(key)) { const z = (this.zones[key] ??= new Grow(Float32Array, 4096)); z.room(count * 3).set(pos.subarray(first * 3, first * 3 + count * 3), z.n); z.n += count * 3; }
  }
  // how the picture lies on a piece: grain runs along its length, a rope's strands wind round it, and everything keeps
  // one size in metres. Returns the layer it wears
  lay(S, g, G, o, piece) {
    const P = g.attributes.position, U = g.attributes.uv, N = g.attributes.normal, count = P.count, uv = G.uv.room(count * 2); let k = G.uv.n; G.uv.n += count * 2;
    let L = S.layer;
    if (S.kind === KIND.gem) { // from its foot to its tip
      _box.setFromBufferAttribute(P); const s = _box.getSize(_p), ax = s.y >= s.x && s.y >= s.z ? 1 : s.z >= s.x ? 2 : 0; this.size = Math.max(s.x, s.y, s.z); const a = _box.min.getComponent(ax), len = this.size || 1;
      for (let i = 0; i < count; i++, k += 2) { uv[k] = hash(piece) * 9; uv[k + 1] = (P.getComponent(i, ax) - a) / len; }
      return L;
    }
    if (o.uv === 'keep' || S.uv === 'keep') { for (let i = 0; i < count; i++, k += 2) { uv[k] = U.getX(i); uv[k + 1] = U.getY(i); } return L; }
    if (S.uv === 'none') return L;
    const off = hash(piece * 3 + 1), off2 = Math.floor(hash(piece * 5 + 2) * 8) / 8, T = S.tile, par = g.parameters;
    if (g.type === 'TubeGeometry') { const len = par.path.getLength(), round = S.kind === KIND.rope ? 1 : (par.radius * 6.283) / T[1]; for (let i = 0; i < count; i++, k += 2) { uv[k] = (U.getX(i) * len) / T[0] + off; uv[k + 1] = U.getY(i) * round + off2; } return L; }
    _box.setFromBufferAttribute(P); const s = _box.getSize(_p), turned = g.type === 'LatheGeometry' || g.type === 'CylinderGeometry';
    const dims = [s.x, s.y, s.z], order = [0, 1, 2].sort((a, b) => dims[b] - dims[a]), along = turned && s.y > 0.7 * Math.max(s.x, s.z) ? 1 : order[0];
    let t = T; if (S.wide && dims[order[1]] > 0.62) { L = S.wide.layer; t = S.wide.tile; } // a broad piece is made of boards
    const o1 = (along + 1) % 3, o2 = (along + 2) % 3;
    for (let i = 0; i < count; i++, k += 2) {
      const end = Math.abs(N.getComponent(i, along)) > 0.8, a = end ? o1 : along, b = end || Math.abs(N.getComponent(i, o1)) > Math.abs(N.getComponent(i, o2)) ? o2 : o1;
      uv[k] = P.getComponent(i, a) / t[0] + off; uv[k + 1] = P.getComponent(i, b) / t[1] + off2;
    }
    return L;
  }
  // the same batch, adding these options to every piece (a fitting, a channel) for code that doesn't know about them
  with(extra) { const b = this; return { add: (k, g, m, o = {}) => b.add(k, g, m, { ...o, ...extra }), ch: (n) => b.ch(n), with: (e) => b.with({ ...extra, ...e }) }; }
  // the finished meshes. light(groups) may paint the baked light into `extra` first (bake.js)
  build(light) {
    const groups = [...this.parts.values()]; light?.(groups);
    return groups.map((G) => {
      const g = new THREE.BufferGeometry(), F = (n, a, s, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, norm));
      F('position', G.pos.done(), 3); F('normal', G.nor.done(), 3); F('uv', G.uv.done(), 2); F('tint', G.col.done(), 4, true); F('surf', G.surf.done(), 4); F('extra', G.extra.done(), 4, true);
      if (G.sail) { F('sail', G.sail.done(), 4); F('crest', G.crest.done(), 2); }
      if (G.rig) { const B = new THREE.InterleavedBuffer(G.rig.done(), 10); g.setAttribute('rig', new THREE.InterleavedBufferAttribute(B, 1, 0)); g.setAttribute('rigP', new THREE.InterleavedBufferAttribute(B, 3, 1)); g.setAttribute('rigA', new THREE.InterleavedBufferAttribute(B, 3, 4)); g.setAttribute('rigF', new THREE.InterleavedBufferAttribute(B, 3, 7)); }
      g.setIndex(new THREE.BufferAttribute(G.index.done(), 1)); g.computeBoundingSphere();
      return { key: G.key, fit: G.fit, moving: G.moving, geometry: g };
    });
  }
  // the named pieces' points, for the game's hit zones
  points() { return Object.entries(this.zones).map(([name, z]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(z.done(), 3)); return { name, geometry: g }; }); }
}

// The controls a channel answers to: x turns it (radians), y slides it (metres along its axis), z furls it (0..1)
export function rigState(names) {
  const state = Array.from({ length: CHANNELS }, () => new THREE.Vector3());
  const index = Object.fromEntries(names.map((n, i) => [n, i]));
  return {
    state, index,
    set(name, x, y = 0, z = 0) { const i = index[name]; if (i != null) state[i].set(x, y, z); },
    get(name) { const i = index[name]; return i != null ? state[i] : null; },
    // every channel whose name starts with this
    each(prefix, fn) { for (const [n, i] of Object.entries(index)) if (n.startsWith(prefix)) fn(state[i], n); },
  };
}
