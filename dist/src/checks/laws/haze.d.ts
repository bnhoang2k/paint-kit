import { type SurroundInfo } from "../../engine/lights/surround-twin.ts";
import { type Vec3 } from "../../engine/palette.ts";
import type { AirOptions, Camera } from "../../engine/types.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
import { type LawView } from "./view.ts";
import type { ThresholdName } from "../threshold.ts";
/**
 * (c)'s tip (builder), degrees: the view turned up about the camera's right axis by half of the STEEP camera's 40-degree
 * fovY (test/pages/camera/scene.js), so the near half of the tipped frame still meets the sheet while its far rows run
 * past the sheet's far edge toward the horizon. test/pages/haze/notes.md has the misfit this tip gives a row fit,
 * computed from the camera's maths before any reading.
 */
export declare const HAZE_PITCH = 20;
/** Texels (builder) every read pixel's texel keeps from a texel of another slot or one not fully covered: two, so the GPU's filtering at a stripe's edge or the sheet's edge reaches no read pixel. */
export declare const HAZE_ERODE = 2;
/**
 * (b1)'s floor (builder): the least mean haze share, 1 - keep over the farthest tenth, the page's air must predict for
 * (b1) to divide by it. Each pixel's D' - D comes from four RGBA16F reads, each rounded by up to 2^-11 of its value
 * (half float's 10-bit mantissa), so a share of the sky's change reads with an error of about 4 x 2^-11 = 0.002 per unit
 * of colour over |H' - H|. At a predicted share of 0.02 that error is a tenth of it, and the normalised reading is good
 * to about 0.1 of 1; under it the error grows past what the gap rule's 1.5x margin (on a value near 0.5) can absorb.
 */
export declare const HAZE_MIN_SHARE = 0.02;
/**
 * The least distance (builder, fixed before any reading) a pixel's air-off colour must lie from the haze's light to be
 * counted, as a share of |C_off| + |H|. A pixel that near H has no haze to read: C_on - H and C_off - H are both read
 * error. Half float rounds a read by up to 2^-11 of its value (about 2^-9 over the four reads a difference takes);
 * 0.02 is ten times that.
 */
export declare const HAZE_MIN_CONTRAST = 0.02;
/**
 * Half float's smallest normal value, 2^-14 (a format constant, not a tuned threshold). Under it half float's steps are
 * absolute (multiples of 2^-24), not relative, so a pixel whose |C_off - H| is under it carries steps of tens of percent
 * and is not read. It matters where H is 0 (the sky at level 0, part b), when the relative floor drops nothing.
 */
export declare const HALF_MIN_NORMAL: number;
/** The read error (2^-9, relative; half float's mantissa through a difference): the air adds no light when no keepHat is over 1 plus it. */
export declare const HAZE_READ_ERROR: number;
/**
 * The least span of ln keep (c) needs over its read set, from the read error and the limit, fixed before any reading: the
 * misfit of a line through points with per-pixel noise e over a spread of standard deviation s is about e / s; the spread of
 * ln keep over distances d_min..d_max is at most span / sqrt(12) (uniform), the noise is HAZE_READ_ERROR, and an honest
 * page must read 1.5 times under `relight.hazeFit` (the gap rule's margin): span >= 1.5 x sqrt(12) x HAZE_READ_ERROR / fit
 * (0.31 at fit 0.033).
 */
export declare const hazeTestSpan: (fit: number) => number;
/** The test density (per metre) for (c) when the page's air spans too little: keep falls to 0.5 at the tipped view's farthest read distance `dMax` (short sides). */
export declare const hazeTestDensity: (dMax: number, metres: number) => number;
/** A least-squares line through (x, y): its slope, and its misfit sqrt(1 - r^2) (0 on a line; 1 when x explains none of y, or y does not change). */
export type LineFit = {
    slope: number;
    misfit: number;
    n: number;
};
/** The least-squares line of y on x (`LineFit`); null with under two points or no spread in x. */
export declare function lineFit(x: ArrayLike<number>, y: ArrayLike<number>): LineFit | null;
/** The page's perspective camera tipped up by `deg` degrees about its right axis (forward x up), eye kept: (c)'s camera. */
export declare function hazePitched(cam: Extract<Camera, {
    kind: "perspective";
}>, deg: number): Extract<Camera, {
    kind: "perspective";
}>;
/** One slot's fit: its slot, how many pixels, and the line fit (null: no spread); `row` in (c) only. */
export type SlotFit = {
    slot: number;
    px: number;
    fit: LineFit | null;
    row?: LineFit | null; /** the greatest keepHat read (b2). */
    keepMax?: number; /** the least and greatest distance read (short sides). */
    dMin?: number;
    dMax?: number; /** the slot has pixels to read but under MIN_SET_PX count (HAZE_MIN_CONTRAST): its part is partial. */
    short?: boolean;
};
/** The haze law's reading; `notRead` when it cannot read at all, `broken` when the linear read fails with another error. */
export type HazeReading = {
    notRead: string;
} | {
    broken: string;
} | {
    sky: number;
    /** (a): per slot, ln |C - H| against the distance, under the page's camera. */
    near: SlotFit[] | {
        notRead: string;
    };
    /**
     * (b1): the farthest tenth's move toward the swapped sky as a share of the sky's change (`raw`), over the haze
     * share the page's air predicts there (`predicted`, the mean 1 - keep): `share` = raw / predicted; or why not read.
     */
    move: {
        share: number;
        raw: number;
        predicted: number;
        px: number;
    } | {
        notRead: string;
    };
    /** (b2): per slot, ln |C| against the distance with the sky at level 0. */
    dark: SlotFit[] | {
        notRead: string;
    };
    /** (c): per slot under the tipped camera, against the distance (`fit`) and against the row (`row`). */
    pitch: {
        camera: Camera;
        deg: number;
        slots: SlotFit[]; /** the test density (per metre) the tipped view was read at, and the span of ln keep the page's air gave over it. */
        testDensity?: number;
        pageSpan?: number;
    } | {
        notRead: string;
    };
};
/** The limits: `relight.hazeFit` (a line fit holds when its misfit is under it) and `relight.hazeMove` (b1). */
export type HazeLimits = {
    fit: number;
    move: number;
};
/** The measured keys of a reading (none when it was not read). */
export declare function hazeMeasured(r: HazeReading): Record<string, number>;
/** The haze law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export declare function hazeVerdict(r: HazeReading, lim: HazeLimits): LawResult;
type Grid = {
    slot: number[];
    ink: number[];
    coverage: number[];
    w: number;
    h: number;
};
/** One slot's read pixels: frame index, distance and row. */
export type SlotPixels = {
    slot: number;
    p: Int32Array;
    d: Float32Array;
    row: Float32Array;
};
/** The read pixels of a view, by slot (header): on the sheet, fully covered, no ink, HAZE_ERODE texels inside their slot. */
export declare function hazePixels(v: LawView, grid: Grid, full: number, unbounded?: boolean): SlotPixels[];
/**
 * ln of each pixel's linear RGB distance to `to`, with the distances and rows of the pixels where it is above 0. `to` is
 * one colour (three numbers: the same haze light at every pixel) or one per pixel (`3 x s.p.length` numbers, in the slot's
 * pixel order: an artist sky's haze light differs by the pixel's view direction, `hazeLightFn`).
 */
export declare function lnTo(data: ArrayLike<number>, s: SlotPixels, to: ArrayLike<number>): {
    d: number[];
    row: number[];
    ln: number[];
};
/**
 * The share of the ground's own colour the air keeps at each read pixel, `keepHat`, from two frames of the same page at the
 * same time and lights: `on` with the page's air and `off` with density 0 (the haze adds nothing). The honest haze gives
 * C_on - H = (C_off - H) keep(d), so per pixel keepHat = (C_on - H) . (C_off - H) / |C_off - H|^2 is keep(d), whatever C_off
 * is (waves, many colours). `to` is H: one colour (three numbers) or one per pixel (`3 x s.p.length`). A pixel counts where
 * |C_off - H| is at least HAZE_MIN_CONTRAST of |C_off| + |H| and at least HALF_MIN_NORMAL (under it half float's steps are
 * absolute, not relative) and keepHat is above 0. Returns ln keepHat with its distances
 * and rows, the greatest keepHat, and how many pixels the slot offered.
 */
export declare function keepHatLn(on: ArrayLike<number>, off: ArrayLike<number>, s: SlotPixels, to: ArrayLike<number>): {
    d: number[];
    row: number[];
    ln: number[];
    max: number;
    offered: number;
};
/**
 * The slots' fits of ln keepHat (`keepHatLn`) on the frames `on` (the page's air) and `off` (air density 0) against `to`
 * (one colour, or a function of the slot that gives its per-pixel colours), rows too when `withRow`. A slot with under
 * MIN_SET_PX pixels to read is left out; one that offers MIN_SET_PX but counts fewer is kept as `short` (its part is partial).
 */
export declare function fitKeep(on: ArrayLike<number>, off: ArrayLike<number>, sets: SlotPixels[], to: ArrayLike<number> | ((s: SlotPixels) => ArrayLike<number>), withRow: boolean): SlotFit[];
/** The haze's light from the page's tokens: the sky's radiance HORIZON_LIFT (a sine) above the horizon. */
export declare function hazeLight(colours: Vec3[], props: Record<string, unknown>, named?: Record<string, Vec3>): Vec3;
/**
 * The haze's light as a function of a pixel's view direction, from the page's tokens: `lights.sky`'s is one colour at every
 * direction (`hazeLight`, bit for bit as before); an artist sky's is its radiance along the direction's horizon, lifted
 * HORIZON_LIFT (a sine) above it, as glsl/air.ts reads it: `surroundOf` at `normalize(horizonDirOf(dir) + HORIZON_LIFT up)`.
 */
export declare function hazeLightFn(light: SurroundInfo, colours: Vec3[], named: Record<string, Vec3>, up: Vec3): (dir: Vec3) => Vec3;
/** The haze's light at pixels `p` (frame indexes) of view `v`: three numbers a pixel, from each pixel's own ray. */
export declare function pixelsHazeLight(v: LawView, p: ArrayLike<number>, H: (dir: Vec3) => Vec3): Float64Array;
/**
 * (b1)'s raw share: the mean over `far` of (D' - D) . dH / |dH|^2, D = on - off per pixel in linear RGB. `dH` is one
 * change (three numbers, the same at every pixel) or one per pixel (`3 x far.length` numbers: an artist sky's change
 * depends on the view direction), each pixel then taken against its own.
 */
export declare function moveShare(far: ArrayLike<number>, on: ArrayLike<number>, off: ArrayLike<number>, onS: ArrayLike<number>, offS: ArrayLike<number>, dH: ArrayLike<number>): number;
/**
 * (b1): the raw share (`moveShare`) over the haze share the air predicts at the same pixels, the mean of 1 - keep(d)
 * over `dist` (glsl/air.ts `airKeep`). Not judged (a reason) when that mean is under HAZE_MIN_SHARE or there is no air.
 */
export declare function moveOfAir(raw: number, dist: ArrayLike<number>, air: AirOptions | null): {
    share: number;
    raw: number;
    predicted: number;
} | {
    notRead: string;
};
/**
 * The whole frame's linear RGBA (`__paint.linear`, rows top down), sent from the page as base64 bytes, as the harness's
 * `linearLuminance` sends its luminance and `PageHandle.linear` now sends its floats. (A plain number array was about
 * seven times slower for a frame: 45 s a scheme for this law's six frames in the first measured run.)
 */
export declare function linearRgba(c: Pick<Ctx, "h">, w: number, h: number): Promise<Float32Array>;
/** The haze law's reading on an open page (header). Puts every light, the palette and the camera back. */
export declare function readHaze(c: Ctx): Promise<HazeReading>;
/** The haze law's limits from the thresholds. */
export declare const hazeLimits: (th: (n: ThresholdName) => number) => HazeLimits;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function haze(c: Ctx): Promise<LawResult>;
/** The haze law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function hazeSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<HazeReading>;
export {};
