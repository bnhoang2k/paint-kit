import type { Vec3 } from "../../engine/palette.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
/** The gobo law's reading; `notRead` when it cannot read (no gobo on, a tilted page, no pattern in the frame). */
export type GoboReading = {
    notRead: string;
} | {
    light: number;
    /** The gobo's declared height, short-side units. */
    height: number;
    /** One short-side unit in frame pixels (the frame's short side). */
    short: number;
    /** The light's directions as drawn at test positions 0 and 1. */
    dirA: Vec3;
    dirB: Vec3;
    /** The oracle's slide and the measured one, frame pixels (x right, y down). */
    expected: [number, number];
    measured: [number, number];
    /** The read set, and its dark (m < 0.5) and lit parts at position 0. */
    px: number;
    darkPx: number;
    litPx: number;
    /** (b): the sky's fill on the dark part with the gobo and with nothing masking it, or why it is not read. */
    fill: {
        shadowed: number;
        open: number;
        px: number;
    } | {
        notRead: string;
    };
    /** (c): R's spread with the light at level 0, and with it on (position 0). */
    spreadOff: number;
    spreadOn: number;
};
export type GoboLimits = {
    shift: number;
    fill: number;
    gone: number;
};
/** The numbers the verdict judges: (a)'s error and the oracle's slide (short-side units), (b)'s share (null: not read), (c)'s share. */
export declare function goboNumbers(r: Exclude<GoboReading, {
    notRead: string;
}>): {
    error: number;
    slide: number;
    fill: number | null;
    gone: number;
};
/** The measured keys of a reading (none when it was not read). */
export declare function goboMeasured(r: GoboReading): Record<string, number>;
/** The gobo law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export declare function goboVerdict(r: GoboReading, lim: GoboLimits): LawResult;
/** The index of the first light that has a gobo (a `gobo` option) and is on. */
export declare const goboLight: (c: Pick<Ctx, "lights">) => number;
/** The gobo law's reading on an open page (header). Puts every light and the grain back. */
export declare function readGobo(c: Ctx): Promise<GoboReading>;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function gobo(c: Ctx): Promise<LawResult>;
/** The gobo law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function goboSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<GoboReading>;
