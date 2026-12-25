import { RELIGHT_T, json } from "./ctx.js";
/** The grid the sea's slope is read on: `n` x `n` cell centres over a square `side` metres on a side; the footprint is `foot` metres. */
export const SEA_RELIEF = { n: 16, side: 200, foot: 1e-4 };
/** The grid's points in sheet units, for a sea of `metres` per sheet unit. */
export function seaReliefPoints(metres) {
    const { n, side } = SEA_RELIEF;
    const out = [];
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++)
            out.push([(((i + 0.5) / n - 0.5) * side) / metres, (((j + 0.5) / n - 0.5) * side) / metres]);
    return out;
}
/** The root-mean-square slope of probe rows: sqrt(mean of sx^2 + sy^2). NaN for no rows. */
export function rmsSlope(rows) {
    if (!rows.length)
        return NaN;
    return Math.sqrt(rows.reduce((s, r) => s + r.slope[0] * r.slope[0] + r.slope[1] * r.slope[1], 0) / rows.length);
}
/**
 * The page's sea relief at paint time `t`: the rms slope, or `null` when the page has an ocean field the probe cannot read
 * (no float render targets), or `undefined` when the page has no ocean field. The probe puts the page's own time back
 * (paint.ts `waterProbe`).
 */
export async function readSeaSlope(c, t = c.t ?? RELIGHT_T) {
    const reports = await c.h.hook("__paint.fields ? __paint.fields() : []");
    const sea = reports.find((f) => f.kind === "ocean");
    if (!sea || sea.kind !== "ocean")
        return undefined;
    const q = seaReliefPoints(sea.metres);
    const foot = SEA_RELIEF.foot / sea.metres;
    const rows = await c.h.hook(`__paint.waterProbe(${json(q)}, ${json(t)}, [${foot}, 0, 0, ${foot}])`);
    return rows ? rmsSlope(rows) : null;
}
