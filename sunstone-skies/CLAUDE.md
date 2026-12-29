# CLAUDE.md

## What this is

Sunstone Skies: the laptop version of Chris's airship game over Aethermoor. It's its own game, separate from the one in
`chriskizer91-ops/airship-game-in-aethermoor-`: two games, the same ships over Chris's world. This one has room for more
detail, more things to do and more decisions, because it only has to run on a laptop.

## Rules

- Write only inside this folder (`20-min/sunstone-skies/`). Other repositories are read-only.
- Take nothing more from `airship-game-in-aethermoor-` (Chris, October 6). It was the starting copy, and its Galleon and
  Man-o'-war models were the starting point for ours; from here this game goes its own way.
- Chris sent a version made with ChatGPT (October 6) and said to take pieces of it. Its map, sound, settings, aiming
  at a part, firing board, photo camera, flight guide, crystal power in flight, Explore and trees are in, rewritten
  into our modules (`reference/gpt-version/README.md` says what came from where). Take only what it added, not the
  airship repo's game underneath it, and name it as the source in the commit message.
- Laptop only: keyboard and mouse, full detail. Phones aren't a target.
- Chris reads the README, the docs and everything in the game: plain words.
- The numbers that balance the game live in `src/game/progress.js`; check a change with the simulated Captain
  (`tools/sim-voyage.mjs`) and keep `docs/balance.md` up to date.
- After a change, build and republish `dist/game.artifact.html` and `dist/shipyard.artifact.html` to the two links in the
  README (pass the url), so Chris's links keep working.

- How it looks is our own renderer in `src/look/`: read `docs/look.md` before touching it. The land is Chris's 3D Aethermoor
  from `Thariea-system-maps` (`lands/aethermoor`), baked finer by `tools/land/bake.py`.
- Chris (December 29): the game comes first, over several rounds; no films until he says so. Ships fly no lower than a few
  hundred feet and lift over mountains by themselves. Trees, yes; detail you'd only see from the ground, no.
- `dist/` is built and committed together with a finished round, not with every small change.

## Checking a change

```
npm install
node tools/build.mjs
npm test                       # the progress rules
node tools/check.mjs           # the game: must end with "all good"
node tools/check-shipyard.mjs  # the shipyard: must end with "all good"
node tools/sim-voyage.mjs campaign 600 30        # the balance, as a simulated Captain plays it (docs/balance.md)
node tools/sim-voyage.mjs rate 16                # the strength rating's numbers
node tools/look-shots.cjs dist/game.html shots/x chase,low 960x540 ember  # pictures of fixed scenes
node tools/check-land.cjs                        # nobody can fly into the land
PART=game node tools/check.mjs ; PART=hangar node tools/check.mjs   # the check in two halves, side by side
```
