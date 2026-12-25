// The relief law's reading of a sea (Phase 4 Task 4b, plan Decision 6). A sea's sheet is flat: the waves live in the
// water function, not in the height map `__paint.sheet()` gives, so the sheet's height range reads 0 and the relief law's
// floor (`relight.minRelief`) would fail a sea whatever its waves. A page with an ocean field reads the sea's own relief
// instead: the root-mean-square slope of the sea over a 16 x 16 grid of one 200 m square (cell centres, about the
// origin), read through `__paint.waterProbe` at the page's paint time with a footprint of 1e-4 m, far under every wave
// (the same footprint the ocean law reads with, SEA_FOOT), so the slope is the waves' own and no filter has taken any.
// The probe's slope is the metres of height per metre along the sheet, no unit; the root is over both axes,
// sqrt(mean over the grid of sx^2 + sy^2). Over `relight.minSeaSlope` the sea has relief; the rest of the relief verdict
// (the frame change over `relight.reliefDiff`, the raw floor) is unchanged.
import type { FieldReport } from "../../engine/types.ts";
import { RELIGHT_T, json, type Ctx } from "./ctx.ts";

/** The grid the sea's slope is read on: `n` x `n` cell centres over a square `side` metres on a side; the footprint is `foot` metres. */
export const SEA_RELIEF = { n: 16, side: 200, foot: 1e-4 } as const;

/** The grid's points in sheet units, for a sea of `metres` per sheet unit. */
export function seaReliefPoints(metres: number): [number, number][] {
  const { n, side } = SEA_RELIEF;
  const out: [number, number][] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push([(((i + 0.5) / n - 0.5) * side) / metres, (((j + 0.5) / n - 0.5) * side) / metres]);
  return out;
}

/** The root-mean-square slope of probe rows: sqrt(mean of sx^2 + sy^2). NaN for no rows. */
export function rmsSlope(rows: readonly { slope: readonly [number, number] }[]): number {
  if (!rows.length) return NaN;
  return Math.sqrt(rows.reduce((s, r) => s + r.slope[0] * r.slope[0] + r.slope[1] * r.slope[1], 0) / rows.length);
}

/**
 * The page's sea relief at paint time `t`: the rms slope, or `null` when the page has an ocean field the probe cannot read
 * (no float render targets), or `undefined` when the page has no ocean field. The probe puts the page's own time back
 * (paint.ts `waterProbe`).
 */
export async function readSeaSlope(c: Ctx, t: number = c.t ?? RELIGHT_T): Promise<number | null | undefined> {
  const reports = await c.h.hook<FieldReport[]>("__paint.fields ? __paint.fields() : []");
  const sea = reports.find((f) => f.kind === "ocean");
  if (!sea || sea.kind !== "ocean") return undefined;
  const q = seaReliefPoints(sea.metres);
  const foot = SEA_RELIEF.foot / sea.metres;
  const rows = await c.h.hook<{ slope: [number, number] }[] | null>(`__paint.waterProbe(${json(q)}, ${json(t)}, [${foot}, 0, 0, ${foot}])`);
  return rows ? rmsSlope(rows) : null;
}
