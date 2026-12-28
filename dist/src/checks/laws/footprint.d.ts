import type { Camera } from "../../engine/types.ts";
import { type PageHandle, type Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
import { type LawView } from "./view.ts";
import type { ThresholdName } from "../threshold.ts";
/** Pixels (builder) every read pixel keeps from the horizon, bare ground and another slot: a half-pixel move shifts an edge by half a pixel and the GPU's filtering spreads it about one more, so two clear both. */
export declare const FOOT_ERODE = 2;
/**
 * The reference's scale (the spec's "a reference drawn at four times the size and averaged down"). The brief's rule
 * (Task 28 driver's ruling 5): time it, and open it at twice the view when a row passes 100 s; thresholds.json's
 * `relight.footprintMean` says which scale the readings used and how long the reference took.
 */
export declare const REF_SCALE = 4;
/**
 * (b)'s instants (the owner's item 1, 2026-12-02, fixed before any reading under it): 16 times, `t0 + 30 frac(k phi)`
 * for k = 0 to 15, phi = 0.6180339887, so k = 0 is the law's own time and the rest are a golden-ratio low-discrepancy
 * set over 30 s: no instant locks to a wave period. One instant of a moving sea scatters the far mean by a standard
 * deviation of 0.021 to 0.032 (.planning/sdd/2026-12-01-phase-4-bar15-water/footprint-6c-diagnosis.md, section 2).
 */
export declare const FOOT_INSTANTS = 16;
export declare const FOOT_SPAN = 30;
export declare const footprintInstants: (t0: number) => number[];
type Perspective = Extract<Camera, {
    kind: "perspective";
}>;
/**
 * The camera turned about its eye so the image moves by (dx, dy) px (x right, y down) at the frame's centre, in a
 * frame `h` px high (lab/footprint-baked scene.mjs `shifted`, EXP-001's half-pixel shift): the target moves along the
 * camera's right and up by -dx and +dy pixels' worth of the view's height at the target's distance.
 */
export declare function footShifted(cam: Perspective, dx: number, dy: number, h: number): Perspective;
/** The sheet's slot grid, at its full resolution, rows top down (`__paint.sheetRegion` over the canvas). */
export type SlotGrid = {
    slot: ArrayLike<number>;
    w: number;
    h: number;
};
/** The far third (header): its pixels (frame indices, rows top down) and the read rows' top, cut and bottom. */
export type FarThird = {
    px: Int32Array;
    top: number;
    cut: number;
    bottom: number;
};
/**
 * The far third of a view (header). `covered(p)` says whether frame pixel p is fully covered in the linear output;
 * null when no pixel is read.
 */
export declare function farThird(v: LawView, grid: SlotGrid, covered: (p: number) => boolean): FarThird | null;
/** The mean absolute change between two display frames over pixels `px` and R, G, B, in 8-bit levels. */
export declare function meanAbsRgb(a: {
    data: ArrayLike<number>;
}, b: {
    data: ArrayLike<number>;
}, px: Int32Array): number;
/** A display frame box-averaged `k` x `k` down (R, G, B and A as floats, 8-bit levels): the 4x reference's frame on the page's pixels. */
export declare function boxDownRgb(f: Rgba, k: number): {
    w: number;
    h: number;
    data: Float32Array;
};
/** (a)'s reading per shift (header, driver's ruling 2): the page's change minus its reference's under the same shift. */
export declare const shimmerExcess: (s: {
    x: number;
    y: number;
    refX: number;
    refY: number;
}) => {
    x: number;
    y: number;
};
/** (a)'s reading: the larger of the two shifts' (header). */
export declare const shimmerReading: (s: {
    x: number;
    y: number;
    refX: number;
    refY: number;
}) => number;
/** The mean of `y` over pixels `px`. */
export declare function meanOver(y: ArrayLike<number>, px: Int32Array): number;
/** Per column of a `w` px wide frame, the mean of `y` over that column's pixels in `px`; NaN for a column with none. */
export declare function columnProfile(y: ArrayLike<number>, w: number, px: Int32Array): Float64Array;
/** A profile's width at half height (header): the run round its peak, its edges, and whether a run reaches a gap or the end (clipped). */
export type HalfWidth = {
    width: number;
    left: number;
    right: number;
    peakAt: number;
    peak: number;
    base: number;
    clipped: boolean;
};
/** The width at half height of a column profile (header); null when it has no finite value or no rise over its base. */
export declare function halfWidth(p: ArrayLike<number>): HalfWidth | null;
/** The footprint law's reading; `notRead` when it cannot read at all, `broken` when the linear read fails with another error. */
export type FootprintReading = {
    notRead: string;
} | {
    broken: string;
} | {
    px: number;
    rows: {
        top: number;
        cut: number;
        bottom: number;
    };
    /** (a): the far third's mean absolute 8-bit change after the half-pixel turn sideways (x, right) and down (y), the page's and its reference's (refX, refY). */
    shimmer: {
        x: number;
        y: number;
        refX: number;
        refY: number;
    };
    /** (b): the far third's mean linear luminance over the instants (the sum over them / their count), the page's and the reference's, and the instants (s); pageEach and refEach are the per-instant means they average (one per instant, so a reading that skipped the time steps shows 16 equal values). */
    mean: {
        page: number;
        ref: number;
        instants: readonly number[];
        pageEach: readonly number[];
        refEach: readonly number[];
    };
    /** (b): the sun's path's width at half height, px, the page's and the reference's; why not read; or null when bar.json declares no sun path. */
    width: {
        page: HalfWidth;
        ref: HalfWidth;
    } | {
        notRead: string;
    } | null;
    /** The reference: its scale, and how long opening and reading it took (ms). */
    ref: {
        scale: number;
        ms: number;
    };
    /** Wall time of the whole reading, ms (the page's and the reference's instants included). */
    readMs?: number;
};
/** The limits: `relight.footprintShimmer` (8-bit levels) and `relight.footprintMean` (relative). The width has none (header). */
export type FootprintLimits = {
    shimmer: number;
    mean: number;
};
/** The measured keys of a reading (none when it was not read). */
export declare function footprintMeasured(r: FootprintReading): Record<string, number>;
/** The footprint law's verdict: (a) and (b), each named in the line; a fail outranks a partial. */
export declare function footprintVerdict(r: FootprintReading, lim: FootprintLimits): LawResult;
/** Rows of the page's frame, top down: from `top`, up to but not with `end`. */
export type Rows = {
    top: number;
    end: number;
};
/** The rows the far third's pixels lie in: the only part of a frame the law reads once it has them. */
export declare const farRows: (far: FarThird) => Rows;
/** A frame `w` x `h` px of `n` values a pixel, 0 outside `rows`: a band's values where the far third's indices look for them. */
export declare function inFrame(band: ArrayLike<number>, w: number, h: number, rows: Rows, n: number): Float32Array;
/**
 * The linear luminance of `rows` of the open page's frame, box-averaged `k` x `k` down (`rows` counts averaged rows): only
 * those rows are drawn and read, and they are reduced in the page, so a reference frame of REF_SCALE^2 times the pixels
 * sends only the page's frame's worth back. `w` and `h` are the whole averaged frame's; `y` is 0 outside `rows`.
 */
export declare function linearLumDown(h: PageHandle, k: number, rows: Rows): Promise<{
    w: number;
    h: number;
    y: Float32Array;
}>;
/** The footprint law's reading on an open page (header). Puts the camera and every light back. */
export declare function readFootprint(c: Ctx, scale?: number): Promise<FootprintReading>;
/** The footprint law's limits from the thresholds (the width has none: header). */
export declare const footprintLimits: (th: (n: ThresholdName) => number) => FootprintLimits;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function footprint(c: Ctx): Promise<LawResult>;
/** The footprint law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function footprintSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<FootprintReading>;
export {};
