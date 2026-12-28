// The absorb law (Phase 4 Task 10; spec, "Laws, checks and faults", `absorb`, and Behavior 19, "pool water takes red
// first with depth; at no depth the floor shows its own colour"). No light or material declares it: it needs a floor
// whose depth changes, which the page decides, so a bar lists it in bar.json.
//
// Reading (`readAbsorb`), on the page frozen at relight's time, text hidden, the finish's grain at 0 (it is added to
// lightness, so it would bend each point's ratio), and the sky at `mirror: 0` when a surround is on: the ratio below
// assumes every light term scales with the floor's colour, and the sky's reflection does not (Task 11), so the law
// must read with it off (or on a page with no sky):
// - the material is the first that absorbs (`__paint.materials()` reports `absorb`: `materials.water` with `absorb`),
//   the field the first water field (`__paint.fields()`, kind "water"), whose `depths` give the depth (short-side units)
//   of what the eye meets straight down at the `__paint.sheet()` grid points (64 x 64, rows from the bottom up);
// - the loss alone: per grid point and channel, the frame's linear value over the same frame with the material's absorb
//   off (`setMaterial(i, { absorb: null })`). The floor's own tone and the lights are in both frames, so the ratio is
//   the light the water keeps along its path, ln(ratio) = -k x path (Beer-Lambert);
// - the read set: grid points on fully covered texels with no ink, at the frame pixel the point is the centre of (rows
//   flipped, the frame's rows run down), whose channels are above 0 and under the finish's shoulder (finish.ts
//   `_shoulder`, knee 0.8 linear: over it a frame is no longer linear) in both frames;
// - per channel, the least-squares line of ln(ratio) on depth: its intercept a (ln at no depth), its slope b (per
//   short side of depth), its residual rms and the spread (standard deviation) of ln(ratio) over the set;
// - the floor tone: the mean linear colour of the frame with absorb off over the set.
// Partial when no material absorbs, the page has no water field or its depths are empty (no WebGL2), fewer than
// MIN_SET_PX grid points are read, or the depths read spread under DEPTH_SPREAD_MIN (a flat floor: no depth spread to
// read, as on bar 05 at the gate's time).
//
// Verdict (`absorbVerdict`): (a) every channel falls (a slope at or over 0 fails, naming the channel), and each
// channel's ln(ratio) falls along its line: the residual rms over the spread
// (0 a perfect line, 1 a line that explains nothing; 1 when ln(ratio) does not vary at all, so there is no fall to fit),
// worst channel, is under `relight.absorbFit`; and red falls fastest: the steeper of green's and blue's slopes over red's
// is under `relight.absorbOrder` (red must fall: a red slope at or over 0 fails). (b) At no depth the floor shows its own
// colour: the floor tone times exp(a) per channel (the lines' colour at depth 0) is within `relight.absorbShallow` of the
// floor tone, as an OKLab distance.
import { linearToOklab, type Vec3 } from "../../engine/palette.ts";
import type { FieldReport } from "../../engine/types.ts";
import { round } from "../frames.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lawVerdict, fitLine, LIN8, MIN_SET_PX, restore, setMaterial, SHOULDER_KNEE, surroundLight, type Ctx, type LawResult, lawSchemeReading } from "./ctx.ts";

/**
 * The least spread (standard deviation) of the depths read, short-side units, for the law to fit a line. Builder (set
 * before any reading): a floor flat to 0.02 of the short side. On a pool 3 m across the short side that is 6 cm of
 * depth, over which red, pure water's steepest channel (0.2665 /m), keeps all but 2 x 0.06 x 0.2665 = 3% of its light,
 * about two 8-bit steps at a mid tone: a fit would read the steps, not the absorption.
 */
export const DEPTH_SPREAD_MIN = 0.02;

/** One channel's line of ln(ratio) on depth: intercept, slope per short side of depth, residual rms, and ln's spread. */
export type AbsorbLine = { a: number; b: number; rms: number; spread: number };

/** The absorb law's reading; `notRead` when it cannot read. */
export type AbsorbReading =
  | { notRead: string }
  | {
      material: number;
      field: number;
      /** The field's metres per short side. */
      metres: number;
      /** The read set's size (grid points), and its depths' spread, least and most. */
      px: number;
      depthSpread: number;
      depthMin: number;
      depthMax: number;
      /** Red, green and blue's lines. */
      lines: [AbsorbLine, AbsorbLine, AbsorbLine];
      /** The floor tone: the mean linear colour with absorb off over the set. */
      floor: Vec3;
    };

export type AbsorbLimits = { fit: number; order: number; shallow: number };

const CH = ["red", "green", "blue"] as const;

/** The numbers the verdict judges: (a)'s worst fit and each channel's, its order (null: red does not fall), (b)'s distance. */
export function absorbNumbers(r: Exclude<AbsorbReading, { notRead: string }>): { fit: number; fits: number[]; order: number | null; shallow: number } {
  const fits = r.lines.map((l) => (l.spread > 0 ? l.rms / l.spread : 1));
  const [R, G, B] = r.lines;
  const order = R.b < 0 ? Math.min(G.b, B.b) / R.b : null;
  const lab = (c: Vec3) => linearToOklab(c);
  const f = lab(r.floor);
  const g = lab(r.floor.map((v, k) => v * Math.exp(r.lines[k]!.a)) as Vec3);
  const shallow = Math.hypot(f[0] - g[0], f[1] - g[1], f[2] - g[2]);
  return { fit: Math.max(...fits), fits, order, shallow };
}

/** The measured keys of a reading (none when it was not read). */
export function absorbMeasured(r: AbsorbReading): Record<string, number> {
  if ("notRead" in r) return {};
  const n = absorbNumbers(r);
  return {
    "absorb.fit": n.fit,
    ...(n.order === null ? {} : { "absorb.order": n.order }),
    "absorb.shallow": n.shallow,
    "absorb.fitR": n.fits[0]!,
    "absorb.fitG": n.fits[1]!,
    "absorb.fitB": n.fits[2]!,
    "absorb.slopeR": r.lines[0].b,
    "absorb.slopeG": r.lines[1].b,
    "absorb.slopeB": r.lines[2].b,
    "absorb.px": r.px,
    "absorb.depthSpread": r.depthSpread,
  };
}

/** The absorb law's verdict: (a) and (b), each named in the line; a fail outranks a partial. */
export function absorbVerdict(r: AbsorbReading, lim: AbsorbLimits): LawResult {
  if ("notRead" in r) return { status: "partial", line: `absorb PARTIAL (${r.notRead})`, measured: {} };
  const n = absorbNumbers(r);
  const where = `over ${r.px} grid points, depth ${round(r.depthMin, 3)} to ${round(r.depthMax, 3)} short sides (spread ${round(r.depthSpread, 3)}), ${round(r.metres, 3)} m per short side`;
  const fitText = `ln of each linear channel with absorb over without, on depth, leaves a residual rms of ${n.fits.map((v, k) => `${CH[k]} ${round(v, 3)}`).join(", ")} of its spread`;
  const fitOk = n.fit < lim.fit;
  const slopes = `red falls ${round(-r.lines[0].b, 4)}, green ${round(-r.lines[1].b, 4)} and blue ${round(-r.lines[2].b, 4)} in ln per short side of depth`;
  const orderOk = n.order !== null && n.order < lim.order;
  const orderText = n.order === null ? `${slopes}: red does not fall` : `${slopes}: the steeper of green and blue is ${round(n.order, 3)} of red's`;
  // Each channel must fall: a slope at or over 0 is a channel the water does not take (the edge is 0, no limit).
  const rising = r.lines.flatMap((l, k) => (l.b >= 0 ? [CH[k]] : []));
  const fallOk = rising.length === 0;
  const a = fallOk && fitOk && orderOk
    ? { status: "pass" as const, text: `${fitText}, under ${lim.fit}; ${orderText}, under ${lim.order} (${where})` }
    : {
        status: "fail" as const,
        text: [
          fitOk ? null : `the channels do not fall with depth along a line: ${fitText}, not under ${lim.fit}`,
          fallOk ? null : `${rising.join(" and ")} ${rising.length > 1 ? "do" : "does"} not fall with depth: ${slopes}`,
          orderOk ? null : `red does not fall fastest: ${orderText}${n.order === null ? "" : `, not under ${lim.order}`}`,
        ].filter(Boolean).join(", and ") + ` (${where})`,
      };
  const kept = r.lines.map((l) => round(Math.exp(l.a), 4)).join(", ");
  const bText = `at no depth the lines keep ${kept} of the floor's own light in red, green and blue, ${round(n.shallow, 4)} from the floor tone in OKLab`;
  const b = n.shallow < lim.shallow ? { status: "pass" as const, text: `${bText}, under ${lim.shallow}` } : { status: "fail" as const, text: `the floor does not show its own colour at no depth: ${bText}, not under ${lim.shallow}` };
  return lawVerdict("absorb", [{ tag: "a", ...a }, { tag: "b", ...b }], absorbMeasured(r), { a: ["absorbFit", "absorbOrder"], b: ["absorbShallow"] }, r);
}

/** Each channel's line of `ys[k]` on `xs`, with its residual rms and the spread of `ys[k]`. */
export function absorbLines(xs: ArrayLike<number>, ys: [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>]): [AbsorbLine, AbsorbLine, AbsorbLine] {
  return ys.map((y) => {
    const L = fitLine(xs, y);
    let rr = 0;
    let ss = 0;
    for (let i = 0; i < xs.length; i++) {
      rr += (y[i]! - L.a - L.b * xs[i]!) ** 2;
      ss += (y[i]! - L.meanY) ** 2;
    }
    const n = xs.length || 1;
    return { a: L.a, b: L.b, rms: Math.sqrt(rr / n), spread: Math.sqrt(ss / n) };
  }) as [AbsorbLine, AbsorbLine, AbsorbLine];
}

type WaterReport = Extract<FieldReport, { kind: "water" }>;

/** The absorb law's reading on an open page (header). Puts the material and the grain back. */
export async function readAbsorb(c: Ctx): Promise<AbsorbReading> {
  const mats = await c.h.hook<{ absorb?: true }[]>("__paint.materials()");
  const mi = mats.findIndex((m) => m.absorb === true);
  if (mi < 0) return { notRead: "no material absorbs (materials.water with absorb), so there is no depth absorption to read" };
  const reports = await c.h.hook<FieldReport[]>("__paint.fields ? __paint.fields() : []");
  const fi = reports.findIndex((f) => f.kind === "water");
  if (fi < 0) return { notRead: "the page has no water field (fields.water), so it has no depths to read" };
  const pool = reports[fi] as WaterReport;
  if (!pool.depths.length) return { notRead: "the water field reports no depths (the page draws without WebGL2)" };
  const grain = await c.h.hook<number>("__paint.grain()");
  try {
    await c.h.hook("__paint.setGrain(0)");
    const sheet = await c.h.hook<{ ink: number[]; coverage: number[] }>("(() => { const s = __paint.sheet(); return { ink: s.ink, coverage: s.coverage }; })()");
    const sky = surroundLight(c);
    if (sky >= 0) await c.h.hook(`__paint.setLight(${sky}, { mirror: 0 })`);
    const on = await c.h.shot();
    await setMaterial(c, mi, { absorb: null });
    const off = await c.h.shot();
    const full = c.th("relight.fullCoverage");
    const G = Math.round(Math.sqrt(pool.depths.length));
    const xs: number[] = [];
    const ys: [number[], number[], number[]] = [[], [], []];
    const floor: Vec3 = [0, 0, 0];
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const t = j * G + i;
        if (!(sheet.coverage[t]! >= full) || sheet.ink[t]! > 0) continue;
        const x = Math.floor(((i + 0.5) / G) * on.w);
        const y = on.h - 1 - Math.floor(((j + 0.5) / G) * on.h);
        const p = (y * on.w + x) * 4;
        const vOn = [0, 1, 2].map((k) => LIN8[on.data[p + k]!]!);
        const vOff = [0, 1, 2].map((k) => LIN8[off.data[p + k]!]!);
        if (![...vOn, ...vOff].every((v) => v > 0 && v <= SHOULDER_KNEE)) continue;
        xs.push(pool.depths[t]!);
        for (let k = 0; k < 3; k++) {
          ys[k]!.push(Math.log(vOn[k]! / vOff[k]!));
          floor[k] = floor[k]! + vOff[k]!;
        }
      }
    if (xs.length < MIN_SET_PX) return { notRead: `${xs.length} grid points are read (fully covered, no ink, every channel above 0 and under the finish's shoulder with absorb on and off), under ${MIN_SET_PX}` };
    const depthSpread = fitLine(xs, xs).spread;
    if (depthSpread < DEPTH_SPREAD_MIN) return { notRead: `the depths read spread ${round(depthSpread, 4)} short sides over ${xs.length} grid points, under ${DEPTH_SPREAD_MIN}: the floor is flat, so there is no depth spread to read` };
    return {
      material: mi,
      field: fi,
      metres: pool.metres ?? NaN,
      px: xs.length,
      depthSpread,
      depthMin: Math.min(...xs),
      depthMax: Math.max(...xs),
      lines: absorbLines(xs, ys),
      floor: floor.map((v) => v / xs.length) as Vec3,
    };
  } finally {
    await c.h.hook(`__paint.setGrain(${JSON.stringify(grain)})`);
    await restore(c);
  }
}

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function absorb(c: Ctx): Promise<LawResult> {
  return absorbVerdict(await readAbsorb(c), { fit: c.th("relight.absorbFit"), order: c.th("relight.absorbOrder"), shallow: c.th("relight.absorbShallow") });
}

/** The absorb law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function absorbSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<AbsorbReading> {
  return lawSchemeReading("absorb", target, opts, scheme, readAbsorb);
}
