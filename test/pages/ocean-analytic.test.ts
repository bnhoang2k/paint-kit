// fields.ocean (the analytic sea, Phase 4 Task 4) on test/pages/ocean-analytic.html: the page compiles under the
// perspective camera and the ortho one, reports its seed and options and no grid, and the engine's own GLSL (read
// through `__paint.waterProbe`) agrees with the TypeScript twin of the wave list (src/engine/ocean/analytic.ts): with a
// footprint far under every wave, then with footprints that filter waves out. The wave list is computed on the GPU from the
// seed, so the twin is what shows the GPU's hash and sums are the experiment's. A new seed changes the heights with no
// recompile (the seed is a uniform).
//
// The bounds are set by the kit's gap rule (the geometric mean of the weakest honest reading and the nearest fault reading),
// from readings measured on SwiftShader (the software renderer headless Chromium uses; its sin and cos are the limit: the
// hash is bit-exact), 16 points, seeds 1 and 2, t 0 and 1.5. Honest probe against twin: height 8.2e-5 m, slope 3.9e-4 at worst.
// Mutations of the twin's list (the fault): lambda 0.1% off reads slope 1.65e-3 at its weakest; a phase shift of 0.002 rad on
// every wave reads height 2.0e-4 at its weakest (lambda 0.1% reads a height as low as 5.6e-5, under the honest one, so it
// cannot hold height apart). Slope bound sqrt(3.88e-4 x 1.65e-3) = 8.0e-4 (margin 2.1x each side); height bound
// sqrt(8.17e-5 x 1.99e-4) = 1.3e-4 (margin 1.55x each side).
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../src/checks/target.ts";
import { closeBrowsers, openPage, type PageHandle } from "../../src/checks/harness.ts";
import { checkScheme } from "../../src/checks/relight.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { analyticSample, analyticWaves } from "../../src/engine/ocean/analytic.ts";
import { lawLine, lawStatus, partsAt } from "../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

// The page's sea (test/pages/ocean-analytic.html OCEAN).
const WIND = { speed: 10, heading: -Math.PI / 2 + 0.35 };
const METRES = 100;
// A footprint far under every wave: the finest is 0.03 m, drawn whole where it spans 8 footprints, so a footprint under
// 0.00375 m (3.75e-5 sheet units here) draws all 64. 1e-6 sheet units is 1e-4 m.
const FOOT = [1e-6, 0, 0, 1e-6];
const TOL_H = 1.3e-4;
// At 14 m/s the longest waves stand 2.4 times higher, and the height's error with them (4.1e-4 at worst). By the same rule at that wind, seed 1:
// a phase shift of 0.002 rad reads 2.9e-3 at its weakest and lambda 0.1% 1.1e-3, so sqrt(4.1e-4 x 1.1e-3) = 6.7e-4. The slope's bound holds as it is.
const TOL_H_14 = 6.7e-4;
const TOL_S = 8.0e-4;
// The filter rows' bounds, by the same rule: the honest reading against the filtered twin (height 1.0e-4, slope 1.4e-4 at worst,
// three footprints) and the nearest fault, the twin with no filter (height 2.0e-3, slope 0.13 at its weakest):
// sqrt(1.01e-4 x 1.98e-3) = 4.5e-4 and sqrt(1.42e-4 x 1.34e-1) = 4.4e-3.
const FILTER_H = 4.5e-4;
const FILTER_S = 4.4e-3;
// The ortho row's limit on the frame's grey spread (sd of r+g+b, grain 0, 480 x 300), by the gap rule: the weakest honest sea
// reads 17.8 (dark; light 37), the flat page (a still pool in the sea's place) reads 1.35 at most (light; dark 0.75):
// sqrt(17.8 x 1.35) = 4.9, margin 3.6x each side.
const ORTHO_SD = 4.9;

const open = (query = "", opts: { initScript?: string; seed?: number; dark?: boolean } = {}) =>
  openPage(`${server.url}/test/pages/ocean-analytic.html${query}`, { dpr: 1, width: 480, height: 300, seed: opts.seed ?? 1, t: 2, ...(opts.dark ? { dark: true } : {}), ...(opts.initScript ? { initScript: opts.initScript } : {}) });

type Sample = { h: number; slope: [number, number] }[];
// Sixteen points in a 0.45 m square about the sea's origin (builder). Farther out the fine waves' phase (k P, up to 1000 rad
// at 5 m) multiplies the sin and cos error: the same probe read 5e-3 apart at 5 m.
const points: [number, number][] = Array.from({ length: 16 }, (_, i) => [-0.003 + 0.0015 * (i % 4), -0.003 + 0.0015 * Math.floor(i / 4)]);
const probe = (h: PageHandle, t: number, foot: number[] = FOOT) => h.hook<Sample>(`__paint.waterProbe(${JSON.stringify(points)}, ${t}, ${JSON.stringify(foot)})`);
/** The worst |probe - twin| over heights (metres) and over slopes. `foot` is in sheet units, as waterProbe takes it. */
const worst = (got: Sample, seed: number, t: number, detail: number, foot?: number[], wind = WIND): { h: number; s: number } => {
  const waves = analyticWaves(seed, wind);
  const F = foot ? ([[foot[0]! * METRES, foot[1]! * METRES], [foot[2]! * METRES, foot[3]! * METRES]] as [[number, number], [number, number]]) : undefined;
  let h = 0, s = 0;
  got.forEach((r, i) => {
    const want = analyticSample(waves, seed, wind, [points[i]![0] * METRES, points[i]![1] * METRES], t, detail, F);
    h = Math.max(h, Math.abs(r.h * METRES - want.h));
    s = Math.max(s, Math.abs(r.slope[0] - want.slope[0]), Math.abs(r.slope[1] - want.slope[1]));
  });
  return { h, s };
};
/** The standard deviation of r + g + b over a frame read at grain 0. */
async function greySpread(query: string, dark: boolean): Promise<number> {
  const h = await open(query, { dark });
  try {
    await h.hook("__paint.setGrain(0)");
    const shot = await h.shot();
    let sum = 0, sq = 0, n = 0;
    for (let i = 0; i < shot.data.length; i += 4) {
      const l = shot.data[i]! + shot.data[i + 1]! + shot.data[i + 2]!;
      sum += l;
      sq += l * l;
      n++;
    }
    expect(h.errors).toEqual([]);
    return Math.sqrt(sq / n - (sum / n) ** 2);
  } finally {
    await h.close();
  }
}

describe("fields.ocean", () => {
  // This row checks only that the page draws under the perspective camera (no error, a frame with a sky and a sea in it); the
  // waves are read by the probe rows below.
  it("compiles under the perspective camera and draws a frame with a wide grey spread", async () => {
    const h = await open();
    try {
      const shot = await h.shot();
      const lum = (i: number) => shot.data[i]! + shot.data[i + 1]! + shot.data[i + 2]!;
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < shot.data.length; i += 4) (lo = Math.min(lo, lum(i))), (hi = Math.max(hi, lum(i)));
      expect(hi - lo).toBeGreaterThan(60);
      expect(h.errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("compiles under the ortho camera, and its sea is not flat: the grey spread is over the limit in both schemes, and a flat page is under it", async () => {
    for (const dark of [false, true]) {
      expect(await greySpread("?ortho=1", dark)).toBeGreaterThan(ORTHO_SD);
      // The fault: a still pool in the sea's place. The same limit must fail it.
      expect(await greySpread("?ortho=1&flat=1", dark)).toBeLessThan(ORTHO_SD);
    }
  });

  it("reports its seed and options and no grid", async () => {
    const h = await open("", { seed: 3 });
    try {
      const reports = await h.hook<Record<string, unknown>[]>("__paint.fields()");
      const r = reports.find((f) => f.kind === "ocean")!;
      expect(r).toEqual({ kind: "ocean", seed: 3, ior: 1.33, metres: METRES, wind: WIND });
      expect(h.errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it.each(["", "?wind=1", "?wind=3", "?wind=14"])("waterProbe with a footprint far under every wave agrees with analyticWaves in TS at 16 points and two times (the gap-rule bounds)%s", async (query) => {
    const wind = { ...WIND, speed: Number(new URLSearchParams(query).get("wind") ?? WIND.speed) };
    const h = await open(query);
    try {
      expect((await h.hook<{ wind: typeof wind }[]>("__paint.fields()"))[0]!.wind).toEqual(wind);
      const detail = await h.hook<number>("__paint.detail()");
      for (const t of [0, 1.5]) {
        const got = await probe(h, t);
        expect(got).toHaveLength(16);
        expect(got.some((r) => r.h !== 0)).toBe(true);
        const w = worst(got, 1, t, detail, undefined, wind);
        expect(w.h).toBeLessThan(wind.speed === 14 ? TOL_H_14 : TOL_H);
        expect(w.s).toBeLessThan(TOL_S);
      }
      expect(h.errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("the footprint filter: a large footprint filters every wave out (height and slope 0), and an anisotropic one matches the twin with each wave's drawn weight", async () => {
    const h = await open();
    try {
      const detail = await h.hook<number>("__paint.detail()");
      const big = await probe(h, 0.5, [1, 0, 0, 1]);
      expect(Math.max(...big.map((r) => Math.abs(r.h)))).toBe(0);
      expect(Math.max(...big.flatMap((r) => r.slope.map(Math.abs)))).toBe(0);
      // Long in x and short in y; a sheared pair; a pair along a diagonal.
      for (const F of [[0.002, 0, 0, 0.00005], [0.0004, 0.0003, 0, 0.00002], [0.00005, 0.00005, -0.001, 0.001]]) {
        const w = worst(await probe(h, 0.5, F), 1, 0.5, detail, F);
        expect(w.h).toBeLessThan(FILTER_H);
        expect(w.s).toBeLessThan(FILTER_S);
        // It can fail: the twin with no filter is far over the bound (the filter is not a no-op here).
        const none = worst(await probe(h, 0.5, F), 1, 0.5, detail);
        expect(none.s).toBeGreaterThan(10 * FILTER_S);
      }
      expect(h.errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  it("the planted fault ocean-analytic-no-filter (every wave drawn whole) reads a large footprint as a sea, not 0", async () => {
    const h = await open("?fault=ocean-analytic-no-filter");
    try {
      const big = await probe(h, 0.5, [1, 0, 0, 1]);
      expect(Math.max(...big.flatMap((r) => r.slope.map(Math.abs)))).toBeGreaterThan(0.05);
    } finally {
      await h.close();
    }
  });

  it("draws waves under 1 m at the detail dial's share: the probe's move from detail 0 to 1 is the twin's within a tenth of it", async () => {
    // The dial changes only the fine waves, so the difference between the two probes is the fine waves' share, and what the
    // GPU's sin gets wrong in the long waves cancels out of it. A tenth of the move is the builder's bound (the readings
    // near the origin differ by a few 1e-4 against a move of about 0.1 in slope).
    const reads: Sample[] = [];
    for (const d of [0, 1]) {
      const h = await open(`?detail=${d}`);
      try {
        expect(await h.hook<number>("__paint.detail()")).toBe(d);
        reads.push(await probe(h, 0.5));
      } finally {
        await h.close();
      }
    }
    const waves = analyticWaves(1, WIND);
    let move = 0, off = 0;
    points.forEach(([x, y], i) => {
      const a = analyticSample(waves, 1, WIND, [x * METRES, y * METRES], 0.5, 0);
      const b = analyticSample(waves, 1, WIND, [x * METRES, y * METRES], 0.5, 1);
      for (const k of [0, 1] as const) {
        const want = b.slope[k] - a.slope[k], got = reads[1]![i]!.slope[k] - reads[0]![i]!.slope[k];
        move = Math.max(move, Math.abs(want));
        off = Math.max(off, Math.abs(got - want));
      }
    });
    expect(move).toBeGreaterThan(0.02);
    expect(off).toBeLessThan(0.1 * move);
  });

  it("Painter.set({ seed: 2 }) changes the probe's heights, to the twin's seed 2, with no recompile", async () => {
    const h = await open();
    try {
      const detail = await h.hook<number>("__paint.detail()");
      const before = await probe(h, 0);
      const compiles = (await h.hook<{ compiles: number }>("__paint.stats()")).compiles;
      await h.hook("window.painter.set({ seed: 2 })");
      await h.hook("__paint.setTime(2)");
      const after = await probe(h, 0);
      expect((await h.hook<{ compiles: number }>("__paint.stats()")).compiles).toBe(compiles);
      expect(Math.max(...after.map((r, i) => Math.abs(r.h - before[i]!.h) * METRES))).toBeGreaterThan(1e-3);
      const w = worst(after, 2, 0, detail);
      expect(w.h).toBeLessThan(TOL_H);
      expect(w.s).toBeLessThan(TOL_S);
      // The twin can fail: against the wrong seed's list it is far over the bound.
      expect(worst(after, 1, 0, detail).s).toBeGreaterThan(10 * TOL_S);
      expect(h.errors).toEqual([]);
    } finally {
      await h.close();
    }
  });

  // The probe's extra readings (Phase 4 Task 6, the Task 4 review's two checks): `spread` (the slope variance the footprint
  // filter lost) against the twin's, `foot` against the footprint given, `rest` against the point given. Bounds by the gap
  // rule, from five footprints (a tiny one, a long one, a sheared one, a diagonal pair, a round one), 16 points, t 0.5,
  // seed 1, SwiftShader: honest worst spread error 4.75e-6 (absolute), against the nearest fault, the twin with no filter
  // (spread 0 in place of the filtered one), which reads 3.37e-3 at its weakest footprint: sqrt(4.75e-6 x 3.37e-3) = 1.3e-4,
  // margin 26x each side. Honest worst foot error 5.4e-8 (relative to sqrt|det F| in metres); the fault is the footprint's
  // geometric mean of its sides in place of the determinant (what the removed FFT sea's pkWater had), 0.118 on the sheared
  // footprint: sqrt(5.4e-8 x 0.118) = 8.0e-5, margin 1500x each side. Honest worst rest error 1.2e-8 m; the fault is the rest
  // point left in sheet units (the metres divided by 100), 0.297 m at its worst point: sqrt(1.2e-8 x 0.297) = 5.9e-5, margin 5000x.
  const SPREAD_TOL = 1.3e-4;
  const FOOT_TOL = 8.0e-5;
  const REST_TOL = 5.9e-5;
  type Row = Sample[number] & { spread: [number, number]; rest: [number, number]; foot: number };
  it("waterProbe's spread, rest point and footprint agree with the twin, the point and the footprint given (and can fail)", async () => {
    const h = await open();
    try {
      const detail = await h.hook<number>("__paint.detail()");
      const waves = analyticWaves(1, WIND);
      let geoOff = 0;
      for (const F of [[1e-6, 0, 0, 1e-6], [0.002, 0, 0, 0.00005], [0.0004, 0.0003, 0, 0.00002], [0.00005, 0.00005, -0.001, 0.001], [0.0001, 0, 0, 0.0001]]) {
        const got = (await probe(h, 0.5, F)) as Row[];
        const Fm: [[number, number], [number, number]] = [[F[0]! * METRES, F[1]! * METRES], [F[2]! * METRES, F[3]! * METRES]];
        const det = Math.sqrt(Math.abs(Fm[0][0] * Fm[1][1] - Fm[1][0] * Fm[0][1]));
        const geo = Math.sqrt(Math.hypot(...Fm[0]) * Math.hypot(...Fm[1]));
        let spread = 0, noFilter = 0, foot = 0, restErr = 0, restSheet = 0, spreadMax = 0;
        got.forEach((r, i) => {
          const P: [number, number] = [points[i]![0] * METRES, points[i]![1] * METRES];
          const want = analyticSample(waves, 1, WIND, P, 0.5, detail, Fm);
          const none = analyticSample(waves, 1, WIND, P, 0.5, detail);
          for (const a of [0, 1] as const) {
            spread = Math.max(spread, Math.abs(r.spread[a] - want.spread[a]));
            noFilter = Math.max(noFilter, Math.abs(none.spread[a] - want.spread[a]));
            spreadMax = Math.max(spreadMax, want.spread[a]);
            restErr = Math.max(restErr, Math.abs(r.rest[a] - P[a]));
            restSheet = Math.max(restSheet, Math.abs(P[a] / METRES - P[a]));
          }
          foot = Math.max(foot, Math.abs(r.foot - det) / det);
        });
        expect(spread).toBeLessThan(SPREAD_TOL);
        expect(restErr).toBeLessThan(REST_TOL);
        expect(foot).toBeLessThan(FOOT_TOL);
        // It can fail: the fault readings are over the bounds (a footprint that loses no wave has no spread to test).
        if (spreadMax > 0) expect(noFilter).toBeGreaterThan(SPREAD_TOL);
        expect(restSheet).toBeGreaterThan(REST_TOL);
        geoOff = Math.max(geoOff, Math.abs(geo - det) / det);
      }
      // The footprint fault (the geometric mean of the sides, not the determinant) is over the bound on the sheared footprint.
      expect(geoOff).toBeGreaterThan(FOOT_TOL);
      expect(h.errors).toEqual([]);
    } finally {
      await h.close();
    }
    // The planted fault sea-spread-linear (the spread takes 1 - wr, not 1 - wr^2) is over SPREAD_TOL on every footprint here
    // (Task 6c review: 1.15e-3 to 1.37e-3 on the footprints that drop waves, against 1.3e-4: 8.8x at the weakest; re-read below as passing).
    const f = await open("?fault=sea-spread-linear");
    try {
      const fdetail = await f.hook<number>("__paint.detail()");
      const fwaves = analyticWaves(1, WIND);
      for (const F of [[0.002, 0, 0, 0.00005], [0.0004, 0.0003, 0, 0.00002], [0.00005, 0.00005, -0.001, 0.001], [0.0001, 0, 0, 0.0001]]) {
        const got = (await probe(f, 0.5, F)) as Row[];
        const Fm: [[number, number], [number, number]] = [[F[0]! * METRES, F[1]! * METRES], [F[2]! * METRES, F[3]! * METRES]];
        let err = 0;
        got.forEach((r, i) => {
          const P: [number, number] = [points[i]![0] * METRES, points[i]![1] * METRES];
          const want = analyticSample(fwaves, 1, WIND, P, 0.5, fdetail, Fm);
          for (const a of [0, 1] as const) err = Math.max(err, Math.abs(r.spread[a] - want.spread[a]));
        });
        expect(err).toBeGreaterThan(SPREAD_TOL);
      }
      expect(f.errors).toEqual([]);
    } finally {
      await f.close();
    }
  });

  // The sea's glint (Phase 4 Task 6): the page's water has `glint`, which declares the highlight law, and under this
  // perspective camera the sky law's part (c) judges it (relight.ts CAMERA_MAPS.highlight `deferTo`). `highlight` is listed
  // first so a dropped ordering shows. The honest page passes both laws; test/faults/sea-glint-fixed (the sun's highlight
  // lobe stays at the declared direction while the sun moves, a copy of this page with only the flag set) fails both on the
  // strip's part (c), with the disc, which still follows the light, holding. Each row takes about 20 s under SwiftShader.
  for (const scheme of ["light", "dark"] as const) {
    it(`relight --laws sky,highlight passes on the page, the highlight judged by sky (c) (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/pages/ocean-analytic.html"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["highlight", "sky"]);
      expect(lawStatus(part, "highlight"), part.line).toBe("pass");
      expect(lawLine(part, "highlight")).toMatch(/judged by sky \(c\): .*on the strip, toward the glint the mirrored direction places: highlight pass/);
      expect(lawStatus(part, "sky"), part.line).toBe("pass");
      expect(part.status, part.line).toBe("pass");
    });

    it(`sea-glint-fixed (the highlight lobe at the declared direction) fails the sky law's (c) and the highlight, the disc holding (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/faults/sea-glint-fixed"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["highlight", "sky"]);
      expect(lawStatus(part, "highlight"), part.line).toBe("fail");
      expect(lawLine(part, "highlight")).toMatch(/judged by sky \(c\): .*FAIL: on the strip, toward the glint the mirrored direction places: highlight FAIL/);
      expect(lawStatus(part, "sky"), part.line).toBe("fail");
      expect(part.line, "the disc still follows the light").not.toContain("the sun's disc is not where its light is");
      expect(partsAt(part, "fail", "a", "sky"), "(a) holds").toEqual([]);
      expect(part.status, part.line).toBe("fail");
    });
  }

  // The glint lobe's own pixels (Phase 4 Task 6 fix round 1), on a linear read of this page at 480 x 300, grain 0, t 2, seed 1.
  // "Added light" is the frame's luminance with the sun's highlight on, less the frame with the sun's `specular` at 0
  // (setLight), so the diffuse, the sky and the glitter-free body drop out. Each reading names its planted edit, measured
  // before its bound (the gap rule: the geometric mean of the weakest honest reading and the nearest planted-edit reading).
  async function addedLight(query: string, t: number, seed = 1): Promise<Float64Array> {
    const h = await open(query, { seed });
    try {
      await h.hook("__paint.setGrain(0)");
      await h.hook(`__paint.setTime(${t})`);
      const on = await h.linearLuminance(0, 0, 480, 300);
      await h.hook("__paint.setLight(0, { specular: 0 })");
      await h.hook(`__paint.setTime(${t})`);
      const off = await h.linearLuminance(0, 0, 480, 300);
      expect(h.errors).toEqual([]);
      return Float64Array.from(on.y, (v, i) => v - off.y[i]!);
    } finally {
      await h.close();
    }
  }
  const total = (a: Float64Array) => a.reduce((x, y) => x + y, 0);
  const T0 = 2;
  const LIFE = 1 / 14; // one glitter cell's life at the page's rate
  /** Mean |ratio(a over b) - ratio(c over d)| over the pixels where every b-type map reads over 1e-3 of the peak of the first. */
  const ratioGap = (a: Float64Array, b: Float64Array, c: Float64Array, d: Float64Array, e: Float64Array | null = null) => {
    const peak = b.reduce((x, y) => Math.max(x, y), 0);
    let sum = 0, n = 0;
    for (let i = 0; i < b.length; i++)
      if (b[i]! > 1e-3 * peak && d[i]! > 1e-3 * peak && (e === null || e[i]! > 1e-3 * peak)) {
        sum += Math.abs(a[i]! / b[i]! - c[i]! / d[i]!);
        n++;
      }
    return { gap: sum / n, n };
  };
  // Bounds, each by the gap rule (the geometric mean of the weakest honest reading and the nearest planted edit's reading),
  // from SwiftShader readings; each planted edit was made in the source, built, read red, then reverted:
  // GLINT_OVER_ROUND: the glint's added light over the kit's round lobe's (`?glint=off`, spec 0.3): honest 25.6; the edit
  //   "specLobe never takes the sea lobe" (spec 1, the round lobe) reads 9.1: sqrt(25.6 x 9.1) = 15.3, margin 1.7x. The scale
  //   and reroll rows below also read that edit (0.5 and 0).
  // SCALE_TOL: |added(scale 0.25) / added(scale 0.125) - 2| / 2: honest 6.5e-6; the edit "the lobe's last factor m.glint
  //   dropped" reads 0.5: sqrt(6.5e-6 x 0.5) = 1.8e-3, margin 280x.
  // MEAN_TOL: |added(glitter) / added(none) - 1| over the frame, three readings: honest 0.025 (t 2), 0.012 (t 2 + life), 0.046
  //   (seed 2), worst 0.046; the edit "the lit cell's 1.5708 as 1.0" reads 0.334 at its weakest: sqrt(0.046 x 0.334) = 0.123,
  //   margin 2.7x.
  // REROLL_MIN: the mean |ratio(t) - ratio(t + life)| of the glitter's own ratio map (added with glitter over added without,
  //   over the 1087 pixels with light): honest 0.206; the edit "the cell's draw ignores floor(life)" reads 2.8e-4:
  //   sqrt(0.206 x 2.8e-4) = 7.6e-3, margin 27x.
  // SEED_MIN: the same for seed 1 against seed 2: honest 0.614; the edit "no seed term in the cell key" reads 2.9e-4:
  //   sqrt(0.614 x 2.9e-4) = 0.013, margin 46x.
  const GLINT_OVER_ROUND = 15.3;
  const SCALE_TOL = 1.8e-3;
  const MEAN_TOL = 0.123;
  const REROLL_MIN = 7.6e-3;
  const SEED_MIN = 0.013;

  it("the glint draws: its added light is over the kit's round lobe's by the bound", async () => {
    const round = total(await addedLight("?glint=off", T0));
    const glint = total(await addedLight("?glitter=off", T0));
    console.log(`glint/round ${glint / round}`);
    expect(glint / round).toBeGreaterThan(GLINT_OVER_ROUND);
  });

  it("scale x 2 doubles the glint's added light", async () => {
    const one = total(await addedLight("", T0));
    const two = total(await addedLight("?gscale=0.25", T0));
    console.log(`scale err ${Math.abs(two / one - 2) / 2}`);
    expect(Math.abs(two / one - 2) / 2).toBeLessThan(SCALE_TOL);
  });

  it("the glitter keeps the mean: glitter on over off is within the bound of 1, at two times and two seeds", async () => {
    const errs: number[] = [];
    for (const [t, seed] of [[T0, 1], [T0 + LIFE, 1], [T0, 2]] as const)
      errs.push(Math.abs(total(await addedLight("", t, seed)) / total(await addedLight("?glitter=off", t, seed)) - 1));
    console.log(`mean err ${errs.join(", ")}`);
    for (const e of errs) expect(e).toBeLessThan(MEAN_TOL);
  });

  it("the glitter's cells are re-drawn one cell life later, and by the page's seed", async () => {
    const on0 = await addedLight("", T0), off0 = await addedLight("?glitter=off", T0);
    const on1 = await addedLight("", T0 + LIFE), off1 = await addedLight("?glitter=off", T0 + LIFE);
    const on2 = await addedLight("", T0, 2), off2 = await addedLight("?glitter=off", T0, 2);
    const reroll = ratioGap(on0, off0, on1, off1, off2);
    const seeds = ratioGap(on0, off0, on2, off2, off1);
    console.log(`reroll ${reroll.gap} (n ${reroll.n}), seeds ${seeds.gap} (n ${seeds.n})`);
    expect(reroll.n).toBeGreaterThan(500);
    expect(reroll.gap).toBeGreaterThan(REROLL_MIN);
    expect(seeds.gap).toBeGreaterThan(SEED_MIN);
  });

  // sea-glint-fixed acts only where the sea's lobe runs (Phase 4 Task 6 fix round 1): with the sun moved off its declared
  // direction (60 degrees about z, the law's second test position), a page WITH glint differs from the honest page under the
  // flag (the glint stays where it was), and a page WITHOUT glint (`?glint=off`, the kit's round lobe) is the same frame under
  // the flag, bit for bit.
  it("sea-glint-fixed leaves a sun page without glint honest, and changes the glint page once the sun moves", async () => {
    const MOVED = "__paint.setLight(0, { dir: [-0.818, 0.573, 0.052] })";
    const frame = async (query: string) => {
      const h = await open(query);
      try {
        await h.hook("__paint.setGrain(0)");
        await h.hook(MOVED);
        await h.hook("__paint.setTime(2)");
        return (await h.linearLuminance(0, 0, 480, 300)).y;
      } finally {
        await h.close();
      }
    };
    const maxDiff = (a: Float32Array, b: Float32Array) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);
    const roundHonest = await frame("?glint=off");
    const roundFault = await frame("?glint=off&fault=sea-glint-fixed");
    const glintHonest = await frame("");
    const glintFault = await frame("?fault=sea-glint-fixed");
    console.log(`no glint: ${maxDiff(roundHonest, roundFault)}; glint: ${maxDiff(glintHonest, glintFault)}`);
    expect(maxDiff(roundHonest, roundFault)).toBe(0);
    expect(maxDiff(glintHonest, glintFault)).toBeGreaterThan(1);
  });
});
