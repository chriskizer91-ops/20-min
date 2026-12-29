# bake.py: works out the film strips of smoke and fire (sim.c) and saves them as the grey pictures the game opens,
# assets/fx/*.webp. Only needed when sim.c changes; it takes some minutes.
#   python3 tools/fx-bake/bake.py [work folder] [--pack: only save the pictures again]       needs gcc, numpy and Pillow
import os, subprocess, sys
import numpy as np
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__)); args = [a for a in sys.argv[1:] if not a.startswith('--')]
work = args[0] if args else '/tmp/fx-bake'; out = os.path.join(here, '../../assets/fx'); os.makedirs(work, exist_ok=True); os.makedirs(out, exist_ok=True)
if '--pack' not in sys.argv:
    subprocess.check_call(['gcc', '-O3', '-march=native', '-ffast-math', '-fopenmp', os.path.join(here, 'sim.c'), '-o', work + '/sim', '-lm'])
    for w in ('powder', 'blast', 'flame'): subprocess.check_call([work + '/sim', w, work])
M = 192


def spread(l, a):  # the light carried outwards past the smoke's edge, so the edges don't darken when the picture is made smaller
    k = (a > 0.06).astype(np.float32); v = l * k; best = l * k; have = k.copy()
    for n in range(24):
        def blur(q): return (np.roll(q, 1, -1) + np.roll(q, -1, -1) + np.roll(q, 1, -2) + np.roll(q, -1, -2) + q) / 5
        v, k = blur(v), blur(k); m = (have == 0) & (k > 1e-3); best[m] = (v[m] / k[m]); have[m] = 1; v = best * have; k = have.copy()
    mean = (l * a).sum((-1, -2), keepdims=True) / np.maximum(a.sum((-1, -2), keepdims=True), 1e-3)
    return np.where(have > 0, best, mean)


def grid(a, across): return np.concatenate([np.concatenate(list(a[i:i + across]), 1) for i in range(0, len(a), across)], 0)


for w in ('powder', 'blast'):
    a = np.fromfile(f'{work}/{w}.raw', np.uint8).reshape(8, 64, M, M).astype(np.float32) / 255
    lay = [grid(spread(a[i], a[6]), 8) for i in range(6)] + [grid(a[6], 8), grid(spread(a[7], a[6]) if w == 'blast' else a[7], 8)]
    pic = np.concatenate([np.concatenate(lay[:4], 1), np.concatenate(lay[4:], 1)], 0)
    Image.fromarray((np.clip(pic, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{out}/{w}.webp', quality=50, method=6)
f = np.fromfile(f'{work}/flame.raw', np.uint8).reshape(32, M, M)
Image.fromarray(grid(f, 8)).save(f'{out}/flame.webp', quality=72, method=6)
for w in ('powder', 'blast', 'flame'): print(w, os.path.getsize(f'{out}/{w}.webp') // 1024, 'KB')
