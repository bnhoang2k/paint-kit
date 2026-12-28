import type { Rgba } from "../harness.ts";
import { type LawView } from "./view.ts";
/** Half-size of a sampled patch, px: a 15 x 15 mean averages out grain and dither. */
export declare const PATCH = 7;
/** Mean of `f(pixel offset)` over a square patch around a page-fraction point. */
export declare function patch(fr: Rgba, [fx, fy]: [number, number], f: (o: number) => number): number;
/** Least-squares slope of y on x. */
export declare function slope(x: number[], y: number[]): number;
/**
 * Where a page point (a point of the sheet) shows on the frame, as a frame point a patch can be read about; null when
 * it does not. Ortho: the point itself when `onPage` keeps it. A camera: the point must be on the sheet, the frame
 * point that shows it on the page (Task 23, the shared helper view.ts `pageToFrame`), and its patch must have a sheet
 * footprint (`footprint`: every corner's ray meets the plane), so `sampleSheet` can read the sheet under it.
 */
export declare function seen(v: LawView, p: [number, number] | null): [number, number] | null;
/**
 * The sheet box (page fractions: x0, y0, x1, y1) under a falloff patch about page point `p` under a camera: the box
 * round the page points the patch's four corner pixels show. Null when the point is not seen or a corner's ray misses.
 */
export declare function footprint(v: LawView, p: [number, number]): [number, number, number, number] | null;
/** Intersection over union of two 0/1 masks (0 when both are empty). */
export declare function overlap(a: Uint8Array, b: Uint8Array): number;
/**
 * The distance of two OKLab colours in the chroma plane alone (a, b; lightness left out). The iridescence law reads
 * (a), (b) and (d) here: a grating's colour is hue and chroma, and a groove-aware white highlight (a band flattened to
 * its luminance, or an anisotropic metal) moves and differs in lightness alone (test/faults/iridescence-white).
 */
export declare const chromaDistance: (p: ArrayLike<number>, q: ArrayLike<number>) => number;
/**
 * (a) per point (Task 14 round 4, the owner: "Per-point change"): the mean, over the pixels `keep` holds, of each pixel's
 * own chroma distance (`chromaDistance`) between frames `a` and `b`. Not the change of the mean: two frames whose pixels
 * trade colours keep their mean and still read their whole change here. On the same frames it is never under the
 * change of the mean (the norm of a mean is at most the mean of the norms). 0 when no pixel is kept.
 */
export declare function pointChromaShift(a: Rgba, b: Rgba, keep: (p: number) => boolean): number;
/**
 * Per texel, 1 where two reads of the sheet (`__paint.sheetRegion`, same region, `w` x `h`, rows top down) agree
 * exactly in height, coverage, slot, ink, direction and param (a film's thickness) at that texel and at every texel within `reach` of it (a
 * square), else 0: the surface held there between them. The neighbours count because a pixel's colour reads them: the
 * shade pass's normal is a central difference over +-1 texel (+-3 on the 8-bit sheet) and the sheet is sampled
 * bilinearly, so a texel whose own height held by chance while the ground around it moved still turns. A still field
 * draws the same values again, so exact equality; a drifting one changes them. Self-contained (no imports): the law
 * runs its source in the page.
 */
export declare function sheetHeld(a: {
    height: ArrayLike<number>;
    coverage: ArrayLike<number>;
    slot: ArrayLike<number>;
    ink: ArrayLike<number>;
    dir?: ArrayLike<ArrayLike<number>>;
    param?: ArrayLike<number>;
}, b: {
    height: ArrayLike<number>;
    coverage: ArrayLike<number>;
    slot: ArrayLike<number>;
    ink: ArrayLike<number>;
    dir?: ArrayLike<ArrayLike<number>>;
    param?: ArrayLike<number>;
}, w: number, h: number, reach: number): number[];
/** Texels around a foil texel that must hold for (c): the 8-bit sheet's normal stencil, +-3 (shade.ts K), covers the float sheet's +-1 and the bilinear sample. */
export declare const HELD_REACH = 3;
/** The foil's mean absolute 8-bit RGB difference between two frames (0..1), over the pixels `keep` holds. */
export declare function meanAbsDiffIn(a: Rgba, b: Rgba, keep: (p: number) => boolean): number;
