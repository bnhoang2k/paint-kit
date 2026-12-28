import type { Vec3 } from "../../engine/palette.ts";
import type { Rgba } from "../harness.ts";
import { type Ctx, type LawPart, type LawResult } from "./ctx.ts";
/** Degrees per groove-direction bin of the iridescence law's groups: the spec's "same groove" is within 5 degrees. */
export declare const GROOVE_BIN = 5;
/** Degrees per normal bin (the normal's tilt about each sheet axis): the spec's "same normal" is within 2 degrees. */
export declare const NORMAL_BIN = 2;
/** Groove-share bin (the direction's length, the grating's share of the highlight): a graded groove is another groove. */
export declare const GROOVE_SHARE_BIN = 0.1;
/**
 * (b)'s grating bin: u = |X.(l + v)| in steps of 0.0025. The first order shows lambda = d u, so at the widest spacing
 * the spec allows (2.0 um, materials.foil FOIL_SPACING) one step moves it 2000 x 0.0025 = 5 nm, one step of the CIE
 * 1931 table (5 nm). Task 14 fix round 2: the plan's 2-degree normal bin was too coarse for a grating, as 2 degrees of
 * normal moves the first order about 50 nm.
 */
export declare const GRATING_U_BIN = 0.0025;
/**
 * (d): two groups' grooves are apart when their directions differ by at least this many degrees. Plan: the plan's
 * Task 14 sets 30 (the spec says only "different groove directions"). The comparison runs on the 5-degree bin
 * centres (GROOVE_BIN), so two pixels' true grooves at the cut differ by about 25 to 35 degrees; "at least" because on
 * bin centres "more than 30" would mean 35 or more, a boundary the plan never set.
 */
export declare const GROOVE_APART = 30;
/**
 * The fewest frame pixels a group needs to be judged in (b) and (d). Builder: 400 px puts at least about 200 in each
 * half (b) compares, so the film grain and the finish's grain (zero-mean, a few pixels across) average out of a half's
 * mean; a smaller group (a rim's slope ring, a corner) is left out of (b) and (d), never failed by them.
 */
export declare const GROOVE_MIN_PX = 400;
/** One group of foil texels: its groove bin (degrees 0..180, 0 when it has no grooves), share bin and normal bin (degrees). */
export type FoilGroup = {
    groove: number;
    share: number;
    normal: [number, number];
};
/** One (b) group of foil texels: its groove bin, share bin and grating bin `u` (X.(l + v), see `foilTexels`). */
export type FoilUGroup = {
    groove: number;
    share: number;
    u: number;
};
/**
 * The foil texels of the sheet, by group: `id` per texel, rows top down (-1 not foil), and the groups; with a light,
 * `uid` and `ugroups` too, the texels by groove, share and grating bin (for (b)).
 */
export type FoilTexels = {
    id: number[];
    groups: FoilGroup[];
    uid?: number[];
    ugroups?: FoilUGroup[];
    w: number;
    h: number;
};
/**
 * The iridescence law's foil texels and their groups. A texel is foil when its slot is in `slots` (a material that
 * declares the law), its coverage is at least `full` and it holds no ink (ink covers the foil: materials.foil). Its
 * group is its groove direction (the direction image's angle, 0..180 degrees, binned by `bin.groove`; a sheet with no
 * direction image runs every groove along +x at share 1, as the shade pass does), its groove share (the direction's
 * length, capped at 1, binned by `bin.share`; share 0 has no grooves and groove 0) and its normal's tilt about each
 * sheet axis (atan of the height's central-difference slope in short-side units, as the shade pass's normal, binned
 * by `bin.normal`). `grid` is the sheet at its own resolution, rows top down, as `__paint.sheetRegion` reads it.
 *
 * With `light` (`l` the unit direction to the key in the sheet's frame: x right, y up, z toward the viewer; the eye v
 * is +z; `turn`, the tilt's rotation as rows, `turnOfTilt`, turns the surface's normal and grooves, none the identity),
 * each texel also gets its grating bin for (b): from the grating equation for a
 * reflection grating, d (sin theta_i + sin theta_m) = m lambda (Stam, "Diffraction Shaders", GPU Gems chapter 8), the
 * two sines across the grooves are X.l and X.v, so the order m shows lambda = d |X.(l + v)| / m, and every point with
 * the same groove spacing and the same u = |X.(l + v)| shows the same wavelengths. X is the unit direction across the
 * grooves in the surface's tangent plane: the normal n from the height's central difference, the groove G from the
 * direction image laid into that plane (G - n (G.n), normalised), and X = n x G, n and G first turned by `turn` (the
 * card turned under a fixed eye and light). u is binned by `bin.u`. Written here
 * from the equation and the frame's own geometry, never from the engine's grating code: a bug in the engine must not
 * also live in its judge. Self-contained (no imports): the law runs its source in the page.
 */
export declare function foilTexels(grid: {
    height: ArrayLike<number>;
    coverage: ArrayLike<number>;
    ink: ArrayLike<number>;
    slot: ArrayLike<number>;
    dir?: ArrayLike<ArrayLike<number>>;
    w: number;
    h: number;
}, slots: number[], full: number, bin: {
    groove: number;
    share: number;
    normal: number;
    u: number;
}, light?: {
    l: number[];
    turn?: number[][];
}): {
    id: number[];
    groups: {
        groove: number;
        share: number;
        normal: [number, number];
    }[];
    uid?: number[];
    ugroups?: {
        groove: number;
        share: number;
        u: number;
    }[];
    w: number;
    h: number;
};
/**
 * Each frame pixel's foil group (-1: not foil), frame pixels mapped to sheet texels as the highlight law maps them.
 * `ids` is the per-texel group list to map (`t.id` unless given: `t.uid` for (b)).
 */
export declare function pixelGroups(t: FoilTexels, fw: number, fh: number, ids?: ArrayLike<number>): Int32Array;
/** The difference in degrees of two groove directions, which are lines (0 and 180 are one direction): 0..90. */
export declare const grooveApart: (a: number, b: number) => number;
/**
 * One group's colour on a frame: its pixel count, its mean OKLab colour, and `spread`, the larger chroma distance
 * (`chromaDistance`) between its halves' mean colours, split once at the group's median column and once at its median row (null when a
 * half would hold under a quarter of `GROOVE_MIN_PX`). Region means, so the zero-mean grain does not decide it.
 */
export type GroupColour = {
    n: number;
    mean: Vec3;
    spread: number | null;
};
export declare function groupColours(f: Rgba, ids: Int32Array, count: number): GroupColour[];
/** (b): the group that differs most within itself, of the groups of at least `GROOVE_MIN_PX` pixels; null when none can be read. */
export declare function grooveMatch(colours: GroupColour[]): {
    spread: number;
    group: number;
} | null;
/**
 * (d): the largest grooved group (share above 0) of at least `GROOVE_MIN_PX` pixels, and the largest grooved group of
 * that size with the same normal and groove share whose groove direction is at least `GROOVE_APART` degrees from it,
 * so only the groove differs between them; the chroma distance (`chromaDistance`) of their mean colours. Null when no such pair exists.
 */
export declare function grooveApartPair(groups: FoilGroup[], colours: GroupColour[]): {
    dist: number;
    first: number;
    second: number;
    angle: number;
} | null;
/**
 * (e)'s span in u: two grating bins of one groove region must be at least this far apart to be compared. Task 14 fix
 * round 3: at the narrowest spacing the spec allows (1.0 um, materials.foil FOIL_SPACING) the first order moves
 * 1000 x 0.02 = 20 nm, four steps of the CIE 1931 table (5 nm): a shift a grating's colour shows.
 */
export declare const U_SPAN = 0.02;
/**
 * (e): in each groove region (groove bin and share above 0), the most-populated grating bin of at least
 * `GROOVE_MIN_PX` pixels, and the most-populated such bin at least `U_SPAN` from it in u; the chroma distance of their
 * mean colours. The smallest over the regions that have such a pair decides; null when no region spans `U_SPAN`
 * (a flat foil under a directional key has one u per groove, so there is nothing to compare).
 */
export declare function uSpread(ugroups: FoilUGroup[], colours: GroupColour[]): {
    dist: number;
    du: number;
    groove: number;
} | null;
/**
 * The iridescence law's reading: `foil` foil pixels on the frame; (a) `light`, the mean over the foil pixels of each
 * pixel's chroma distance between the key's test positions (`pointChromaShift`), and `tilt`, the same between tilt
 * [0, 0] and [max / 2, 0] (null on a page that does not tilt: no `tilt` option, or `max` 0); (c) `time`, the mean
 * absolute 8-bit difference (0..1) between t and t + 1 of the foil pixels whose texel did not change (null under MIN_SET_PX
 * of them: the surface moves with the clock), `still`, their share of the foil pixels, and `stillPx`, how many; (b) `match`, the largest
 * half-to-half spread in one group of groove, share and u (null when no group can be read); (d) `apart`, the distance
 * between the two largest groups whose grooves are apart (null when there is no such pair); (e) `spread`, the chroma
 * distance of two grating bins of one groove `U_SPAN` or more apart (null when no groove spans that: not read).
 */
export type IridescenceReading = {
    foil: number;
    light: number;
    tilt: number | null;
    time: number | null;
    still: number;
    stillPx: number;
    match: {
        spread: number;
        groove: number;
        u: number;
        n: number;
    } | null;
    apart: {
        dist: number;
        grooves: [number, number];
        angle: number;
    } | null;
    spread: {
        dist: number;
        du: number;
        groove: number;
    } | null;
};
/** The limits of the iridescence law's verdict, one per condition's threshold (header, iridescence). */
export type IridescenceLimits = {
    shift: number;
    match: number;
    apart: number;
    band: number;
    spread: number;
};
/** The line (e) gives when no groove spans `U_SPAN` in u: not read, the verdict comes from (a) to (d). */
export declare const E_NOT_READ = "(e) not read: no groove spans 0.02 in u";
/** The colour law's five conditions as parts: failed with its problem, not read (partial; (e), which decides nothing, skip), or passed. */
export declare function colourParts(problems: {
    tag: string;
    text: string;
}[], unread: Partial<Record<string, boolean>>): LawPart[];
/**
 * The iridescence law's verdict (header, iridescence): (a) to (e) on the reading. A fail line lists only the
 * conditions that fail, each with its reading; (e) unread is said in a pass or partial line and decides nothing.
 */
export declare function iridescenceVerdict(r: IridescenceReading, lim: IridescenceLimits, mover?: string): LawResult;
/** The iridescence law on the page's foil slots (header, iridescence). */
export declare function iridescenceFoil(c: Ctx, i: number, slots: number[]): Promise<LawResult>;
