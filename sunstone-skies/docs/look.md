# How the picture is made

Sunstone Skies is drawn by three.js, but how it looks is our own work, in `src/look/`. The ideas come from Chris's
Salt Pan game and its film studio (`Hollow-Creek-`, branch `claude/stoic-feynman-t43lgi`, `salt-pan/`): one clock and
one light for everything, a lens that rolls bright light off towards its own colour, and film pictures added up out of
many. The land is Chris's own 3D Aethermoor (the Tidemark world, `Thariea-system-maps`), at half its size: 23 x 15 km.

| File | What it does |
|---|---|
| `light.js` | The light: sun or moon, sky colours, haze, night, storm. Every shader reads the same numbers (`U`). The looks: `golden` (Fair Winds), `ember` (Rough Air), `moon` (Black Sky) |
| `atmosphere.js` | How sunlight spreads through the air: works out the sky for any hour |
| `air.js` | The sky, stars and moon, and the haze between the eye and far things (`skyAt`, `withAir`) |
| `clouds.js` | The clouds and the shade they throw (`cloudShade`, `cloudVeil`, `shadowAt`) |
| `land.js` | Aethermoor: its heights, ground and sea (`heightAt`, `kindAt`) |
| `places.js` and `places-*.js` | What stands on it: towns, castles, altars, woods, and their shadows (`placeShade`). `node tools/places/look.mjs` takes pictures of them without the game |
| `land-data.js`, `land-glsl.js`, `land-tiles.js`, `sea.js` | The land's heights and water for the game, what it's painted with, and the waves |
| `fx*.js` | Fire, smoke, shots, wrecks, the wind, rain and birds |
| `lens.js` | From light to a picture: brightness, glow, sunbeams, colour, clean edges |
| `ao.js` | The soft shade where things come close together |
| `stage.js` | Puts one picture together, in order |
| `pace.js` | How many dots are drawn, so it stays smooth |
| `speed.js` | The settings' speed test |
| `film.js` | Finished pictures out of many, for films and photos (`docs/film.md`) |
| `quad.js` | A shader over the whole picture |

## The rules everything keeps to

1. **Linear light.** A white sail in full daylight is about 1. Fire, crystals and glints go far above. No material
   does its own tone mapping or sRGB; the lens does it once.
2. **One light.** Colours of light come from `U`, never from a number in a shader. It must look right in all three
   looks, and in between, because they glide into each other.
3. **Solid things are on layer 0; whatever is see-through or glows is on layer 1** (`FX` in `stage.js`), drawn after
   the clouds. FX shaders lay the air and the clouds over themselves (`withAir`, `cloudVeil`) and fade softly where
   they touch something (`softEdge`).
4. **Only the game's clock.** What moves goes by `U.uTime` (or a `dt` handed in), so a moment can be drawn again
   exactly: films need that. No `Math.random()` or `performance.now()` in what's drawn; use a hash or a seeded dice.
5. **Films.** When `stage.sub` is set (`{ i, n }`), one picture is being added up out of `n`: take finer steps, keep
   nothing from the picture before, and throw dice with `U.uDice`.
6. **Speed.** Chris plays on a laptop with an RTX 5060 at about 1910 x 870. `high` has to hold 60 pictures a second
   there with a six-ship fight on screen: 16 ms for all of it. Rough shares: clouds 4 ms, land and sea 3, places and
   woods 2, ships 2, smoke and fire 1, lens 2. `medium` and `low` cost clearly less.
7. **No banding, no popping, no crawling.** Look at two moments a little apart, not just one picture.

8. **High, medium, low.** `stage.quality`, or `U.uQuality` (2, 1, 0) in any shader. A part with a `setQuality(q)` is
   told when it changes. The picture's size in dots changes too while flying (`U.uRes`): never take it from the canvas.

## The lens

What can be set on it (`lens.glow = 0.5` and so on): `light` (by hand, 1), `glow`, `shafts`, `flare`, `grain`, `sharpen`
(1 is as meant). The lens's eye opens and closes by itself, slowly, by the game's clock, between about a third darker
and a quarter brighter; `usual` in `lens.js` says how bright each time of day normally is.

## Looking at it

```
node tools/build.mjs game
node tools/look-shots.cjs dist/game.html shots/x chase,peaks 960x540 ember
```
