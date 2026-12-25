import { type Vec3 } from "../../engine/palette.ts";
import type { FieldReport } from "../../engine/types.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
/**
 * The tilts the law turns the surface to, degrees about the horizontal axis (`setTilt([0, b])`): head-on to 80 in even
 * steps (the brief's five tilts from 0 to 80). Schlick's curve is flat near f0 to about 40 and rises steeply past 60, so
 * the steps reach both. 80 leaves 10 degrees short of edge-on, where the surface would show no area to the eye.
 */
export declare const TILTS: readonly [0, 20, 40, 60, 80];
/**
 * The bands a perspective page's read set is cut into by frame row, one for each tilt the ortho reading turns to
 * (builder: as many as TILTS, so the two readings judge as many angles). Each band must hold MIN_SET_PX pixels.
 */
export declare const CAMERA_BANDS: 5;
/** One tilt's reading: the turned normal's cosine to the view, the mirror direction's cosine to up, and the means. */
export type MirrorTilt = {
    /** The tilt, degrees; on a perspective page the band's mean view angle from the normal, acos(c). */
    b: number;
    /** A perspective band's Schlick prediction over its pixels (header); unset, schlick(f0, c). */
    want?: number;
    c: number;
    u: number;
    /** The sky's radiance in the mirror direction, from the tokens (linear). */
    sky: Vec3;
    /** The set's mean of A - B (the reflection alone) and of B (the sky's mirror at 0), linear. */
    reflection: Vec3;
    rest: Vec3;
    /** (b): the sum over the set of |Y_B - Y_C|, the sum of Y_C, and the set pixels C lights (C: the sky at level 0). */
    left: {
        diff: number;
        base: number;
        lit: number;
    };
};
/** The mirror law's reading; `notRead` when it cannot read. */
export type MirrorReading = {
    notRead: string;
} | {
    sky: number;
    material: number;
    f0: number;
    ior: number;
    px: number;
    tilts: MirrorTilt[];
    /** The expected curve was averaged over the sea's normals (header): the pixels probed and the probe's time. */
    sea?: {
        probed: number;
        t: number;
    };
    /**
     * (c): the reflection at the last tilt with the zenith and horizon tokens swapped, and the reflection the law expects
     * there (header: the mean F L) before and after the swap; or why not read.
     */
    swap: Swap;
};
export type MirrorLimits = {
    fit: number;
    gone: number;
    move: number;
};
/**
 * (c)'s noise floor (header): (c) is partial when the expected move |E' - E| is under MOVE_STEPS times the dither noise
 * of R' - R, so the share's noise is at most a tenth (the haze law's HAZE_MIN_SHARE precedent). Set before any reading.
 */
export declare const MOVE_STEPS = 10;
/**
 * (c)'s inputs at the last tilt: the reflection R before and R' after the swap, the expected E and E', and the dither's
 * variance per channel of R' - R (linear, the four frames' variances added: header).
 */
export type MoveInput = {
    R: Vec3;
    R2: Vec3;
    E: Vec3;
    E2: Vec3;
    noiseVar: Vec3;
};
/**
 * (c)'s move share (header), in linear RGB: kappa = Y(R) / Y(E); the measured change (R' - R) / kappa projected on the
 * expected change E' - E (`raw`, linear), over the expected change's length `want`, is `read`. `noise` is u, the largest
 * channel's dither standard deviation of R' - R over kappa. `share` is `read`, or null when `want` is under MOVE_STEPS
 * times u; `dark` when kappa is not positive (the reflection or the expected one is black).
 */
export declare function moveShare(m: MoveInput): {
    share: number | null;
    read: number;
    raw: number;
    want: number;
    kappa: number;
    noise: number;
    dark: boolean;
};
/**
 * The numbers the verdict judges: each tilt's share and Schlick's, (a)'s worst |ln(share / schlick)|, (b)'s worst share
 * of B left over C (null when C lights under MIN_SET_PX of the set at some tilt) and the fewest pixels C lights, (c)'s
 * move (null: not read; `dark`: the reflection is black at the last tilt, before or after).
 */
export declare function mirrorNumbers(r: Exclude<MirrorReading, {
    notRead: string;
}>): {
    shares: number[];
    wants: number[];
    fit: number;
    gone: number | null;
    lit: number;
    move: number | null;
    moveRaw: number | null;
    moveWant: number | null;
    moveNoise: number | null;
    moveKappa: number | null;
    moveRead: number | null;
    dark: boolean;
};
/** The measured keys of a reading (none when it was not read). */
export declare function mirrorMeasured(r: MirrorReading): Record<string, number>;
/** The mirror law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export declare function mirrorVerdict(r: MirrorReading, lim: MirrorLimits): LawResult;
/** A tilt [0, b]'s turned normal's cosine to the view (+z), its mirror direction r and r's cosine to `up`. */
export declare function mirrorGeometry(b: number, up: Vec3): {
    c: number;
    u: number;
    r: Vec3;
};
/**
 * A perspective page's pixel: its index, row, view cosine c, its mirror direction r (unit) and that direction's cosine
 * to up, and the sheet point q its ray meets (short-side units, the sheet's frame, z = 0).
 */
type CameraPixel = {
    p: number;
    row: number;
    c: number;
    u: number;
    r?: Vec3;
    q?: Vec3;
};
/**
 * A perspective page's read set cut into CAMERA_BANDS bands of equal frame rows, ordered head-on to grazing (falling
 * mean c), each band's pixels and means. Null when a band holds under MIN_SET_PX pixels.
 */
export declare function cameraBands(pix: readonly CameraPixel[], bands?: 5): {
    set: Int32Array;
    c: number;
    u: number;
    pix: CameraPixel[];
}[] | null;
/** A band's mean surround radiance in its pixels' mirror directions, from their sheet points, Schlick's prediction over them, and the mean reflection Schlick's curve expects, F L ((c), header). */
export declare function bandSky(pix: readonly CameraPixel[], sky: (q: CameraPixel) => Vec3, f0: number): {
    sky: Vec3;
    want: number;
    refl: Vec3;
};
/**
 * (c)'s dither noise (header): per channel, the variance of one frame's mean over `set` from the finish's dither and
 * rounding, half a code's linear width per pixel at its own code (LIN8[v + 1] - LIN8[v], the top code's width at 255),
 * squared and summed, over N^2.
 */
export declare function ditherVar(a: Rgba, set: Int32Array): Vec3;
/**
 * The water's index of refraction the law reads f0 from: the first water field's, or, with none, the first ocean
 * field's report (`ior`, the 1.33 `materials.water({ body })` uses). Else not read, naming both fields.
 */
export declare function waterIor(reports: readonly FieldReport[]): {
    ior: number;
} | {
    notRead: string;
};
type Swap = {
    reflection: Vec3;
    expected: {
        before: Vec3;
        after: Vec3;
    };
    noiseVar: Vec3;
} | {
    notRead: string;
};
/**
 * The facets a sea's reflection averages over (header, "a sea"): the strata of a unit Gaussian the twin tilts the pixel's
 * normal by. Builder: 32, twice the engine's 16 (lights/surround.ts `PK_SPREAD_TAPS`), so the twin is the finer
 * reference and the engine's 16 are what is judged. Midpoints of equal-probability strata, scaled to unit variance as the
 * engine's are.
 */
export declare const SEA_TAPS = 32;
/** The sample's pixels the law probes: every SEA_ROW_STEP-th frame row, every SEA_COL_STEP-th column of it (builder: about 1 px in 8 of a band, so a band keeps thousands of pixels and the probe stays near a hundred calls). */
export declare const SEA_ROW_STEP = 2;
export declare const SEA_COL_STEP = 4;
/** The inverse of the standard normal's CDF (Acklam's rational approximation, relative error under 1.2e-9). */
export declare function normalInv(p: number): number;
/** The strata nodes of a unit-variance Gaussian, n of them (header). */
export declare function seaNodes(n?: number): number[];
/** What `__paint.waterProbe` gives at one pixel: the resolved slope and the slope variance (per sheet axis) the footprint left out. */
export type SeaSample = {
    slope: [number, number];
    spread: [number, number];
};
/** One pixel's facets: each tap's Schlick reflectance `f` and mirror ray `r` (3 numbers per tap), flat arrays. */
export type SeaFacets = {
    f: Float64Array;
    r: Float64Array;
};
/**
 * One pixel's facets for the ray direction `d` (unit, from the eye): the resolved normal (-slope, 1) tilted along the
 * view's heading on the plane by each node times the spread's standard deviation along that heading (lights/surround.ts
 * `pkSurroundSpread`: sz^2 = v.x vd.x^2 + v.y vd.y^2), each facet with its Schlick reflectance from f0 and its mirror ray.
 * With no spread every facet is the resolved one; with no slope either, the flat one (the flat curve).
 */
export declare function seaFacets(s: SeaSample, d: Vec3, f0: number, nodes: readonly number[]): SeaFacets;
/**
 * The mean of the surround's radiance in the facets' rays (`sky`) and of the radiance each facet's Schlick reflectance
 * takes (`refl`), over the pixels' facets and their sheet points `qs`, equal weight. `sky` is the first value plus the
 * mean of the differences, so a constant radiance is read bit for bit as itself (as `meanAlong`).
 */
export declare function seaMeans(facets: readonly SeaFacets[], qs: readonly Vec3[], L: (p: Vec3, dir: Vec3) => Vec3): {
    sky: Vec3;
    refl: Vec3;
};
/** The mirror law's reading on an open page (header). Puts every light, the tilt, the grain and the palette back. */
export declare function readMirror(c: Ctx): Promise<MirrorReading>;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function mirror(c: Ctx): Promise<LawResult>;
/** The mirror law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs), at `t` (default relight's). */
export declare function mirrorSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme, t?: number): Promise<MirrorReading>;
export {};
