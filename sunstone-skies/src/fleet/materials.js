// materials.js: what each levelled-up ship is made of. The builders put their pieces down under a name (`brass`, `wood`,
// `canvas`, ...); SURFACES says what each name means: which painted surface it wears (paint.js), its colour, how metal
// and how rough it is, and what kind of thing it is to the shader (shaders.js). All of it is drawn with two materials, one
// for everything solid and one for cloth. Every ship gets its own copies sharing one set of uniforms, so its damage and
// power show on it alone.
import * as THREE from 'three';
import { patch, depthFor, shipUniforms } from './shaders.js';
import { paintShips, LAYER, TILE, RECTS } from './paint.js';
import { KIND } from './rig.js';

// Colours in linear light: the Captain's plum and cream over dark timber, with gold for the carvings only; or a
// raider's: charred planks, black iron, black and crimson cloth, red lamps
export const COLOURS = {
  captain: { strake: [0.088, 0.011, 0.045], trim: [0.115, 0.012, 0.058], cloth: [0.86, 0.77, 0.61], crest: [0.105, 0.012, 0.052], dark: 0, pennant: [[0.85, 0.52, 0.14], [0.30, 0.03, 0.17]], silk: [0.86, 0.80, 0.68], silkTrim: [0.72, 0.42, 0.10],
    planks: [0.185, 0.092, 0.046], deck: [0.42, 0.265, 0.142], wood: [0.180, 0.086, 0.041], spar: [0.270, 0.130, 0.054], boat: [0.10, 0.012, 0.05], lids: [0.27, 0.145, 0.045],
    gilt: [0.80, 0.455, 0.135], brass: [0.56, 0.335, 0.115], bronze: [0.30, 0.170, 0.080], band: [0.46, 0.27, 0.095], iron: [0.20, 0.20, 0.22], plates: [0.150, 0.158, 0.185],
    lamp: [1.0, 0.50, 0.15], gem: [1.0, 0.36, 0.045], coat: [0.10, 0.013, 0.062], cuff: [0.62, 0.40, 0.12], shirt: [0.55, 0.48, 0.38], slops: [0.10, 0.085, 0.07] },
  raider: { strake: [0.016, 0.012, 0.013], trim: [0.42, 0.018, 0.014], cloth: [0.9, 0.9, 0.9], crest: [0.55, 0.028, 0.02], dark: 1, pennant: [[0.02, 0.015, 0.015], [0.60, 0.022, 0.016]], silk: [0.055, 0.045, 0.047], silkTrim: [0.55, 0.03, 0.02],
    planks: [0.046, 0.029, 0.024], deck: [0.125, 0.092, 0.068], wood: [0.055, 0.037, 0.028], spar: [0.060, 0.038, 0.027], boat: [0.20, 0.012, 0.010], lids: [0.26, 0.016, 0.012],
    gilt: [0.42, 0.060, 0.035], brass: [0.27, 0.17, 0.095], bronze: [0.15, 0.10, 0.07], band: [0.17, 0.125, 0.10], iron: [0.12, 0.12, 0.13], plates: [0.105, 0.103, 0.11],
    lamp: [1.0, 0.075, 0.018], gem: [1.0, 0.20, 0.030], coat: [0.018, 0.015, 0.016], cuff: [0.45, 0.02, 0.016], shirt: [0.22, 0.02, 0.016], slops: [0.03, 0.026, 0.024] },
};

// ts: how large the planks are drawn (the big ships' are a little larger)
function surfaces(C, ts) {
  const T = (n, k = ts) => TILE[n].map((v) => v * k), plain = (o) => ({ mesh: 'ship', kind: KIND.plain, layer: LAYER.grain, tile: T('grain'), ...o }), metal = (color, rough, o = {}) => ({ mesh: 'ship', kind: KIND.metal, layer: LAYER.metal, uv: 'none', color, rough, metal: 1, thin: true, ...o });
  const boards = { layer: LAYER.planks, tile: T('planks') };
  return {
    hull: { mesh: 'ship', kind: KIND.hull, layer: LAYER.planks, tile: T('planks'), color: C.planks, rough: 0.62, even: true },
    plates: { mesh: 'ship', kind: KIND.hull, layer: LAYER.plates, tile: T('plates'), color: C.plates, rough: 0.5, metal: 0.75, even: true },
    deck: plain({ layer: LAYER.deck, tile: T('deck'), color: C.deck, rough: 0.8 }),
    wood: plain({ color: C.wood, rough: 0.55, wide: boards }), spar: plain({ color: C.spar, rough: 0.42 }),
    lid: plain({ color: C.lids, rough: 0.5, tile: T('grain', ts * 0.5) }), redlead: plain({ color: [0.20, 0.028, 0.016], rough: 0.6 }), dark: plain({ color: [0.006, 0.004, 0.003], rough: 1 }), plumwood: plain({ color: C.boat, rough: 0.45, layer: LAYER.planks, tile: T('planks', ts * 0.6) }),
    band: { mesh: 'ship', kind: KIND.metal, layer: LAYER.band, uv: 'keep', color: C.band, rough: 0.40, metal: 1, even: true },
    brass: metal(C.brass, 0.36), bronze: metal(C.bronze, 0.42), gilt: metal(C.gilt, 0.30), iron: metal(C.iron, 0.50),
    rope: { mesh: 'ship', kind: KIND.rope, layer: LAYER.rope, tile: TILE.rope, color: [0.165, 0.115, 0.068], rough: 0.9, thin: true },
    glass: { mesh: 'ship', kind: KIND.lamp, layer: LAYER.metal, uv: 'none', color: C.lamp, rough: 0.15, even: true },
    flow: { mesh: 'ship', kind: KIND.flow, layer: LAYER.metal, uv: 'keep', color: C.gem, rough: 0.15, even: true },
    parts: { mesh: 'ship', kind: KIND.window, layer: LAYER.parts, uv: 'keep', color: [1, 1, 1], even: true },
    gem: { mesh: 'ship', kind: KIND.gem, layer: LAYER.metal, color: C.gem, metal: 1, even: true }, crystal: { mesh: 'ship', kind: KIND.gem, layer: LAYER.metal, color: C.gem, metal: 0.55, even: true },
    crew: { mesh: 'ship', kind: KIND.crew, layer: LAYER.canvas, uv: 'keep', color: [1, 1, 1], rough: 0.85, even: true },
    canvas: { mesh: 'cloth', layer: LAYER.canvas, uv: 'keep', color: [1, 1, 1], tint: true, even: true }, silk: { mesh: 'cloth', layer: LAYER.canvas, uv: 'keep', color: C.silk, tint: true, even: true }, flag: { mesh: 'cloth', layer: LAYER.canvas, uv: 'keep', color: [1, 1, 1], tint: true, even: true },
  };
}

export function fleetArt(art) {
  const paint = paintShips(art.renderer);
  // a fresh set of materials for one ship
  function instance(colours = COLOURS.captain) {
    const U = shipUniforms(), set = (k, c) => U[k].value.setRGB(...c, THREE.LinearSRGBColorSpace);
    set('uPaint', colours.strake); set('uLampCol', colours.lamp); set('uGemCol', colours.gem); set('uCrest', colours.crest); set('uCloth', colours.cloth); U.uDark.value = colours.dark;
    const made = {}, once = (id, f) => (made[id] ??= f());
    const feats = (key, rig) => [...(key === 'cloth' ? ['CLOTH'] : []), ...(rig ? ['RIG'] : [])];
    return {
      U, colours,
      get: (key, rig = false) => once(`${key}${rig}`, () => patch(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, name: `${key}${rig ? ' moving' : ''}` }), U, paint, feats(key, rig))),
      depth: (key, rig = false) => once(`d${key}${rig}`, () => depthFor(U, feats(key, rig))),
      ownDepth: (key, rig = false) => once(`o${key}${rig}`, () => depthFor(U, feats(key, rig), true)),
      // storm canvas: heavier, greyer sailcloth
      storm(on) { const c = colours.cloth; set('uCloth', on ? (colours.dark ? [0.6, 0.6, 0.66] : [0.50, 0.44, 0.36]) : c); },
    };
  }
  return { ...art, rects: RECTS, tiles: TILE, surfaces, instance };
}
