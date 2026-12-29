// erode.c: the slow parts of baking the land (bake.py compiles this and calls it): where water runs, how it cuts the
// ground, and how steep ground slides down.   gcc -O3 -march=native -shared -fPIC -o erode.so erode.c -lm
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <stdint.h>

typedef struct { float h; int i; } Node;
static void push(Node *H, int *n, Node v) {
  int i = (*n)++;
  while (i > 0) { int p = (i - 1) >> 1; if (H[p].h <= v.h) break; H[i] = H[p]; i = p; }
  H[i] = v;
}
static Node pop(Node *H, int *n) {
  Node top = H[0], v = H[--(*n)]; int i = 0;
  for (;;) { int c = 2 * i + 1; if (c >= *n) break; if (c + 1 < *n && H[c + 1].h < H[c].h) c++; if (H[c].h >= v.h) break; H[i] = H[c]; i = c; }
  H[i] = v; return top;
}
static const int DX[8] = {1, -1, 0, 0, 1, 1, -1, -1}, DY[8] = {0, 0, 1, -1, 1, -1, 1, -1};
static const float DL[8] = {1, 1, 1, 1, 1.41421356f, 1.41421356f, 1.41421356f, 1.41421356f};

// Fills every hollow so all water finds the sea. out: base level (sea, rivers, lakes). Gives the order from low to high,
// where each square drains to, how far away that is, and how much ground drains through it (rain: how much falls).
void drain(const float *h, const uint8_t *out, const float *rain, int W, int H, float *fill, int *order, int *to, float *len, float *area) {
  int N = W * H, n = 0, k = 0; Node *q = malloc(sizeof(Node) * (size_t)(N + 8)); uint8_t *seen = calloc(N, 1);
  for (int i = 0; i < N; i++) { int x = i % W, y = i / W; fill[i] = h[i]; if (out[i] || x == 0 || y == 0 || x == W - 1 || y == H - 1) { seen[i] = 1; push(q, &n, (Node){h[i], i}); } }
  while (n) {
    Node a = pop(q, &n); int x = a.i % W, y = a.i / W; order[k++] = a.i;
    for (int d = 0; d < 8; d++) {
      int X = x + DX[d], Y = y + DY[d]; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      int j = Y * W + X; if (seen[j]) continue; seen[j] = 1;
      float f = a.h + 0.002f * DL[d]; if (h[j] > f) f = h[j]; fill[j] = f; push(q, &n, (Node){f, j});
    }
  }
  for (int i = 0; i < N; i++) {
    int x = i % W, y = i / W; to[i] = i; len[i] = 1; area[i] = rain[i];
    if (out[i] || x == 0 || y == 0 || x == W - 1 || y == H - 1) continue;
    float best = 0;
    for (int d = 0; d < 8; d++) { int j = (y + DY[d]) * W + x + DX[d]; float s = (fill[i] - fill[j]) / DL[d]; if (s > best) { best = s; to[i] = j; len[i] = DL[d]; } }
  }
  for (int a = N - 1; a >= 0; a--) { int i = order[a]; if (to[i] != i) area[to[i]] += area[i]; }
  free(q); free(seen);
}
// Water cuts the ground towards what it drains to: more where more water runs (area^m), k: how soft the ground is
void cut(float *h, const float *fill, const int *order, const int *to, const float *len, const float *area, const float *k, float m, float cell, int N) {
  for (int a = 0; a < N; a++) {
    int i = order[a], r = to[i]; if (r == i) continue;
    if (h[i] < fill[i] - 0.5f) h[i] += (fill[i] - h[i]) * 0.3f; // hollows silt up
    float f = k[i] * powf(area[i] * cell * cell, m) / (len[i] * cell), z = (h[i] + f * h[r]) / (1 + f);
    if (z < h[i]) h[i] = z;
  }
}
// Ground steeper than it can stand (tan: the steepest slope) slides to the lower neighbours; fixed squares stay
void slide(float *h, const float *tan_, const uint8_t *fixed, int W, int H, float cell, int rounds, float *moved) {
  int N = W * H; float *d = malloc(sizeof(float) * (size_t)N);
  for (int r = 0; r < rounds; r++) {
    memset(d, 0, sizeof(float) * (size_t)N);
    for (int y = 1; y < H - 1; y++) for (int x = 1; x < W - 1; x++) {
      int i = y * W + x; if (fixed[i]) continue;
      float e[8], sum = 0, mx = 0;
      for (int k = 0; k < 8; k++) { int j = i + DY[k] * W + DX[k]; float s = h[i] - h[j] - tan_[i] * cell * DL[k]; e[k] = s > 0 ? s : 0; sum += e[k]; if (e[k] > mx) mx = e[k]; }
      if (sum <= 0) continue;
      float give = mx * 0.4f; d[i] -= give;
      for (int k = 0; k < 8; k++) if (e[k] > 0) d[i + DY[k] * W + DX[k]] += give * e[k] / sum;
    }
    for (int i = 0; i < N; i++) if (!fixed[i]) { h[i] += d[i]; if (moved && d[i] > 0) moved[i] += d[i]; }
  }
  free(d);
}
// The code the height picture is kept in: each square as its difference from a guess by its neighbours, in steps of
// step[i] sixteenths of a metre. v: heights in sixteenths; gives r (0..255 and its overflow in hi), changes v to what comes back.
long pack(int32_t *v, const uint8_t *step, int W, int H, uint8_t *lo, uint8_t *hi) {
  long over = 0;
  for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
    int i = y * W + x, s = step[i];
    int a = x ? v[i - 1] : 0, b = y ? v[i - W] : a, c = x && y ? v[i - W - 1] : b; if (!x) a = b;
    int p = a + b - c, mn = a < b ? a : b, mx = a < b ? b : a; if (c >= mx) p = mn; else if (c <= mn) p = mx; // the median guess
    int P = (int)floor((double)p / s + 0.5), V = (int)floor((double)v[i] / s + 0.5), d = V - P;
    unsigned z = d >= 0 ? 2u * d : -2 * d - 1; // small numbers either way
    lo[i] = z & 255; hi[i] = z >> 8; if (hi[i]) over++;
    v[i] = V * s;
  }
  return over;
}
