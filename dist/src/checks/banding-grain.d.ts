import type { Rgba } from "./harness.ts";
import type { Check } from "./types.ts";
/**
 * The staircase runs of a frame inside its smooth-slope mask, across and down, and the share of pixels in that mask. The two ways
 * have a limit each: most lamps light a page from above or below, so an honest page's slowest ramps, and its longest runs, go down it.
 */
export declare function bandingOf(frame: Rgba, smoothMax: number): {
    across: number;
    down: number;
    share: number;
};
/** The finish's grain: high-pass std of the luminance of `frame` (declared grain) minus `bare` (grain 0, else the same). */
export declare function finishGrain(frame: Rgba, bare: Rgba): number;
export declare const check: Check;
/** A control has no grain to judge: the banding half only, read live. */
export declare const controlCheck: Check;
