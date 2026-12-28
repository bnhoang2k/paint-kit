// Detail sized to the screen (Phase 4 Task 28, spec "Detail sized to the screen", Behaviors 30 and 31): a fine feature is
// drawn only where it spans enough pixels of the pixel's footprint on the plane; what is not drawn goes into a slope
// spread its caller keeps (glsl/water.ts `waterUndrawn`), so its light is not lost. Stitched into the shade source only
// on a page with a perspective camera (`shadeSource`'s `camera`, after glsl/camera.ts and GLSL_QUALITY): the ortho camera
// compiles none of it, so nothing is filtered there (paper's pulp grain has a period near 2 pixels, and a filter under
// the ortho camera would take it off every kept paper bar). Needs pkFootNow (glsl/camera.ts).

/** The edges, in pixels of footprint per period (builder, cited below). The CPU twin is test/unit/footprint.test.ts's. */
export const DRAWN = {
  /** At or over this many pixels per period a feature is drawn in full. */
  hi: 8,
  /** At or under this many it is not drawn at all (quality 1). */
  lo: 2.5,
  /** The lower edge at quality 0 (host mode's `quality`); between, it moves linearly with the quality. */
  loLeast: 5,
} as const;

/**
 * The lines that widen a material's round highlight (`m`, shade.ts specLobe) by the slopes a pixel was too big to draw,
 * with its light kept: `lost` is GLSL for their mean square, summed over both axes. The round lobe is Blinn-Phong with
 * exponent e = mix(8, 128, 1 - rough); read as a Gaussian of the half vector's slope its mean square is about
 * alpha^2 = 2 / (e + 2) (the Blinn-Phong to Beckmann match). A surface whose slopes spread by `lost` more gives the lobe
 * convolved with that spread: alpha^2 grows by it, so e' = 2 / alpha'^2 - 2, never under the lobe's widest, 8 (rough 1).
 * m.spec is scaled by (e' + 2) / (e + 2), so the lobe's integral, the light the lost detail carried, is kept as it widens
 * (builder: the integral over the half vector's slope is about 2 pi / (e + 2)). Water and glass take it; sheen widens its
 * streaked lobe itself, one axis at a time.
 */
export const roundSpreadGlsl = (lost: string): string => `    float e = mix(8.0, 128.0, 1.0 - m.rough);
    float e2 = max(2.0 / (2.0 / (e + 2.0) + ${lost}) - 2.0, 8.0);
    m.rough = 1.0 - (e2 - 8.0) / 120.0;
    m.spec *= (e2 + 2.0) / (e + 2.0);`;

/**
 * `float pkDrawn(float period, vec2 foot, vec2 along)`: how much of a feature of this period (short-side units) is drawn,
 * 0..1. `foot` is the pixel's footprint as `Surf.foot` holds it: the lengths on the plane of one pixel's step along the
 * screen's x and y. `along` is the feature's heading in that footprint's frame: its cosines against those two steps'
 * directions (`pkDrawnOn` builds it from a heading in the sheet's plane). Then `foot * along` is how far the feature's
 * phase moves, in plane units, per pixel step along x and along y, and the feature's period on the screen, in pixels, is
 * `period / length(foot * along)`: a wave whose crests run toward the eye spans many pixels however far it is.
 * - The edges (the blind water page's notes, "Wave filter", cited by the spec's "Detail sized to the screen": a wave is
 *   drawn where its wavelength spans 2.5 to 8 pixels of its own footprint; builder, carried over):
 *   1 at 8 pixels per period or more, 0 at 2.5 or fewer.
 * - Between them, the smooth step's closed form: with u = clamp((p - lo) / (hi - lo), 0, 1), drawn = u^2 (3 - 2u). It
 *   and its slope are continuous at both edges, so a feature fades out as the camera draws back and never pops.
 * - Where the footprint is 0 along the heading (no footprint: a ray that misses the plane, or a zero step), it is 1.
 * - Host mode's quality (PK_QUALITY, shade.ts GLSL_QUALITY) raises the lower edge: lo = mix(5, 2.5, uQuality) (builder:
 *   at quality 0 the fade spans 5 to 8 pixels, half the band, so fewer far features are drawn and their callers skip
 *   them, and a fade remains, so a feature never pops). The upper edge stays at 8 at every quality: a feature over 8
 *   pixels per period, the macro relief near the eye, is drawn in full whatever the quality. Standalone, lo is 2.5.
 * - The test fault 'footprint-none' draws every feature at every distance: it returns 1.
 *
 * `mat2 pkFootprint()`: this pixel's footprint as two vectors on the plane (short-side units), one pixel's step along the
 * screen's x and y (glsl/camera.ts `pkFootNow`; their lengths are `Surf.foot`); 0 where the ray misses the plane.
 * `float pkDrawnOn(float period, mat2 foot, vec2 dir)`: `pkDrawn` for a feature heading along unit `dir` in the sheet's
 * plane, under that footprint.
 * `float pkDrawnRound(float period, mat2 foot)`: `pkDrawn` for a feature with no heading (round noise: paper's pulp,
 * denim's mottle), read along the heading the footprint stretches most, so it is drawn only where it spans the pixel
 * count in every direction. That heading's span is the footprint matrix's largest singular value, in closed form
 * sqrt((a + sqrt(a^2 - 4 det^2)) / 2) with a the sum of the two steps' squared lengths: the largest |foot^T dir| over
 * unit headings, the quantity `pkDrawnOn` takes for one heading.
 *
 * `vec2 pkSlopeSpread`: the slope spread this pixel's material leaves to its reflection (Task 28 part C, driver's ruling
 * 1): the variance, per sheet axis, of the slopes the footprint did not draw. materials.water sets it to its Water.v;
 * every other material leaves it 0. lights.sky reads it to blur the sky's reflection and average Fresnel over the spread
 * (lights/sky.ts `pkSurroundSpread`). One material shades a pixel (shade.ts main's slot dispatch), so one global carries
 * it from the material to the light, as `pkCastVis` carries a shadow.
 */
export const GLSL_FOOTPRINT = /* glsl */ `
const float PK_DRAWN_HI = ${DRAWN.hi.toFixed(1)};
const float PK_DRAWN_LO = ${DRAWN.lo.toFixed(1)};
#ifdef PK_QUALITY
const float PK_DRAWN_LO_LEAST = ${DRAWN.loLeast.toFixed(1)};
#endif
float pkDrawn(float period, vec2 foot, vec2 along) {
#ifdef PK_FAULT_FOOTPRINT_NONE
  return 1.0;
#else
  float span = length(foot * along);
  if (span <= 0.0) return 1.0;
#ifdef PK_QUALITY
  float lo = mix(PK_DRAWN_LO_LEAST, PK_DRAWN_LO, uQuality);
#else
  float lo = PK_DRAWN_LO;
#endif
  float u = clamp((period / span - lo) / (PK_DRAWN_HI - lo), 0.0, 1.0);
  return u * u * (3.0 - 2.0 * u);
#endif
}
mat2 pkFootprint() { return pkFootNow; }
float pkDrawnOn(float period, mat2 foot, vec2 dir) {
  vec2 len = vec2(length(foot[0]), length(foot[1]));
  vec2 along = vec2(dot(dir, foot[0]), dot(dir, foot[1])) / max(len, vec2(1e-20));
  return pkDrawn(period, len, along);
}
float pkDrawnRound(float period, mat2 foot) {
  float a = dot(foot[0], foot[0]) + dot(foot[1], foot[1]);
  float d = determinant(foot);
  float span = sqrt(0.5 * (a + sqrt(max(a * a - 4.0 * d * d, 0.0))));
  return pkDrawn(period, vec2(span, 0.0), vec2(1.0, 0.0));
}
vec2 pkSlopeSpread = vec2(0.0); // not-colour: a slope variance per sheet axis, none until a material sets it
`;
