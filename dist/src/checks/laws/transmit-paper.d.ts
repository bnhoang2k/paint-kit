import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawMaterial, type LawResult } from "./ctx.ts";
import type { ThresholdName } from "../threshold.ts";
/**
 * A pixel is printed when its sheet ink is at least this. Builder (Task 9 part B, chosen before any reading): a pixel
 * more ink than paper. Under it, the paper's own share (1 - ink) is the larger part of what passes.
 */
export declare const PAPER_INK = 0.5;
/**
 * (d) reads this quantile of the ground pixels' changes. Builder (fix round 1, chosen before any reading): a spill along
 * the sheet's edge one pixel wide covers about 1% of test/pages/paper-back's ground (its card's perimeter is about 2450
 * px, its ground about 216000 px), so the 99th percentile still sees it, and up to 1% of stray pixels cannot decide it.
 */
export declare const GROUND_SHARE = 0.99;
/** The most times every light is halved to bring the paper under the knee (to 1/256 of its level). */
export declare const PAPER_DIMS = 8;
/** The paper slots the branch reads: materials that pass light from behind and do not declare transmit (glass does). */
export declare const paperSlots: (mats: LawMaterial[]) => number[];
/** The paper branch's reading; `notRead` when it cannot read (no light behind, too little bare paper). */
export type PaperTransmitReading = {
    notRead: string;
    fail?: true;
} | {
    /** The factor every light was read at, and whether the paper was then under the knee. */
    level: number;
    clear: boolean;
    barePx: number;
    inkPx: number;
    groundPx: number;
    /** (a): the light behind's share of bare paper's light. */
    gain: number;
    /** (a)'s tone: the gain's chromaticity and the predicted one (OKLab a / L, b / L); `tone` the distance, or why it is not read. */
    gainAb: [number, number] | null;
    predictAb: [number, number] | null;
    tone: number | {
        notRead: string;
    };
    /** (b): the mean gain on the printed pixels with the ink as declared, and on the same pixels with the ink off. */
    inkGain: number;
    inkOffGain: number;
    /** (c1): the paper with every light behind at 0, against opaque paper, a share of the paper's light. */
    residual: number;
    /** (c2): the gain over opaque paper's change between the front light's test positions; null with no front light or no gain. */
    move: number | null;
    /** The front light moved, or -1. */
    front: number;
    /** (d): the GROUND_SHARE quantile of the ground pixels' largest channel change (8-bit, 0..1), and the mean change. */
    ground: number;
    groundMean: number;
};
export type PaperTransmitLimits = {
    gain: number;
    tone: number;
    ink: number;
    residual: number;
    ground: number;
};
/** The measured keys of a reading (none when it was not read). */
export declare function transmitPaperMeasured(r: PaperTransmitReading): Record<string, number>;
/** The paper branch's verdict: (a) to (d), each named in the line; a fail outranks a partial. */
export declare function transmitPaperVerdict(r: PaperTransmitReading, lim: PaperTransmitLimits): LawResult;
/** The paper branch's reading on an open page (header). Puts every light, material and the grain back. */
export declare function readTransmitPaper(c: Ctx, slots: number[]): Promise<PaperTransmitReading>;
/** The limits the verdict reads, from thresholds.json (or the bar's own). */
export declare const paperLimits: (th: (n: ThresholdName) => number) => PaperTransmitLimits;
/** The paper branch relight's `transmit` runs on `slots` (`paperSlots`). */
export declare function transmitPaper(c: Ctx, slots: number[]): Promise<LawResult>;
/** The paper branch's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function transmitPaperSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<PaperTransmitReading>;
