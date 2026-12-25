import type { Vec3 } from "./palette.ts";
import type { ProbeKind } from "./shade.ts";
/** Runs one probe pass: `input` is RGBA32F, `n` x `rows`; the result is RGBA32F, `n` x `rows`. */
export type ProbeRun = (kind: ProbeKind, input: Float32Array, n: number, rows: number, uniforms: {
    t?: number;
    foot?: number[];
}) => Float32Array;
/** The most inputs one probe takes: a texture side every WebGL2 device offers (MAX_TEXTURE_SIZE is at least 2048). */
export declare const PROBE_MAX = 2048;
/** The sky probe's input: row 0 the directions, row 1 the normals, one per column (RGBA32F, the fourth channel 0). */
export declare function packSurround(dirs: readonly Vec3[], normals: readonly Vec3[]): {
    input: Float32Array;
    n: number;
};
/** The sky probe's output: row 0 the radiance of each direction, row 1 the fill of each normal. */
export declare function unpackSurround(out: Float32Array, n: number): {
    radiance: Vec3[];
    fill: Vec3[];
};
/** The water probe's input: one sheet point per column. */
export declare function packWater(points: readonly [number, number][]): {
    input: Float32Array;
    n: number;
};
/** One water probe point: the sample's height and slope, the slope variance its footprint filter lost (`spread`), the rest point and the footprint in metres (an ocean's `pkSeaP`, `pkSeaFoot`; 0 for a pool). */
export type WaterProbeRow = {
    h: number;
    slope: [number, number];
    spread: [number, number];
    rest: [number, number];
    foot: number;
};
/** The water probe's output: two rows, row 0 (height, slope x, slope y, foot) and row 1 (spread x, spread y, rest x, rest y). */
export declare function unpackWater(out: Float32Array, n: number): WaterProbeRow[];
/** The footprint matrix as the shader's `mat2` (column major): `foot` is [F00, F01, F10, F11], so column 0 is its first two. */
export declare function checkFoot(foot: readonly number[]): number[];
/** `__paint.surroundProbe` over a runner. */
export declare function surroundProbe(run: ProbeRun, dirs: readonly Vec3[], normals: readonly Vec3[]): {
    radiance: Vec3[];
    fill: Vec3[];
};
/**
 * `__paint.waterProbe` over a runner. The arguments are checked here, once, before anything is drawn; `atTime(t, f)` runs `f`
 * with the paint's fields drawn at `t` and puts them back after (paint.ts).
 */
export declare function waterProbe(run: ProbeRun, points: readonly [number, number][], t: number, foot: readonly number[], atTime: <R>(t: number, f: () => R) => R): WaterProbeRow[];
/** One row of a batched water probe: its sheet points, the paint time and the footprint matrix, as `waterProbe` takes them. */
export type WaterProbeBatchRow = {
    points: [number, number][];
    t: number;
    foot: [number, number, number, number];
};
/**
 * `__paint.waterProbeRows` over a runner: many `waterProbe` calls in one. Every row is checked first, so a bad row draws
 * nothing. `atTimes(ts, f)` draws the fields once per distinct time in turn (`ts` in row order, a time repeated only when
 * another came between), calls `f(k)` with them drawn at `ts[k]`, and puts them back once after (paint.ts). Each row's
 * result is the one `waterProbe(row.points, row.t, row.foot)` gives, bit for bit: the same pass, the same inputs, the
 * fields drawn at the same time.
 */
export declare function waterProbeRows(run: ProbeRun, rows: readonly WaterProbeBatchRow[], atTimes: <R>(ts: readonly number[], f: (k: number) => R[]) => R[][]): WaterProbeRow[][];
