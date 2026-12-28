import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Wind } from "../../engine/ocean/spectrum.ts";
import { type Wave } from "../../engine/ocean/analytic.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
/** The time step (a) and (c) read across, seconds: the plan's 0.5 s. */
export declare const DT = 0.5;
/** The seek (b) jumps, seconds: the plan's 5 s. */
export declare const SEEK = 5;
/** A wave (a) left out: wavelength (m), band, share of its band's weight, and its own share against its heading (NaN when not split). */
export type SeaCutWave = {
    lambda: number;
    band: number;
    share: number;
    against: number;
};
/** One wave judged alone: wavelength (m), band, whether (a) left it out, and its own share against its heading at ALONE_DETAIL (NaN when not split). */
export type SeaAlone = {
    lambda: number;
    band: number;
    cut: boolean;
    against: number;
};
/** One wave of the analytic sea as read: `against` its own share against its heading (NaN when not split), `a0` and `a1` its fitted complex amplitude (re, im) at t0 and t0 + DT. */
export type SeaWave = {
    lambda: number;
    band: number;
    cut: boolean;
    against: number;
    a0: [number, number];
    a1: [number, number];
};
export type OceanBand = {
    lo: number;
    hi: number;
    waves: number;
    phaseErr: number;
    share: number;
    predicted: number;
};
export type OceanReading = {
    notRead: string;
} | {
    size: number;
    bands: OceanBand[];
    /** (b): mean absolute 8-bit difference between the two frames at t0 (0 passes). */
    seek: number;
    /** (c): sum |A|^2 with the wind and against it. */
    along: number;
    against: number;
    /** How many waves the grid cannot tell apart from another (`COHERE_MAX`), left out of (a). */
    unresolved?: number;
    /** The waves left out of (a): each one's wavelength (m), band, its share of the band's weight (|A0||A1|), and its own share against its heading (NaN where its two travel directions cannot be split). */
    cut?: SeaCutWave[];
    /** The analytic sea, every wave: its wavelength, band, whether (a) left it out, its own against share (NaN where not split), and its fitted complex amplitude at the two times. */
    perWave?: SeaWave[];
    /** The analytic sea, each wave in the bands under SEA_ALONE_BANDS: its own share against its heading read at ALONE_DETAIL (NaN where not split). */
    alone?: SeaAlone[];
    /** Per band, the share of the band's weight that (a) judged (1 when nothing was cut); under `SEA_JUDGED_MIN` the band is not read. */
    judged?: number[];
};
/** `dispersion`: one limit per band (the bands read very different errors). */
/** `against`: the wind clause, the most energy share that may travel against its heading. */
/** `alone`: the most share against its own heading that one wave may read, each wave of bands 0 to SEA_ALONE_BANDS - 1 judged alone. */
export type OceanLimits = {
    dispersion: number[];
    spectrum: number;
    against: number;
    alone: number;
};
/** The grid: N x N points over a SIDE m square (builder, fixed before any reading: 45 x 45 = 2025 of the 2048 inputs a probe takes). */
export declare const SEA_GRID: {
    readonly n: 45;
    readonly side: 200;
};
/**
 * The square's side in a wind (m): SEA_GRID's, and in more than 10 m/s as many times wider as the longest wave is longer, so the longest
 * waves still differ across it. At 14 m/s, on a 200 m square, two of 113 and 105 m (seed 2) were one to the fit, and it ran away.
 */
export declare const seaSide: (speed: number) => number;
/** The probe's footprint axes, metres (a 300th of the finest wave: every wave is drawn whole). */
export declare const SEA_FOOT = 0.0001;
/**
 * The sea the law predicts from, written here and not read from the field (ocean/analytic.ts's header states it): 64 waves,
 * log-spaced from 60 m to 3 cm, constant steepness (amplitude = steepness / k) 0.035, and 0.042 under 1 m; waves under 1 m
 * drawn at `mix(0.15, 1, detail)`; waves over 4 m a raised sine of shape 1.2; the gust scales waves under 4 m.
 */
export declare const SEA_LAW: {
    readonly count: 64;
    readonly longest: 60;
    readonly shortest: 0.03;
    readonly steep: 0.035;
    readonly steepFine: 0.042;
    readonly fine: 1;
    readonly fineFloor: 0.15;
    readonly shaped: 4;
    readonly shape: 1.2;
    readonly wind: 10;
};
/** The sea a wind raises, as the law states it: its longest wave (m), and the steepness of its waves over 1 m and under it. */
export type SeaWind = {
    longest: number;
    steep: number;
    steepFine: number;
};
/**
 * SEA_LAW is the sea at 10 m/s. Another wind's, written here and not read from the field: the longest wave goes with the wind squared,
 * to the nearest wave of the list; the steepness of the waves over 1 m goes with the wind's square root; and the waves under 1 m carry
 * what is left of the whole slope variance, which follows Cox and Munk's 0.003 + 0.00508 U. The list keeps its spacing, so a stretch of
 * it holds the same waves in any wind.
 */
export declare function seaWind(speed: number): SeaWind;
/** The rms slope of that sea at `detail`, the root of its slope variance: 0.148 at 10 m/s and detail 0. laws/sea-slope.ts moves its floor by it. */
export declare function seaRmsSlope(speed: number, detail: number): number;
/**
 * The detail each wave's own share against its heading is read at (`readAnalytic`, the "alone" clause of (c)): 1, where every
 * wave is drawn at its full height. Builder, chosen after a reading: at the page's detail 0 the fine waves are drawn at 0.15 and
 * the probe's error was 73% and 90% of the fitted amplitude of seed 22's 0.61 m and seed 171's 0.64 m waves (SwiftShader), so
 * their honest share read 0.635 and 0.946, above a frozen wave's 0.5; the error scales as 1 / the drawn amplitude (the review's
 * finding for band 3), and at detail 1 the same two read 12% and 11%. A wave's speed and heading do not change with the detail
 * (it scales the fine waves' height only), so the reading at detail 1 judges the same waves, and it reads the same whatever the
 * page's detail (page detail 0, 0.5 and 1: the cut waves of the 29 seeds that have one, and every wave of bands 0 to 2 at seeds
 * 1, 2, 3, 22, 125 and 171, equal to the last digit). The limit was set from readings taken after this choice.
 */
export declare const ALONE_DETAIL = 1;
/**
 * The bands whose waves are judged alone: 0 to SEA_ALONE_BANDS - 1, the waves from 60 m to 20 cm. Chosen after a reading: band 3's
 * waves (20 cm to 3 cm) read an honest share up to 0.49 at detail 1 (seed 52's 5.8 cm wave; the probe's error 56% of its
 * amplitude), and a frozen one with the probe's error down to 0.088, so no limit separates them; band 3 is judged only as a band,
 * by (a). Bands 0 to 2 are separated with margin (thresholds.json, relight.oceanWaveAgainst).
 */
export declare const SEA_ALONE_BANDS = 3;
/** The analytic bands: four, each a quarter of the log spacing between the sea's longest wave and its shortest; at 10 m/s 16 waves each. Builder, fixed before any reading. */
export declare const SEA_BANDS = 4;
/** The grid's points (metres), Hann weights and gust factors. */
export type SeaGrid = {
    pts: [number, number][];
    win: Float64Array;
    gust: Float64Array;
};
/** `gust` is the sea's own gust at a point (1 where the sea has none). */
export declare function seaGrid(n: number, side: number, gust: (p: [number, number]) => number): SeaGrid;
/** One wave's fit: its complex amplitude A = (c - i s) / 2 (the projection onto exp(-i k . x) of h = c cos + s sin) and its amplitude in metres. */
export type WaveFit = {
    re: number;
    im: number;
    amp: number;
};
/** The probe's slope (the gradient of the height, metres per metre) at the grid's points, grid order. */
export type SeaSlope = {
    x: ArrayLike<number>;
    y: ArrayLike<number>;
};
/**
 * The weight of a slope row against a height row in the fit (builder). It is the ratio of the probe's measured errors, the
 * height's over the slope's, so each row counts by its own noise: on SwiftShader, seed 6, detail 0.5, the probe against the
 * twin at the 2025 grid points read height rms 1.1e-3 m and slope rms 3.7e-2 (fix round 1's diagnostic), 1.1e-3 / 3.7e-2 = 0.030.
 * The first version set it to 1 on a sum-of-amplitudes argument whose sums were wrong; it is replaced, and the limits re-read.
 */
export declare const SLOPE_WEIGHT = 0.03;
/**
 * A least-squares fitter for the grid and wave list (pure): `fit(h, slope)` takes the heights (metres, grid order) and, when
 * the fitter was made `withSlope`, the probe's slope too, and returns each wave's fit. The slope rows are what lets the fine
 * waves stand out: a wave's slope amplitude is its steepness (near equal across the list) where its height amplitude is
 * steepness / k, so the fine waves' share of the slope is a thousand times the share of their height. The normal matrix is
 * built and factored once, so the two times cost one build.
 */
export declare function waveFitter(g: SeaGrid, waves: readonly Pick<Wave, "lambda" | "dir">[], withSlope?: boolean): (h: ArrayLike<number>, slope?: SeaSlope) => WaveFit[];
/** The shortest |sin(omega DT)| at which a wave's two travel directions are split (builder, before any reading: 30 degrees off a multiple of pi, where dividing by sin(omega DT) amplifies a fit's error by 2 or less). */
export declare const SIN_MIN = 0.5;
/**
 * The wavelength windows (metres, from long to short, down to the sea's shortest) where |sin(omega DT)| is under SIN_MIN, so a
 * wave's two travel directions cannot be split from the two times (pure, from the law's own omega): omega DT within asin(SIN_MIN)
 * of a multiple of pi. At DT 0.5 they are over 56.2 m, 1.15 to 2.25 m, 0.333 to 0.465 m, 0.156 to 0.194 m, and shorter. A
 * wave (a) leaves out that lies in one is judged by nothing (REFERENCE.md, the named limit); only a third probe time removes them.
 */
export declare function seaSplitWindows(): [number, number][];
/**
 * Two waves the grid cannot tell apart: the fine waves alias on a grid 4.4 m apart, so two waves can give nearly the same column
 * in the fit. The agreement is computed on the fit's own rows (the height row and the two slope rows with SLOPE_WEIGHT, the same
 * Hann weights, the gust). For each pair that agrees over COHERE_MAX the weaker wave is left out of (a) and the stronger is
 * kept (`seaCut`): an error in the weaker lands in the stronger at the pair's agreement times the weaker's strength over the
 * stronger's, under the agreement itself, so the stronger reads nearly as if alone. COHERE_MAX is a builder value, 0.9: at
 * 0.9 an error in one column lands in the other at over twice its size (0.9 / sqrt(1 - 0.81) = 2.1). It was chosen from that
 * arithmetic after seeing seed 6 (its 1.14 m and 4 cm waves agree over 0.98); an earlier comment said "before any reading", which
 * was false. A wave's strength is its amplitude from the law's own formula (steepness / k, the detail share; as seaPredicted
 * uses) times the norm of its column in the fit.
 */
export declare const COHERE_MAX = 0.9;
/** Each wave's largest agreement (0..1) with another wave's column in the fit's rows (pure). */
export declare function seaCoherence(g: SeaGrid, waves: readonly Pick<Wave, "lambda" | "dir">[]): number[];
/** The waves left out of (a): the weaker wave of each pair that agrees over COHERE_MAX (pure; `detail` sets the fine waves' drawn share). */
export declare function seaCut(g: SeaGrid, waves: readonly Pick<Wave, "lambda" | "dir">[], detail: number, speed: number): boolean[];
/**
 * The least share of a band's weight (|A0||A1|) that (a) must have judged for the band to be read (builder, 0.5: with under half
 * of the band's weight judged, the band's number is the other waves', and the law says so as PARTIAL, never as a pass).
 */
export declare const SEA_JUDGED_MIN = 0.5;
/** The band of a wavelength in a wind: 0 the longest quarter of the log spacing, SEA_BANDS - 1 the shortest. */
export declare const seaBand: (lambda: number, speed: number) => number;
/**
 * The energy `sum amp^2 / 2` the formula gives each band in a wind (pure). At 10 m/s wave i of the 64 sits at u in [(i + 0.25) / 64,
 * (i + 0.75) / 64] of the log spacing, so a band holds 16 waves and its energy is 64 times the integral of `amp^2 / 2` over its u
 * range. Another wind's sea is a shorter or longer stretch of the same list, so it holds its share of the 64.
 */
export declare function seaPredicted(detail: number, speed: number): number[];
/**
 * (a) and (c) from the fits at the two times (pure): each band's amplitude-weighted phase error and energy share (against
 * `seaPredicted`), and the energy with and against the wind. A wave's weight is |A0| |A1|.
 */
export declare function analyticReading(f0: readonly WaveFit[], f1: readonly WaveFit[], waves: readonly Wave[], wind: Wind, detail: number, unresolved?: readonly boolean[]): {
    bands: OceanBand[];
    along: number;
    against: number;
    unresolved: number;
    cut: SeaCutWave[];
    judged: number[];
    perWave: SeaWave[];
};
/** The numbers the verdict judges. */
export declare function oceanNumbers(r: Exclude<OceanReading, {
    notRead: string;
}>): {
    dispersion: number;
    spectrum: number;
};
/** The measured keys of a reading. */
export declare function oceanMeasured(r: OceanReading): Record<string, number>;
/** The ocean law's verdict: (a) to (d), each named in the line. */
export declare function oceanVerdict(r: OceanReading, lim: OceanLimits): LawResult;
/** The ocean law's reading on an open page (header). Puts the time and the grain back. */
export declare function readOcean(c: Ctx): Promise<OceanReading | {
    host: LawResult;
}>;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function ocean(c: Ctx): Promise<LawResult>;
/** The ocean law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function oceanSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<OceanReading>;
