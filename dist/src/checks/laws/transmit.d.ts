import type { Rgba } from "../harness.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
/** One light behind's reading for (b): its glowing pixels' overlap between its two test positions, read alone. */
export type TransmitMove = {
    light: number;
    overlap: number | null;
    gain: [number, number];
    level: number;
    clear: boolean;
};
/** (c) per light behind: the ground's mean change inside that light's own radius (all lights behind off together), over `px` pixels. */
export type TransmitGround = {
    light: number;
    outside: number;
    px: number;
};
/** `glassPx`: the fully covered glass pixels (a) reads. `tiles`: (d)'s tile faces (`tileFaces`) at each moment read (TILE_MOMENTS), faces in no order. */
export type TransmitReading = {
    share: number | null;
    glassPx: number;
    grounds: TransmitGround[];
    peak: number;
    moves: TransmitMove[];
    tiles: TileMoment[];
};
/**
 * (c)'s ground readings: for each light behind, the mean absolute 8-bit change (0..1) between `on` and `off` over the
 * pixels outside the glass inside that light's own circle (`radius` short-side units about `at`, page fractions), or
 * over the whole frame when the light has no `at` or no `radius` (a light with no place lights everywhere it can).
 */
export declare function transmitGrounds(on: Rgba, off: Rgba, glassPx: Uint8Array, lights: {
    light: number;
    at?: [number, number] | undefined;
    radius?: number | undefined;
}[]): TransmitGround[];
/**
 * (d) judges the tiles' variation at a moment only with at least this many tiles: the smallest n where the lower
 * quartile (index floor(0.25 (n - 1))) is not the dimmest tile (checks fix round 3, review-checks-fix2 I2).
 */
export declare const MIN_TILES = 5;
/**
 * (d1): a tile is blown to white when its white face (the mean dimmest channel: every channel) reaches 252 / 255,
 * within 3 levels of 255 (checks fix round 3, review-checks-fix2 I1, stated before measuring; the channel corrected
 * after the first measurement, header (d)). From the finish (src/engine/finish.ts,
 * knee 0.8 linear, out = k + 0.2 (1 - exp(-(c - k) / 0.2))): the shoulder's output reaches 252 at a linear input of
 * 1.2, 1.5 x the knee's, and from there a doubling of the light moves it under 3 levels: the tile has stopped
 * answering more light. The shoulder is per channel, so this is asked of every channel. 252 is OKLab L 0.991 for a
 * neutral, within half a palette.visibleMove (0.02) of white. The face is a mean over the grain (colourless, OKLab L):
 * at the default grain (0.04) a fully blown face reads 253.3 (the grain dips under 255 and clips over it), so a
 * blown tile clears 252 by 1.3 levels; a page with grain over about 0.07 cannot reach
 * it (a known limit). Not the knee (231, where the shoulder starts): bar 06's wash alone puts every tile over it
 * (glimmer-flat-white). Not derived from bar 06, glass.html or any fault.
 */
export declare const TILE_WHITE: number;
/** (d) is read at these times: the check's frozen T and one second either side (checks fix round 3, Minor 4). */
export declare const TILE_MOMENTS: number[];
/** One tile's (d) faces over its centre patch: `luma` the mean encoded Rec. 709 luma, `white` the mean dimmest channel (both 0..1). */
export type TileFace = {
    luma: number;
    white: number;
};
/** (d) at one moment: its time and the faces read on the frame there. */
export type TileMoment = {
    t: number;
    faces: TileFace[];
};
/**
 * (d)'s tile faces on the frame `fr`: the 4-connected components of `full` (the fully covered glass pixels), each
 * read as a tile when it does not touch the frame's border and the FACE x FACE patch about its centroid (rounded)
 * lies wholly in it. Over that patch a tile's luma face is the mean encoded Rec. 709 luma and its white face the mean
 * of each pixel's dimmest channel, so the rim and the grain do not decide it. Returns one face per tile read.
 */
export declare function tileFaces(fr: Rgba, full: Uint8Array): TileFace[];
/** (d)'s statistics at one moment: the whitest white face, the brightest luma face, the lower-quartile luma face (dimmest first, index floor(0.25 (n - 1))) and the spread between those two. Null under MIN_TILES. */
export declare function tileSpread(faces: TileFace[]): {
    n: number;
    white: number;
    top: number;
    low: number;
    spread: number;
} | null;
/**
 * The transmit law's verdict: (a), (b) and (c) must all pass; each failing one is named. (b) holds for every light
 * behind: one whose glow does not move, or adds nothing, fails it. `transmit.overlap`, `.level` are the worst over
 * the lights behind (the largest overlap, the lowest level); each light's are kept as `transmit.overlap.<light>`.
 * (c) takes the largest of the per-light ground readings (`transmit.outside`); each is `transmit.outside.<light>`.
 * (d) judges each moment with at least MIN_TILES faces (`tileSpread`) and passes when one meets (d1) and (d2)
 * together; when no moment has MIN_TILES faces, the law is partial ("too few tiles to judge variation").
 */
export declare function transmitVerdict(r: TransmitReading, minShare: number, maxOverlap: number, band: number, minSpread: number): LawResult;
/**
 * The transmit law: the paper branch (src/checks/laws/transmit-paper.ts) on the paper slots that pass light from
 * behind (`__paint.materials()` reports `transmit: true`, and the slot does not declare the law), the glass branch
 * (`transmitGlass`) on the slots that declare it. A page with paper that passes light and no glass reads the paper
 * branch alone; a page with both reads both, and the worse status decides; any other page reads the glass branch, as
 * before the paper branch (Phase 4 Task 9).
 */
export declare function transmit(c: Ctx): Promise<LawResult>;
