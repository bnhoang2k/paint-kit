// `ocean`: the open sea, analytic waves summed in the shade from the page's seed and its wind (64 at 10 m/s; Phase 4 Task 4; ocean/analytic.ts is
// the float64 twin, glsl/ocean.ts the shade chunk). It allocates nothing and draws no random number: the wave list is the
// shade's, from the seed uniform `uSeaSeed`, so `Painter.set({ seed })` changes it with no recompile. It writes nothing
// into the sheet, which the engine clears to a flat covered layer (height 0, coverage 1): the surface reaches the shade pass through `pkWater`
// (its shade chunk), so a material reads it at any point.
//
// The Tessendorf FFT grid in cascades this field first ran (Phase 4 Task 37, `waves: "fft"`) was removed on 2026-12-03:
// no bar ran it. Its options (`waves`, `patch`, `chop`, `cascades`, `size`) are not in the type and are not read.
import { analyticShadeGlsl } from "../glsl/ocean.js";
import { seaState } from "../ocean/analytic.js";
import { WIND_SPEED } from "../ocean/spectrum.js";
/** The sea's index of refraction in the report (plain data): the 1.33 `materials.water({ body })` sets its f0 from (materials/water.ts, `pkF0(1.33)`). */
export const OCEAN_IOR = 1.33;
const bad = (what, v) => {
    throw new RangeError(`paint-kit: fields.ocean ${what}, got ${String(v)}`);
};
export function ocean(opts) {
    const w = opts.wind;
    if (!w || !(Number.isFinite(w.speed) && w.speed >= WIND_SPEED.least && w.speed <= WIND_SPEED.most) || !Number.isFinite(w.heading))
        bad(`wind is { speed ${WIND_SPEED.least} to ${WIND_SPEED.most} (m/s), heading (radians) }`, JSON.stringify(w));
    if (!(Number.isFinite(opts.metres) && opts.metres > 0))
        bad("metres is metres per short side, above 0", opts.metres);
    const o = { settle: 2, ...opts };
    if (!(Number.isFinite(o.settle) && o.settle >= 0))
        bad("settle is seconds, 0 or above", o.settle);
    // The page's seed, given at init (ctx.seed); the shade reads it as `uSeaSeed`.
    let seed = 0;
    const sea = seaState(o.wind.speed);
    return {
        kind: "grown",
        writes: [],
        props: { ...opts },
        with: (p) => ocean({ ...opts, ...p }),
        init(_gl, ctx) {
            seed = ctx.seed;
            return { stateful: false, settleTicks: Math.round(o.settle * 60), draw() { }, resize() { }, dispose() { } };
        },
        shade: {
            glsl: analyticShadeGlsl(sea.first),
            uniforms: { uSeaMetres: o.metres, uSeaWind: [Math.cos(o.wind.heading), Math.sin(o.wind.heading)], uSeaSteep: [sea.coarse, sea.fine] },
            frame: () => ({ uSeaSeed: seed }),
        },
        // No grid: the report holds the options and the seed (types.ts FieldReport says so).
        report: () => ({ kind: "ocean", seed, ior: OCEAN_IOR, metres: o.metres, wind: { ...o.wind } }),
    };
}
