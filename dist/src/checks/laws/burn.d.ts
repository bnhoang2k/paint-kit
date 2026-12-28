import type { Rgba } from "../harness.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
/** Pixels each burn reading needs (scorch pixels, near and beyond the front): MIN_SET_PX, about a 20 x 20 px patch. */
export declare const BURN_MIN_PX = 400;
/** The tint law's inner and outer fractions of a light's reach: near is within 0.6 x, beyond is past 1.2 x. */
export declare const EMBER_NEAR = 0.6;
export declare const EMBER_BEYOND = 1.2;
/**
 * The fade's two bands, as fractions of reach: the inner quarter [0, 0.25) and the outer quarter [0.75, 1). A light that
 * falls to 0 at reach differs most there (the ember's (1 - k^2)^2 is 0.97 at k 0.125 and 0.055 at k 0.875); a glow
 * flat to reach reads about 1 whatever the knee does. Chosen before any reading (Task 21 fix round 1, I2).
 */
export declare const EMBER_FADE_INNER = 0.25;
export declare const EMBER_FADE_OUTER = 0.75;
/** The burn law's five frozen times: across the bar's `alive` window, else t 1 to 5. */
export declare function burnTimes(alive?: {
    t0: number;
    t1: number;
} | {
    rests: string;
}): number[];
/** Share of the sheet grid where the paper is gone: coverage under a half, the blend's own cut. */
export declare const burnedShare: (coverage: ArrayLike<number>) => number;
/** The sheet at full resolution as one code per texel: -1 where coverage is under `full`, else the param (to 1e-4). */
export type BurnTexels = {
    w: number;
    h: number;
    code: number[];
};
/** Runs in the page (stringified): the sheet region's codes. Self-contained. */
export declare function burnTexels(g: {
    w: number;
    h: number;
    coverage: ArrayLike<number>;
    param: ArrayLike<number>;
}, full: number): BurnTexels;
/** One frozen time: the sheet's codes and the frame with the ember as declared (`on`, null with no ember) and at level 0. */
export type BurnFrame = {
    t: number;
    tex: BurnTexels;
    on: Rgba | null;
    off: Rgba;
};
export type ScorchReading = {
    drop: number;
    n: number;
};
/**
 * (c)'s reading: mean warmth within EMBER_NEAR x reach (`near` px); mean change beyond EMBER_BEYOND x reach (`beyond`
 * px); the mean added relative luminance in the inner and outer quarters of reach, and `fade`, outer over inner (null
 * when either quarter is empty or the inner one gains no light).
 */
export type EmberReading = {
    warmth: number;
    near: number;
    diff: number;
    beyond: number;
    inner: number;
    innerN: number;
    outer: number;
    outerN: number;
    fade: number | null;
};
export type BurnReading = {
    times: number[];
    shares: number[];
    scorch: ScorchReading;
    ember: EmberReading | {
        why: string;
    };
};
export type BurnLimits = {
    jitter: number;
    scorch: number;
    band: number;
    fade: number;
};
/** The largest drop of the burned share between neighbouring times (0 when it never drops). */
export declare function shareDrop(shares: readonly number[]): number;
/**
 * Per texel, the Euclidean distance in short-side units to the nearest texel the burn has reached (code above 0: param
 * above 0 at full coverage); 0 on those texels, Infinity everywhere when the burn has reached none. The exact
 * squared distance transform of Felzenszwalb and Huttenlocher (2012), by columns then rows.
 */
export declare function frontDistance(code: ArrayLike<number>, w: number, h: number): Float64Array;
/** (b): the mean drop of relative luminance of the same pixels, from param 0 at one time to param in (0, 0.5) at the next. */
export declare function scorchReading(frames: readonly BurnFrame[]): ScorchReading;
/** (c): warmth near the front, change beyond it and the fade of the added light out to reach, ahead of the front only. */
export declare function emberReading(frames: readonly BurnFrame[], ab: [number, number], reach: number): EmberReading;
/** The burn law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export declare function burnVerdict(r: BurnReading, lim: BurnLimits): LawResult;
export declare function burn(c: Ctx): Promise<LawResult>;
