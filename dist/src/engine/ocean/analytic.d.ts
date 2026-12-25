import { type Wind } from "./spectrum.ts";
/** How many waves, and the wavelength range in metres (longest first). */
export declare const ANALYTIC: {
    readonly count: 64;
    readonly longest: 60;
    readonly shortest: 0.03;
};
/** One wave: its length (m), unit heading, steepness (amplitude x wavenumber), phase (rad) and angular frequency (rad/s). */
export type Wave = {
    lambda: number;
    dir: [number, number];
    steep: number;
    phase: number;
    omega: number;
};
/** The GPU's `expSeaHash` (glsl/ocean.ts): a float32 hash of one float, 0..1. */
export declare function seaHash(p: number): number;
/** The wave list for a seed and a wind (the wind's heading is the waves' mean heading). */
export declare function analyticWaves(seed: number, wind: Wind): Wave[];
/** Simplex noise in 2D, glsl/noise.ts `snoise` in float64: about -1..1. */
export declare function snoise(vx: number, vy: number): number;
/** The gust factor at a point (metres): 0.55 to 1.4, scaling the waves under 4 m (patches 70 x 260 m and 18 x 60 m about the wind). */
export declare function analyticGust(seed: number, wind: Wind, P: [number, number]): number;
/**
 * The sea at a point (metres) and time with every wave drawn (a footprint far under the finest wave): height (m) and slope
 * (the gradient of the height), as the GPU sums them. Waves under 1 m are drawn at `mix(0.15, 1, detail)`. With `foot` (the
 * footprint's two axes in metres, `[[x0, y0], [x1, y1]]`, the columns of the GPU's matrix) each wave is also weighted by
 * `wr`, the share the footprint draws along the wave's heading: `smoothstep(2.5, 8, lambda / foot along dir)`; without it
 * every wave is drawn whole. `spread` is the slope variance the footprint left out (the GLSL's `v`): per wave
 * `(1 - wr^2) 0.5 steep^2 dir dir` (steep after the gust), summed; 0 without `foot`.
 */
export declare function analyticSample(waves: Wave[], seed: number, wind: Wind, P: [number, number], t: number, detail: number, foot?: [[number, number], [number, number]]): {
    h: number;
    slope: [number, number];
    spread: [number, number];
};
