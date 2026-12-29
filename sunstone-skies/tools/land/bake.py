#!/usr/bin/env python3
"""bake.py: makes the game's land out of Chris's 3D Aethermoor.

His map has a height and a kind of ground for every 40 m (every 20 m at this game's half size). This keeps its coasts,
ranges, mesas, fen, lakes and rivers where they are, and works out what's in between, for every 8 m: ridges and
gullies cut by running water, scree, terraced mesa cliffs, dunes, beaches and sea cliffs, river and lake beds.

    python3 tools/land/bake.py <folder with engine-height.png and engine-kinds.png> [a folder for the working files]

The source is thariea-system-maps, lands/aethermoor. Writes assets/land/ (see src/look/land-data.js for how it's read)
and assets/map/minimap.webp. Takes a few minutes; needs numpy, scipy, pillow and gcc.
"""
import ctypes, json, os, subprocess, sys, time
import numpy as np
from PIL import Image
from scipy import ndimage as nd

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
SRC = sys.argv[1]; WORK = sys.argv[2] if len(sys.argv) > 2 else '/tmp/land-bake'
os.makedirs(WORK, exist_ok=True)
CELL, GW, GH = 8.0, 3072, 2304                 # metres a square; the baked ground reaches past the map's edges
X0, Z0 = -GW * CELL / 2, -GH * CELL / 2
SEA, RIVER, LAKE, PINE, LEAFY, GRASS, FARM, FEN, BEACH, DESERT, MESA, CRAG, SNOW = range(13)
T0 = time.time()
def say(*a): print(f'{time.time() - T0:6.1f} s ', *a, flush=True)

so = os.path.join(WORK, 'erode.so')
subprocess.check_call(['gcc', '-O3', '-march=native', '-shared', '-fPIC', '-o', so, os.path.join(HERE, 'erode.c'), '-lm'])
C = ctypes.CDLL(so)
P = lambda a: a.ctypes.data_as(ctypes.c_void_p)
F = lambda a: np.ascontiguousarray(a, np.float32)
C.pack.restype = ctypes.c_long

# ---------- helpers ----------
def smooth(a, metres, cell=CELL): return nd.gaussian_filter(F(a), metres / cell, mode='nearest', truncate=3)
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t
def band(seed, wave, spread=0.45, shape=(GH, GW), cell=CELL, stretch=None):
    """smooth noise with bumps about `wave` metres apart, mean 0, spread 1; stretch=(angle, how much) for grain"""
    r = np.random.default_rng(seed); f = np.fft.rfft2(r.standard_normal(shape).astype(np.float32))
    fy, fx = np.fft.fftfreq(shape[0], cell)[:, None], np.fft.rfftfreq(shape[1], cell)[None]
    if stretch: a, s = stretch; fx, fy = fx * np.cos(a) + fy * np.sin(a), (-fx * np.sin(a) + fy * np.cos(a)) * s
    k = np.hypot(fx, fy); k = np.maximum(k, 1e-9)
    out = np.fft.irfft2(f * np.exp(-0.5 * (np.log(k * wave) / spread) ** 2), shape).astype(np.float32)
    return out / out.std()
def fbm(seed, wave, octaves, fall=0.5, **kw):
    s = sum(band(seed + i, wave / 2 ** i, **kw) * fall ** i for i in range(octaves)); return s / s.std()
def ridged(n): return 1 - np.abs(n) * 1.25     # sharp crests where the noise crosses nothing

# ---------- 1. his map ----------
p = np.asarray(Image.open(os.path.join(SRC, 'engine-height.png')).convert('RGB')).astype(np.float32)
h0 = (256 * p[..., 0] + p[..., 1] - 1000 + p[..., 2] / 256) * 0.5
k0 = np.asarray(Image.open(os.path.join(SRC, 'engine-kinds.png')).convert('RGB'))[..., 0].copy()
SH, SW = k0.shape
water0 = (k0 == RIVER) | (k0 == LAKE)
# the levels of rivers and lakes; then the ground without them, so they can be cut back in properly
level0 = np.where(water0, np.maximum(h0, 0), 0).astype(np.float32)
level0[(k0 == RIVER) & (h0 < 1.9)] = 0.0       # the fen and the river mouths: at the sea's own level
near = nd.distance_transform_edt(~water0, return_distances=False, return_indices=True)
ground = nd.distance_transform_edt(water0, return_distances=False, return_indices=True)
hb = np.where(water0, h0[ground[0], ground[1]], h0)
land0 = (k0 != SEA)
hb = np.where(land0, np.maximum(hb, 0.5), hb)
# single squares that stick out (holes and pins at the coast) go
med = nd.median_filter(hb, 3); odd = land0 & (np.abs(hb - med) > 60) & (nd.maximum_filter(np.abs(hb - med), 3) > 60) & (hb < med)
hb = np.where(odd, med, hb).astype(np.float32)
# two straight seams, where his map joins the ranges to the lowlands: rubbed out
sm = nd.gaussian_filter(hb, 7); yy, xx = np.mgrid[0:SH, 0:SW]
seam = np.exp(-((yy - 309) / 7.0) ** 2) * step(735, 760, xx) * (1 - step(960, 985, xx))
seam2 = np.maximum(np.exp(-((xx - 205) / 6.0) ** 2) * (yy < 95), np.exp(-((xx - 979) / 7.0) ** 2) * ((yy > 175) & (yy < 300)))
seam = np.maximum(seam, seam2); hb = np.where(land0, mix(hb, sm, np.clip(seam * 1.2, 0, 1)), hb).astype(np.float32)

# where each new square looks in his map: wobbled, so nothing keeps the edges of his squares
gx, gz = np.meshgrid(X0 + np.arange(GW) * CELL, Z0 + np.arange(GH) * CELL)
u0 = ((gx / 23040 + 0.5) * SW - 0.5).astype(np.float32); v0 = ((gz / 15360 + 0.5) * SH - 0.5).astype(np.float32)
say('noise')
wob = lambda s, w, a: band(s, w) * a / 20
rag = smooth(nd.map_coordinates(((k0 == MESA)).astype(np.float32), [v0, u0], order=1, mode='nearest'), 120)
sw = nd.map_coordinates(nd.gaussian_filter(seam, 5).astype(np.float32), [v0, u0], order=1, mode='constant')
ux = wob(1, 420, 16) + wob(2, 170, 10) + wob(3, 75, 6) + rag * (wob(4, 260, 34) + wob(5, 110, 16)) + sw * wob(6, 900, 190)
uz = wob(11, 420, 16) + wob(12, 170, 10) + wob(13, 75, 6) + rag * (wob(14, 260, 34) + wob(15, 110, 16)) + sw * wob(16, 900, 190)
u, v = u0 + ux, v0 + uz
def up(a, order=1, mode='mirror', cval=0.0): return nd.map_coordinates(F(a), [v, u], order=order, mode=mode, cval=cval, prefilter=order > 1).astype(np.float32)

say('kinds')
best = np.full((GH, GW), -1, np.float32); kind = np.zeros((GH, GW), np.uint8)
k1 = np.where(water0, k0[ground[0], ground[1]], k0)  # what grows round the water
for k in range(13):
    if k in (RIVER, LAKE): continue
    w = up(nd.gaussian_filter((k1 == k).astype(np.float32), 0.75))
    m = w > best; best[m] = w[m]; kind[m] = k
seaish = up(nd.gaussian_filter((k0 == SEA).astype(np.float32), 0.7))
# past the map's edge the ranges slope away into the sea
ex = np.maximum(np.maximum(-11520 - gx, gx - 11520) * 1.75, np.maximum(-7680 - gz, gz - 7680)).astype(np.float32)
away = ex + np.clip(band(21, 900) * 170 + band(22, 260) * 60, -330, 330)
seaish = np.where(ex > -100, np.maximum(seaish, step(850, 950, away)), seaish)
land = seaish < 0.5
# specks of land or sea smaller than a few squares go
lab, n = nd.label(land); size = np.bincount(lab.ravel()); land &= size[lab] > 40
lab, n = nd.label(~land); size = np.bincount(lab.ravel()); land |= (size[lab] < 60)
kind[~land] = SEA
fix = land & (kind == SEA)
if fix.any(): i = nd.distance_transform_edt(~land | fix, return_distances=False, return_indices=True); kind = np.where(fix, kind[i[0], i[1]], kind)
D = np.where(land, nd.distance_transform_edt(land), -nd.distance_transform_edt(~land) + 1).astype(np.float32) * CELL - 4  # metres from the shore
D = smooth(D, 7)

say('rivers and lakes')
wet = up(nd.gaussian_filter(water0.astype(np.float32), 0.55))
isr = up((k0 == RIVER).astype(np.float32)); isl = up(nd.gaussian_filter((k0 == LAKE).astype(np.float32), 0.6))
wetland = (wet > 0.36) & land
lab, n = nd.label(wetland, np.ones((3, 3))); size = np.bincount(lab.ravel()); wetland &= size[lab] > 25
Dw = np.where(wetland, nd.distance_transform_edt(wetland), -nd.distance_transform_edt(~wetland) + 1).astype(np.float32) * CELL - 4
Dw = smooth(Dw, 5)
lv = level0[near[0], near[1]].astype(np.float32)
lvs = nd.gaussian_filter(np.where(water0, lv, 0), 1.2) / np.maximum(nd.gaussian_filter(water0.astype(np.float32), 1.2), 1e-4)
lv = np.where(water0 & (k0 == RIVER), lvs, lv); lv = lv[near[0], near[1]]
level = up(lv); level = np.where(level < 0.35, 0, level)
lake = wetland & (isl > 0.3)
lab, n = nd.label(lake)
if n:
    ids = np.arange(1, n + 1); L = nd.median(level, lab, ids); size = nd.sum(lake, lab, ids)
    flat = np.concatenate([[0], L]); level = np.where(lake, flat[lab], level)
idx = nd.distance_transform_edt(~wetland, return_distances=False, return_indices=True)
level = level[idx[0], idx[1]].astype(np.float32)
lvl_s = smooth(level, 26); level = np.where(nd.maximum_filter(lake, 7), level, lvl_s)

# ---------- 2. what kind of country each place is ----------
W = {k: smooth(kind == k, 60) for k in (FARM, FEN, DESERT, MESA, CRAG, SNOW)}
base = up(hb, order=1); base = smooth(base, 14)
base *= 1 - 0.85 * step(0, 1200, ex + band(22, 260) * 60)
base = np.where(land, np.maximum(base, 0.6), 0)
relief = smooth(np.abs(base - smooth(base, 260)), 200)
high = smooth(((kind == CRAG) | (kind == SNOW)), 170)
MT = np.clip(step(0.12, 0.6, high) + step(25, 70, relief) * (1 - step(0.02, 0.2, W[MESA] + W[DESERT])), 0, 1)  # mountain country
MS = smooth((kind == MESA) | (kind == DESERT), 150)
FN = step(0.15, 0.75, smooth(kind == FEN, 110))
LOW = np.clip(1 - MT - MS, 0, 1) * (1 - FN)
np.savez(os.path.join(WORK, 'a.npz'), kind=kind, land=land, D=D, Dw=Dw, level=level, base=base, MT=MT, MS=MS, FN=FN)

say('the shape before the water runs')
slope = np.hypot(*np.gradient(smooth(base, 40), CELL))
rough = np.clip(slope * 1.5 - 0.10, 0.02, 1.1)
R1 = ridged(fbm(31, 900, 2)); R2 = ridged(fbm(35, 380, 2)); R3 = ridged(band(38, 170))
start = base + MT * rough * (R1 * 34 + R2 * 34 + R3 * 18) * step(0, 420, D)
swell = fbm(41, 1500, 2) * 13 + fbm(45, 560, 2) * 7.5
start += LOW * swell * (1 - 0.35 * step(0.1, 0.6, W[FARM])) * step(40, 700, D)
start += MS * fbm(48, 700, 3) * 5 * step(0, 300, D)
start = np.where(land, np.maximum(start, 0.6 + 0.004 * np.maximum(D, 0)), 0)

# ---------- 3. running water ----------
def erode(h, target, cell, rounds, dt, hold, talus, seed):
    H_, W_ = h.shape; N = H_ * W_; h = F(h).copy()
    z = int(round(cell / CELL)); s = lambda a: F(a[::z, ::z])
    out = np.ascontiguousarray((~land | (wetland & (level >= 0)))[::z, ::z], np.uint8)
    wl = s(np.where(land, np.where(wetland, level, 0), 0)); h[out > 0] = wl[out > 0]
    fill, area, ln = (np.empty((H_, W_), np.float32) for _ in range(3)); order, to = (np.empty(N, np.int32) for _ in range(2))
    k = F(dt * s(MT * 0.30 * np.clip(slope * 2.6 - 0.05, 0.10, 1) + LOW * 0.055 + MS * 0.018 + FN * 0.004 + 0.004) * (1 + 0.45 * np.clip(fbm(seed, 260, 2, shape=h.shape, cell=cell), -1.5, 1.5)))
    rain = F(np.ones_like(h)); tn = F(s(talus)); moved = np.zeros_like(h)
    for r in range(rounds):
        C.drain(P(h), P(out), P(rain), W_, H_, P(fill), P(order), P(to), P(ln), P(area))
        C.cut(P(h), P(fill), P(order), P(to), P(ln), P(area), P(k), ctypes.c_float(0.45), ctypes.c_float(cell), N)
        C.slide(P(h), P(tn), P(out), W_, H_, ctypes.c_float(cell), 3, P(moved))
        # the land is pushed up again to where his map has it, broadly
        d = smooth((target - h) * (out == 0), hold, cell); h += np.where(out > 0, 0, d * 0.8)
    C.drain(P(h), P(out), P(rain), W_, H_, P(fill), P(order), P(to), P(ln), P(area))
    return h, area * cell * cell, moved, fill
talus = np.clip(0.55 + MT * (0.95 + 0.40 * band(51, 300)) + MS * 0.9, 0.35, 2.1).astype(np.float32)
say('erosion, 16 m')
h, area, moved, _ = erode(smooth(start, 8)[::2, ::2], start[::2, ::2], 16.0, 34, 0.55, 230, talus, 61)
say('erosion, 8 m')
h2 = nd.zoom(h, 2, order=1)[:GH, :GW]; h2 = nd.shift(h2, (0, 0)); h2 = smooth(h2, 5)
h2 += MT * (ridged(band(65, 210)) * 20 + ridged(band(63, 100)) * 11 + ridged(band(64, 48)) * 4) * np.clip(slope * 1.4 - 0.08, 0.03, 1)
h, area, moved, fill = erode(h2, start, 8.0, 12, 0.42, 150, talus, 62)
np.savez(os.path.join(WORK, 'b.npz'), h=h, area=area, moved=moved, start=start, talus=talus)
say('eroded: highest', h.max())

# ---------- 4. the mesas: a scree apron, a sheer band of cliff, a flat top, and ledges between ----------
say('mesas and dunes')
h = np.where(land, h, 0); h = mix(h, smooth(h, 6), 0.55)
dry = step(0.15, 0.6, smooth((kind == MESA) | (kind == DESERT), 90)) * step(20, 160, D)
low = smooth(np.where(kind == DESERT, base, 0), 700) / np.maximum(smooth(kind == DESERT, 700), 1e-3); low = np.where(smooth(kind == DESERT, 700) > 0.01, low, base)
r = h - low; top = smooth(nd.maximum_filter(smooth(r, 30), int(420 / CELL)), 130)
hm = step(45, 95, top) * dry; p = np.clip(r / np.maximum(top, 20), 0, 1.2)
p += (band(71, 130) * 0.045 + band(72, 60) * 0.03) * step(0.05, 0.3, p) * (1 - step(0.8, 1.0, p))   # alcoves and buttresses
shape = np.interp(p, [0, 0.12, 0.42, 0.50, 0.60, 0.80, 1.0, 1.3], [0, 0.05, 0.36, 0.44, 0.80, 0.93, 0.985, 1.05]).astype(np.float32)
hh = low + shape * top
e = hh + band(73, 1400) * 9; t = 27.0; f = e / t; fl = np.floor(f); f -= fl
ledge = (fl + np.where(f < 0.62, f * 0.30, 0.186 + (f - 0.62) * 2.142)) * t - (e - hh)
hh = mix(hh, ledge, 0.72 * step(0.10, 0.2, p) * (1 - step(0.9, 1.0, p)))
h = mix(h, hh, hm)
# dunes: long crests across the wind, gentle on one side and steep on the other, in fields between bare ground
fieldm = step(-0.1, 0.9, fbm(81, 2300, 2)) * step(0.55, 0.95, smooth(kind == DESERT, 130)) * (1 - step(0.03, 0.12, np.hypot(*np.gradient(smooth(h, 60), CELL))))
warp = band(82, 700) * 0.9 + band(83, 260) * 0.45
ph = (gx * np.cos(0.5) + gz * np.sin(0.5)) / 175 + warp; q = ph - np.floor(ph)
dune = np.where(q < 0.72, step(0, 0.72, q), 1 - (q - 0.72) / 0.28) * np.clip(0.75 + band(84, 420) * 0.4, 0.1, 1.5)
h += smooth(dune, 6) * 11 * fieldm + band(85, 90) * 0.7 * dry

# ---------- 5. low country, coasts, water ----------
say('coasts and beds')
h += LOW * (band(86, 420) * 1.8 + band(87, 130) * 0.55) * step(20, 200, D)
inner = smooth(np.where(land, h, 0), 170) / np.maximum(smooth(land, 170), 0.15)
bch = smooth(kind == BEACH, 60)
sheer = step(-0.25, 0.85, fbm(91, 1700, 3) * 0.8 + np.clip(inner / 45 - 0.9, -0.9, 1.6) - bch * 3 - FN * 3)
Hc = np.clip(inner * 0.62 + band(92, 300) * 5, 5, 85) * (1 + 0.25 * band(93, 70))
cliff = np.maximum(h, Hc * step(3, 26, D) * (0.93 - 0.93 * step(45, 150, D)) + 0.3)
flat = mix(0.25 + np.maximum(D, 0) * 0.055, h, step(24, 105, D)); flat = np.where(D < 105, np.minimum(np.maximum(h, 0.3 + D * 0.03), np.maximum(flat, 0.3)), h)
hl = mix(flat, cliff, sheer)
# the fen: barely above the water, full of pools
fen = 0.95 + band(94, 380) * 0.42 + band(95, 150) * 0.42 + band(97, 60) * 0.12
hl = mix(hl, np.minimum(hl, np.maximum(fen, -0.9)), FN)
# the sea bed: a shelf that shows through the water, then his depths
d = np.maximum(-D, 0); deep = np.maximum(-up(nd.gaussian_filter(np.where(k0 == SEA, h0, 0), 2)), 0); deep = np.where(ex > 0, mix(deep, 95, step(0, 700, ex)), deep)
bar = fbm(96, 520, 3)
shelf = mix(d * 0.030 * (1 + 0.35 * bar), 3 + d * 0.085, smooth(sheer, 60)); shelf = np.maximum(shelf, 0.3 + d * 0.012)
deep = smooth(np.minimum(deep, 150), 90)
sea = -mix(shelf, np.maximum(deep * 0.95, np.minimum(shelf, 26 + 6 * bar)), step(120, 900, d)) - 2.5 * step(80, 260, d) * (1 + 0.5 * bar)
hl = np.where(D > 0, np.maximum(hl, np.where(FN > 0.3, hl, 0.3)), np.minimum(sea, -0.25))
# rivers and lakes: a bed below their level, and banks that hold them
out = np.maximum(-Dw, 0); inn = np.maximum(Dw, 0); nearw = (out < 230) & land
bed = level - np.where(lake, np.minimum(0.6 + inn * 0.10, 16), np.minimum(0.7 + inn * 0.16, 4.5))
hold = level + 0.45 + out * 0.02; roof = level + 1.2 + out * 0.42 + np.maximum(out - 40, 0) * 1.2
bank = np.minimum(np.maximum(hl, hold), np.maximum(roof, hold))
hl = np.where(wetland, np.minimum(bed, hl * 0 + bed), np.where(nearw & (FN < 0.5), mix(bank, hl, step(120, 230, out) * (hl > hold)), hl))
WL = np.where(wetland | ((out < 44) & land), level, 0).astype(np.float32)
WL = np.where(~land, 0, WL)

# ---------- 6. the last, small shapes ----------
s8 = np.hypot(*np.gradient(smooth(hl, 10), CELL)); rocky = np.clip(MT * step(0.35, 0.9, s8) + MS * step(0.5, 1.2, s8) + sheer * step(0.6, 1.2, s8) * (D < 60) * 0.6, 0, 1)
crag_ = rocky * MT
hl += crag_ * (ridged(band(106, 125, 0.4)) * 8.5 + ridged(band(107, 62, 0.4)) * 5.0) * (0.55 + 0.45 * step(-0.6, 0.8, band(108, 800)))
hl += rocky * (ridged(band(101, 42)) * 2.3 + ridged(band(102, 26, 0.35)) * 1.2) * (D > 8) * ~wetland
fixed = np.ascontiguousarray((~land | wetland), np.uint8); hl = F(hl); tn = F(np.where(MS > 0.4, 3.2, np.clip(1.15 + 0.5 * band(103, 200), 0.7, 2.2)))
C.slide(P(hl), P(tn), P(fixed), GW, GH, ctypes.c_float(CELL), 6, None)
hl = np.where(land & ~wetland & (FN < 0.3), np.maximum(hl, WL + 0.35), hl)
hl = np.where(~land, np.minimum(hl, -0.2), hl)
kind[wetland & lake] = LAKE; kind[wetland & ~lake] = RIVER
sand = land & ~wetland & (D < 24 + 17 * band(104, 180)) & (hl < 5) & (sheer < 0.5) & (FN < 0.4) & (np.hypot(*np.gradient(hl, CELL)) < 0.22) & (fbm(105, 900, 2) > -0.75)
kind[sand] = BEACH
np.savez(os.path.join(WORK, 'c.npz'), h=hl, WL=WL, kind=kind, D=D, Dw=Dw, area=area, moved=moved, sheer=sheer, MT=MT, FN=FN)
say('shaped: highest', hl.max(), 'lowest', hl.min())

# ---------- 7. kept small ----------
say('packing')
OUT = os.path.join(ROOT, 'assets', 'land')
kind = kind.astype(np.uint8)
STEP = np.array([4, 1, 2, 2, 2, 1, 1, 1, 1, 2, 4, 5, 5], np.uint8)  # sixteenths of a metre a kind of ground is kept to (land-data.js knows these too)
st = np.ascontiguousarray(STEP[kind]); v = np.ascontiguousarray(np.round(hl * 16).astype(np.int32)); lo, hi = np.zeros_like(kind), np.zeros_like(kind)
over = C.pack(P(v), P(st), GW, GH, P(lo), P(hi))
back = v / 16.0; say('squares past one byte:', over, ' worst change', np.abs(back - hl).max())
def webp(a, name, **kw):
    im = Image.fromarray(a); f = os.path.join(OUT, name); im.save(f, 'WEBP', **({'lossless': True, 'quality': 100, 'method': 6, 'exact': True} | kw)); say(name, os.path.getsize(f) // 1024, 'KB')
webp(np.dstack([hi, lo, hi]), 'height.webp')
webp(np.dstack([kind * 0, kind, kind * 0]), 'kinds.webp')
w2 = np.round(WL[::2, ::2] * 16).astype(np.int32); w2 = np.ascontiguousarray(np.clip(w2, 0, 65535)); webp(np.dstack([w2 >> 8, w2 & 255, (w2 >> 8) * 0]).astype(np.uint8), 'water.webp')
flow = np.clip(np.log2(np.maximum(area, 64) / 64) / 15, 0, 1); flow[~land] = 0
shore = np.where(wetland, Dw, np.where(land, np.minimum(D, np.maximum(-Dw, 0)), D))  # metres to the nearest shore, below nothing in the water
shore = np.where(wetland, -np.maximum(Dw, 0), shore); shore = np.where(land, shore, np.minimum(shore, 0))
sc = np.clip(moved / 22, 0, 1)
half = lambda a, m: smooth(a, m)[::2, ::2]
stack = np.vstack([np.clip(half(flow, 5) * 255, 0, 255), np.clip(half(sc, 8) * 255, 0, 255), np.clip(128 + half(np.clip(shore, -520, 520), 6) / 4, 0, 255)]).round().astype(np.uint8)
webp(stack, 'traces.webp', lossless=False, quality=86)
np.savez(os.path.join(WORK, 'd.npz'), h=back.astype(np.float32), WL=WL, kind=kind, flow=flow.astype(np.float32), scree=sc.astype(np.float32), shore=shore.astype(np.float32), FN=FN)
