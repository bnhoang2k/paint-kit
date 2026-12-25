/**
 * The water surface as a GLSL chunk: `Water waterSurface(vec2 q, float t, float seed, float waves, float speed,
 * float depth, float detail)`. A pure function of the point, the time and the seed (a timeline: no state), so a
 * shape field, a material or a page's own field can read the same water at any point and time.
 * `q` is in short-side units, centred. It returns the height `h` (short-side units), its gradient `g` and its
 * second derivatives `hess` = (h_xx, h_yy, h_xy), all analytic, so optics need no finite differences of the
 * sheet's half-float height (whose rounding would speckle the caustic lines).
 * The surface is a sum of travelling waves:
 * - swell, at every detail level (macro relief): WATER_SWELL waves, crests `waves` per short side times 1 / 0.55 to
 *   1 / 1.5, headed within 120 degrees of a seeded wind (a cellular net of caustic lines, not streaks), each of the same steepness (slope), so the long waves are the
 *   tallest. Deep-water dispersion: a wave `m` times the base wavelength turns its phase at 1 / sqrt(m) times the base
 *   rate, so shorter waves overtake longer ones and the pattern never repeats. At `speed` 1 a base wave's period is 2 s.
 * - ripples, by the detail dial (micro relief): WATER_RIPPLE waves 0.15 to 0.3 times the base wavelength, any heading.
 * `depth` 0..1 scales both (0 is a still pool).
 * In a host painter's shade source (PK_QUALITY, shade.ts GLSL_QUALITY), the ripple loop leaves early at a low quality
 * and the swell runs in full; elsewhere (standalone, and the field programs that write the sheet) those blocks are inert.
 * Under a perspective camera (PK_CAMERA, shade source only: glsl/footprint.ts is stitched in before it) the function takes
 * one more argument, `mat2 foot`, the pixel's footprint on the plane (`pkFootprint()`), and sizes its detail to the
 * screen (Phase 4 Task 28): each wave, swell and ripple alike, is drawn by `pkDrawnOn(wavelength, foot, heading)`, and
 * the share not drawn goes into `Water.v`, the slope's variance along x and y that the drawn surface does not hold
 * (`waterUndrawn`, its 0.5 derived there). A wave over 8 pixels per wavelength is drawn in full, so the near swell (macro
 * relief) is whole. The seven-argument form stays, every wave drawn and `v` 0. Under the ortho camera, and in the field
 * programs, none of this compiles: `Water` has no `v` and the waves are drawn as before.
 * Every name starts with `water` or `WATER_`.
 */
export declare const GLSL_WATER = "\nconst int WATER_SWELL = 7;\nconst int WATER_RIPPLE = 6;\nconst float WATER_TAU = 6.28318531;\n// Slopes at depth 1: each swell wave's and each ripple's steepness (amplitude x wavenumber), over sqrt(count) so\n// the sum's spread does not grow with the count.\nconst float WATER_STEEP = 0.16;\nconst float WATER_RIPPLE_STEEP = 0.025;\n#ifdef PK_CAMERA\nstruct Water { float h; vec2 g; vec3 hess; vec2 v; };\n// A wave the footprint does not draw (drawn 0..1, glsl/footprint.ts pkDrawnOn) keeps its slope as spread. The slope of a\n// wave of steepness S (amplitude x wavenumber) heading along unit dir is S cos(theta) dir, and the mean of cos^2 over\n// a period is 1/2, so its slope's variance is 0.5 S^2 dir.x^2 along x and 0.5 S^2 dir.y^2 along y (0.5 S^2 in all).\n// Drawn at drawn x S, the wave keeps drawn^2 of that variance in the surface's slope; the rest, (1 - drawn^2), goes to\n// the spread \"v\", so the two together hold the wave's whole slope variance at every distance (builder: the light the\n// wave carried is kept). The test fault 'footprint-dropped' drops it: far water is a flat mirror.\nvoid waterUndrawn(inout Water w, vec2 dir, float steep, float drawn) {\n#ifndef PK_FAULT_FOOTPRINT_DROPPED\n  w.v += (1.0 - drawn * drawn) * 0.5 * steep * steep * dir * dir;\n#endif\n}\n#else\nstruct Water { float h; vec2 g; vec3 hess; };\n#endif\nfloat waterHash(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }\nvoid waterWave(inout Water w, vec2 q, float t, vec2 dir, float k, float omega, float amp, float phase) {\n  vec2 kv = dir * k;\n  float th = dot(kv, q) - omega * t + phase;\n  float s = sin(th);\n  float c = cos(th);\n  w.h += amp * s;\n  w.g += amp * c * kv;\n  w.hess -= amp * s * vec3(kv.x * kv.x, kv.y * kv.y, kv.x * kv.y); // not-colour: second derivatives xx, yy, xy\n}\n#ifdef PK_CAMERA\nWater waterSurface(vec2 q, float t, float seed, float waves, float speed, float depth, float detail, mat2 foot) {\n#else\nWater waterSurface(vec2 q, float t, float seed, float waves, float speed, float depth, float detail) {\n#endif\n  Water w;\n  w.h = 0.0;\n  w.g = vec2(0.0);\n  w.hess = vec3(0.0); // not-colour: second derivatives\n#ifdef PK_CAMERA\n  w.v = vec2(0.0);\n#endif\n  float k0 = WATER_TAU * max(waves, 0.01);\n  float rate = WATER_TAU * 0.5 * speed;\n  float wind = waterHash(seed * 0.37 + 1.7) * WATER_TAU;\n  for (int i = 0; i < WATER_SWELL; i++) {\n    float fi = float(i);\n    // Stratified, so every seed has the same spectrum (and the same focus depth) and only the pattern changes:\n    // wavelength i of 7 and heading 3i mod 7 of 7, each jittered within its stratum.\n    float fj = mod(fi * 3.0, float(WATER_SWELL));\n    float a = wind + ((fj + 0.5 + 0.8 * (waterHash(seed * 1.31 + fi * 7.13) - 0.5)) / float(WATER_SWELL) - 0.5) * 4.19;\n    float m = mix(0.55, 1.5, (fi + 0.5 + 0.8 * (waterHash(seed * 0.71 + fi * 3.17) - 0.5)) / float(WATER_SWELL));\n    float k = k0 / m;\n    float steep = depth * WATER_STEEP / sqrt(float(WATER_SWELL));\n#ifdef PK_QUALITY\n#ifdef PK_FAULT_QUALITY_FLATTENS_RELIEF\n    // The test fault 'quality-flattens-relief': quality scales the swell (macro relief), which it must never reach.\n    steep *= uQuality;\n#endif\n#endif\n#ifdef PK_CAMERA\n    // Detail sized to the screen: drawn by its footprint, the rest kept as spread; a wave not drawn costs no wave.\n    vec2 dir = vec2(cos(a), sin(a));\n    float drawn = pkDrawnOn(WATER_TAU / k, foot, dir);\n    waterUndrawn(w, dir, steep, drawn);\n    if (drawn > 0.0) waterWave(w, q, t, dir, k, rate / sqrt(m), drawn * steep / k, waterHash(seed + fi * 11.3) * WATER_TAU);\n#else\n    waterWave(w, q, t, vec2(cos(a), sin(a)), k, rate / sqrt(m), steep / k, waterHash(seed + fi * 11.3) * WATER_TAU);\n#endif\n  }\n#ifdef PK_QUALITY\n  // Host mode's quality (shade.ts GLSL_QUALITY): the first ripples only, the nearest whole count to\n  // WATER_RIPPLE * uQuality (2 of 6 at 0.3, none at 0). The bound stays the constant, so a driver can unroll it.\n  int ripples = pkQualityCount(WATER_RIPPLE, 0);\n#endif\n  for (int i = 0; i < WATER_RIPPLE; i++) {\n#ifdef PK_QUALITY\n#ifdef PK_CAMERA\n    // Under a perspective camera a skipped ripple still keeps its slope variance as spread (after its heading, below).\n#else\n    if (i >= ripples) break;\n#endif\n#endif\n    float fi = float(i);\n    float a = waterHash(seed * 2.03 + fi * 5.71) * WATER_TAU;\n    float m = mix(0.15, 0.3, waterHash(seed * 0.43 + fi * 9.07));\n    float k = k0 / m;\n    float steep = detail * depth * WATER_RIPPLE_STEEP / sqrt(float(WATER_RIPPLE));\n#ifdef PK_CAMERA\n    vec2 dir = vec2(cos(a), sin(a));\n#ifdef PK_QUALITY\n    // A ripple host quality skips is not drawn, so under a perspective camera its slope variance joins the spread as\n    // an undrawn wave's does (drawn 0): far water at low quality keeps the ripples' light instead of losing it.\n    if (i >= ripples) {\n      waterUndrawn(w, dir, steep, 0.0);\n      continue;\n    }\n#endif\n    float drawn = pkDrawnOn(WATER_TAU / k, foot, dir);\n    waterUndrawn(w, dir, steep, drawn);\n    if (drawn > 0.0) waterWave(w, q, t, dir, k, rate / sqrt(m), drawn * steep / k, waterHash(seed * 3.3 + fi * 13.7) * WATER_TAU);\n#else\n    waterWave(w, q, t, vec2(cos(a), sin(a)), k, rate / sqrt(m), steep / k, waterHash(seed * 3.3 + fi * 13.7) * WATER_TAU);\n#endif\n  }\n  return w;\n}\n#ifdef PK_CAMERA\n// The surface with every wave drawn (no footprint, so pkDrawn is 1 and the spread 0): the optics' reads (the caustic)\n// and every caller that gives no footprint.\nWater waterSurface(vec2 q, float t, float seed, float waves, float speed, float depth, float detail) { return waterSurface(q, t, seed, waves, speed, depth, detail, mat2(0.0)); }\n#endif\n";
/** A ring's life on the water, seconds, from the drop's touch to the last of it (the rain's and a touch's). */
export declare const WATER_RING_LIFE = 1.1;
/**
 * One ring on the pool, a GLSL chunk after GLSL_WATER: the shape a raindrop (GLSL_WATER_RAIN) and a touch
 * (GLSL_WATER_TOUCH) both make, stitched in by `fields.water` once when either is set.
 * `void waterDrop(inout Water w, vec2 r, float cell, float reach, float u, float strength)` adds, at `r` from where the drop
 * fell, the ring's height, gradient and second derivatives to `w`, all analytic, so the mirror, the refraction and the
 * caustic bend by the same ring. `cell` sizes its waves, `reach` is where it ends, `u` in 0..1 is its age over its life.
 * - With d the distance from the drop and R its radius, which grows evenly to the drop's reach, the height is
 *   A (F(d - R) + F(-d - R)), F(x) = sin(k x) exp(-(x / W)^2): a few crests one inside another. The mirrored term makes it
 *   even in d, so a fresh drop is a smooth round dimple with no kink at its centre.
 * - A fades in over the first 6% of the life and out as (1 - u)^2, so no ring pops in or out.
 */
export declare const GLSL_WATER_RING = "\nconst float WATER_RING_WAVE = 0.13; // a ring's wavelength, in cells\nconst float WATER_RING_WIDTH = 0.15; // W, in cells\nconst float WATER_RING_STEEP = 0.42; // a fresh ring's slope: its amplitude times k\n// F, F' and F'' at x (header).\nvec3 waterRing(float x, float k, float width) {\n  float e = exp(-x * x / (width * width));\n  float p = -2.0 * x / (width * width);\n  float s = sin(k * x);\n  float c = cos(k * x);\n  return e * vec3(s, k * c + p * s, 2.0 * p * k * c + (p * p - k * k - 2.0 / (width * width)) * s); // not-colour: a value and its derivatives\n}\nvoid waterDrop(inout Water w, vec2 r, float cell, float reach, float u, float strength) {\n  float d = length(r);\n  if (d >= reach) return;\n  float k = WATER_TAU / (WATER_RING_WAVE * cell);\n  float width = WATER_RING_WIDTH * cell;\n  float radius = u * reach;\n  float a = strength * WATER_RING_STEEP / k * smoothstep(0.0, 0.06, u) * (1.0 - u) * (1.0 - u);\n  vec3 f = waterRing(d - radius, k, width) + waterRing(-d - radius, k, width) * vec3(1.0, -1.0, 1.0); // not-colour: a value and its derivatives\n  // The rim: the last fifth of the reach fades to 0, so a crest ahead of the radius never ends in a step.\n  float z = clamp((reach - d) / (0.2 * reach), 0.0, 1.0);\n  float zd = -1.0 / (0.2 * reach);\n  float inside = step(z, 0.9999);\n  vec3 b = vec3(z * z * z * (z * (6.0 * z - 15.0) + 10.0), inside * 30.0 * z * z * (z - 1.0) * (z - 1.0) * zd, inside * 60.0 * z * (2.0 * z - 1.0) * (z - 1.0) * zd * zd); // not-colour: the rim and its derivatives\n  float h1 = a * (f.y * b.x + f.x * b.y);\n  float h2 = a * (f.z * b.x + 2.0 * f.y * b.y + f.x * b.z);\n  vec2 dir = d > 1e-6 ? r / d : vec2(1.0, 0.0);\n  float turn = d > 1e-4 * cell ? h1 / d : h2;\n  w.h += a * f.x * b.x;\n  w.g += h1 * dir;\n  w.hess += vec3(h2 * dir.x * dir.x + turn * dir.y * dir.y, h2 * dir.y * dir.y + turn * dir.x * dir.x, (h2 - turn) * dir.x * dir.y); // not-colour: second derivatives xx, yy, xy\n}\n";
/**
 * Raindrop rings on the pool, a GLSL chunk after GLSL_WATER and GLSL_WATER_RING, stitched in by `fields.water` only when its
 * `rain` is set (a page without rain compiles none of it):
 * `void waterRain(inout Water w, vec2 q, float t, float seed, float amount, float size)`, with a last `mat2 foot` under a
 * perspective camera. It adds the rain's rings (`waterDrop`) to `w`.
 * - Drops: WATER_RAIN_LAYERS square grids, the cells of grid n `size` x 0.55^n wide. In every WATER_RING_LIFE seconds a cell
 *   takes at most one drop, with the chance `amount`, at a place, reach (0.45 to 1 cell) and strength drawn anew each time.
 *   A drop reaches at most one cell from where it falls, so the 3 x 3 cells about a point hold every ring that meets it.
 * - Under a perspective camera a grid whose ring wavelength is too fine for the footprint (`pkDrawnRound`) is drawn less,
 *   and its slope variance goes to `Water.v` as an undrawn wave's does: WATER_RAIN_VAR x amount x (1 - drawn^2) per axis.
 */
export declare const GLSL_WATER_RAIN: string;
/** The most touches the water draws at once (GLSL_WATER_TOUCH); `fields.water` keeps the newest. */
export declare const WATER_TOUCHES = 8;
/**
 * Rings the page places, a GLSL chunk after GLSL_WATER and GLSL_WATER_RING, stitched in by `fields.water` only when its
 * `touch` is set: `void waterTouch(inout Water w, vec2 q)`, with a last `mat2 foot` under a perspective camera. The first
 * `uWaterTouches` of WATER_TOUCHES touches are alive, each five floats of `uWaterTouch`: x, y, age over life, strength, size.
 * A ring too fine for the footprint is drawn less, and its slope is not kept in `Water.v`: a few rings, not a rain of them.
 */
export declare const GLSL_WATER_TOUCH = "\nuniform float uWaterTouches;\nuniform float uWaterTouch[40];\n#ifdef PK_CAMERA\nvoid waterTouch(inout Water w, vec2 q, mat2 foot) {\n#else\nvoid waterTouch(inout Water w, vec2 q) {\n#endif\n  for (int n = 0; n < 8; n++) {\n    if (float(n) >= uWaterTouches) break;\n    int i = n * 5;\n    float size = uWaterTouch[i + 4];\n    float drawn = 1.0;\n#ifdef PK_CAMERA\n    drawn = pkDrawnRound(WATER_RING_WAVE * size, foot);\n#endif\n    if (drawn > 0.0) waterDrop(w, q - vec2(uWaterTouch[i], uWaterTouch[i + 1]), size, size, uWaterTouch[i + 2], drawn * uWaterTouch[i + 3]);\n  }\n}\n";
/**
 * One water sample, the one surface `materials.water` reads whatever provides it (Phase 4 Task 37):
 * `struct WaterSample { float h; vec2 slope; vec2 spread; }`. `h` the height and `slope` its gradient
 * (short-side units); `spread` the slope variance along x and y the sample does not hold (waves finer than the footprint).
 * Its provider defines
 * `WaterSample pkWater(vec2 q, float t, vec2 foot)`, `foot` the pixel's footprint (`Surf.foot` under a camera, 0 else).
 * Two providers: the pool (`GLSL_WATER_POOL`, below, in `fields.water`'s chunk) and the ocean (glsl/ocean.ts).
 */
export declare const GLSL_WATER_SAMPLE = "\nstruct WaterSample { float h; vec2 slope; vec2 spread; };\n";
/**
 * The pool's provider of `pkWater`: the formula surface (`waterAt`, as the material read it before the sample), so a
 * pool compiles to the same picture. Under a perspective camera it reads the surface at `pkFootprint()` (the footprint
 * as two vectors, glsl/footprint.ts), as the material did, and `foot` is not read.
 */
export declare const GLSL_WATER_POOL = "\nWaterSample pkWater(vec2 q, float t, vec2 foot) {\n#ifdef PK_CAMERA\n  Water w = waterAt(q, t, pkFootprint());\n  return WaterSample(w.h, w.g, w.v);\n#else\n  Water w = waterAt(q, t);\n  return WaterSample(w.h, w.g, vec2(0.0));\n#endif\n}\n";
/**
 * The optics of light through water, as a GLSL chunk after a `Water waterAt(vec2 q, float t)` (the shade pass gets
 * one from `fields.water`). Distances in short-side units; `ior` is the water's refractive index; `bed` the depth
 * of the floor (what lies under the surface; GLSL's `floor` is a built-in).
 * - `vec2 waterView(vec2 g, float ior, float bed)`: where the eye, looking straight down through a surface of
 *   slope `g`, meets the floor, as an offset from the point straight below (exact refraction).
 * - `float waterCaustic(vec2 x, float t, vec3 l, float ior, float bed, float px)`: the light a floor point `x`
 *   gets from a light at unit direction `l` (toward the light), over what a flat surface would give. A ray through
 *   surface point s lands at P(s) = s + bed * tan(flat refraction) + bed * (1 - 1 / ior) * grad h(s) (the bend
 *   linearised in the slope), so a patch of surface lights a patch of floor `det(dP/ds)` times its area, and the
 *   floor's brightness is 1 / |det(dP/ds)| = 1 / |det(I + bed * (1 - 1 / ior) * Hessian)|: rays that converge
 *   under a crest make bright lines, rays that spread leave the floor dimmer. The surface point above `x` is found
 *   by one fixed-point step from the point the flat refraction gives. Clamped at WATER_CAUSTIC_MAX (where rays cross,
 *   the area goes to 0), and averaged over 2 x 2 points `px` apart so a line under a pixel wide does not alias.
 * - `float waterDet(vec3 H, float c)`: det(I + c x Hessian), the determinant the caustic reads.
 */
export declare const GLSL_WATER_OPTICS = "\nstruct WaterSample { float h; vec2 slope; vec2 spread; };\n\nWaterSample pkWater(vec2 q, float t, vec2 foot) {\n#ifdef PK_CAMERA\n  Water w = waterAt(q, t, pkFootprint());\n  return WaterSample(w.h, w.g, w.v);\n#else\n  Water w = waterAt(q, t);\n  return WaterSample(w.h, w.g, vec2(0.0));\n#endif\n}\n\nconst float WATER_CAUSTIC_MAX = 8.0;\nvec2 waterView(vec2 g, float ior, float bed) {\n  vec3 n = normalize(vec3(-g, 1.0)); // not-colour: the surface normal\n  vec3 r = refract(vec3(0.0, 0.0, -1.0), n, 1.0 / ior); // not-colour: the view ray, straight down\n  return r.xy / max(-r.z, 1e-3) * bed;\n}\nfloat waterDet(vec3 H, float c) { return (1.0 + c * H.x) * (1.0 + c * H.y) - c * c * H.z * H.z; }\nfloat waterCausticAt(vec2 x, float t, vec2 lean, float c) {\n  vec2 s0 = x - lean;\n  vec2 s = s0 - c * waterAt(s0, t).g;\n  vec3 H = waterAt(s, t).hess;\n  float det = waterDet(H, c);\n  return 1.0 / max(abs(det), 1.0 / WATER_CAUSTIC_MAX);\n}\nfloat waterCaustic(vec2 x, float t, vec3 l, float ior, float bed, float px) {\n  vec3 r0 = refract(-normalize(l), vec3(0.0, 0.0, 1.0), 1.0 / ior); // not-colour: the light ray through flat water\n  vec2 lean = r0.xy / max(-r0.z, 1e-3) * bed;\n  float c = bed * (1.0 - 1.0 / ior);\n  float e = 0.5 * px;\n  return 0.25 * (waterCausticAt(x + vec2(-e, -e), t, lean, c) + waterCausticAt(x + vec2(e, -e), t, lean, c) +\n                 waterCausticAt(x + vec2(-e, e), t, lean, c) + waterCausticAt(x + vec2(e, e), t, lean, c));\n}\n";
