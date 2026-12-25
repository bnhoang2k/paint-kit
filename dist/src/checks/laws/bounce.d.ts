import { type Vec3 } from "../../engine/palette.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ab, type Ctx, type LawResult } from "./ctx.ts";
export type { Ab } from "./ctx.ts";
/** A pixel counts as turned from up when its n.up is under this: the brief's partial rule (no pixel under 0.9). */
export declare const TURNED_UP = 0.9;
/**
 * The least spread (standard deviation) of x = 1 - n.up over the read set for (c) to fit a line. Builder (set before any
 * reading, kept): 0.02 is about the whole range of x over faces tipped from 0 to 11 degrees off up (x = 1 - cos theta,
 * 1 - cos 11 degrees = 0.018). A set spread less than that turns less than such faces do, and the bounce on it varies by
 * under 1% of what a face turned straight down gets (x / 2), so the line's slope would be the albedo's and the dither's
 * noise, not the faces' turn. (On a wall, up at +y, x = 1 - sin of a face's tilt, so walls spread far more: the test
 * wall reads 0.31 to 0.39.)
 */
export declare const X_SPREAD_MIN = 0.02;
/** The bounce law's reading; `notRead` when it cannot read. */
export type BounceReading = {
    notRead: string;
} | {
    light: number;
    /** The bounce's declared level. */
    level: number;
    /** dot(l, up) for the light's direction. */
    lUp: number;
    /** The read set's size, and how many of its pixels have n.up under TURNED_UP. */
    px: number;
    turnedPx: number;
    /** The spread (standard deviation) of x = 1 - n.up over the set. */
    xSpread: number;
    /** Mean linear luminance of the bounce alone with the light on, and with the light at level 0. */
    on: number;
    off: number;
    /** The bounce's tint (header), null when the key adds no light; the ground token's colour. */
    tint: Ab | null;
    ground: Ab;
    /** The same after the swap, or why the swap is not read. */
    swap: {
        tint: Ab | null;
        ground: Ab;
        with: string;
    } | {
        notRead: string;
    };
    /** (c): the least-squares line's intercept and slope of the bounce's luminance on x, and the means. */
    line: {
        a: number;
        b: number;
        meanX: number;
        meanY: number;
    };
};
export type BounceLimits = {
    gone: number;
    hue: number;
    slope: number;
};
/** The numbers the verdict judges: (a)'s share left (null: no bounce light), (b)'s move (null: not read or no tint), (c)'s rise share. */
export declare function bounceNumbers(r: Exclude<BounceReading, {
    notRead: string;
}>): {
    gone: number | null;
    move: number | null;
    rise: number | null;
};
/** The measured keys of a reading (none when it was not read). */
export declare function bounceMeasured(r: BounceReading): Record<string, number>;
/** The bounce law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export declare function bounceVerdict(r: BounceReading, lim: BounceLimits): LawResult;
/** The first light that is on and has a `bounce` option (`props.bounce` an object), or -1. */
export declare const bounceLight: (c: Pick<Ctx, "lights">) => number;
/** A linear colour as OKLab (a / L, b / L); null when it is black or not positive. */
export declare function chromaOf(c: Vec3): Ab | null;
/** The bounce's tint on a set: per channel, the sum of (with - without) over the sum of without, as a colour (header). */
export declare function tintOf(withB: Rgba, without: Rgba, set: Int32Array): Ab | null;
/** Mean linear luminance of (a - b) over the set. */
export declare function meanLumDiff(a: Rgba, b: Rgba, set: Int32Array): number;
/**
 * Each texel's x = 1 - dot(n, up): n from the height's central difference (one texel each side, short-side units, x right
 * and y up; rows run top down, so up the sheet is the row above), turned by `turn` (rows), as the shade pass's normal.
 */
export declare function upAway(grid: {
    height: ArrayLike<number>;
    w: number;
    h: number;
}, up: Vec3, turn: number[][]): Float64Array;
/** The bounce law's reading on an open page (header). Puts every light, the grain and the palette back. */
export declare function readBounce(c: Ctx): Promise<BounceReading>;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function bounce(c: Ctx): Promise<LawResult>;
/** The bounce law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function bounceSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<BounceReading>;
