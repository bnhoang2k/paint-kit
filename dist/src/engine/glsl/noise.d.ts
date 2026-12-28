/** A number hashed to 0..1, as a GLSL function of this name. A chunk that a page may use without the others carries it under a name of its own. */
export declare const hashGlsl: (name: string) => string;
/** Seeded random numbers in 0..1 (mulberry32). */
export declare function mulberry32(seed: number): () => number;
export declare const GLSL_HASH: string;
/**
 * `snoise`'s variance: the mean of its square over the plane (its mean is 0), measured over 4,000,000 random points
 * (0.2219). A material that leaves its noise out where a pixel is too big for it keeps the noise's slopes as width
 * (glsl/footprint.ts), and this says how much.
 */
export declare const SNOISE_VAR = 0.222;
/** Simplex noise in 2D: snoise(p) is about -1..1 and smooth. */
export declare const GLSL_NOISE = "\nvec3 _mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }\nvec2 _mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }\nvec3 _permute(vec3 x) { return _mod289(((x * 34.0) + 1.0) * x); }\nfloat snoise(vec2 v) {\n  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);\n  vec2 i = floor(v + dot(v, C.yy));\n  vec2 x0 = v - i + dot(i, C.xx);\n  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);\n  vec4 x12 = x0.xyxy + C.xxzz;\n  x12.xy -= i1;\n  i = _mod289(i);\n  vec3 p = _permute(_permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0)); // not-colour: lattice corners\n  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0); // not-colour: corner falloff\n  m = m * m; m = m * m;\n  vec3 x = 2.0 * fract(p * C.www) - 1.0;\n  vec3 h = abs(x) - 0.5;\n  vec3 ox = floor(x + 0.5);\n  vec3 a0 = x - ox;\n  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);\n  vec3 g;\n  g.x = a0.x * x0.x + h.x * x0.y;\n  g.yz = a0.yz * x12.xz + h.yz * x12.yw;\n  return 130.0 * dot(m, g);\n}\n";
/** `octaves` of snoise (needs GLSL_NOISE). fbm(p, n) is about -1..1. */
export declare const GLSL_FBM = "\nfloat fbm(vec2 p, int octaves) {\n  float s = 0.0, a = 0.5, n = 0.0;\n  mat2 r = mat2(0.8, -0.6, 0.6, 0.8);\n  for (int i = 0; i < 8; i++) { if (i >= octaves) break; s += a * snoise(p); n += a; p = r * p * 2.02 + 7.3; a *= 0.5; }\n  return s / n;\n}\n";
/**
 * Seamless gradient noise (needs GLSL_HASH). `pkTileNoise(p, period)` is about -1..1 and repeats exactly every
 * `period` lattice cells in x and y (a whole number each): the lattice index is wrapped by `mod(cell, period)`, so
 * the cell at `period` reads the same gradient as the cell at 0. `pkTileFbm` doubles `p` and `period` each octave,
 * so every octave stays whole across the tile, and shifts each octave by a fixed non-whole amount so the sum is not
 * 0 at whole-number `p` (gradient noise is 0 there). The `seed` overloads hash the wrapped cell plus the seed, so a
 * different seed gives a different tile, not the same tile slid: any seed tiles (an offset of `p` by a whole multiple of the
 * period changes nothing, and any other whole-number offset only slides the tile, while a seed gives a different tile). The forms without a seed use `vec2(0.0)`.
 */
export declare const GLSL_TILE_NOISE = "\n// A whole number wrapped to 0..n - 1. A driver that computes x / y as x * (1 / y) may return n, not 0, from a plain mod at\n// an exact multiple; the half shift keeps the quotient away from a whole number.\nfloat pkWrap(float k, float n) { return floor(mod(k + 0.5, n)); }\nvec2 pkWrap(vec2 k, vec2 n) { return floor(mod(k + 0.5, n)); }\nvec2 _pkTileGrad(vec2 cell, vec2 period, vec2 seed) {\n  vec2 w = pkWrap(cell, period);\n  return normalize(hash22(w + seed * 157.0) * 2.0 - 1.0 + 1e-4);\n}\nfloat pkTileNoise(vec2 p, vec2 period, vec2 seed) {\n  vec2 i = floor(p);\n  vec2 f = p - i;\n  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);\n  float a = dot(_pkTileGrad(i, period, seed), f);\n  float b = dot(_pkTileGrad(i + vec2(1.0, 0.0), period, seed), f - vec2(1.0, 0.0));\n  float c = dot(_pkTileGrad(i + vec2(0.0, 1.0), period, seed), f - vec2(0.0, 1.0));\n  float d = dot(_pkTileGrad(i + vec2(1.0, 1.0), period, seed), f - vec2(1.0, 1.0));\n  return 1.4 * mix(mix(a, b, u.x), mix(c, d, u.x), u.y);\n}\nfloat pkTileNoise(vec2 p, vec2 period) { return pkTileNoise(p, period, vec2(0.0)); }\n/** `octaves` of pkTileNoise (up to 8), each octave twice the frequency and period of the last. About -1..1. */\nfloat pkTileFbm(vec2 p, vec2 period, int octaves, vec2 seed) {\n  float s = 0.0, a = 0.5, n = 0.0;\n  for (int i = 0; i < 8; i++) {\n    if (i >= octaves) break;\n    // builder: 0.37 and 0.71 are the octave shift, any non-whole pair works; it keeps every octave off the lattice at whole-number p.\n    s += a * pkTileNoise(p + vec2(0.37, 0.71) * float(i), period, seed);\n    n += a; p *= 2.0; period *= 2.0; a *= 0.5;\n  }\n  return s / n;\n}\nfloat pkTileFbm(vec2 p, vec2 period, int octaves) { return pkTileFbm(p, period, octaves, vec2(0.0)); }\n";
