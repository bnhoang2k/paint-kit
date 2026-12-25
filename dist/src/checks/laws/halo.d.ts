import type { Vec3 } from "../../engine/palette.ts";
import type { AirOptions } from "../../engine/types.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
import type { ThresholdName } from "../threshold.ts";
/** Texels (builder) every bare-ground pixel keeps from a covered texel: two, so the sheet's filtering at the strip's edge reaches no read pixel (haze.ts HAZE_ERODE's reason). */
export declare const HALO_ERODE = 2;
/** The halo alone per pixel: the luminance of `on` minus that of `off`. */
export declare function haloAlone(on: ArrayLike<number>, off: ArrayLike<number>, n: number): Float32Array;
/** (a): the centroid (frame px, centres) of the pixels over half the largest value; null when nothing is above 0. */
export declare function halfMaxCentroid(v: ArrayLike<number>, w: number, h: number): {
    at: [number, number];
    px: number;
    peak: number;
} | null;
/** The closed form along a frame row through the bulb's foot (header (b)): m(x) per pixel x, under the ortho camera. */
export declare function haloModelRow(at: Vec3, row: number, w: number, h: number, air: AirOptions): Float64Array;
/** (b): the least-squares scale K of `model` to `y`, and the misfit sqrt(sum (y - K m)^2 / sum y^2). */
export declare function profileFit(y: ArrayLike<number>, model: ArrayLike<number>): {
    k: number;
    misfit: number;
};
/** (d)'s worst run: its length and ideal length (px), the ratio, and the mask's size. */
export type BandRead = {
    ratio: number;
    run: number;
    ideal: number;
    px: number;
};
/**
 * (d)'s least mask (header (d)): the shortest run that can fail, floor(limit) + 1 px against the 1 px least ideal run.
 * A mask with fewer px cannot hold a failing run, so (d) reads partial there rather than passing unread.
 */
export declare const bandFloor: (limit: number) => number;
/**
 * (d): each run of equal 8-bit values, round(255 x min(1, max(0, y))), over the pixels where the fitted closed form
 * `fit` (K m) changes by at least `floor` per px (central difference; a pixel off that mask ends a run), against the
 * run a perfect ramp of `fit` makes at the run's centre, max(1, 1 / (255 x max(floor, slope))) px (header (d)). Returns the run
 * with the largest ratio; ratio 0 when the mask is empty.
 */
export declare function idealRunRatio(y: ArrayLike<number>, fit: ArrayLike<number>, floor: number): BandRead;
/** One test position's (a): the bulb's foot and the half-max centroid, frame px, and how far apart. */
export type HaloPlace = {
    foot: [number, number];
    centroid: [number, number];
    off: number;
    px: number;
    peak: number;
};
/** The halo law's reading; `notRead` when it cannot read at all, `broken` when the linear read fails with another error. */
export type HaloReading = {
    notRead: string;
} | {
    broken: string;
} | {
    light: number;
    /** (a): at test positions 0 and 1, or why not read. */
    places: HaloPlace[] | {
        notRead: string;
    };
    /** (b): the profile along the foot's row at test position 0. */
    profile: {
        row: number;
        k: number;
        misfit: number;
    };
    /**
     * (c): the bare ground's least and mean halo alone and its px; `none` when the page has no bare ground (the
     * sheet texels read, none under the line), so the first half is skipped; or why not read. `zero`: the largest
     * |halo alone| at level 0.
     */
    bare: {
        least: number;
        mean: number;
        px: number;
    } | {
        none: number;
    } | {
        notRead: string;
    };
    zero: number;
    /** (d): the run with the largest ratio to a perfect ramp's run on the steep part of the row, and that part's px. */
    band: BandRead;
};
/** The limits: `relight.haloCentre` px, `relight.haloFit`, `relight.haloBand` (a ratio). */
export type HaloLimits = {
    centre: number;
    fit: number;
    band: number;
};
/** The measured keys of a reading (none when it was not read). */
export declare function haloMeasured(r: HaloReading): Record<string, number>;
/** The halo law's verdict: (a) to (d), each named in the line; a fail outranks a partial. */
export declare function haloVerdict(r: HaloReading, lim: HaloLimits): LawResult;
/** (c)'s skip on a page with no bare ground: the words the line names it by, and where the first half is proven. */
export declare const NO_BARE = "bare ground: none on this page";
export declare const BARE_SHOWN = "shown on test/pages/halo";
type Grid = {
    coverage: number[];
    w: number;
    h: number;
};
/**
 * (c)'s first half, which of three cases a page is in. `skip`: the page has no bare texel at all (`texels` 0), so the
 * half does not apply. `partial`: bare texels exist but the erosion leaves no frame pixel inside them (`erodedPixels`
 * 0), so the bare ground is there and unread. `read`: there are pixels to read.
 */
export declare function bareCase(texels: number, erodedPixels: number): "skip" | "partial" | "read";
/** (c): the sheet texels on bare ground (coverage under `bare`), before the erosion: 0 means the page has none. */
export declare function bareTexels(g: Grid, bare: number): number;
/** (c): the frame pixels on bare ground, HALO_ERODE texels inside it (coverage under `bare` at every texel near). */
export declare function barePixels(g: Grid, w: number, h: number, bare: number): Int32Array;
/** The halo law's reading on an open page (header). Puts every light back. */
export declare function readHalo(c: Ctx): Promise<HaloReading>;
/** The halo law's limits from the thresholds. */
export declare const haloLimits: (th: (n: ThresholdName) => number) => HaloLimits;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function halo(c: Ctx): Promise<LawResult>;
/** The halo law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function haloSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<HaloReading>;
export {};
