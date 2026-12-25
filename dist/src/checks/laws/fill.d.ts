import { type Vec3 } from "../../engine/palette.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ab, type Ctx, type LawResult } from "./ctx.ts";
/** A colour as OKLab (a / L, b / L): see the header (the shared type, ctx.ts). */
export type { Ab } from "./ctx.ts";
/** The fill law's reading; `notRead` when it cannot read (no sky, no key, too little in the key's shadow). */
export type FillReading = {
    notRead: string;
} | {
    key: number;
    sky: number;
    slot: number;
    /** The low set: the slot's pixels in the key's shadow. */
    shadowPx: number;
    slotPx: number;
    /** The high set: the slot's highest tenth of key share. */
    highPx: number;
    /** The sky light's colour, from the page's tokens. */
    ref: Ab;
    /** The low set's colour; null when the shadow is black with the sky on. */
    low: Ab | null;
    high: Ab;
    /** The plain mean OKLab b of the low and the high set (the spec's printed drop). */
    bLow: number;
    bHigh: number;
    /** The two sets with the sky's fill off; `low` null when the low set gets no light then. */
    gone: {
        low: Ab | null;
        high: Ab;
    };
    /** The sky's colour as the low set shows it (its own light over the key's unmasked light, times the key's colour; `skyThrough`); null when the fill adds none there. */
    fillLow: Ab | null;
    /** The same with the zenith and horizon tokens swapped, and the sky light's colour then, or why the swap is not read. */
    swap: {
        fill: Ab | null;
        ref: Ab;
    } | {
        notRead: string;
    };
};
export type FillLimits = {
    shift: number;
    gone: number;
    move: number;
};
/**
 * The numbers the verdict judges: (a)'s shift (null: the shadow is black with the sky on), (b)'s shift with the fill off
 * (null: no light), (c)'s move (null: not read, or `noFill`: the fill adds no light to the low set).
 */
export declare function fillNumbers(r: Exclude<FillReading, {
    notRead: string;
}>): {
    shift: number | null;
    gone: number | null;
    move: number | null;
    noFill: boolean;
    bDrop: number;
};
/** The measured keys of a reading (none when it was not read). A black shadow reads shift 0. */
export declare function fillMeasured(r: FillReading): Record<string, number>;
/** The fill law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export declare function fillVerdict(r: FillReading, lim: FillLimits): LawResult;
/**
 * The sky's colour as a set of pixels shows it, with the pixels' own colour divided out (the header, (c)): per channel,
 * the sky's own light there (`on` minus `dark`, its fill off) summed over the set, over the key's own unmasked light
 * there (`bare` minus `off`, the key at level 0) summed over the same pixels, times the key's colour from the page's
 * tokens. The albedo is in both sums, so it cancels per channel and the sky's colour is left (bounce.ts (b) divides by
 * the key's own light the same way). Only pixels whose unmasked frame sits under the finish's shoulder in every channel
 * count (over it a frame is no longer linear light). As OKLab (a / L, b / L); null when the sky adds no light there or
 * the key gives none.
 */
export declare function skyThrough(on: Rgba, dark: Rgba, bare: Rgba, off: Rgba, set: Int32Array, keyColour: Vec3): Ab | null;
/**
 * The token whose colour fills the ramp stop at position `t`, as an index into `[ground, ink, ...accents]`: the ground at
 * 0, the ink at 1, an accent at the stop the ramp places it on (palette.ts `accentStops`, which `buildRamp` uses), else
 * null (a position between stops, or an empty stop).
 */
export declare function tokenAt(colours: Vec3[], t: number): number | null;
/** The fill law's reading on an open page (header). Puts every light, the grain and the palette back. */
export declare function readFill(c: Ctx): Promise<FillReading>;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function fill(c: Ctx): Promise<LawResult>;
/** The fill law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function fillSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<FillReading>;
