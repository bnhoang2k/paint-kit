import { type Vec3 } from "../../engine/palette.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
/**
 * The least spread (standard deviation) of the depths read, short-side units, for the law to fit a line. Builder (set
 * before any reading): a floor flat to 0.02 of the short side. On a pool 3 m across the short side that is 6 cm of
 * depth, over which red, pure water's steepest channel (0.2665 /m), keeps all but 2 x 0.06 x 0.2665 = 3% of its light,
 * about two 8-bit steps at a mid tone: a fit would read the steps, not the absorption.
 */
export declare const DEPTH_SPREAD_MIN = 0.02;
/** One channel's line of ln(ratio) on depth: intercept, slope per short side of depth, residual rms, and ln's spread. */
export type AbsorbLine = {
    a: number;
    b: number;
    rms: number;
    spread: number;
};
/** The absorb law's reading; `notRead` when it cannot read. */
export type AbsorbReading = {
    notRead: string;
} | {
    material: number;
    field: number;
    /** The field's metres per short side. */
    metres: number;
    /** The read set's size (grid points), and its depths' spread, least and most. */
    px: number;
    depthSpread: number;
    depthMin: number;
    depthMax: number;
    /** Red, green and blue's lines. */
    lines: [AbsorbLine, AbsorbLine, AbsorbLine];
    /** The floor tone: the mean linear colour with absorb off over the set. */
    floor: Vec3;
};
export type AbsorbLimits = {
    fit: number;
    order: number;
    shallow: number;
};
/** The numbers the verdict judges: (a)'s worst fit and each channel's, its order (null: red does not fall), (b)'s distance. */
export declare function absorbNumbers(r: Exclude<AbsorbReading, {
    notRead: string;
}>): {
    fit: number;
    fits: number[];
    order: number | null;
    shallow: number;
};
/** The measured keys of a reading (none when it was not read). */
export declare function absorbMeasured(r: AbsorbReading): Record<string, number>;
/** The absorb law's verdict: (a) and (b), each named in the line; a fail outranks a partial. */
export declare function absorbVerdict(r: AbsorbReading, lim: AbsorbLimits): LawResult;
/** Each channel's line of `ys[k]` on `xs`, with its residual rms and the spread of `ys[k]`. */
export declare function absorbLines(xs: ArrayLike<number>, ys: [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>]): [AbsorbLine, AbsorbLine, AbsorbLine];
/** The absorb law's reading on an open page (header). Puts the material and the grain back. */
export declare function readAbsorb(c: Ctx): Promise<AbsorbReading>;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function absorb(c: Ctx): Promise<LawResult>;
/** The absorb law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function absorbSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<AbsorbReading>;
