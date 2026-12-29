// A small example: two shots over Aethermoor. What everything means: docs/film.md
module.exports = {
  name: 'example', size: '1920x1080', fps: 24, n: 24,
  shots: [
    {
      name: 'sunset-pass', seconds: 5, look: 'ember', ship: 'frigate', pos: [-2500, 820, 1500], heading: -109, sail: 0.8,
      orders: [{ t: 0, sail: 1 }, { t: 2, turn: 0.25 }],
      // she sails past, from ahead of her to astern, and the lens follows
      camera: { from: 'beside', hand: 0.6, keys: [
        { t: 0, eye: [46, 4, 62], look: [0, 9, 6], fov: 30, soft: 0.25 },
        { t: 3, eye: [40, 9, 2], look: [0, 10, 0], fov: 34, soft: 0.2 },
        { t: 5, eye: [30, 15, -52], look: [-4, 10, 30], fov: 38, soft: 0 },
      ] },
    },
    {
      name: 'broadside', seconds: 4, look: 'golden', ship: 'manowar', pos: [0, 900, 0], heading: 0, sail: 0.7, seed: 3,
      setup: (g) => { g.raiders.setAI(false); g.waves.state = 'fight'; g.raiders.spawn('galleon', g.player.pos.clone().add({ x: 230, y: 10, z: 40 }), 0.1); g.cam.yaw = 1.45; g.cam.pitch = 0.04; },
      orders: [{ t: 0 }, { t: 0.8, fire: true }, { t: 2.2 }],
      camera: { from: 'beside', hand: 1, keys: [
        { t: 0, eye: [44, 26, -70], look: [-70, 6, 20], fov: 42 },
        { t: 4, eye: [36, 20, -58], look: [-90, 4, 26], fov: 36 },
      ] },
    },
  ],
};
