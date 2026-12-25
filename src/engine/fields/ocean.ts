// `ocean`: the open sea, 64 analytic waves summed in the shade from the page's seed (Phase 4 Task 4; ocean/analytic.ts is
// the float64 twin, glsl/ocean.ts the shade chunk). It allocates nothing and draws no random number: the wave list is the
// shade's, from the seed uniform `uSeaSeed`, so `Painter.set({ seed })` changes it with no recompile. It writes no relief
// into the sheet (the engine's cleared layer: height 0, coverage 1): the surface reaches the shade pass through `pkWater`
// (its shade chunk), so a material reads it at any point.
//
// The Tessendorf FFT grid in cascades this field first ran (Phase 4 Task 37, `waves: "fft"`) was removed on 2026-12-03:
// no bar ran it. Its options (`waves`, `patch`, `chop`, `cascades`, `size`) now throw, so a stale page is told.
import { analyticShadeGlsl } from "../glsl/ocean.ts";
import type { Wind } from "../ocean/spectrum.ts";
import type { Field } from "../types.ts";

export type OceanOptions = {
  wind: Wind;
  /** Metres per short side of the canvas. */
  metres: number;
  /** The settle time, seconds (default 2). */
  settle?: number;
};

/** The sea's index of refraction in the report (plain data): the 1.33 `materials.water({ body })` sets its f0 from (materials/water.ts, `pkF0(1.33)`). */
export const OCEAN_IOR = 1.33;

/** The FFT grid's options, removed with it on 2026-12-03. */
const REMOVED = ["waves", "patch", "chop", "cascades", "size"] as const;

const bad = (what: string, v: unknown): never => {
  throw new RangeError(`paint-kit: fields.ocean ${what}, got ${String(v)}`);
};

export function ocean(opts: OceanOptions): Field {
  const w = opts.wind;
  if (!w || !(Number.isFinite(w.speed) && w.speed > 0) || !Number.isFinite(w.heading)) bad("wind is { speed above 0 (m/s), heading (radians) }", JSON.stringify(w));
  if (!(Number.isFinite(opts.metres) && opts.metres > 0)) bad("metres is metres per short side, above 0", opts.metres);
  const gone = REMOVED.filter((k) => k in opts);
  if (gone.length) bad(`has no ${gone.join(", ")} (the FFT grid was removed: no bar ran it; the sea is the 64 analytic waves)`, JSON.stringify(gone.map((k) => (opts as Record<string, unknown>)[k])));
  const o: Required<OceanOptions> = { settle: 2, ...opts };
  if (!(Number.isFinite(o.settle) && o.settle >= 0)) bad("settle is seconds, 0 or above", o.settle);
  // The page's seed, given at init (ctx.seed); the shade reads it as `uSeaSeed`.
  let seed = 0;
  return {
    kind: "grown",
    writes: ["height", "coverage"],
    props: { ...opts },
    with: (p) => ocean({ ...opts, ...p } as OceanOptions),
    init(_gl, ctx) {
      seed = ctx.seed;
      return { stateful: false, settleTicks: Math.round(o.settle * 60), draw() {}, resize() {}, dispose() {} };
    },
    shade: {
      glsl: analyticShadeGlsl(),
      uniforms: { uSeaMetres: o.metres, uSeaWind: [Math.cos(o.wind.heading), Math.sin(o.wind.heading)] },
      frame: () => ({ uOceanOn: 1, uSeaSeed: seed }),
    },
    // No grid: the report holds the options and the seed (types.ts FieldReport says so).
    report: () => ({ kind: "ocean", seed, ior: OCEAN_IOR, metres: o.metres, wind: { ...o.wind } }),
  };
}
