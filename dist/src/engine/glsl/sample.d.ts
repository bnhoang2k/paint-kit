/** The footprint's scale on the gradients (the driver's ruling, measured by part E; see the header). */
export declare const FOOT_SCALE = 1.6;
/**
 * The own share under which a derived read fades to its level-0 texel (pkDerivedRead). Builder, from the derived
 * image's 8-bit store before any reading: the premultiplied value's step of 1/255 over an own share a errs by up to
 * 0.5 / (255 a), 1.6% at a = 1/8; below that the level-0 texel (the pixel's own material's) is the better value.
 */
export declare const OWN_MIN = 0.125;
/**
 * The difference in the sheet's stored slot (alpha, as stored: the slot on the float sheet, (slot + 1) / 4 on the 8-bit
 * one) between a filtered read and the level-0 texel above which main() takes a footprint to straddle slots (part F3,
 * the seam normal). Builder, from the stores before any reading: half the 8-bit sheet's step (0.5 / 255), so on that
 * sheet any foreign share the mips keep counts; on the float sheet (RGBA16F) it is a foreign share of 0.2% for slots one
 * apart. A footprint wholly on one slot reads its stored slot exactly in both stores (a mean of equal values), so it
 * never counts; at the stored slots 2 and 3 one half-float step (2^-9) is just under it, so there a foreign share
 * counts from two steps (test/unit/mips.test.ts, the seam row).
 */
export declare const SLOT_MIXED: number;
export declare const GLSL_SHEET_SAMPLE: string;
