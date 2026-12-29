# Films and photos

Two ways to get finished pictures out of the game: the photo camera, for one picture, and the film tool, for clips.

Both make a picture the same way. The game draws it many times, each time from a slightly different corner of every
dot, another place on the lens and another moment while the shutter is open, and adds it all up as light. That gives
clean edges on every rope, real motion blur, and a soft background like a camera's. It takes seconds for each picture,
so it's for films and photos, not for playing.

## The photo camera (O in flight)

Drag to fly round her, scroll to come closer, hold Shift and drag to move the view. There's a lens from wide to long,
height and tilt, the time of day (golden afternoon, red sunset, moonlit night), the light, and a soft background.
A soft background shows a moment after you stop moving. **Save picture** makes it 1920 × 1080, or 3840 × 2160 for
4K, without anything of the HUD on it. The more softness, the longer it takes.

## Films

A film is a list of shots in a file. `films/example.cjs` is a small one with two shots. On a computer with this folder
and Node on it:

```
npm install
node tools/build.mjs game
node tools/film.mjs films/example.cjs --rough      a quick rough, small and plain, to see if the shots work
node tools/film.mjs films/example.cjs --stills 3   three finished pictures of every shot, to judge the look
node tools/film.mjs films/example.cjs              the finished film, 1920 x 1080
```

It needs `ffmpeg` to join the pictures into an mp4. On a laptop with a graphics card add `--gpu`: it's many times
faster. The rough and the finished film are exactly the same flight, down to every spark. If it's stopped, the same
command carries on where it was. Everything lands in `shots/film/`.

More: `--only name` makes only that shot, `--seconds 2` only the first two seconds, `--size 3840x2160` 4K, `--n 32`
more pictures in each picture (cleaner), `--fps 30`, `--again` starts from nothing.

**After the game itself is changed and built again, every shot is made again**: old and new pictures would not match.

### What's in a shot

| | |
|---|---|
| `name`, `seconds` | what it's called and how long it is |
| `look` | `golden`, `ember` or `moon` |
| `ship` | `skiff`, `cutter`, `brig`, `frigate`, `galleon` or `manowar` |
| `pos` | where she starts: metres east, height above the sea, metres south, from the middle of the map |
| `heading` | which way she points, in degrees: 0 is south, 90 east, 180 north, -90 west |
| `sail` | how much sail she starts with, 0 to 1 |
| `orders` | what she's told, each from its moment on, until the next: `{ t: 2, turn: 0.3, climb: 0, sail: 1, fire: true }` (sail: how much to set, 0 to 1). Turn: 1 is hard to starboard (right), -1 to port |
| `setup` | code that puts other things in place before the shot, such as raiders (see the example) |
| `at` | things that happen during it: `[{ t: 1.5, do: (g) => { ... } }]` |
| `seed` | another number gives other chances: where sparks fly, how raiders decide |
| `eye` | how bright, in stops, if the lens shouldn't decide by itself: 0 is as the look is, 1 twice as bright |

### The camera

`from` says what the camera goes with: `beside` (it travels with the ship, but doesn't turn when she turns), `ship` (it
turns with her too), or `world` (it stands over the map, and the ship sails past). `of: 0` makes it go with the first
raider instead of the Captain's ship.

`keys` are the places it goes through, and it moves smoothly between them. Each has a time `t` and any of:

| | |
|---|---|
| `eye` | where the camera is: metres to the right, up, and ahead of the ship (for `world`: as `pos`) |
| `look` | what it looks at, counted the same way |
| `fov` | the lens, in degrees: 20 is long, 40 normal, 70 wide |
| `soft` | how soft the background is, 0 to 1 |
| `focus` | metres to what's sharp, if that isn't what it looks at |
| `roll` | the camera's tilt, in degrees |
| `ease: true` | it comes to rest here before going on |

`hand` (0 to 1 or so) lets the camera sway a little, as if somebody held it. The camera never goes under the ground.

A film has no sound yet.
