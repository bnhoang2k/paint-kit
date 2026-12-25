import type { Vec3 } from "../../engine/palette.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
/**
 * The binary16 step (unit in the last place) at v, as IEEE 754 binary16 defines it: 2^(e - 10) for a normal value with
 * 2^e <= |v| < 2^(e + 1) (e from -14 to 15), and 2^-24 for a subnormal or zero (|v| < 2^-14). It is NaN for a value that is not finite.
 * Round to nearest stores a value off by at most half of it.
 */
export declare function halfStep(v: number): number;
/**
 * The rounding bound behind the lit floor, in binary16 steps of the pixel's total. (a) combines three rounded reads:
 * with each read's luminance off by e0, e1, e2, and the light's true contribution doubling exactly (c2 = 2 c1),
 * r - 2 = (c2 + e2 - e0) / (c1 + e1 - e0) - 2 = (e2 + e0 - 2 e1) / c1', with c1' the share as read. Each |e| is at most half a
 * step s (round to nearest; s is the Rec. 709 weighting of each channel's step at its largest value over the three
 * frames, so the bound holds for every frame), so |e2 + e0 - 2 e1| <= (1 + 1 + 2) x s / 2 = 2 s: rounding alone moves r
 * by at most 2 s / c1'.
 */
export declare const ROUNDING_STEPS = 2;
/** The owner's 1.5x margin for every bound: honest rounding stays 1.5x inside `relight.headroomRatio` by construction. */
export declare const ROUNDING_MARGIN = 1.5;
/**
 * k, the lit floor in binary16 steps, from (a)'s threshold (read at run time, so the floor follows it): a share of
 * k steps lets rounding move r by at most ROUNDING_STEPS / k, and that must be at most the threshold over the margin,
 * so k = ROUNDING_STEPS x ROUNDING_MARGIN / ratio = 3 / ratio (34.48 at 0.087). The floor is the law's own resolution:
 * a pixel under it is one where the format cannot resolve r to the threshold.
 */
export declare function litSteps(ratio: number): number;
/**
 * The lit floor of one pixel: k binary16 steps of its own total, where `rgb` is each channel's largest linear value
 * (premultiplied, as stored) over the three frames, and the step is their Rec. 709 weighting. A pixel is lit when the
 * light's share (Y1 - Y0) is above it. Pure; (a) reads the pixels above it raw (the owner, 2026-11-27).
 */
export declare function litFloor(rgb: ArrayLike<number>, ratio: number): number;
/** Each pixel's lit floor over three linear frames of one size (`litFloor` on each channel's largest |value|). */
export declare function litFloors(frames: readonly Lin[], ratio: number): Float64Array;
/** (b)'s patch side in drawing-buffer px. Builder (set before any reading): about a 1 mm dot at 96 dpi, small enough to find a lamp's hot spot, large enough that one pixel does not decide it. */
export declare const PATCH = 8;
/**
 * White as a declared level (spec, "Light units": 1.0 is the token colour's reflectance under a key of level 1). It
 * decides only whether (b) is judged (a light declaring a level above it); (b)'s pass bound is the threshold
 * `relight.headroomAboveWhite`, and (c)'s is `relight.headroomFinish` (src/checks/thresholds.json, each with its why).
 */
export declare const WHITE = 1;
/** The headroom law's reading; `notRead` when it cannot read. */
export type HeadroomReading = {
    notRead: string;
}
/** The linear read threw an error other than the named float-targets one: the law fails with its message. */
 | {
    broken: string;
} | {
    light: number;
    id: string;
    /** The light's declared level, and whether it declares headroom itself (else bar.json lists the law). */
    level: number;
    declares: boolean;
    /** Lit pixels (a). */
    px: number;
    /** (a): the largest |r - 2| over lit pixels, raw; and r's least and largest, and the ratio of the sums. */
    ratio: number;
    ratioLeast: number;
    ratioMost: number;
    ratioSums: number;
    /** (b): the brightest patch's mean linear luminance at the level. */
    bright: number;
    /** (c): the largest finish difference in 8-bit levels, and the frame it was found in (the factor on L: 0, 1 or 2). */
    finish: number;
    finishAt: number;
    /** (c) read only fully covered pixels (the page's halftone screen draws). */
    screened: boolean;
};
/** (a)'s `relight.headroomRatio`, (b)'s `relight.headroomAboveWhite`, (c)'s `relight.headroomFinish`. */
export type HeadroomLimits = {
    ratio: number;
    white: number;
    finish: number;
};
/** The measured keys of a reading (none when it was not read). */
export declare function headroomMeasured(r: HeadroomReading): Record<string, number>;
/** The headroom law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export declare function headroomVerdict(r: HeadroomReading, lim: HeadroomLimits): LawResult;
/** The light the law reads: the first that declares headroom and is on, else the first key, else the first lamp that is on; -1 when none. */
export declare function headroomLight(c: Pick<Ctx, "lights">): number;
/** sRGB encode and the finish's shoulder (finish.ts `srgbEncode`, `_shoulder`), on the CPU. */
export declare const encode: (c: number) => number;
export declare const shoulder: (c: number) => number;
/** The CPU finish with grain 0 and no dither, in 8-bit levels. */
export declare const finish8: (c: number) => number;
type Lin = {
    w: number;
    h: number;
    data: Float32Array;
};
/** Each pixel's Rec. 709 luminance of a linear frame. */
export declare function luminance(f: Lin): Float64Array;
/** (a) from the luminance at level 0, L and 2L: the largest |r - 2| (raw, the rounding left in), r's range and the ratio of the sums, over lit pixels (the share above each pixel's `floor`, `litFloors`). */
export declare function ratioOf(y0: ArrayLike<number>, y1: ArrayLike<number>, y2: ArrayLike<number>, floor: ArrayLike<number>): {
    px: number;
    ratio: number;
    least: number;
    most: number;
    sums: number;
};
/** (b): the largest mean luminance of a PATCH x PATCH block (whole blocks only). */
export declare function brightestPatch(y: ArrayLike<number>, w: number, h: number): number;
/**
 * (c) on one frame: the largest |finish(linear over ground) - display| in 8-bit levels, less the half-float rounding's
 * effect; with `coveredOnly`, a = 1 pixels only. The premultiplied-over step (`(1 - a) * ground`, ground from the
 * page's CSS token) and the screened path (`coveredOnly`) are proven by unit rows only: both test pages are a fully
 * covered matte with no screen. A page with bare ground that lists headroom (lights.sun, Task 25) runs them on a page.
 */
export declare function finishDiff(lin: Lin, shot: Rgba, ground: Vec3, coveredOnly: boolean): number;
/**
 * What a throw from the linear read makes of the reading: partial on the named float-targets error only (no float
 * render targets is a missing capability); any other error (an incomplete float target, a hook TypeError) breaks the
 * law, which fails with the error's first line.
 */
export declare function linearReadError(e: unknown): {
    notRead: string;
} | {
    broken: string;
};
/** The headroom law's reading on an open page (header). Puts the light and the grain back. */
export declare function readHeadroom(c: Ctx): Promise<HeadroomReading>;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function headroom(c: Ctx): Promise<LawResult>;
/** The headroom law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function headroomSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<HeadroomReading>;
export {};
