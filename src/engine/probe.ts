// The probe pass (Phase 4 Task 0): a one-row draw that evaluates one engine GLSL function per input and reads the results
// back as float32. A law that must read the engine's sky or water (the conserve law, the ocean law) reads it here, so it
// never reads a twin of it. This file is the plain-data side: it packs inputs into the float image the pass reads and
// unpacks what it wrote. The pass itself is shade.ts (`shadeSource`'s `probe`, `Shade.probe`); paint.ts wires both to the
// hook members `__paint.surroundProbe` and `__paint.waterProbe`.
import type { Vec3 } from "./palette.ts";
import type { ProbeKind } from "./shade.ts";

/** Runs one probe pass: `input` is RGBA32F, `n` x `rows`; the result is RGBA32F, `n` x `rows`. */
export type ProbeRun = (kind: ProbeKind, input: Float32Array, n: number, rows: number, uniforms: { t?: number; foot?: number[] }) => Float32Array;

/** The most inputs one probe takes: a texture side every WebGL2 device offers (MAX_TEXTURE_SIZE is at least 2048). */
export const PROBE_MAX = 2048;

const finite = (v: readonly number[]) => v.every(Number.isFinite);

function checkCount(what: string, n: number): void {
  if (!(n >= 1 && n <= PROBE_MAX)) throw new RangeError(`paint-kit: ${what} takes 1 to ${PROBE_MAX} inputs, got ${n}`);
}

/** The sky probe's input: row 0 the directions, row 1 the normals, one per column (RGBA32F, the fourth channel 0). */
export function packSurround(dirs: readonly Vec3[], normals: readonly Vec3[]): { input: Float32Array; n: number } {
  const n = dirs.length;
  if (normals.length !== n) throw new RangeError(`paint-kit: surroundProbe takes as many normals as directions, got ${n} and ${normals.length}`);
  checkCount("surroundProbe", n);
  const input = new Float32Array(n * 2 * 4);
  [dirs, normals].forEach((row, y) =>
    row.forEach((v, x) => {
      if (v.length !== 3 || !finite(v)) throw new RangeError(`paint-kit: surroundProbe takes vectors of three finite numbers, got ${JSON.stringify(v)}`);
      input.set(v, (y * n + x) * 4);
    }),
  );
  return { input, n };
}

/** The sky probe's output: row 0 the radiance of each direction, row 1 the fill of each normal. */
export function unpackSurround(out: Float32Array, n: number): { radiance: Vec3[]; fill: Vec3[] } {
  const row = (y: number): Vec3[] => Array.from({ length: n }, (_, x) => [out[(y * n + x) * 4]!, out[(y * n + x) * 4 + 1]!, out[(y * n + x) * 4 + 2]!]);
  return { radiance: row(0), fill: row(1) };
}

/** The water probe's input: one sheet point per column. */
export function packWater(points: readonly [number, number][]): { input: Float32Array; n: number } {
  const n = points.length;
  checkCount("waterProbe", n);
  const input = new Float32Array(n * 4);
  points.forEach((p, x) => {
    if (p.length !== 2 || !finite(p)) throw new RangeError(`paint-kit: waterProbe takes points of two finite numbers, got ${JSON.stringify(p)}`);
    input.set(p, x * 4);
  });
  return { input, n };
}

/** One water probe point: the sample's height and slope, the slope variance its footprint filter lost (`spread`), the rest point and the footprint in metres (an ocean's `pkSeaP`, `pkSeaFoot`; 0 for a pool). */
export type WaterProbeRow = { h: number; slope: [number, number]; spread: [number, number]; rest: [number, number]; foot: number };

/** The water probe's output: two rows, row 0 (height, slope x, slope y, foot) and row 1 (spread x, spread y, rest x, rest y). */
export function unpackWater(out: Float32Array, n: number): WaterProbeRow[] {
  const at = (row: number, x: number, c: number) => out[(row * n + x) * 4 + c]!;
  return Array.from({ length: n }, (_, x) => ({
    h: at(0, x, 0),
    slope: [at(0, x, 1), at(0, x, 2)] as [number, number],
    spread: [at(1, x, 0), at(1, x, 1)] as [number, number],
    rest: [at(1, x, 2), at(1, x, 3)] as [number, number],
    foot: at(0, x, 3),
  }));
}

/** The footprint matrix as the shader's `mat2` (column major): `foot` is [F00, F01, F10, F11], so column 0 is its first two. */
export function checkFoot(foot: readonly number[]): number[] {
  if (foot.length !== 4 || !finite(foot)) throw new RangeError(`paint-kit: waterProbe's footprint is four finite numbers, got ${JSON.stringify(foot)}`);
  return [...foot];
}

/** `__paint.surroundProbe` over a runner. */
export function surroundProbe(run: ProbeRun, dirs: readonly Vec3[], normals: readonly Vec3[]): { radiance: Vec3[]; fill: Vec3[] } {
  const { input, n } = packSurround(dirs, normals);
  return unpackSurround(run("sky", input, n, 2, {}), n);
}

/**
 * `__paint.waterProbe` over a runner. The arguments are checked here, once, before anything is drawn; `atTime(t, f)` runs `f`
 * with the paint's fields drawn at `t` and puts them back after (paint.ts).
 */
export function waterProbe(run: ProbeRun, points: readonly [number, number][], t: number, foot: readonly number[], atTime: <R>(t: number, f: () => R) => R): WaterProbeRow[] {
  if (!Number.isFinite(t)) throw new RangeError(`paint-kit: waterProbe's time must be a finite number, got ${t}`);
  const { input, n } = packWater(points);
  const f = checkFoot(foot);
  // The pass draws two rows (unpackWater), so the input image has two: the points, then a row the pass does not read.
  const image = new Float32Array(input.length * 2);
  image.set(input);
  return atTime(t, () => unpackWater(run("water", image, n, 2, { t, foot: f }), n));
}

/** One row of a batched water probe: its sheet points, the paint time and the footprint matrix, as `waterProbe` takes them. */
export type WaterProbeBatchRow = { points: [number, number][]; t: number; foot: [number, number, number, number] };

/**
 * `__paint.waterProbeRows` over a runner: many `waterProbe` calls in one. Every row is checked first, so a bad row draws
 * nothing. `atTimes(ts, f)` draws the fields once per distinct time in turn (`ts` in row order, a time repeated only when
 * another came between), calls `f(k)` with them drawn at `ts[k]`, and puts them back once after (paint.ts). Each row's
 * result is the one `waterProbe(row.points, row.t, row.foot)` gives, bit for bit: the same pass, the same inputs, the
 * fields drawn at the same time.
 */
export function waterProbeRows(run: ProbeRun, rows: readonly WaterProbeBatchRow[], atTimes: <R>(ts: readonly number[], f: (k: number) => R[]) => R[][]): WaterProbeRow[][] {
  if (!Array.isArray(rows) || rows.length < 1) throw new RangeError(`paint-kit: waterProbeRows takes at least one row, got ${JSON.stringify(rows)}`);
  const packed = rows.map((r) => {
    if (!Number.isFinite(r.t)) throw new RangeError(`paint-kit: waterProbe's time must be a finite number, got ${r.t}`);
    const { input, n } = packWater(r.points);
    const image = new Float32Array(input.length * 2);
    image.set(input);
    return { image, n, t: r.t, foot: checkFoot(r.foot) };
  });
  // Consecutive rows at one time share one field draw.
  const groups: (typeof packed)[] = [];
  for (const p of packed) {
    const last = groups.at(-1);
    if (last && last[0]!.t === p.t) last.push(p);
    else groups.push([p]);
  }
  return atTimes(
    groups.map((g) => g[0]!.t),
    (k) => groups[k]!.map((p) => unpackWater(run("water", p.image, p.n, 2, { t: p.t, foot: p.foot }), p.n)),
  ).flat();
}
