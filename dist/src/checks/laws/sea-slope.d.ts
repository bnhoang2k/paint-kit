import type { FieldReport } from "../../engine/types.ts";
import { type Ctx } from "./ctx.ts";
/** The grid the sea's slope is read on: `n` x `n` cell centres over a square `side` metres on a side; the footprint is `foot` metres. */
export declare const SEA_RELIEF: {
    readonly n: 16;
    readonly side: 200;
    readonly foot: 0.0001;
};
/** The grid's points in sheet units, for a sea of `metres` per sheet unit. */
export declare function seaReliefPoints(metres: number): [number, number][];
/** The root-mean-square slope of probe rows: sqrt(mean of sx^2 + sy^2). NaN for no rows. */
export declare function rmsSlope(rows: readonly {
    slope: readonly [number, number];
}[]): number;
type Ocean = Extract<FieldReport, {
    kind: "ocean";
}>;
/** The page's ocean field, or `undefined` when it has none. */
export declare function readOcean(c: Ctx): Promise<Ocean | undefined>;
/**
 * The floor for the sea of a wind: `limit` (`relight.minSeaSlope`) is half the weakest honest sea at 10 m/s, and a calmer sea is flatter by
 * nature, so the floor goes with the slope the declared wind raises (`seaRmsSlope`, at detail 0, where the limit was measured). It is the
 * limit itself at 10 m/s, 0.024 at 3 and 0.0055 at 1, and higher in more wind. A sea with no waves reads 0 in any wind.
 */
export declare const seaSlopeFloor: (limit: number, speed: number) => number;
/**
 * The page's sea relief at paint time `t`: the rms slope, or `null` when the page has an ocean field the probe cannot read
 * (no float render targets), or `undefined` when the page has no ocean field. The probe puts the page's own time back
 * (paint.ts `waterProbe`).
 */
export declare function readSeaSlope(c: Ctx, t?: number): Promise<number | null | undefined>;
export {};
