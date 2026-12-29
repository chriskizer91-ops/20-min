// effects.js: the game's way to the fire, the smoke and the wind (src/look/fx*.js): smoke from damaged ships and ships
// going down, the Sunstone Ward, the abilities' light, and everything the wind carries.
import { makeFx, fxReady } from '../look/fx.js';
import { makeBattle } from '../look/fx-battle.js';
import { makeRibbons } from '../look/fx-trails.js';
import { makeWard, makePowers } from '../look/fx-magic.js';
import { makeWind } from '../look/fx-wind.js';
import { on } from './events.js';

export { makeWard, fxReady };

// The smoke, and the clock of all the effects: update(dt, camera) once a step, after everything else has said its piece
export function makeSmoke(scene) {
  const fx = makeFx(scene);
  return {
    fx, battle: makeBattle(scene), update: fx.update, clear: fx.clear,
    // a plain puff at p drifting with v, growing from s0 to s1 metres across over its life; shade 0 is black, 1 pale grey
    emit: (p, v, life, s0, s1, shade, a = 0.75) => fx.puff(p, v, { life, from: s0, to: s1, thick: a, color: 0.08 + 0.75 * shade, drag: 1.2, rise: 1 }),
  };
}

// Smoke, flames and embers off a ship as she's damaged, and all of it when she goes down
export const smokeFrom = (flyer, smoke, _sparks, dt) => smoke.battle.burn(flyer, dt);

// The wind, the abilities and the ward together. env: { player(), raiders, abilities, ward, quality() }
export function makeAir(smoke, env) {
  const { fx } = smoke, ribbons = makeRibbons(fx), wind = makeWind(fx, ribbons), powers = makePowers(fx, ribbons, 12);
  on('ability', ({ id }) => powers.on(id, env.player()));
  on('hit', ({ target, at }) => { if (target === 'player') env.ward.hit(at, env.player().velocity.clone().set(at.x - env.player().pos.x, 0, at.z - env.player().pos.z).normalize().negate()); });
  // in port and back at the title nothing is left hanging in the air
  on('mode', ({ mode }) => { if (mode === 'port' || mode === 'title') { fx.clear(); wind.clear(); } });
  return {
    wind, powers, ribbons,
    update(dt, camera) {
      const P = env.player(); fx.detail = { high: 1, medium: 0.6, low: 0.35 }[env.quality?.()] ?? 1; fx.captain = { pos: P.pos, L: P.ship.recipe.length };
      powers.update(dt, P, env.abilities); wind.update(dt, P, camera, env.raiders.list); ribbons.lay();
    },
  };
}
