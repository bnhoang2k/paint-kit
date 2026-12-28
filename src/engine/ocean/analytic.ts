// The analytic sea's TypeScript twin (Phase 4 Task 4): the wave list `fields.ocean` draws on the GPU
// (glsl/ocean.ts, `pkWaterAt`), computed here for tests and for the ocean law. The GPU computes its own list in float32
// from the seed (a uniform), line for line as the experiment did, so the page's picture does not depend on this file;
// this file is the same arithmetic, with the hash rounded to float32 at every step (`Math.fround`) so a list from here
// lies on the GPU's list to float32 rounding and not a hash step away.
//
// 64 waves, log-spaced from 60 m to 3 cm (builder: the experiment's sea, kept by the owner by eye), steepness 0.035 (0.042
// under 1 m), the heading spread about the wind mix(0.45, 1.6, u) (u 0 the longest, 1 the shortest), deep-water dispersion.
// That is the sea at 10 m/s. Another wind takes the same ladder of waves further or less far and makes the fine ones steeper
// or flatter (`seaState`), so a wave keeps its length, heading and phase whatever the wind.
import { GRAVITY, slopeVariance, type Wind } from "./spectrum.ts";

/** The sea at `wind` m/s: how many waves, their lengths in metres (longest first), and their steepness over and under `fine` metres. */
export const ANALYTIC = { count: 64, longest: 60, shortest: 0.03, steep: 0.035, steepFine: 0.042, fine: 1, wind: 10 } as const;

/** What a wind does to the ladder: `first` its longest wave's place in the list (0 at 10 m/s, under 0 in more wind), `coarse` and `fine` the factors on the steepness of the waves over and under 1 m. */
export type SeaState = { first: number; coarse: number; fine: number };

/**
 * The sea a wind raises, from three measured rules, each set so that 10 m/s is the ladder as it stands (`first` 0, both factors 1, exactly):
 * - The longest wave grows with the square of the wind, 60 m x (U / 10)^2 to the nearest wave of the list, as a fully grown sea's peak
 *   wave does, 2 pi g / (0.877 g / U)^2 (W. Pierson and L. Moskowitz, J. Geophys. Res. 69 (1964)).
 * - At one wavelength the energy of the waves over 1 m grows in step with the wind (O. Phillips, J. Fluid Mech. 156 (1985): the spectrum
 *   goes with the wind's friction speed, as Toba had found), so their steepness goes with its square root.
 * - The whole slope variance grows along Cox and Munk's line (`slopeVariance`). The waves under 1 m make up what the longer ones leave.
 */
export function seaState(speed: number): SeaState {
  const { count, longest, shortest, steep, steepFine, fine, wind } = ANALYTIC;
  const span = Math.log(longest / shortest);
  // The first wave under 1 m, as a place in the list, and the slope variance at 10 m/s of the waves over and under 1 m when the list starts at i.
  const at = (count * Math.log(longest / fine)) / span;
  const long = (i: number) => 0.5 * steep * steep * Math.max(at - i, 0);
  const short = (i: number) => 0.5 * steepFine * steepFine * (count - Math.max(at, i));
  const first = Math.round((count * Math.log((wind / speed) ** 2)) / span) + 0; // + 0: never -0, which would print in the shader's text
  const share = (long(0) + short(0)) / slopeVariance(wind);
  const left = short(0) + share * (slopeVariance(speed) - slopeVariance(wind)) - ((speed / wind) * long(first) - long(0));
  return { first, coarse: Math.sqrt(speed / wind), fine: Math.sqrt(left / short(first)) };
}

/** One wave: its length (m), unit heading, steepness (amplitude x wavenumber), phase (rad) and angular frequency (rad/s). */
export type Wave = { lambda: number; dir: [number, number]; steep: number; phase: number; omega: number };

const f = Math.fround;
const fract = (x: number) => f(x - Math.floor(x));
/** The GPU's `expSeaHash` (glsl/ocean.ts): a float32 hash of one float, 0..1. */
export function seaHash(p: number): number {
  let q = fract(f(f(p) * f(0.1031)));
  q = f(q * f(q + f(33.33)));
  q = f(q * f(q + q));
  return fract(q);
}

/** The GLSL `uSeaSeed * a + fi * b` in float32: each float and each product rounded, as the GPU's. */
const arg = (seed: number, a: number, i: number, b: number) => f(f(f(seed) * f(a)) + f(f(i) * f(b)));

/** The wave list for a seed and a wind (the wind's heading is the waves' mean heading): the waves that are there, 64 at 10 m/s. */
export function analyticWaves(seed: number, wind: Wind): Wave[] {
  const n = ANALYTIC.count;
  const sea = seaState(wind.speed);
  return Array.from({ length: n - sea.first }, (_, j) => {
    const i = sea.first + j;
    const u = (i + 0.25 + 0.5 * seaHash(arg(seed, 1.71, i, 3.13))) / n;
    const lambda = ANALYTIC.longest * Math.pow(ANALYTIC.shortest / ANALYTIC.longest, u);
    const k = (2 * Math.PI) / lambda;
    const spread = 0.45 + (1.6 - 0.45) * u;
    const a = wind.heading + (seaHash(arg(seed, 0.73, i, 7.91)) * 2 - 1) * spread;
    return {
      lambda,
      dir: [Math.cos(a), Math.sin(a)] as [number, number],
      steep: lambda > ANALYTIC.fine ? ANALYTIC.steep * sea.coarse : ANALYTIC.steepFine * sea.fine,
      phase: seaHash(arg(seed, 1.37, i, 11.3)) * 2 * Math.PI,
      omega: Math.sqrt(GRAVITY * k),
    };
  });
}

const mod289 = (x: number) => x - Math.floor(x / 289) * 289;
const permute = (x: number) => mod289((x * 34 + 1) * x);
/** Simplex noise in 2D, glsl/noise.ts `snoise` in float64: about -1..1. */
export function snoise(vx: number, vy: number): number {
  const C0 = 0.211324865405187, C1 = 0.366025403784439, C2 = -0.577350269189626, C3 = 0.024390243902439;
  const s = (vx + vy) * C1;
  let ix = Math.floor(vx + s), iy = Math.floor(vy + s);
  const t = (ix + iy) * C0;
  const x0x = vx - ix + t, x0y = vy - iy + t;
  const i1x = x0x > x0y ? 1 : 0, i1y = x0x > x0y ? 0 : 1;
  const x1x = x0x + C0 - i1x, x1y = x0y + C0 - i1y, x2x = x0x + C2, x2y = x0y + C2;
  ix = mod289(ix);
  iy = mod289(iy);
  const p = [0, 1, 2].map((j) => permute(permute(iy + [0, i1y, 1][j]!) + ix + [0, i1x, 1][j]!));
  const d = [x0x * x0x + x0y * x0y, x1x * x1x + x1y * x1y, x2x * x2x + x2y * x2y];
  const gx = [x0x, x1x, x2x], gy = [x0y, x1y, x2y];
  let out = 0;
  for (let j = 0; j < 3; j++) {
    let m = Math.max(0.5 - d[j]!, 0);
    m = m * m;
    m = m * m;
    const y = p[j]! * C3;
    const x = 2 * (y - Math.floor(y)) - 1;
    const h = Math.abs(x) - 0.5;
    const a0 = x - Math.floor(x + 0.5);
    m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
    out += m * (a0 * gx[j]! + h * gy[j]!);
  }
  return 130 * out;
}

/** The gust factor at a point (metres): 0.55 to 1.4, scaling the waves under 4 m (patches 70 x 260 m and 18 x 60 m about the wind). */
export function analyticGust(seed: number, wind: Wind, P: [number, number]): number {
  const c = Math.cos(wind.heading), s = Math.sin(wind.heading);
  const px = P[0] * c + P[1] * s, py = -P[0] * s + P[1] * c;
  const g = 1 + 0.5 * snoise(px / 70 + seed * 0.17, py / 260 + seed * 0.17) + 0.2 * snoise(px / 18 - seed * 0.31, py / 60 - seed * 0.31);
  return Math.min(Math.max(g, 0.55), 1.4);
}

const smoothstep = (a: number, b: number, x: number) => {
  const u = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return u * u * (3 - 2 * u);
};

/**
 * The sea at a point (metres) and time with every wave drawn (a footprint far under the finest wave): height (m) and slope
 * (the gradient of the height), as the GPU sums them. Waves under 1 m are drawn at `mix(0.15, 1, detail)`. With `foot` (the
 * footprint's two axes in metres, `[[x0, y0], [x1, y1]]`, the columns of the GPU's matrix) each wave is also weighted by
 * `wr`, the share the footprint draws along the wave's heading: `smoothstep(2.5, 8, lambda / foot along dir)`; without it
 * every wave is drawn whole. `spread` is the slope variance the footprint left out (the GLSL's `v`): per wave
 * `(1 - wr^2) 0.5 steep^2 dir dir` (steep after the gust), summed; 0 without `foot`.
 */
export function analyticSample(waves: Wave[], seed: number, wind: Wind, P: [number, number], t: number, detail: number, foot?: [[number, number], [number, number]]): { h: number; slope: [number, number]; spread: [number, number] } {
  const gust = analyticGust(seed, wind, P);
  let h = 0, gx = 0, gy = 0, vx = 0, vy = 0;
  for (const w of waves) {
    const k = (2 * Math.PI) / w.lambda;
    let amp = w.steep / k;
    if (w.lambda < 4) amp *= gust;
    let drawn = w.lambda < 1 ? 0.15 + (1 - 0.15) * detail : 1;
    if (foot) {
      const fk = Math.max(Math.abs(foot[0][0] * w.dir[0] + foot[0][1] * w.dir[1]), Math.abs(foot[1][0] * w.dir[0] + foot[1][1] * w.dir[1]));
      const wr = smoothstep(2.5, 8, w.lambda / Math.max(fk, 1e-5));
      drawn *= wr;
      const steep = w.lambda < 4 ? w.steep * gust : w.steep;
      vx += (1 - wr * wr) * 0.5 * steep * steep * w.dir[0] * w.dir[0];
      vy += (1 - wr * wr) * 0.5 * steep * steep * w.dir[1] * w.dir[1];
    }
    const th = (w.dir[0] * P[0] + w.dir[1] * P[1]) * k - w.omega * t + w.phase;
    const sh = w.lambda > 4 ? 1.2 : 1;
    const b = 0.5 + 0.5 * Math.sin(th);
    const bk = Math.pow(b, sh - 1);
    h += drawn * amp * (2 * b * bk - 1);
    const s = drawn * amp * sh * bk * Math.cos(th) * k;
    gx += s * w.dir[0];
    gy += s * w.dir[1];
  }
  return { h, slope: [gx, gy], spread: [vx, vy] };
}
