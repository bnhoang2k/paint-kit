import { type Vec3 } from "../../engine/palette.ts";
import type { Rgba } from "../harness.ts";
import type { ThresholdName } from "../threshold.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawMaterial, type LawResult } from "./ctx.ts";
/**
 * The film branch of the iridescence law (Phase 2 Task 18, task-18-law-design.md). A film's colour is set by its
 * optical path difference (OPD), so the law bins the film by OPD and reads the highlight alone. Every number here is
 * geometry, a citation or a builder value named as one. The limits are `FilmLimits`: this file holds none of their
 * values.
 */
/** OPD per bin, nm: 5 nm of first-order bright wavelength at phase 0, one step of the CIE 1931 table. */
export declare const FILM_OPD_BIN = 5;
/** Degrees position B turns the key from position A in the x-z plane. Builder: it sets no limit, as (e) is a ratio. */
export declare const FILM_KEY_TURN = 30;
/**
 * The dimmest mean highlight a bin or a half is read at, linear light. Builder: under it, rounding decides the tint.
 */
export declare const FILM_SPEC_MIN: number;
/** (d)'s distance along the ramp, nm of OPD: half a wave at 550 nm, the research file's coating example. Builder. */
export declare const FILM_APART = 275;
/** (d) reads a slot whose OPD spans at least this, nm: four bins. */
export declare const FILM_MIN_SPAN = 20;
/** The line (e) gives when it is not read: the verdict then comes from (a) to (d). */
export declare const FILM_E_NOT_READ = "(e) not read: the key's turn moves the film along its own ramp too little to tell from the page's own noise";
/**
 * The film's optical path difference in nm, at thickness `d` nm and index `ior` under a key at direction `l` (outside
 * index 1): OPD = 2 ior d cos(theta_t). The eye is at +z and a rough film shows the facets whose normal is the half
 * vector, so cos^2(theta_i) = (v.h)^2 = (1 + l.z) / 2 for a unit l, and Snell's law gives theta_t. Only the key's angle
 * off the eye enters. Written from the equation, never from the engine's film code.
 */
export declare function filmOpd(d: number, ior: number, l: readonly number[]): number;
/** The film texels of the sheet: `k` each texel's index (rows top down), its `slot`, `param` and n.v at tilt [0, 0]. */
export type FilmTexels = {
    k: number[];
    slot: number[];
    param: number[];
    nv: number[];
    w: number;
    h: number;
};
/**
 * The iridescence law's film texels: a texel is film when its slot is in `slots`, its coverage is at least `full` and
 * it holds no ink (foil's rule). The normal comes from the height's central difference in short-side units, as
 * `foilTexels`. Self-contained (no imports): the law runs its source in the page.
 */
export declare function filmTexels(grid: {
    height: ArrayLike<number>;
    coverage: ArrayLike<number>;
    ink: ArrayLike<number>;
    slot: ArrayLike<number>;
    param: ArrayLike<number>;
    w: number;
    h: number;
}, slots: number[], full: number): {
    k: number[];
    slot: number[];
    param: number[];
    nv: number[];
    w: number;
    h: number;
};
/**
 * The key's two positions: A the declared direction (unit), B that direction rotated `turn` degrees in the x-z plane,
 * toward the side of its x (+x when x is 0), or back toward the eye when the key is over 45 degrees off it.
 */
export declare function filmKeyTurn(dir: readonly number[], turn?: number): {
    a: Vec3;
    b: Vec3;
};
/**
 * The tint of a linear colour: (a / L, b / L) in OKLab. OKLab is a cube root, so a scale moves L, a and b alike and the
 * tint holds: the lobe's brightness across a bin does not read as colour.
 */
export declare function filmTint(c: readonly number[]): [number, number];
/**
 * One 8-bit tint step of a bin: the largest tint change that one encoded level on one channel of the on-frame makes on
 * the bin's mean highlight `h`. `on` is the bin's mean on-frame colour, linear.
 */
export declare function filmTintStep(h: readonly number[], on: readonly number[]): number;
/**
 * The frames the film's bins read: the key's specular on and off, at positions A and B, in one light and one detail.
 */
export type FilmFrames = {
    onA: Rgba;
    offA: Rgba;
    onB: Rgba;
    offB: Rgba;
};
/**
 * The film's frame pixels, parallel lists: pixel index, slot, `param` (the film's thickness, 0 to 1), OPD at
 * positions A and B, and n.v.
 */
export type FilmPixels = {
    px: ArrayLike<number>;
    slot: ArrayLike<number>;
    param: ArrayLike<number>;
    opdA: ArrayLike<number>;
    opdB: ArrayLike<number>;
    nv: ArrayLike<number>;
};
/** A bin at one key position: its mean highlight, mean on-frame colour (both linear), readable pixels and luminance. */
export type FilmPlace = {
    h: Vec3;
    on: Vec3;
    n: number;
    lum: number;
};
/** One half of a bin's split at A: its mean OPD at A (a mean over its pixels) and the tint of its mean highlight. */
export type FilmHalf = {
    opd: number;
    tint: readonly number[];
};
/** A bin's halves at A by each split (null when a half cannot be read). */
export type FilmSplits = {
    column: readonly [FilmHalf, FilmHalf] | null;
    row: readonly [FilmHalf, FilmHalf] | null;
    nv: readonly [FilmHalf, FilmHalf] | null;
};
/**
 * One OPD bin: its slot, mean OPD at A (`opd`) and at B (`opdB`), the pixels readable at A (`n`), whether it counts at
 * each position, its tint at A, and its halves at A by column, row and n.v, which (b) reads.
 */
export type FilmBin = {
    slot: number;
    opd: number;
    opdB: number;
    n: number;
    counted: boolean;
    countedB: boolean;
    a: FilmPlace;
    b: FilmPlace;
    tint: readonly number[];
    splits: FilmSplits;
};
/**
 * The film's bins, by slot and round(OPD at A / `FILM_OPD_BIN`), sorted by slot and OPD: what (b), (d) and (e) read.
 * A pixel over the knee at A is left out of its bin. A bin counts at a position as `filmCounts`. Each bin at A is
 * split at its median column, its median row (as `groupColours`) and its median n.v; a half reads with a quarter of
 * `GROOVE_MIN_PX` pixels and a mean highlight of at least `FILM_SPEC_MIN`, and keeps its own mean OPD at A.
 */
export declare function filmBins(f: FilmFrames, pix: FilmPixels): FilmBin[];
/** What (b) reads of a bin: its slot, mean OPD at A, readable pixels, whether it counts, its tint and its halves. */
export type FilmMatchBin = Pick<FilmBin, "slot" | "opd" | "n" | "counted" | "tint" | "splits">;
/**
 * (b)'s curve for a counted bin: the parabola, per tint component, through the mean OPD and tint of three neighbouring
 * counted bins of its slot, itself included. Neighbours are bins one apart in round(OPD / `FILM_OPD_BIN`), (e)'s test,
 * so no curve spans a gap of uncounted bins. It takes the bin and both its neighbours when both count, else the bin and
 * the two next to it on the one side that has them. Null when neither holds: that bin is not read. A parabola, not a
 * one-sided straight slope: beside a gap the secant is off by the ramp's curvature (task-18e-design-review.md, B1).
 */
export declare function filmCurve(ramp: readonly FilmMatchBin[], bin: FilmMatchBin): ((o: number) => [number, number]) | null;
/**
 * (b)'s reading: the worst split of the worst bin read, with that bin's slot, mean OPD at A and pixels. `spread` is
 * the halves' tint difference less what the bin's curve gives for their OPD difference; `raw` is that difference
 * uncorrected.
 */
export type FilmMatch = {
    spread: number;
    raw: number;
    split: "column" | "row" | "nv";
    slot: number;
    opd: number;
    n: number;
};
/**
 * (b): equal thickness and equal angle give equal colour. For each split of each counted bin with a curve
 * (`filmCurve`): | (tint(h1) - tint(h2)) - (f(OPD(h1)) - f(OPD(h2))) |, the part of the halves' colour difference
 * that their thickness difference does not explain. The worst decides. Null when no bin with a curve has two readable
 * halves.
 */
export declare function filmMatch(bins: readonly FilmMatchBin[]): FilmMatch | null;
/**
 * (d): the mean tint distance at A from each counted bin to the bin of its slot nearest D nm further along in OPD,
 * with D = min(`FILM_APART`, half the slot's OPD span). A mean, as interference colours repeat and one pair may match
 * by chance. A bin whose target lies past the ramp's end has no pair. Null when no slot spans `FILM_MIN_SPAN` or no
 * pair exists.
 */
export declare function filmApart(bins: FilmBin[]): {
    dist: number;
    pairs: number;
    span: number;
    d: number;
} | null;
/** One bin of (e)'s ratio: its OPD at A and B, its tint at A, and its tint at B (null: a ramp node only). */
export type FilmRampBin = {
    opd: number;
    opdB: number;
    tintA: readonly number[];
    tintB: readonly number[] | null;
};
/**
 * (e)'s ratio on one slot's ramp. Turning the key acts as a move along the thickness ramp: for each bin read at B, o'
 * is its OPD at B and tint_A(o') position A's tint there, interpolated along the ramp. Only bins whose o' lies inside
 * the ramp, between two neighbouring counted bins, are read: colour across a gap of uncounted bins was never
 * measured, so a bin whose o' falls in a gap is left out. ratio = sum |tint_B(bin) - tint_A(o')| / sum |tint_A(bin) -
 * tint_A(o')|: near 0 for an honest film, 1 for a film that ignores the angle. `denom` is the denominator as a mean
 * per bin read. Null when no bin is read.
 */
export declare function filmSpreadRatio(bins: FilmRampBin[]): {
    ratio: number;
    denom: number;
    bins: number;
} | null;
/**
 * (e) over the film's slots. `noise` is the page's own (b) reading: two halves of one bin differ by that much with nothing
 * moved, so a ratio's numerator can reach it by noise alone. `read` when `noise` over the slot's denominator is under the
 * limit, so noise alone cannot reach the limit. `step` is one 8-bit tint step, kept for the gap rule: it decides nothing.
 */
export type FilmSpread = {
    ratio: number;
    denom: number;
    step: number;
    noise: number | null;
    bins: number;
    slot: number;
    read: boolean;
};
/**
 * (e): the largest ratio over the slots that are read; with none read, the slot nearest to being read, marked unread.
 * `noise` is null when the page has no (b) reading, and then no slot is read. `limit` is `relight.filmSpread`.
 */
export declare function filmSpread(bins: FilmBin[], step: number, noise: number | null, limit: number): FilmSpread | null;
/** One 8-bit tint step of the frames: `a` over the bins counted at A, `ab` over those counted at A or at B. */
export declare function filmSteps(bins: FilmBin[]): {
    a: number;
    ab: number;
};
/**
 * The film branch's reading: `film` film pixels on the frame and `turn` the key's turn in degrees; (a) `key`, the mean
 * over the film pixels of each pixel's chroma change between positions A and B, and `tilt`, the same between tilt [0, 0]
 * and [max / 2, 0] (null on a page that does not tilt); (b) `match`; (c) `time` (null: under MIN_SET_PX film pixels held still),
 * `still`, the share that held, and `stillPx`, how many; (d) `apart`; (e) `spread` (null: no bin qualifies); `bins`, the bins counted at A and at
 * B; `step`, one 8-bit tint step at A.
 */
export type FilmReading = {
    film: number;
    turn: number;
    key: number;
    tilt: number | null;
    time: number | null;
    still: number;
    stillPx: number;
    match: FilmMatch | null;
    apart: {
        dist: number;
        pairs: number;
        span: number;
        d: number;
    } | null;
    spread: FilmSpread | null;
    bins: {
        a: number;
        b: number;
    };
    step: number;
};
/** The limits of the film's verdict, one per condition. */
export type FilmLimits = {
    shift: number;
    match: number;
    band: number;
    apart: number;
    spread: number;
};
/** The film's limits from src/checks/thresholds.json, through the caller's threshold reader. */
export declare function filmLimits(th: (n: ThresholdName) => number): FilmLimits;
/**
 * The film's verdict on (a) to (e). A fail line lists only the conditions that fail, each with its reading. (e) unread
 * decides nothing, and every line says it. `lim` is the caller's: this function holds no limit.
 */
export declare function filmVerdict(r: FilmReading, lim: FilmLimits, mover?: string): LawResult;
/** Every reading of the film branch, on the page as `c` holds it. Lights, detail, grain and tilt are put back after. */
export declare function filmReading(c: Ctx, i: number, slots: number[], mats: LawMaterial[], turn?: number, limit?: number): Promise<FilmReading>;
/**
 * The film branch's reading on one page in one scheme. `limit` is the (e) limit its read floor uses: by default
 * `relight.filmSpread`, and Infinity to print (e) on every page with no limit in use.
 */
export declare function filmSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme, turn?: number, limit?: number): Promise<FilmReading>;
