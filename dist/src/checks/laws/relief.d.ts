import type { Rgba } from "../harness.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
import { type LawView } from "./view.ts";
/**
 * The two relief frames' mean absolute RGB difference and mean RGB brightness, each over 255 (0..1): over the whole
 * frame, or over the pixels `only` lists (indices into the frame, rows top down) when it is given (`sheetPixels`).
 */
export declare function reliefSums(a: Rgba, b: Rgba, only?: Int32Array): {
    raw: number;
    brightness: number;
};
/** The relief law's reading: the frames' mean absolute RGB difference over their mean RGB brightness (no unit; 0 when both are black), over `only` when given. */
export declare function reliefChange(a: Rgba, b: Rgba, only?: Int32Array): number;
/**
 * The frame pixels whose ray meets the sheet (each pixel's centre, view.ts `frameToPage`, then `onSheet`), rows top
 * down: what relief reads under a perspective camera (`CAMERA_MAPS.relief`). Ortho: every pixel.
 */
export declare function sheetPixels(v: LawView): Int32Array;
export declare function relief(c: Ctx): Promise<LawResult>;
/**
 * The relief law on a plain-paint swatch (`materials.matte({ plain })`): the one declared way out of it. The paint's true-size
 * structure is under what the picture can hold, so its slope is not judged; the law skips with the page's reason. A page that
 * claims it and has a slope over the floor fails: its relief is real, and the claim would only dodge the law.
 */
export declare function plainRelief(reasons: readonly string[], slope: number, floor: number): LawResult;
/**
 * `seaSlope`: the sea's rms slope (laws/sea-slope.ts), read only where the sheet is flat. `undefined` for no ocean field
 * (or a sheet with relief), `null` for an ocean the probe cannot read: both leave the flat-sheet rule as it was.
 */
export type ReliefReading = {
    diff: number;
    raw: number;
    brightness: number;
    range: number;
    seaSlope?: number | null | undefined;
    pictureSlope?: number | null | undefined;
    slope?: number | undefined;
};
/** The relief law's verdict from its reading: height range over `range`, relative change over `diff`, raw change over `raw`. */
export declare function reliefVerdict(r: ReliefReading, lim: {
    diff: number;
    raw: number;
    range: number;
    seaSlope?: number;
    pictureSlope?: number;
    slope?: number;
}, mover?: string): LawResult;
