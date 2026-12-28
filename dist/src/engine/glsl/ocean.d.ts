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
export declare function analyticShadeGlsl(first: number): string;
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
export declare const glslSeaGlint: (fixed?: readonly number[]) => string;
/** The same entry where the page has no ocean chunk to give it `pkSeaP` and `pkSeaFoot`: no glint (`paint` rejects the page; this keeps the source compiling). */
export declare const GLSL_SEA_GLINT_NONE = "\n#ifdef PK_SEA_GLINT\nfloat pkSeaGlint(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) { return 0.0; } // not-colour: no sea, no glint\n#endif\n";
