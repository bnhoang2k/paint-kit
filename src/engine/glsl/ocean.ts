// The ocean in GLSL: its shade chunk, the ocean's provider of `pkWater` (glsl/water.ts), analytic waves (Phase 4
// Task 4), and the sea's glint lobe (Task 6). The FFT grid's passes (Task 37) were removed on 2026-12-03: no bar ran them.
import { ANALYTIC } from "../ocean/analytic.ts";
import { hashGlsl } from "./noise.ts";
import { GLSL_WATER_SAMPLE } from "./water.ts";

/**
 * The sea's shade chunk (`fields.ocean`), the ocean's provider of `pkWater`: its waves (64 at 10 m/s) summed in the shader, ported from the experiment's sea (ocean/analytic.ts is its TypeScript twin).
 * The list is computed here, in float32, from the seed uniform `uSeaSeed`: a list printed from the CPU would shift each
 * phase by a float32 step, which near the eye is about 1e-3 rad. The list's shape (64 waves log-spaced 60 m to 3 cm,
 * steepness 0.035 and 0.042 under 1 m, heading spread mix(0.45, 1.6, u) about the wind, deep-water dispersion, a raised
 * sine on waves over 4 m, shape 1.2) is analytic.ts's header. That is the sea at 10 m/s; another wind starts the list at `first`
 * (under 0 in more wind: waves over 60 m) and sets `uSeaSteep` (analytic.ts `seaState`). Each wave is filtered by the footprint along its own
 * heading: drawn where `lambda / foot` runs 2.5 to 8 (smoothstep), its lost slope variance `(1 - wr^2) 0.5 steep^2 dir dir`
 * added to `spread`. Gust patches (simplex noise, 70 x 260 m and 18 x 60 m about the wind, clamped 0.55 to 1.4) scale the
 * waves under 4 m. Waves under 1 m are drawn at `mix(0.15, 1, uDetail)`: fine structure only, so macro relief stays at
 * detail 0. No displacement. `pkWaterAt(q, t, F)` takes the footprint as a matrix in
 * sheet units (its columns along the screen's x and y); `pkWater(q, t, foot)` calls it with `pkFootprint()` under a
 * camera, and under the ortho camera with one sheet texel's axes (the material passes 0 there, and the standalone path's
 * text does not change: test/unit pins it, so the texel is taken here, not in materials/water.ts). Both set `pkSeaP`
 * (the rest point, metres) and `pkSeaFoot` (the footprint, metres: the square root of the matrix's determinant).
 * The chunk also keeps `pkSeaVTot`, the sea's whole slope variance about its mean plane (every wave, drawn or not, the
 * same at any footprint), for the glint's masks; shadeSource defines PK_SEA_VTOT with PK_SEA_GLINT, so no other page has it.
 */
export function analyticShadeGlsl(first: number): string {
  const N = ANALYTIC.count;
  return /* glsl */ `
#define PK_OCEAN
#ifdef PK_CAMERA
#define PK_FIELD_UNBOUNDED
#endif
uniform float uSeaSeed; // not-colour: the page's seed
uniform float uSeaMetres; // not-colour: metres per short-side unit
uniform vec2 uSeaWind; // not-colour: the wind's heading as a unit vector
uniform vec2 uSeaSteep; // not-colour: the wind's factors on the steepness of the waves over 1 m and under it
${GLSL_WATER_SAMPLE}
vec2 pkSeaP = vec2(0.0); // not-colour: the rest point, metres
float pkSeaFoot = 1.0; // not-colour: the footprint, metres
#ifdef PK_SEA_VTOT
vec2 pkSeaVTot = vec2(0.0); // not-colour: the sea's whole slope variance per axis about its mean plane, whatever the footprint
#endif
${hashGlsl("expSeaHash")}
WaterSample pkWaterAt(vec2 q, float t, mat2 F) {
  WaterSample w = WaterSample(0.0, vec2(0.0), vec2(0.0));
#ifdef PK_SEA_VTOT
  pkSeaVTot = vec2(0.0);
#endif
#ifdef PK_FAULT_SEA_FLAT
  pkSeaP = q * uSeaMetres; // the rest point, set before the return
  return w; // the test fault 'sea-flat': a sea with no waves, so no height and no slope
#endif
  vec2 P = q * uSeaMetres;
  vec2 fx = F[0] * uSeaMetres, fy = F[1] * uSeaMetres;
  float wind = atan(uSeaWind.y, uSeaWind.x);
  vec2 wv = uSeaWind;
  vec2 pw = vec2(dot(P, wv), dot(P, vec2(-wv.y, wv.x)));
  float gust = clamp(1.0 + 0.5 * snoise(pw / vec2(70.0, 260.0) + uSeaSeed * 0.17) + 0.2 * snoise(pw / vec2(18.0, 60.0) - uSeaSeed * 0.31), 0.55, 1.4);
  vec2 g = vec2(0.0);
  float h = 0.0;
  vec2 v = vec2(0.0);
#ifdef PK_SEA_VTOT
  vec2 vt = vec2(0.0); // not-colour: the whole slope variance, drawn or not
#endif
#ifdef PK_FAULT_OCEAN_WIND_IGNORED
  for (int i = 0; i < ${N}; i++) {
    vec2 steepBy = vec2(1.0); // the test fault 'ocean-wind-ignored': the 10 m/s sea in any wind
#else
  for (int i = ${first}; i < ${N}; i++) {
    vec2 steepBy = uSeaSteep;
#endif
    float fi = float(i);
    float u = (fi + 0.25 + 0.5 * expSeaHash(uSeaSeed * 1.71 + fi * 3.13)) / ${N}.0;
    float lam = 60.0 * pow(0.03 / 60.0, u);
    float k = 6.28318531 / lam;
    float spread = mix(0.45, 1.6, u);
    float a = wind + (expSeaHash(uSeaSeed * 0.73 + fi * 7.91) * 2.0 - 1.0) * spread;
    vec2 dir = vec2(cos(a), sin(a));
#ifdef PK_FAULT_OCEAN_ANALYTIC_AGAINST
    dir = -dir; // the test fault 'ocean-analytic-against': every wave travels against its heading
#endif
    float steep = lam > 1.0 ? 0.035 * steepBy.x : 0.042 * steepBy.y;
#ifdef PK_FAULT_OCEAN_ANALYTIC_FLAT
    steep *= k; // the test fault 'ocean-analytic-flat': steepness scaled by k, so every wave's amplitude is the same
#endif
    float amp = steep / k;
    float omega = sqrt(9.81 * k);
#ifdef PK_FAULT_OCEAN_ANALYTIC_SLOW
    omega *= 0.5; // the test fault 'ocean-analytic-slow': every phase advances at half the deep-water rate
#endif
#ifdef PK_FAULT_OCEAN_ANALYTIC_SLOW_LONG
    if (lam > 8.97) omega *= 0.5; // the test fault 'ocean-analytic-slow-long': only the waves over 8.97 m (the law's first band) at half rate
#endif
    float phase = expSeaHash(uSeaSeed * 1.37 + fi * 11.3) * 6.28318531;
    if (lam < 4.0) { amp *= gust; steep *= gust; }
    float drawn = lam < 1.0 ? mix(0.15, 1.0, uDetail) : 1.0;
    float fk = max(abs(dot(fx, dir)), abs(dot(fy, dir)));
    float wr = smoothstep(2.5, 8.0, lam / max(fk, 1e-5));
#ifdef PK_FAULT_OCEAN_ANALYTIC_NO_FILTER
    wr = 1.0; // the test fault 'ocean-analytic-no-filter': every wave drawn whole, none left to the spread
#endif
    // The variance the filter does not draw: a wave drawn at weight wr keeps wr^2 of its variance, so the spread takes the rest.
    float keep = wr * wr;
#ifdef PK_FAULT_SEA_SPREAD_LINEAR
    keep = wr; // the test fault 'sea-spread-linear': the spread takes 1 - wr, so a half-drawn wave loses a quarter of its variance
#endif
    v += (1.0 - keep) * 0.5 * steep * steep * dir * dir;
#ifdef PK_SEA_VTOT
    vt += 0.5 * drawn * drawn * steep * steep * dir * dir;
#endif
    if (wr > 0.0) {
      float th = dot(dir, P) * k - omega * t + phase;
      float sh = lam > 4.0 ? 1.2 : 1.0;
      float b = 0.5 + 0.5 * sin(th);
      // GLSL leaves pow(0, 0) undefined, and b is 0 in a trough: a Mac's GPU gave NaN there, a black pixel. An exponent of 0 is 1.
      float bk = sh > 1.0 ? pow(max(b, 0.0), sh - 1.0) : 1.0;
      h += wr * drawn * amp * (2.0 * b * bk - 1.0);
      g += wr * drawn * amp * sh * bk * cos(th) * k * dir;
    }
  }
  w.h = h / uSeaMetres;
  w.slope = g;
  w.spread = v;
  pkSeaP = P;
#ifdef PK_SEA_VTOT
  pkSeaVTot = vt;
#endif
  pkSeaFoot = sqrt(max(abs(determinant(F)), 1e-20)) * uSeaMetres;
  return w;
}
WaterSample pkWater(vec2 q, float t, vec2 foot) {
#ifdef PK_CAMERA
  return pkWaterAt(q, t, pkFootprint());
#else
  // The material hands the ortho camera no footprint (0): one sheet texel's axes stand for it, so the fine waves are filtered.
  float texel = 1.0 / min(uSheetSize.x, uSheetSize.y);
  return pkWaterAt(q, t, mat2(texel, 0.0, 0.0, texel));
#endif
}
`;
}

/**
 * The sea's sun glint (Phase 4 Task 6; `materials.water({ body, glint })`), ported from the experiment's `pkExpLobe` with
 * its three lobe fixes on (clamp, proj, meann) and nothing switchable. It is `specLobe`'s lobe where `m.glint` is above 0,
 * in place of the kit's round one, and shadeSource stitches it in after the ocean's chunk (it reads `pkSeaP` and `pkSeaFoot`)
 * only for a page whose material has `glint` (`PK_SEA_GLINT`), so no other page's text holds any of it.
 * - A Gaussian over the facets' slopes about the pixel's mean slope, its variance the footprint's lost spread
 *   (`pkSlopeSpread`) plus 1.5e-4 (the least spread, for the sun's disc and the pixel); Schlick's Fresnel at f0 0.02.
 * - Smith masking per direction (`pkSeaMask`): the variance along that direction's own heading (Heitz 2014) and the cosine
 *   taken about the sea's mean plane, with the whole sea's slope variance (`pkSeaVTot`, every wave drawn or not, so it does
 *   not change with the footprint; the fault 'sea-mask-pixel' takes the pixel's slope and spread instead), from Lambda = E[(s - cot)+] / (cot - mu) = Lambda0(a'), a' = (cot - mu) / sqrt(2 var),
 *   0 when the direction lies below the mean plane; Lambda0 is the Walter et al. (2007) fit.
 * - No cap on the glint (the experiment's EXP_LFIX_CLAMP): a sun glint is far above white by nature.
 * - Glitter, when `m.glitD` is above 0: the glint is gated by cells of a size set by the footprint (`pkSeaSparkle`: two
 *   neighbouring octaves of cell, blended by the footprint's fractional level), each cell lit for one of `m.glitRate` cycles
 *   a second at random, with coverage q = clamp(foot^2 / 0.006 x density, 0.035 density, 1) and a lit cell scaled by 1 / q,
 *   so the mean over cells is 1. Cells are placed by the rest point `pkSeaP` (metres), so they ride the waves, and moved
 *   by the page's seed: `(uSeed - 1) 37` is added to the cell key, exactly 0 at seed 1, so seed 1 is the experiment's frame.
 *   `density` is the coverage at a footprint of 0.006 m^2 (about 7.7 cm a side) and sets the floor, 0.035 density; a coarser
 *   footprint reaches full coverage. `m.glitDrift` (m/s, 0 unless the page sets it) slides the cells downwind along
 *   `uSeaWind` with time, so a sparkle travels with the ripples; fixed cells blink in place under the sliding waves.
 * The result is `lightSpec x m.spec x pi x glint / max(l.z, 0.2) x m.glint`, `m.glint` the owner's scale. It reads the
 * perspective camera's footprint (`pkSlopeSpread`), so under the ortho camera it gives 0 (the material sets `glint` only
 * under a camera, so that path keeps the kit's lobe).
 */
export const glslSeaGlint = (fixed?: readonly number[]): string => /* glsl */ `
#ifdef PK_SEA_GLINT
float pkSeaMask(vec3 d, float c, vec2 v, vec2 g) {
  float q = dot(d.xy, d.xy);
  float var = q > 1e-12 ? (v.x * d.x * d.x + v.y * d.y * d.y) / q : 0.5 * (v.x + v.y);
  float cot = c / sqrt(max(1.0 - c * c, 1e-6));
  float q2 = dot(d.xy, d.xy);
  float mu = q2 > 1e-12 ? dot(g, d.xy) / sqrt(q2) : 0.0;
  float k = cot - mu;
  if (k <= 0.0) return 0.0;
  float a = k / sqrt(2.0 * var);
  if (a >= 1.6) return 1.0;
  float lam = (1.0 - 1.259 * a + 0.396 * a * a) / (3.535 * a + 2.181 * a * a);
  return 1.0 / (1.0 + lam);
}
float pkSeaCell(vec2 P, float size, float t, float q, float rate) {
  vec2 c = floor(P / size) + (uSeed - 1.0) * 37.0; // the page's seed moves the cells; exactly 0 at seed 1, the experiment's frame (37: builder, any odd constant)
  float life = t * rate + hash21(c + size * 13.1);
  float u = hash21(c * 1.37 + floor(life) * 17.3 + size * 3.7);
  return u < q ? 1.5708 * sin(3.14159 * fract(life)) / q : 0.0;
}
float pkSeaSparkle(vec2 P, float f, float t, float q, float rate) {
  float lev = log2(max(f, 1e-4) * 1.5);
  float l0 = floor(lev);
  return mix(pkSeaCell(P, exp2(l0), t, q, rate), pkSeaCell(P + 0.5 * exp2(l0), exp2(l0 + 1.0), t, q, rate), lev - l0);
}
float pkSeaGlint(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
#ifdef PK_CAMERA
${fixed ? `#ifdef PK_FAULT_SEA_GLINT_FIXED
  l = normalize(vec3(${fixed.map((v) => v.toFixed(6)).join(", ")})); // not-colour: the planted fault's baked direction
#endif
` : ""}  vec3 hv = normalize(l + view);
  vec2 g = -n.xy / max(n.z, 1e-3);
  vec2 sh = -hv.xy / max(hv.z, 1e-3);
  vec2 dz = sh - g;
  vec2 v = max(pkSlopeSpread, 0.0) + vec2(1.5e-4);
  float pdf = exp(-0.5 * (dz.x * dz.x / v.x + dz.y * dz.y / v.y)) / (6.2831853 * sqrt(v.x * v.y));
  // The masks belong to the whole sea, not the pixel: its slope variance about its mean plane (mu 0), the same at any footprint.
  vec2 vm = pkSeaVTot + vec2(1.5e-4);
  vec2 gm = vec2(0.0);
#ifdef PK_FAULT_SEA_MASK_PIXEL
  vm = v; gm = g; // the test fault 'sea-mask-pixel': the masks about the pixel's own slope and spread, so they change with its size
#endif
  float hz = max(hv.z, 1e-3);
  float cvz = max(view.z, 0.01);
  float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(view, hv), 0.0, 1.0), 5.0);
  float glint = F * pdf / (4.0 * hz * hz * hz * hz * cvz) * pkSeaMask(view, cvz, vm, gm) * pkSeaMask(l, max(l.z, 0.01), vm, gm);
  if (m.glitD > 0.0) {
    float q = clamp(pkSeaFoot * pkSeaFoot / 0.006 * m.glitD, 0.035 * m.glitD, 1.0);
    glint *= pkSeaSparkle(pkSeaP - uSeaWind * (m.glitDrift * uTime), pkSeaFoot, uTime, q, m.glitRate); // the cells travel downwind with the ripples
  }
  return lightSpec * m.spec * 3.14159265 * glint / max(l.z, 0.2) * m.glint;
#else
  return 0.0;
#endif
}
#endif
`;

/** The same entry where the page has no ocean chunk to give it `pkSeaP` and `pkSeaFoot`: no glint (`paint` rejects the page; this keeps the source compiling). */
export const GLSL_SEA_GLINT_NONE = /* glsl */ `
#ifdef PK_SEA_GLINT
float pkSeaGlint(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) { return 0.0; } // not-colour: no sea, no glint
#endif
`;
