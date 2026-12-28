// The ocean law (Phase 4 Task 38; spec, "Laws, checks and faults", `ocean`, and Behaviors 34, 35 and 36: the open sea's
// waves travel at the deep-water speed of their length, a seek replays nothing, and the energy follows the wind's spectrum).
// No light or material declares it: a bar with `fields.ocean` lists it in bar.json.
//
// The sea is the analytic one (`fields.ocean`, 64 waves from the seed at 10 m/s; ocean/analytic.ts). The FFT grid this law first read
// was removed on 2026-12-03 (no bar ran it), and with it the tiling reading (d) of its patches. Reading: see "The analytic
// sea" below (`readAnalytic`), on the page at relight's time t0, text hidden, the finish's grain at 0, plus:
// - (b): the frame at t0, and the frame at t0 again after a seek to t0 + SEEK and back; pixel-equal passes (no limit: a
//   stateless sea replays nothing; one changed byte fails).
// - (d): printed, not judged: the analytic waves have no patch, so there is no period to read a repeat at.
// Partial when the page has no ocean field, cannot probe the sea (no float render targets), or under a host camera
// (view.ts `hostVerdict`).

import { round } from "../frames.ts";
import { meanAbsDiff } from "../image.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { omega, type Wind } from "../../engine/ocean/spectrum.ts";
import { analyticGust, analyticWaves, type Wave } from "../../engine/ocean/analytic.ts";
import type { FieldReport } from "../../engine/types.ts";
import { lawVerdict, type LawPart, RELIGHT_T, type Ctx, type LawResult, lawSchemeReading } from "./ctx.ts";
import { hostVerdict, lawCamera } from "./view.ts";

/** The time step (a) and (c) read across, seconds: the plan's 0.5 s. */
export const DT = 0.5;
/** The seek (b) jumps, seconds: the plan's 5 s. */
export const SEEK = 5;

/** A wave (a) left out: wavelength (m), band, share of its band's weight, and its own share against its heading (NaN when not split). */
export type SeaCutWave = { lambda: number; band: number; share: number; against: number };
/** One wave judged alone: wavelength (m), band, whether (a) left it out, and its own share against its heading at ALONE_DETAIL (NaN when not split). */
export type SeaAlone = { lambda: number; band: number; cut: boolean; against: number };
/** One wave of the analytic sea as read: `against` its own share against its heading (NaN when not split), `a0` and `a1` its fitted complex amplitude (re, im) at t0 and t0 + DT. */
export type SeaWave = { lambda: number; band: number; cut: boolean; against: number; a0: [number, number]; a1: [number, number] };
export type OceanBand = { lo: number; hi: number; waves: number; phaseErr: number; share: number; predicted: number };
export type OceanReading =
  | { notRead: string }
  | {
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
export type OceanLimits = { dispersion: number[]; spectrum: number; against: number; alone: number };

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

// ---- The analytic sea (Phase 4 Task 5) -------------------------------------------------------------------------------------
// `fields.ocean` reports no grid: its law reads the sea through `__paint.waterProbe` (the engine's own
// water function, never a twin of it), an N x N grid over one SIDE m square at t0 and t0 + DT, at a footprint far under the
// finest wave, so every wave is drawn whole. The probe gives the height and the slope at each point. The law takes from the
// TypeScript twin (`analyticWaves`) each wave's wavelength and heading, and the gust (`analyticGust`) as a known multiplier of the
// waves under 4 m; the steepness, the shape and the detail share are written in the law (SEA_LAW). It reads no phase from the
// twin. Named limit: a bug that the twin and the GLSL share, in the gust, the hash, k or the heading, is invisible to this law
// (dispersion itself comes from the law's own omega); a GPU whose float32 hash draws other waves than the twin reads garbage in the
// bands whose waves differ.
//
// Why a joint fit and not a per-wave projection onto exp(i k . x): a plain projection leaks. Measured offline on the twin
// (float64, no noise): the weighted phase error read 0.016 to 1.9 rad per band, and switching off each cause in the twin showed
// three: the gust patches (waves under 4 m scale 0.55 to 1.4 across the grid), the raised-sine shape of the waves over 4 m
// (harmonics at 6% and 1%), and the fine waves aliasing on a grid 4.4 m apart. The law instead fits every amplitude at once
// (Hann-weighted least squares onto the 128 cos and sin columns) with the gust as the multiplier and the long waves' shape
// rebuilt from their own fitted amplitude and phase (Gauss-Newton). It is the Hann-windowed projection with the cross-leak
// taken out: where waves do not overlap it is the same number.
//
// Why the slope rows: on SwiftShader the probe's height carries an additive error (the sin and cos of the long waves, and the
// fine waves' phase at 2e4 rad) that does not shrink with the wave read, so a fine wave's read error scaled as 1 / its amplitude
// (seed 1, band 3, heights only, the review's reading: 0.863 rad at detail 0 where the fine waves are drawn at 0.15, 0.182 at detail 0.5, 0.097 at detail 1). Every
// wave's slope amplitude is about its steepness (near equal across the list), so the slope rows stand the fine waves up. That
// read the honest sea at detail 0 to 0.14 rad in band 3 (24 seeds). The cause of the additive error itself was not isolated.
// Two waves whose columns the grid cannot tell apart (agreement over COHERE_MAX) are not judged by (a).
//
// Each wave alone ((c), fix round 4): the wind clause's share of the whole sea's energy weighs a wave by its height energy, about
// lambda^2, so a fine wave reversed or frozen read under the honest sea's share at detail 0 (seed 22's 0.61 m: 8e-7 against 3e-6).
// So each wave of bands 0 to SEA_ALONE_BANDS - 1 that can be split is judged by its own share against its heading, which does not
// depend on its size, read from two more probes at ALONE_DETAIL (relight.oceanWaveAgainst). A wave in a seaSplitWindows window
// cannot be split at the two times, and band 3 is too noisy on the probe to judge alone: a cut wave there is judged by nothing,
// and the line names it.

/** The grid: N x N points over a SIDE m square (builder, fixed before any reading: 45 x 45 = 2025 of the 2048 inputs a probe takes). */
export const SEA_GRID = { n: 45, side: 200 } as const;
/**
 * The square's side in a wind (m): SEA_GRID's, and in more than 10 m/s as many times wider as the longest wave is longer, so the longest
 * waves still differ across it. At 14 m/s, on a 200 m square, two of 113 and 105 m (seed 2) were one to the fit, and it ran away.
 */
export const seaSide = (speed: number): number => SEA_GRID.side * Math.max(1, seaWind(speed).longest / SEA_LAW.longest);
/** The probe's footprint axes, metres (a 300th of the finest wave: every wave is drawn whole). */
export const SEA_FOOT = 1e-4;
/**
 * The sea the law predicts from, written here and not read from the field (ocean/analytic.ts's header states it): 64 waves,
 * log-spaced from 60 m to 3 cm, constant steepness (amplitude = steepness / k) 0.035, and 0.042 under 1 m; waves under 1 m
 * drawn at `mix(0.15, 1, detail)`; waves over 4 m a raised sine of shape 1.2; the gust scales waves under 4 m.
 */
export const SEA_LAW = { count: 64, longest: 60, shortest: 0.03, steep: 0.035, steepFine: 0.042, fine: 1, fineFloor: 0.15, shaped: 4, shape: 1.2, wind: 10 } as const;

/** The sea a wind raises, as the law states it: its longest wave (m), and the steepness of its waves over 1 m and under it. */
export type SeaWind = { longest: number; steep: number; steepFine: number };
/**
 * SEA_LAW is the sea at 10 m/s. Another wind's, written here and not read from the field: the longest wave goes with the wind squared,
 * to the nearest wave of the list; the steepness of the waves over 1 m goes with the wind's square root; and the waves under 1 m carry
 * what is left of the whole slope variance, which follows Cox and Munk's 0.003 + 0.00508 U. The list keeps its spacing, so a stretch of
 * it holds the same waves in any wind.
 */
export function seaWind(speed: number): SeaWind {
  const { count, longest, shortest, steep, steepFine, fine, wind } = SEA_LAW;
  const perLog = count / Math.log(longest / shortest); // waves per e-fold of wavelength
  // The slope variance (sum steep^2 / 2) of the waves from `from` metres down to `to`.
  const variance = (st: number, from: number, to: number) => (from > to ? (perLog * Math.log(from / to) * st * st) / 2 : 0);
  const more = Math.round(2 * perLog * Math.log(speed / wind)); // waves the wind adds at the long end (under 0: takes away)
  const now = { longest: longest * Math.exp(more / perLog), steep: steep * Math.sqrt(speed / wind) };
  const whole = variance(steep, longest, fine) + variance(steepFine, fine, shortest);
  const left = (whole * (0.003 + 0.00508 * speed)) / (0.003 + 0.00508 * wind) - variance(now.steep, now.longest, fine);
  return { ...now, steepFine: Math.sqrt(left / variance(1, Math.min(fine, now.longest), shortest)) };
}
/** The rms slope of that sea at `detail`, the root of its slope variance: 0.148 at 10 m/s and detail 0. laws/sea-slope.ts moves its floor by it. */
export function seaRmsSlope(speed: number, detail: number): number {
  const { count, longest: at10, shortest, fine, fineFloor } = SEA_LAW, { longest, steep, steepFine } = seaWind(speed);
  const perLog = count / Math.log(at10 / shortest), drawn = steepFine * (fineFloor + (1 - fineFloor) * detail);
  return Math.sqrt((perLog * (Math.log(Math.max(longest, fine) / fine) * steep ** 2 + Math.log(Math.min(longest, fine) / shortest) * drawn ** 2)) / 2);
}
/** The height amplitude of a wave of that sea as the page draws it at `detail` (m). */
const seaAmp = (lambda: number, detail: number, sea: SeaWind): number => {
  const long = lambda > SEA_LAW.fine;
  return ((long ? sea.steep : sea.steepFine * (SEA_LAW.fineFloor + (1 - SEA_LAW.fineFloor) * detail)) * lambda) / (2 * Math.PI);
};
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
export const ALONE_DETAIL = 1;
/**
 * The bands whose waves are judged alone: 0 to SEA_ALONE_BANDS - 1, the waves from 60 m to 20 cm. Chosen after a reading: band 3's
 * waves (20 cm to 3 cm) read an honest share up to 0.49 at detail 1 (seed 52's 5.8 cm wave; the probe's error 56% of its
 * amplitude), and a frozen one with the probe's error down to 0.088, so no limit separates them; band 3 is judged only as a band,
 * by (a). Bands 0 to 2 are separated with margin (thresholds.json, relight.oceanWaveAgainst).
 */
export const SEA_ALONE_BANDS = 3;
/** How many failing waves the alone clause names in its line (builder: the line stays readable when every wave fails). */
const BAD_NAMED = 6;
/** The analytic bands: four, each a quarter of the log spacing between the sea's longest wave and its shortest; at 10 m/s 16 waves each. Builder, fixed before any reading. */
export const SEA_BANDS = 4;

/** The raised sine of a long wave: `2 b^shape - 1`, b = (1 + sin) / 2. */
const raised = (th: number, shape: number): number => 2 * (0.5 + 0.5 * Math.sin(th)) ** shape - 1;
/** Its first sine coefficient (a fit reads this times the wave's amplitude): 1.015 at shape 1.2. */
const RAISED_FIRST = (() => {
  const m = 4096;
  let t = 0;
  for (let i = 0; i < m; i++) t += raised((2 * Math.PI * i) / m, SEA_LAW.shape) * Math.sin((2 * Math.PI * i) / m);
  return (2 * t) / m;
})();

/** The grid's points (metres), Hann weights and gust factors. */
export type SeaGrid = { pts: [number, number][]; win: Float64Array; gust: Float64Array };
/** `gust` is the sea's own gust at a point (1 where the sea has none). */
export function seaGrid(n: number, side: number, gust: (p: [number, number]) => number): SeaGrid {
  const pts: [number, number][] = [];
  const win = new Float64Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      pts.push([((i + 0.5) / n - 0.5) * side, ((j + 0.5) / n - 0.5) * side]);
      win[j * n + i] = 0.25 * (1 - Math.cos((2 * Math.PI * (i + 0.5)) / n)) * (1 - Math.cos((2 * Math.PI * (j + 0.5)) / n));
    }
  return { pts, win, gust: Float64Array.from(pts, gust) };
}

/** One wave's fit: its complex amplitude A = (c - i s) / 2 (the projection onto exp(-i k . x) of h = c cos + s sin) and its amplitude in metres. */
export type WaveFit = { re: number; im: number; amp: number };
/** The probe's slope (the gradient of the height, metres per metre) at the grid's points, grid order. */
export type SeaSlope = { x: ArrayLike<number>; y: ArrayLike<number> };

/** The fit's Gauss-Newton rounds at most, and its stop (builder: a step under 1e-9 of the largest coefficient; the long waves' harmonics couple at about 10%, so it stops in about ten). */
const FIT_ITERS = 40;
const FIT_TOL = 1e-9;
/**
 * The weight of a slope row against a height row in the fit (builder). It is the ratio of the probe's measured errors, the
 * height's over the slope's, so each row counts by its own noise: on SwiftShader, seed 6, detail 0.5, the probe against the
 * twin at the 2025 grid points read height rms 1.1e-3 m and slope rms 3.7e-2 (fix round 1's diagnostic), 1.1e-3 / 3.7e-2 = 0.030.
 * The first version set it to 1 on a sum-of-amplitudes argument whose sums were wrong; it is replaced, and the limits re-read.
 */
export const SLOPE_WEIGHT = 0.03;

/** The slope of the raised sine at its phase: d/dphi (2 b^shape - 1) = shape b^(shape - 1) cos(phi). */
const raisedSlope = (th: number, shape: number): number => shape * (0.5 + 0.5 * Math.sin(th)) ** (shape - 1) * Math.cos(th);

/**
 * A least-squares fitter for the grid and wave list (pure): `fit(h, slope)` takes the heights (metres, grid order) and, when
 * the fitter was made `withSlope`, the probe's slope too, and returns each wave's fit. The slope rows are what lets the fine
 * waves stand out: a wave's slope amplitude is its steepness (near equal across the list) where its height amplitude is
 * steepness / k, so the fine waves' share of the slope is a thousand times the share of their height. The normal matrix is
 * built and factored once, so the two times cost one build.
 */
export function waveFitter(g: SeaGrid, waves: readonly Pick<Wave, "lambda" | "dir">[], withSlope = false): (h: ArrayLike<number>, slope?: SeaSlope) => WaveFit[] {
  const m = g.pts.length, M = waves.length, D = 2 * M;
  const shaped = waves.map((w) => w.lambda > SEA_LAW.shaped);
  const kk = waves.map((w) => (2 * Math.PI) / w.lambda);
  const th = waves.map((w, j) => Float64Array.from(g.pts, (p) => kk[j]! * (w.dir[0] * p[0] + w.dir[1] * p[1])));
  const gain = (j: number, n: number) => (shaped[j] ? 1 : g.gust[n]!);
  // Columns 2j (cos) and 2j + 1 (sin) of wave j, gust-scaled under 4 m: the height, and the slope's x and y (d/dth of the column, times k dir).
  const hc = Array.from({ length: D }, (_, c) => Float64Array.from(th[c >> 1]!, (t, n) => gain(c >> 1, n) * (c & 1 ? Math.sin(t) : Math.cos(t))));
  const sc = (axis: 0 | 1) =>
    withSlope
      ? Array.from({ length: D }, (_, c) => {
          const j = c >> 1;
          return Float64Array.from(th[j]!, (t, n) => gain(j, n) * (c & 1 ? Math.cos(t) : -Math.sin(t)) * kk[j]! * waves[j]!.dir[axis] * SLOPE_WEIGHT);
        })
      : [];
  const sx = sc(0), sy = sc(1);
  const A = new Float64Array(D * D);
  for (let a = 0; a < D; a++)
    for (let c = a; c < D; c++) {
      let t = 0;
      for (let n = 0; n < m; n++) {
        let v = hc[a]![n]! * hc[c]![n]!;
        if (withSlope) v += sx[a]![n]! * sx[c]![n]! + sy[a]![n]! * sy[c]![n]!;
        t += g.win[n]! * v;
      }
      A[a * D + c] = t;
      A[c * D + a] = t;
    }
  // A tiny ridge keeps the factorisation safe where two waves nearly coincide on the grid (1e-9 of the diagonal).
  for (let a = 0; a < D; a++) A[a * D + a] = A[a * D + a]! * (1 + 1e-9);
  // Cholesky: A = L L^T.
  const L = new Float64Array(D * D);
  for (let i = 0; i < D; i++)
    for (let j = 0; j <= i; j++) {
      let t = A[i * D + j]!;
      for (let q = 0; q < j; q++) t -= L[i * D + q]! * L[j * D + q]!;
      L[i * D + j] = i === j ? Math.sqrt(t) : t / L[j * D + j]!;
    }
  const solve = (b: Float64Array): Float64Array => {
    const y = new Float64Array(D);
    for (let i = 0; i < D; i++) {
      let t = b[i]!;
      for (let q = 0; q < i; q++) t -= L[i * D + q]! * y[q]!;
      y[i] = t / L[i * D + i]!;
    }
    for (let i = D - 1; i >= 0; i--) {
      let t = y[i]!;
      for (let q = i + 1; q < D; q++) t -= L[q * D + i]! * y[q]!;
      y[i] = t / L[i * D + i]!;
    }
    return y;
  };
  return (h, slope) => {
    if (withSlope && !slope) throw new Error("waveFitter: made withSlope, so fit takes the slope");
    const x = new Float64Array(D);
    const res = new Float64Array(m), rx = new Float64Array(m), ry = new Float64Array(m);
    for (let it = 0; it < FIT_ITERS; it++) {
      for (let n = 0; n < m; n++) {
        res[n] = h[n]!;
        if (withSlope) {
          rx[n] = SLOPE_WEIGHT * slope!.x[n]!;
          ry[n] = SLOPE_WEIGHT * slope!.y[n]!;
        }
      }
      for (let j = 0; j < M; j++) {
        const c = x[2 * j]!, s = x[2 * j + 1]!;
        if (c === 0 && s === 0) continue;
        const dx = waves[j]!.dir[0], dy = waves[j]!.dir[1];
        if (shaped[j]) {
          // A wave over 4 m is its raised sine: c cos + s sin = r sin(th + psi), the wave r / first x raised(th + psi).
          const r = Math.hypot(c, s), psi = Math.atan2(c, s);
          for (let n = 0; n < m; n++) {
            res[n] = res[n]! - (r / RAISED_FIRST) * raised(th[j]![n]! + psi, SEA_LAW.shape);
            if (withSlope) {
              const sl = (r / RAISED_FIRST) * raisedSlope(th[j]![n]! + psi, SEA_LAW.shape) * kk[j]! * SLOPE_WEIGHT;
              rx[n] = rx[n]! - sl * dx;
              ry[n] = ry[n]! - sl * dy;
            }
          }
        } else
          for (let n = 0; n < m; n++) {
            res[n] = res[n]! - (c * hc[2 * j]![n]! + s * hc[2 * j + 1]![n]!);
            if (withSlope) {
              rx[n] = rx[n]! - (c * sx[2 * j]![n]! + s * sx[2 * j + 1]![n]!);
              ry[n] = ry[n]! - (c * sy[2 * j]![n]! + s * sy[2 * j + 1]![n]!);
            }
          }
      }
      const b = new Float64Array(D);
      for (let a = 0; a < D; a++) {
        let t = 0;
        for (let n = 0; n < m; n++) t += g.win[n]! * (hc[a]![n]! * res[n]! + (withSlope ? sx[a]![n]! * rx[n]! + sy[a]![n]! * ry[n]! : 0));
        b[a] = t;
      }
      const d = solve(b);
      let big = 0, size = 0;
      for (let a = 0; a < D; a++) {
        x[a] = x[a]! + d[a]!;
        big = Math.max(big, Math.abs(d[a]!));
        size = Math.max(size, Math.abs(x[a]!));
      }
      if (big < FIT_TOL * size) break;
    }
    return waves.map((_, j) => {
      const c = x[2 * j]!, s = x[2 * j + 1]!;
      return { re: c / 2, im: -s / 2, amp: Math.hypot(c, s) / (shaped[j] ? RAISED_FIRST : 1) };
    });
  };
}

/** The shortest |sin(omega DT)| at which a wave's two travel directions are split (builder, before any reading: 30 degrees off a multiple of pi, where dividing by sin(omega DT) amplifies a fit's error by 2 or less). */
export const SIN_MIN = 0.5;
/**
 * The wavelength windows (metres, from long to short, down to the sea's shortest) where |sin(omega DT)| is under SIN_MIN, so a
 * wave's two travel directions cannot be split from the two times (pure, from the law's own omega): omega DT within asin(SIN_MIN)
 * of a multiple of pi. At DT 0.5 they are over 56.2 m, 1.15 to 2.25 m, 0.333 to 0.465 m, 0.156 to 0.194 m, and shorter. A
 * wave (a) leaves out that lies in one is judged by nothing (REFERENCE.md, the named limit); only a third probe time removes them.
 */
export function seaSplitWindows(): [number, number][] {
  const a = Math.asin(SIN_MIN);
  // omega = sqrt(g k) = th / DT, so lambda = 2 pi / k = 2 pi g DT^2 / th^2.
  const lam = (th: number) => (2 * Math.PI * (omega([1, 0]) ** 2) * DT * DT) / (th * th);
  const out: [number, number][] = [[lam(a), Infinity]];
  for (let n = 1; lam(n * Math.PI - a) > SEA_LAW.shortest; n++) out.push([Math.max(SEA_LAW.shortest, lam(n * Math.PI + a)), lam(n * Math.PI - a)]);
  return out;
}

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
export const COHERE_MAX = 0.9;

type Pair = { i: number; j: number; c: number };
/** Every pair's agreement in the fit's rows, and each wave's column norm (pure). */
function seaPairs(g: SeaGrid, waves: readonly Pick<Wave, "lambda" | "dir">[]): { pairs: Pair[]; norm: number[] } {
  const M = waves.length, m = g.pts.length;
  const gain = (j: number, n: number) => (waves[j]!.lambda > SEA_LAW.shaped ? 1 : g.gust[n]!);
  const kk = waves.map((w) => (2 * Math.PI) / w.lambda);
  const th = waves.map((w, j) => Float64Array.from(g.pts, (p) => kk[j]! * (w.dir[0] * p[0] + w.dir[1] * p[1])));
  const cs = th.map((t) => Float64Array.from(t, Math.cos)), sn = th.map((t) => Float64Array.from(t, Math.sin));
  const ws2 = SLOPE_WEIGHT * SLOPE_WEIGHT;
  const norm = waves.map((_, j) => {
    let t = 0;
    for (let n = 0; n < m; n++) t += g.win[n]! * gain(j, n) ** 2 * (1 + ws2 * kk[j]! ** 2);
    return Math.sqrt(t);
  });
  const pairs: Pair[] = [];
  for (let i = 0; i < M; i++)
    for (let j = i + 1; j < M; j++) {
      // The slope rows of a wave are its height row times i k dir (x and y): their inner product is height x (1 + ws^2 k_i k_j dir_i . dir_j).
      const dd = waves[i]!.dir[0] * waves[j]!.dir[0] + waves[i]!.dir[1] * waves[j]!.dir[1];
      const f = 1 + ws2 * kk[i]! * kk[j]! * dd;
      let re = 0, im = 0;
      for (let n = 0; n < m; n++) {
        const w = g.win[n]! * gain(i, n) * gain(j, n);
        re += w * (cs[i]![n]! * cs[j]![n]! + sn[i]![n]! * sn[j]![n]!);
        im += w * (sn[i]![n]! * cs[j]![n]! - cs[i]![n]! * sn[j]![n]!);
      }
      pairs.push({ i, j, c: (Math.hypot(re, im) * Math.abs(f)) / (norm[i]! * norm[j]!) });
    }
  return { pairs, norm };
}

/** Each wave's largest agreement (0..1) with another wave's column in the fit's rows (pure). */
export function seaCoherence(g: SeaGrid, waves: readonly Pick<Wave, "lambda" | "dir">[]): number[] {
  const out = new Array<number>(waves.length).fill(0);
  for (const { i, j, c } of seaPairs(g, waves).pairs) {
    out[i] = Math.max(out[i]!, c);
    out[j] = Math.max(out[j]!, c);
  }
  return out;
}

/** The waves left out of (a): the weaker wave of each pair that agrees over COHERE_MAX (pure; `detail` sets the fine waves' drawn share). */
export function seaCut(g: SeaGrid, waves: readonly Pick<Wave, "lambda" | "dir">[], detail: number, speed: number): boolean[] {
  const { pairs, norm } = seaPairs(g, waves);
  const sea = seaWind(speed);
  const strength = waves.map((w, j) => seaAmp(w.lambda, detail, sea) * norm[j]!);
  const cut = new Array<boolean>(waves.length).fill(false);
  for (const { i, j, c } of pairs) if (c > COHERE_MAX) cut[strength[i]! >= strength[j]! ? j : i] = true;
  return cut;
}

/**
 * The least share of a band's weight (|A0||A1|) that (a) must have judged for the band to be read (builder, 0.5: with under half
 * of the band's weight judged, the band's number is the other waves', and the law says so as PARTIAL, never as a pass).
 */
export const SEA_JUDGED_MIN = 0.5;

/** The band of a wavelength in a wind: 0 the longest quarter of the log spacing, SEA_BANDS - 1 the shortest. */
export const seaBand = (lambda: number, speed: number): number => {
  const { longest } = seaWind(speed);
  const u = Math.log(lambda / longest) / Math.log(SEA_LAW.shortest / longest);
  return Math.min(SEA_BANDS - 1, Math.max(0, Math.floor(u * SEA_BANDS)));
};

/**
 * The energy `sum amp^2 / 2` the formula gives each band in a wind (pure). At 10 m/s wave i of the 64 sits at u in [(i + 0.25) / 64,
 * (i + 0.75) / 64] of the log spacing, so a band holds 16 waves and its energy is 64 times the integral of `amp^2 / 2` over its u
 * range. Another wind's sea is a shorter or longer stretch of the same list, so it holds its share of the 64.
 */
export function seaPredicted(detail: number, speed: number): number[] {
  const steps = 400;
  const sea = seaWind(speed);
  const stretch = Math.log(SEA_LAW.shortest / sea.longest);
  const count = (SEA_LAW.count * stretch) / Math.log(SEA_LAW.shortest / SEA_LAW.longest);
  return Array.from({ length: SEA_BANDS }, (_, b) => {
    let t = 0;
    for (let i = 0; i < steps; i++) t += seaAmp(sea.longest * Math.exp((stretch * (b + (i + 0.5) / steps)) / SEA_BANDS), detail, sea) ** 2 / 2;
    return (count * t) / steps / SEA_BANDS;
  });
}

/**
 * (a) and (c) from the fits at the two times (pure): each band's amplitude-weighted phase error and energy share (against
 * `seaPredicted`), and the energy with and against the wind. A wave's weight is |A0| |A1|.
 */
export function analyticReading(f0: readonly WaveFit[], f1: readonly WaveFit[], waves: readonly Wave[], wind: Wind, detail: number, unresolved: readonly boolean[] = []): { bands: OceanBand[]; along: number; against: number; unresolved: number; cut: SeaCutWave[]; judged: number[]; perWave: SeaWave[] } {
  const wx = Math.cos(wind.heading), wy = Math.sin(wind.heading);
  const acc = Array.from({ length: SEA_BANDS }, () => ({ w: 0, wAll: 0, e: 0, waves: 0, energy: 0, lo: Infinity, hi: 0 }));
  let along = 0, against = 0;
  const perWave: SeaWave[] = [];
  waves.forEach((w, j) => {
    const a = acc[seaBand(w.lambda, wind.speed)]!;
    const k = (2 * Math.PI) / w.lambda;
    const A0 = f0[j]!, A1 = f1[j]!;
    // arg(A1 conj A0) is the phase advance, -omega DT for a wave of the sea, so the error adds omega DT (omega: the law's own formula).
    const adv = Math.atan2(A1.im * A0.re - A1.re * A0.im, A1.re * A0.re + A1.im * A0.im);
    const wAll = Math.hypot(A0.re, A0.im) * Math.hypot(A1.re, A1.im);
    const wt = unresolved[j] ? 0 : wAll;
    a.wAll += wAll;
    a.w += wt;
    a.e += wt * Math.abs(wrap(adv + omega([k, 0]) * DT));
    a.waves++;
    const energy = (A0.amp * A0.amp) / 2;
    a.energy += energy;
    a.lo = Math.min(a.lo, k);
    a.hi = Math.max(a.hi, k);
    // The two travel directions, as the FFT law solves them: F(t) = A e^{-i omega t} + B e^{+i omega t}, so from the two times
    // A = (F0 e^{i th} - F1) / (2 i sin th) (th = omega DT) travels along the wave's heading and B = F0 - A against it. A wave whose
    // sin th is under SIN_MIN is not split (the division would read noise).
    const th = omega([k, 0]) * DT;
    const sn = Math.sin(th);
    let own = NaN;
    if (Math.abs(sn) >= SIN_MIN) {
      const c = Math.cos(th);
      // F0 e^{i th} - F1, then over 2 i sin th (dividing by i turns (x + i y) into (y - i x)).
      const nr = A0.re * c - A0.im * sn - A1.re, ni = A0.re * sn + A0.im * c - A1.im;
      const a = { re: ni / (2 * sn), im: -nr / (2 * sn) };
      const b = { re: A0.re - a.re, im: A0.im - a.im };
      // amp = 2 |F| / shape factor: the fit's own ratio.
      const unit = Math.hypot(A0.re, A0.im) > 0 ? A0.amp / (2 * Math.hypot(A0.re, A0.im)) : 1;
      const eA = (2 * unit * Math.hypot(a.re, a.im)) ** 2 / 2, eB = (2 * unit * Math.hypot(b.re, b.im)) ** 2 / 2;
      const dot = w.dir[0] * wx + w.dir[1] * wy;
      // A travels along dir, B against it: with the wind is travelling where (travel direction . wind) is over 0.
      if (dot > 0) { along += eA; against += eB; }
      else if (dot < 0) { along += eB; against += eA; }
      // The wave's own share against its heading (B over A plus B): about 0 for a wave of the sea, 1 reversed, 1/2 frozen,
      // whatever its size, so a fine wave is not drowned by the long ones.
      own = eA + eB > 0 ? eB / (eA + eB) : NaN;
    }
    perWave.push({ lambda: w.lambda, band: seaBand(w.lambda, wind.speed), cut: !!unresolved[j], against: own, a0: [A0.re, A0.im], a1: [A1.re, A1.im] });
  });
  const pred = seaPredicted(detail, wind.speed);
  const eAll = acc.reduce((t, a) => t + a.energy, 0);
  const pAll = pred.reduce((t, p) => t + p, 0);
  const bands = acc.map((a, x) => ({ lo: a.lo, hi: a.hi, waves: a.waves, phaseErr: a.w > 0 ? a.e / a.w : NaN, share: eAll > 0 ? a.energy / eAll : 0, predicted: pAll > 0 ? pred[x]! / pAll : 0 }));
  const cut = waves.flatMap((w, j) => {
    if (!unresolved[j]) return [];
    const band = seaBand(w.lambda, wind.speed);
    const wAll = Math.hypot(f0[j]!.re, f0[j]!.im) * Math.hypot(f1[j]!.re, f1[j]!.im);
    return [{ lambda: w.lambda, band, share: acc[band]!.wAll > 0 ? wAll / acc[band]!.wAll : 0, against: perWave[j]!.against }];
  });
  const judged = acc.map((a) => (a.wAll > 0 ? a.w / a.wAll : 0));
  return { bands, along, against, unresolved: unresolved.filter(Boolean).length, cut, judged, perWave };
}

/** The numbers the verdict judges. */
export function oceanNumbers(r: Exclude<OceanReading, { notRead: string }>): { dispersion: number; spectrum: number } {
  const dispersion = Math.max(...r.bands.map((b) => (Number.isFinite(b.phaseErr) ? b.phaseErr : 0)));
  const spec = Math.max(...r.bands.map((b) => (b.share > 0 && b.predicted > 0 ? Math.abs(Math.log(b.share / b.predicted)) : b.share === b.predicted ? 0 : Infinity)));
  return { dispersion, spectrum: spec };
}

/** The measured keys of a reading. */
export function oceanMeasured(r: OceanReading): Record<string, number> {
  if ("notRead" in r) return {};
  const n = oceanNumbers(r);
  const out: Record<string, number> = { "ocean.dispersion": n.dispersion, "ocean.spectrum": n.spectrum, "ocean.seek": r.seek, "ocean.along": r.along, "ocean.against": r.against, "ocean.unresolved": r.unresolved ?? 0 };
  // The worst own share against its heading of the waves judged alone, and of the cut waves among them (no key when none could be).
  const own = (r.alone ?? []).filter((x) => Number.isFinite(x.against));
  if (own.length) out["ocean.waveAgainst"] = Math.max(...own.map((x) => x.against));
  const ownCut = own.filter((x) => x.cut);
  if (ownCut.length) out["ocean.cutAgainst"] = Math.max(...ownCut.map((x) => x.against));
  r.bands.forEach((b, i) => {
    out[`ocean.band${i}.phase`] = b.phaseErr;
    out[`ocean.band${i}.share`] = b.share;
    out[`ocean.band${i}.predicted`] = b.predicted;
  });
  return out;
}

/** Where a NaN or an empty list is this law's answer: a wave whose two ways of travel cannot be split (the line names it), and no wave cut. */
const SEA_ANSWERS = /^(cut|alone|perWave)\.\d+\.against$|^(cut|alone|judged)$/;

/** The ocean law's verdict: (a) to (d), each named in the line. */
export function oceanVerdict(r: OceanReading, lim: OceanLimits): LawResult {
  if ("notRead" in r) return { status: "partial", line: `ocean PARTIAL (${r.notRead})`, measured: {} };
  const n = oceanNumbers(r);
  const bandText = r.bands.map((b) => `${round(b.lo, 3)}-${round(b.hi, 3)} rad/m ${round(b.phaseErr, 4)} rad`).join(", ");
  const limOf = (i: number) => lim.dispersion[i]!;
  // A band that read nothing (NaN) fails (every wave of it was cut, or its weight was nil).
  const over = r.bands.map((x, i) => (Number.isFinite(x.phaseErr) ? x.phaseErr >= limOf(i) : true));
  const thin = r.bands.map((_, i) => (r.judged?.[i] ?? 1) < SEA_JUDGED_MIN);
  const limText = `its band's limit (${lim.dispersion.join(", ")})`;
  const cutText = r.cut?.length
    ? `; left out of (a), the grid cannot tell them from another wave: ${r.cut.map((c) => `${round(c.lambda, 3)} m (band ${c.band}, ${round(100 * c.share, 1)}% of its weight)`).join(", ")}`
    : r.unresolved
      ? `; ${r.unresolved} waves the grid cannot tell from another are not judged`
      : "";
  const thinText = thin.some(Boolean) ? `; NOT READ: band ${thin.map((t, i) => (t ? i : -1)).filter((i) => i >= 0).join(", ")} judged under ${round(100 * SEA_JUDGED_MIN, 0)}% of its weight` : "";
  const failing = over.map((o, i) => (o ? `band ${i} reads ${Number.isFinite(r.bands[i]!.phaseErr) ? round(r.bands[i]!.phaseErr, 4) + " rad" : "nothing"}, not under ${limOf(i)}` : "")).filter(Boolean);
  const a = !over.some(Boolean)
    ? { ok: true, text: `the phase advance over ${DT} s fits omega(k) x ${DT} within ${round(n.dispersion, 4)} rad, under ${limText} (${bandText}${cutText}${thinText})` }
    : { ok: false, text: `the waves do not travel at the deep-water speed: ${failing.join("; ")} (${bandText}${cutText}${thinText})` };
  const b = r.seek === 0
    ? { ok: true, text: `the frame at t is pixel-equal after a seek to t + ${SEEK} s and back` }
    : { ok: false, text: `the sea keeps state: the frame at t differs by ${round(r.seek, 4)} (mean 8-bit) after a seek to t + ${SEEK} s and back` };
  const shares = r.bands.map((x) => `${round(x.share, 4)} of ${round(x.predicted, 4)}`).join(", ");
  const sOk = n.spectrum < lim.spectrum;
  const shareAgainst = r.along + r.against > 0 ? r.against / (r.along + r.against) : 1;
  const wOk = shareAgainst < lim.against;
  // Each wave alone: every wave of bands 0 to SEA_ALONE_BANDS - 1 that can be split has its own share against
  // its heading, read at ALONE_DETAIL, under lim.alone. A cut wave that is not judged alone (its two travel directions cannot be
  // split at |sin(omega DT)| under SIN_MIN, or it lies in band SEA_ALONE_BANDS or shorter) is judged by nothing, and named.
  const split = (r.alone ?? []).filter((x) => Number.isFinite(x.against));
  const unjudged = (r.cut ?? []).filter((x) => !Number.isFinite(x.against));
  const each = (xs: { lambda: number; against: number }[]) => xs.map((x) => `${round(x.lambda, 3)} m ${round(x.against, 4)}`).join(", ");
  // The waves (a) left out first, then the rest by their share; the line names the first BAD_NAMED.
  const bad = split.filter((x) => x.against >= lim.alone).sort((x, y) => Number(y.cut) - Number(x.cut) || y.against - x.against);
  const badText = bad.length > BAD_NAMED ? `${each(bad.slice(0, BAD_NAMED))}, and ${bad.length - BAD_NAMED} more` : each(bad);
  const cOk = bad.length === 0;
  const worst = split.reduce<SeaAlone | null>((m, x) => (m === null || x.against > m.against ? x : m), null);
  const cutJudged = split.filter((x) => x.cut);
  const unjudgedText = unjudged.length ? `; judged by nothing (left out of (a), and not split at |sin(omega ${DT})| under ${SIN_MIN} or shorter than band ${SEA_ALONE_BANDS - 1}): ${unjudged.map((x) => `${round(x.lambda, 3)} m (band ${x.band}, ${round(100 * x.share, 1)}% of its weight)`).join(", ")}` : "";
  const aloneText = r.alone
    ? `; each of the ${split.length} waves of bands 0 to ${SEA_ALONE_BANDS - 1} that can be split, alone, read at detail ${ALONE_DETAIL}, has a share against its heading under ${lim.alone} (worst ${worst ? `${round(worst.against, 4)}, ${round(worst.lambda, 3)} m` : "none"}${cutJudged.length ? `; the waves (a) left out: ${each(cutJudged)}` : ""})${unjudgedText}`
    : "";
  const c = sOk && wOk && cOk
    ? { ok: true, text: `the band energies follow the spectrum within |ln| ${round(n.spectrum, 3)}, under ${lim.spectrum} (${shares}), and the energy with the wind, ${r.along.toExponential(3)}, is above the energy against it, ${r.against.toExponential(3)} (a share of ${shareAgainst.toExponential(2)}, under ${lim.against})${aloneText}` }
    : {
        ok: false,
        text: [
          sOk ? null : `the band energies leave the spectrum: worst |ln| ${round(n.spectrum, 3)}, not under ${lim.spectrum} (${shares})`,
          wOk ? null : `the energy travelling against its wave's heading, ${r.against.toExponential(3)}, is a share of ${shareAgainst.toExponential(2)} of the whole (with it ${r.along.toExponential(3)}), not under ${lim.against} (a wave reversed, or at the wrong speed, reads partly against)`,
          cOk ? null : `a wave travels against its heading or stands: its own share against, read alone at detail ${ALONE_DETAIL}, is not under ${lim.alone} (${badText}; a reversed wave reads near 1, a frozen one near 0.5)`,
        ].filter(Boolean).join(", and ") + (cOk ? "" : unjudgedText),
      };
  const d = { text: "printed, not judged: the analytic waves have no patch, so there is no period to read a repeat at (no lag read)" };
  const parts: LawPart[] = [...Object.entries({ a, b, c }).map(([tag, p]): LawPart => ({ tag, status: p.ok ? "pass" : "fail", text: p.text })), { tag: "d", status: "skip", text: d.text }];
  return lawVerdict("ocean", parts, oceanMeasured(r), { a: [0, 1, 2, 3].map((i) => `oceanDispersionAnalytic${i}`), b: [], c: ["oceanSpectrumAnalytic", "oceanAgainstShare", "oceanWaveAgainst"], d: [] }, r, { atBest: thin.some(Boolean) ? "partial" : undefined, answers: SEA_ANSWERS });
}

type OceanReport = Extract<FieldReport, { kind: "ocean" }>;

/** The sea's reading (header): the engine's water function probed on a grid at t0 and t0 + DT, plus (b) from the frames. */
async function readAnalytic(c: Ctx, r: OceanReport, t0: number): Promise<OceanReading> {
  const wind = r.wind;
  const waves = analyticWaves(r.seed, wind);
  const detail = await c.h.hook<number>("__paint.detail()");
  const g = seaGrid(SEA_GRID.n, seaSide(wind.speed), (p) => analyticGust(r.seed, wind, p));
  // The probe takes points and the footprint in sheet units; the sea's metres per sheet unit is the report's.
  const q = g.pts.map((p) => [p[0] / r.metres, p[1] / r.metres] as [number, number]);
  const foot = SEA_FOOT / r.metres;
  type Probed = { h: Float64Array; slope: { x: Float64Array; y: Float64Array } };
  // Both times in one batched probe (`__paint.waterProbeRows`), each as its own `waterProbe` call gives it.
  const read = async (ts: number[]): Promise<Probed[] | null> => {
    const out = await c.h.hook<{ h: number; slope: [number, number] }[][] | null>(`__paint.waterProbeRows(${JSON.stringify(ts.map((t) => ({ points: q, t, foot: [foot, 0, 0, foot] })))})`);
    return out ? out.map((o) => ({ h: Float64Array.from(o, (w) => w.h * r.metres), slope: { x: Float64Array.from(o, (w) => w.slope[0]), y: Float64Array.from(o, (w) => w.slope[1]) } })) : null;
  };
  const pp = await read([t0, t0 + DT]);
  if (!pp) return { notRead: "the page cannot probe the sea (no float render targets), so the analytic waves cannot be read" };
  const [p0, p1] = pp as [Probed, Probed];
  const fit = waveFitter(g, waves, true);
  const cut = seaCut(g, waves, detail, wind.speed);
  const spec = analyticReading(fit(p0.h, p0.slope), fit(p1.h, p1.slope), waves, wind, detail, cut);
  // Each wave of bands 0 to SEA_ALONE_BANDS - 1 is judged alone by its own share against its heading, read at ALONE_DETAIL
  // (header, "Each wave alone"), with the page's detail put back after.
  let alone: SeaAlone[] = [];
  try {
    await c.h.hook(`__paint.setDetail(${ALONE_DETAIL})`);
    const [q0, q1] = (await read([t0, t0 + DT]))! as [Probed, Probed];
    const own = analyticReading(fit(q0.h, q0.slope), fit(q1.h, q1.slope), waves, wind, ALONE_DETAIL, cut).perWave;
    alone = own.filter((w) => w.band < SEA_ALONE_BANDS).map((w) => ({ lambda: w.lambda, band: w.band, cut: w.cut, against: w.against }));
    let i = 0;
    waves.forEach((_, j) => {
      if (cut[j]) spec.cut[i++]!.against = own[j]!.band < SEA_ALONE_BANDS ? own[j]!.against : NaN;
    });
  } finally {
    await c.h.hook(`__paint.setDetail(${JSON.stringify(detail)})`);
  }
  await c.h.hook(`__paint.setTime(${t0})`);
  const a = await c.h.shot();
  await c.h.hook(`__paint.setTime(${t0 + SEEK})`);
  await c.h.hook(`__paint.setTime(${t0})`);
  const b = await c.h.shot();
  // (d): analytic waves have no patch, so there is no period to read a repeat at.
  return { size: SEA_GRID.n, ...spec, alone, seek: meanAbsDiff(a, b) };
}

/** The ocean law's reading on an open page (header). Puts the time and the grain back. */
export async function readOcean(c: Ctx): Promise<OceanReading | { host: LawResult }> {
  const cam = await lawCamera(c);
  const host = hostVerdict("ocean", cam);
  if (host) return { host };
  const reports = await c.h.hook<FieldReport[]>("__paint.fields ? __paint.fields() : []");
  const fi = reports.findIndex((f) => f.kind === "ocean");
  if (fi < 0) return { notRead: "the page has no ocean field (fields.ocean), so there are no waves to read" };
  const grain = await c.h.hook<number>("__paint.grain()");
  const t0 = c.t ?? RELIGHT_T;
  try {
    await c.h.hook("__paint.setGrain(0)");
    return await readAnalytic(c, reports[fi] as OceanReport, t0);
  } finally {
    await c.h.hook(`__paint.setGrain(${JSON.stringify(grain)})`);
    await c.h.hook(`__paint.setTime(${t0})`);
  }
}

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function ocean(c: Ctx): Promise<LawResult> {
  const r = await readOcean(c);
  if ("host" in r) return r.host;
  // The bands read very different errors on this renderer, so (a) has one limit per band (thresholds.json says why).
  return oceanVerdict(r, {
    dispersion: ([0, 1, 2, 3] as const).map((i) => c.th(`relight.oceanDispersionAnalytic${i}`)),
    spectrum: c.th("relight.oceanSpectrumAnalytic"),
    against: c.th("relight.oceanAgainstShare"),
    alone: c.th("relight.oceanWaveAgainst"),
  });
}

/** The ocean law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function oceanSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<OceanReading> {
  const r = await lawSchemeReading("ocean", target, opts, scheme, readOcean);
  return "host" in r ? { notRead: r.host.line } : r;
}
