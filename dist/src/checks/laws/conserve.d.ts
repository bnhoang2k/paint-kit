import { type Ctx, type LawResult } from "./ctx.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import type { Vec3 } from "../../engine/palette.ts";
/** The elevations below the horizon the rows read, degrees (fixed before any reading; the brief's U_SET). */
export declare const U_SET: number[];
/** The fill's normal tilts from up, degrees: 0 to 85 (fixed before any reading). */
export declare const FILL_TILTS: number[];
/** The seam's angle either side of the horizon, degrees (the brief's 0.05). */
export declare const SEAM_DEG = 0.05;
/** The azimuths, degrees from the sun's about up. */
export declare const AZIMUTHS: number[];
/** Water's reflectance at u degrees below the horizon: Schlick, f0 0.02, as the engine's `pkSurround` writes it. */
export declare function fresnelAt(deg: number): number;
/** One below-horizon row: the radiance over a reference, per channel: the largest (`hi`) and the smallest (`lo`) channel. */
export type Row = {
    az: number;
    deg: number;
    hi: number;
    lo: number;
};
export type FillRow = {
    az: number;
    tilt: number;
    hi: number;
};
export type SeamRow = {
    az: number;
    diff: number;
};
export type ConserveReading = {
    notRead: string;
} | {
    furnace: Row[];
    fill: FillRow[];
    directional: Row[];
    seam: SeamRow[];
};
export type ConserveLimits = {
    bound: number;
    fresnel: number;
    seam: number;
};
/** The numbers the verdict judges: each part's worst excess over 1 and worst Fresnel misfit, the fill's excess, and the worst seam. */
export declare function conserveNumbers(r: Exclude<ConserveReading, {
    notRead: string;
}>): {
    furnaceBound: number;
    furnaceBoundAt: Row | null;
    furnaceFresnel: number;
    furnaceFresnelAt: Row | null;
    fill: number;
    fillAt: FillRow | null;
    dirBound: number;
    dirBoundAt: Row | null;
    dirFresnel: number;
    dirFresnelAt: Row | null;
    seam: number;
    seamAt: SeamRow | null;
};
/** The measured keys of a reading (none when it was not read). */
export declare function conserveMeasured(r: ConserveReading): Record<string, number>;
/** The conserve law's verdict: (a), (b) and (c), each named in the line. */
export declare function conserveVerdict(r: ConserveReading, lim: ConserveLimits): LawResult;
/**
 * The per-channel ratio of `a` over the reference `b`: the largest (`hi`) and smallest (`lo`) channel. A channel whose
 * reference is 0 is judged, not dropped: equal zeros are equal (the ratio is `expected`, what that row should read), and a
 * nonzero value over a zero reference is Infinity, which the verdict fails.
 */
export declare function channelRatios(a: readonly number[], b: readonly number[], expected: number): {
    hi: number;
    lo: number;
};
/** The azimuth frame about `up`: e1 along the sun's horizontal part (any horizontal direction when the sun is overhead), e2 = up x e1. */
export declare function azimuthFrame(up: number[], sun: number[]): {
    e1: Vec3;
    e2: Vec3;
};
/** The unit direction at azimuth `az` and elevation `el` (both degrees; negative below the horizon) about `up`. */
export declare function directionAt(f: {
    e1: Vec3;
    e2: Vec3;
}, up: number[], az: number, el: number): Vec3;
/** The conserve law's reading on an open page (header). Puts the sky back as declared. */
export declare function readConserve(c: Ctx): Promise<ConserveReading>;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function conserve(c: Ctx): Promise<LawResult>;
/** The conserve law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function conserveSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<ConserveReading>;
