import type { Rgba } from "../harness.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
/** The shadow mask: pixels darker with the shadow on than off by more than `dark` (relative, in linear luminance). */
export type ShadowMaskReading = {
    share: number;
    centroid: [number, number] | null;
    depth: number;
};
/**
 * The shadow law's mask from the frames with the shadow on and off: its share of the frame, its centroid in px, and
 * the deepest relative darkening on the frame (`depth`, with or without a mask). A pixel black in the off frame cannot
 * be read as a share of its light and is left out; a pixel the shadow lightens is not darker and is not kept.
 */
export declare function shadowMask(on: Rgba, off: Rgba, dark: number): ShadowMaskReading;
/**
 * How far the shadow law's mask (`shadowMask`, the same pixels) reaches along the unit screen direction `away` (px,
 * y down): the largest projection of a mask pixel's centre on `away`, null with no mask. Host mode's quality reads it
 * at two qualities at the same light position (test/pages/host/quality.test.ts): a march that keeps its reach keeps it.
 */
export declare function shadowReach(on: Rgba, off: Rgba, dark: number, away: [number, number]): number | null;
/**
 * What the sheet's height says about a shadow: see `shadowOracle`. Points are page fractions (x right, y down);
 * `raisedZ` is the raised region's mean height (short-side units), `hit` the shadow texels' indices when asked for.
 */
export type ShadowGeometry = {
    share: number;
    centroid: [number, number] | null;
    raised: [number, number] | null;
    raisedZ: number;
    hit?: number[];
};
/**
 * The geometric shadow the sheet's height casts, as the shading pass's march (shade.ts SHADOW_MARCH) finds it with a
 * hard edge: from each texel, `march.steps` samples toward the light, evenly from `march.start` texels out to where
 * the ray has risen to `march.top` (or, for a lamp, to its foot), the texel in shadow when a sample's height stands
 * above the ray. `light` is a key's `dir` (x right, y up, z toward the viewer) or a lamp's `at` (the page frame:
 * x, y fractions with y down, z height in short-side units). Gives the share of texels in shadow and their centroid,
 * and the raised region's centroid: the texels above the middle of the height range (null on a sheet of one height),
 * with their mean height. With `wantHit` it also lists the shadow texels' indices (`hit`; a camera maps them, view.ts
 * `texelsInFrame`).
 * `grid` is the sheet at its own resolution, rows top down, as `__paint.sheetRegion` reads it. A texel with coverage
 * 0 (the bare ground) receives no shadow unless `light.ground` is on (the light's `shadow.ground`), as the shading
 * pass draws it: the ground there is drawn unlit and unshadowed. It still blocks by its height. Without `coverage`
 * every texel receives. Self-contained (no imports), because the law runs its source in the page so the whole sheet
 * is not copied out to node.
 */
export declare function shadowOracle(grid: {
    height: ArrayLike<number>;
    coverage?: ArrayLike<number>;
    w: number;
    h: number;
}, light: {
    dir?: number[];
    at?: number[];
    ground?: boolean;
}, march: {
    steps: number;
    top: number;
    start: number;
}, wantHit?: boolean): {
    share: number;
    centroid: [number, number] | null;
    raised: [number, number] | null;
    raisedZ: number;
    hit?: number[];
};
/**
 * One test position of the shadow law: the mask, the share of the frame the sheet's height blocks (`predicted`: under
 * a camera, the frame's pixels that show a shadow texel, view.ts `texelsInFrame`; under ortho a texel is a pixel), the
 * raised region's centroid in px, and the unit screen direction away from the light there (px, y down; null when the
 * light gives none, a lamp straight above the raised centroid).
 */
export type ShadowFrame = {
    mask: ShadowMaskReading;
    predicted: number;
    raised: [number, number] | null;
    away: [number, number] | null;
};
/** The shadow law's reading: the sheet's height range, the two test positions, and the light's screen move between them (px, y down). */
export type ShadowReading = {
    range: number;
    frames: ShadowFrame[];
    move: [number, number];
};
/** The shadow law's verdict (header, shadow): the floor, then (a) and (b) at both test positions. */
export declare function shadowVerdict(r: ShadowReading, lim: {
    dark: number;
    shift: number;
    none: number;
    minRelief: number;
}): LawResult;
export declare function shadow(c: Ctx): Promise<LawResult>;
