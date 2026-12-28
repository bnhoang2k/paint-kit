// Hash, simplex noise and fbm in GLSL, plus the seeded random stream for JS.
// Ported from lab/2026-11-wild-sampler/lib.js (HASH, NOISE, FBM, mulberry32).

/** A number hashed to 0..1, as a GLSL function of this name. A chunk that a page may use without the others carries it under a name of its own. */
export const hashGlsl = (name: string): string => `float ${name}(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }`;

/** Seeded random numbers in 0..1 (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const GLSL_HASH = /* glsl */ `
${hashGlsl("hash11")}
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); } // not-colour: hash lanes
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); } // not-colour: hash lanes
`;

/**
 * `snoise`'s variance: the mean of its square over the plane (its mean is 0), measured over 4,000,000 random points
 * (0.2219). A material that leaves its noise out where a pixel is too big for it keeps the noise's slopes as width
 * (glsl/footprint.ts), and this says how much.
 */
export const SNOISE_VAR = 0.222;

/** Simplex noise in 2D: snoise(p) is about -1..1 and smooth. */
export const GLSL_NOISE = /* glsl */ `
vec3 _mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 _mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 _permute(vec3 x) { return _mod289(((x * 34.0) + 1.0) * x); }
float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = _mod289(i);
  vec3 p = _permute(_permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0)); // not-colour: lattice corners
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0); // not-colour: corner falloff
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
`;

/** `octaves` of snoise (needs GLSL_NOISE). fbm(p, n) is about -1..1. */
export const GLSL_FBM = /* glsl */ `
float fbm(vec2 p, int octaves) {
  float s = 0.0, a = 0.5, n = 0.0;
  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
  for (int i = 0; i < 8; i++) { if (i >= octaves) break; s += a * snoise(p); n += a; p = r * p * 2.02 + 7.3; a *= 0.5; }
  return s / n;
}
`;

/**
 * Seamless gradient noise (needs GLSL_HASH). `pkTileNoise(p, period)` is about -1..1 and repeats exactly every
 * `period` lattice cells in x and y (a whole number each): the lattice index is wrapped by `mod(cell, period)`, so
 * the cell at `period` reads the same gradient as the cell at 0. `pkTileFbm` doubles `p` and `period` each octave,
 * so every octave stays whole across the tile, and shifts each octave by a fixed non-whole amount so the sum is not
 * 0 at whole-number `p` (gradient noise is 0 there). The `seed` overloads hash the wrapped cell plus the seed, so a
 * different seed gives a different tile, not the same tile slid: any seed tiles (an offset of `p` by a whole multiple of the
 * period changes nothing, and any other whole-number offset only slides the tile, while a seed gives a different tile). The forms without a seed use `vec2(0.0)`.
 */
export const GLSL_TILE_NOISE = /* glsl */ `
// A whole number wrapped to 0..n - 1. A driver that computes x / y as x * (1 / y) may return n, not 0, from a plain mod at
// an exact multiple; the half shift keeps the quotient away from a whole number.
float pkWrap(float k, float n) { return floor(mod(k + 0.5, n)); }
vec2 pkWrap(vec2 k, vec2 n) { return floor(mod(k + 0.5, n)); }
vec2 _pkTileGrad(vec2 cell, vec2 period, vec2 seed) {
  vec2 w = pkWrap(cell, period);
  return normalize(hash22(w + seed * 157.0) * 2.0 - 1.0 + 1e-4);
}
float pkTileNoise(vec2 p, vec2 period, vec2 seed) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(_pkTileGrad(i, period, seed), f);
  float b = dot(_pkTileGrad(i + vec2(1.0, 0.0), period, seed), f - vec2(1.0, 0.0));
  float c = dot(_pkTileGrad(i + vec2(0.0, 1.0), period, seed), f - vec2(0.0, 1.0));
  float d = dot(_pkTileGrad(i + vec2(1.0, 1.0), period, seed), f - vec2(1.0, 1.0));
  return 1.4 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float pkTileNoise(vec2 p, vec2 period) { return pkTileNoise(p, period, vec2(0.0)); }
/** \`octaves\` of pkTileNoise (up to 8), each octave twice the frequency and period of the last. About -1..1. */
float pkTileFbm(vec2 p, vec2 period, int octaves, vec2 seed) {
  float s = 0.0, a = 0.5, n = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    // builder: 0.37 and 0.71 are the octave shift, any non-whole pair works; it keeps every octave off the lattice at whole-number p.
    s += a * pkTileNoise(p + vec2(0.37, 0.71) * float(i), period, seed);
    n += a; p *= 2.0; period *= 2.0; a *= 0.5;
  }
  return s / n;
}
float pkTileFbm(vec2 p, vec2 period, int octaves) { return pkTileFbm(p, period, octaves, vec2(0.0)); }
`;
