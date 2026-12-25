// The one helper the shade pass reads the sheet through under a perspective camera (Phase 4 Task 28 part D1, the owner's
// threeway handoff HO-1). Stitched into the shade source only on a page with a perspective camera (`shadeSource`'s
// `camera`, before GLSL_SURF so inkAt can call it): the ortho camera compiles none of it and reads the sheet as before.
//
// derive.ts mips the sheet, the direction image and the derived images after each sheet change; this file reads them by
// the pixel's footprint:
// - `pkSheetFoot(foot, toUv)`, called once in main() before any material or light reads: the footprint's two vectors on
//   the plane (glsl/camera.ts `pkFootAxes`, short-side units per pixel step along the screen's x and y; 0 where the ray
//   misses the plane), turned into sheet-uv gradients and scaled by PK_FOOT_SCALE.
// - `vec4 pkSheetRead(sampler2D t, vec2 uv)`: `textureGrad` with those gradients, so the hardware's trilinear path
//   (LINEAR_MIPMAP_LINEAR min, NEAREST mag: gl.ts `Target.mipped`) picks the level from the footprint, never from the
//   implicit derivatives of whatever uv a material computes (which are undefined inside the material dispatch's
//   branches). Every continuous value goes through it: height, coverage, ink, the direction, param and the derived images.
// - `vec3 pkDerivedRead(sampler2D t, vec2 uv)`: a material's derived image (derive.ts), filtered over the material's own
//   texels only, so a pixel beside a slot boundary does not average its neighbour's derived values (part F3).
// - `vec4 pkSheetLevel0(sampler2D t, vec2 uv)`: level 0, nearest (`textureLod` at 0 takes the mag filter, NEAREST): what
//   does not average. The slot (an id), and the shadow march's heights (a visibility test of the surface as drawn).
// - \`float pkSheetLod(vec2 size)\`: the level that read takes, for a read whose mix must change with it (printInk's ink).
// - The test fault 'footprint-unfiltered' (PK_FAULT_FOOTPRINT_UNFILTERED) makes pkSheetRead read level 0, as if the
//   sheet had no mips: far baked detail aliases (the footprint law's (a), test/pages/footprint-cloth). The comment sits
//   here, outside the GLSL, so the preprocessed perspective text without the fault is unchanged.
// - A zero footprint (a ray that misses the plane) reads level 0: the gradients are 0, so the level is the magnified one.
//
// PK_FOOT_SCALE = 1.6 (the driver's ruling in Task 28 part F, from part E's measurement, task-28e-report.md section 4).
// The first value was 2.5 (builder: the experiment EXP-001's reading B2, pkDrawn's lower edge DRAWN.lo, from an ideal 2x2
// box). Part E's stripe sweep showed the real chain (a 2x2 box mip plus the bilinear tap inside each level) fades about
// twice as early as that box: at 2.5 a stripe drew 0.007 of its contrast at 5 px per period where pkDrawn draws 0.433,
// and the near denim lost 22% of its sharpness. At 1.6 the drawn share tracks pkDrawn through the fade's middle (0.444
// against 0.433 at 5 px, 0.630 against 0.706 at 6 px), the near denim stays within 0.7% of the unfiltered build's
// sharpness, and far shimmer still falls about 8x. Part F re-measures it on part E's coverage matrix.
/** The footprint's scale on the gradients (the driver's ruling, measured by part E; see the header). */
export const FOOT_SCALE = 1.6;

/**
 * The own share under which a derived read fades to its level-0 texel (pkDerivedRead). Builder, from the derived
 * image's 8-bit store before any reading: the premultiplied value's step of 1/255 over an own share a errs by up to
 * 0.5 / (255 a), 1.6% at a = 1/8; below that the level-0 texel (the pixel's own material's) is the better value.
 */
export const OWN_MIN = 0.125;

/**
 * The difference in the sheet's stored slot (alpha, as stored: the slot on the float sheet, (slot + 1) / 4 on the 8-bit
 * one) between a filtered read and the level-0 texel above which main() takes a footprint to straddle slots (part F3,
 * the seam normal). Builder, from the stores before any reading: half the 8-bit sheet's step (0.5 / 255), so on that
 * sheet any foreign share the mips keep counts; on the float sheet (RGBA16F) it is a foreign share of 0.2% for slots one
 * apart. A footprint wholly on one slot reads its stored slot exactly in both stores (a mean of equal values), so it
 * never counts; at the stored slots 2 and 3 one half-float step (2^-9) is just under it, so there a foreign share
 * counts from two steps (test/unit/mips.test.ts, the seam row).
 */
export const SLOT_MIXED = 0.5 / 255;
// Each constant above is written into the GLSL with toFixed digits that read back exactly (test/unit/mips.test.ts, the
// written-constants row): toFixed rounds silently, so 1.25 at one digit compiles as 1.3, and 0.5 / 255 at five digits
// as 0.00196, not as the value stated above.

export const GLSL_SHEET_SAMPLE = /* glsl */ `
const float PK_FOOT_SCALE = ${FOOT_SCALE.toFixed(1)};
vec2 pkSheetGx = vec2(0.0), pkSheetGy = vec2(0.0); // not-colour: sheet-uv gradients of one pixel's step
void pkSheetFoot(mat2 foot, vec2 toUv) {
  pkSheetGx = foot[0] * toUv * PK_FOOT_SCALE;
  pkSheetGy = foot[1] * toUv * PK_FOOT_SCALE;
}
#ifdef PK_FAULT_FOOTPRINT_UNFILTERED
vec4 pkSheetRead(sampler2D t, vec2 uv) { return textureLod(t, uv, 0.0); }
#else
vec4 pkSheetRead(sampler2D t, vec2 uv) { return textureGrad(t, uv, pkSheetGx, pkSheetGy); }
#endif
vec4 pkSheetLevel0(sampler2D t, vec2 uv) { return textureLod(t, uv, 0.0); }
// The trilinear level pkSheetRead reads at (the GL rule: log2 of the longer gradient in texels of a texture of \`size\`);
// at or below 0 the read is magnified, the level-0 texel.
float pkSheetLod(vec2 size) { return log2(max(max(length(pkSheetGx * size), length(pkSheetGy * size)), 1e-8)); }
// A material's derived values (derive.ts) over its own texels only (part F3, the slot boundary): the image holds rgb
// times the own-slot mask and the mask in alpha, so the filtered rgb over the filtered alpha is the mean over the
// footprint's own texels. Where the own share is under PK_OWN_MIN the read fades to the level-0 texel, which is own
// (its slot is the pixel's, read at level 0 at the same uv).
const float PK_OWN_MIN = ${OWN_MIN.toFixed(3)};
// The stored-slot difference above which a footprint straddles slots (SLOT_MIXED; main()'s seam normal).
const float PK_SLOT_MIXED = ${SLOT_MIXED.toFixed(17)};
vec3 pkDerivedRead(sampler2D t, vec2 uv) {
  vec4 f = pkSheetRead(t, uv);
  vec3 own = f.rgb / max(f.a, 1e-6);
  return mix(pkSheetLevel0(t, uv).rgb, own, clamp(f.a / PK_OWN_MIN, 0.0, 1.0));
}
`;
