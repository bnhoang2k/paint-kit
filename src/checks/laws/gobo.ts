// The gobo law (Phase 4 Task 8; spec, "Laws, checks and faults", `gobo`, and Behavior 18, "a gobo's pattern moves when
// the key moves, by the amount its height gives, and it masks the key only"). `lights.key` declares it when it has a
// `gobo` option, as it declares `shadow` only with a `shadow` option.
//
// Reading (`readGobo`), on the page frozen at relight's time, text hidden, the finish's grain at 0 (it is added to
// lightness, so it would bend each pixel's ratio), and the sky (if any) at `mirror: 0` so its reflection is not read:
// - the light is the first that is on and has a `gobo` option (`props.gobo` an object). The gobo alone is the frame
//   with it over the frame with `setLight(i, { gobo: null })`, per pixel in linear luminance (R = Y_on / Y_off), at the
//   light's two test positions (`moveLight(i, 0)` and `moveLight(i, 1)`);
// - the read set: the frame's pixels on fully covered texels with no ink whose frame without the gobo is not black;
// - the pattern's dark and lit parts, at test position 0: m = the light's own share with the gobo over its share
//   without it ((Y_on - Y_on0) / (Y_off - Y_off0), the 0 frames with the light at level 0); dark where m < 0.5, lit
//   where m >= 0.5. Under MIN_SET_PX pixels in either part the pattern does not show and the law is partial;
// - (a) the measured slide: the peak of the cross-correlation of R at position 0 with R at position 1 (each less its
//   mean over the read set, 0 off it), found on an 8 x 8 box-averaged copy over every shift up to half the frame, then
//   at full resolution within 10 px of that, then to a fraction of a pixel by a parabola through the peak and its two
//   neighbours on each axis (`peakShift`, in ctx.ts). The oracle's slide is `goboShift(height, dirA, dirB)` (src/engine/glsl/gobo.ts)
//   for the light's directions as drawn at the two positions (`__paint.lights()`), in short-side units, x right and y
//   up; one short-side unit is the frame's short side in pixels, and a frame's rows run down, so its y is flipped. The
//   reading is the distance between the two slides, in short-side units. Partial when the page is tilted (the sheet is
//   turned, so a slide on it is not a slide in the frame) or the oracle's slide is over half the frame on an axis (the
//   search does not reach it);
// - (b) the sky's fill in the dark part: the frame with the gobo minus the same with the sky at `fill: 0` (the light's
//   own term cancels), summed in linear luminance over the dark part, over the same sum with `gobo: null` and the light
//   at level 0 (the sky's fill with nothing masking it). Only the dark part's pixels under the finish's shoulder in all
//   four frames are read (over it a frame is not linear). Partial when no sky (a surround) is on, or fewer than
//   MIN_SET_PX pixels are left;
// - (c) the pattern with the light at level 0: R0 = Y_on0 / Y_off0, its spread (standard deviation over the read set)
//   as a share of R's spread at position 0 with the light on. A gobo that masks the light only leaves the two frames
//   alike, so R0 is 1 everywhere.
//
// Verdict (`goboVerdict`): (a) the measured slide is within `relight.goboShift` of the oracle's (partial when the
// oracle's slide is itself no longer than that: a slide could not be told from none); (b) the dark part keeps over
// `relight.goboFill` of the unshadowed fill; (c) the spread share with the light at level 0 is under `relight.goboGone`.
import { isBare, readSheet, texelOf } from "./surface.ts";
import { goboShift } from "../../engine/glsl/gobo.ts";
import type { Vec3 } from "../../engine/palette.ts";
import { lightOn } from "../../engine/types.ts";
import { round } from "../frames.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lawVerdict, json, LIN8, MIN_SET_PX, peakShift, restore, SHOULDER_KNEE, surroundLight, type Ctx, type LawResult, lawSchemeReading, type LawPart } from "./ctx.ts";

/** The gobo law's reading; `notRead` when it cannot read (no gobo on, a tilted page, no pattern in the frame). */
export type GoboReading =
  | { notRead: string }
  | {
      light: number;
      /** The gobo's declared height, short-side units. */
      height: number;
      /** One short-side unit in frame pixels (the frame's short side). */
      short: number;
      /** The light's directions as drawn at test positions 0 and 1. */
      dirA: Vec3;
      dirB: Vec3;
      /** The oracle's slide and the measured one, frame pixels (x right, y down). */
      expected: [number, number];
      measured: [number, number];
      /** The read set, and its dark (m < 0.5) and lit parts at position 0. */
      px: number;
      darkPx: number;
      litPx: number;
      /** (b): the sky's fill on the dark part with the gobo and with nothing masking it, or why it is not read. */
      fill: { shadowed: number; open: number; px: number } | { notRead: string };
      /** (c): R's spread with the light at level 0, and with it on (position 0). */
      spreadOff: number;
      spreadOn: number;
    };

export type GoboLimits = { shift: number; fill: number; gone: number };

/** The numbers the verdict judges: (a)'s error and the oracle's slide (short-side units), (b)'s share (null: not read), (c)'s share. */
export function goboNumbers(r: Exclude<GoboReading, { notRead: string }>): { error: number; slide: number; fill: number | null; gone: number } {
  const error = Math.hypot(r.measured[0] - r.expected[0], r.measured[1] - r.expected[1]) / r.short;
  const slide = Math.hypot(r.expected[0], r.expected[1]) / r.short;
  const fill = "notRead" in r.fill ? null : r.fill.open > 0 ? r.fill.shadowed / r.fill.open : 0;
  const gone = r.spreadOn > 0 ? r.spreadOff / r.spreadOn : 0;
  return { error, slide, fill, gone };
}

/** The measured keys of a reading (none when it was not read). */
export function goboMeasured(r: GoboReading): Record<string, number> {
  if ("notRead" in r) return {};
  const n = goboNumbers(r);
  return {
    "gobo.shift": n.error,
    "gobo.slide": n.slide,
    ...(n.fill === null ? {} : { "gobo.fill": n.fill }),
    "gobo.gone": n.gone,
    "gobo.darkPx": r.darkPx,
    "gobo.litPx": r.litPx,
  };
}

/** The gobo law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export function goboVerdict(r: GoboReading, lim: GoboLimits): LawResult {
  if ("notRead" in r) return { status: "partial", line: `gobo PARTIAL (${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  const n = goboNumbers(r);
  const v = (p: [number, number]) => `(${round(p[0], 1)}, ${round(p[1], 1)}) px`;
  // (a)
  const slid = `the pattern slid ${v(r.measured)} between the light's test positions, the oracle gives ${v(r.expected)} for height ${r.height} (${r.short} px a short-side unit)`;
  if (n.slide <= lim.shift) parts.push({ tag: "a", status: "partial", text: `the oracle's slide is ${round(n.slide, 4)} short-side units, not over ${lim.shift}, so a slide could not be told from none` });
  else
    parts.push(
      n.error < lim.shift
        ? { tag: "a", status: "pass", text: `${slid}: ${round(n.error, 4)} short-side units apart, under ${lim.shift}` }
        : { tag: "a", status: "fail", text: `the pattern does not slide as its height and the light's turn give: ${slid}: ${round(n.error, 4)} short-side units apart, not under ${lim.shift}` },
    );
  // (b)
  if ("notRead" in r.fill) parts.push({ tag: "b", status: "partial", text: r.fill.notRead });
  else {
    const t = `the ${r.fill.px} px of the pattern's dark part keep ${round(n.fill!, 4)} of the sky's unshadowed fill`;
    parts.push(n.fill! > lim.fill ? { tag: "b", status: "pass", text: `${t}, over ${lim.fill}` } : { tag: "b", status: "fail", text: `the gobo masks the sky's fill too: ${t}, not over ${lim.fill}` });
  }
  // (c)
  const t = `with the light at level 0 the gobo alone spreads ${round(r.spreadOff, 5)}, ${round(n.gone, 4)} of its ${round(r.spreadOn, 4)} with the light on`;
  parts.push(n.gone < lim.gone ? { tag: "c", status: "pass", text: `${t}, under ${lim.gone}` } : { tag: "c", status: "fail", text: `the pattern shows with its light off: ${t}, not under ${lim.gone}` });
  return lawVerdict("gobo", parts, goboMeasured(r), { a: ["goboShift"], b: ["goboFill"], c: ["goboGone"] });
}

const W3 = [0.2126, 0.7152, 0.0722];
const yOf = (f: Rgba, p: number) => W3[0]! * LIN8[f.data[p * 4]!]! + W3[1]! * LIN8[f.data[p * 4 + 1]!]! + W3[2]! * LIN8[f.data[p * 4 + 2]!]!;
const overKnee = (f: Rgba, p: number) => LIN8[f.data[p * 4]!]! > SHOULDER_KNEE || LIN8[f.data[p * 4 + 1]!]! > SHOULDER_KNEE || LIN8[f.data[p * 4 + 2]!]! > SHOULDER_KNEE;

/** The ratio map on/off over the set, less its mean there, 0 off it; and its spread (standard deviation) over the set. */
function ratioMap(on: Rgba, off: Rgba, set: Int32Array): { map: Float32Array; spread: number } {
  const r = new Float64Array(set.length);
  let sum = 0;
  for (let k = 0; k < set.length; k++) {
    r[k] = yOf(on, set[k]!) / yOf(off, set[k]!);
    sum += r[k]!;
  }
  const mean = set.length ? sum / set.length : 0;
  const map = new Float32Array(on.w * on.h);
  let ss = 0;
  for (let k = 0; k < set.length; k++) {
    const d = r[k]! - mean;
    map[set[k]!] = d;
    ss += d * d;
  }
  return { map, spread: set.length ? Math.sqrt(ss / set.length) : 0 };
}

/** The index of the first light that has a gobo (a `gobo` option) and is on. */
export const goboLight = (c: Pick<Ctx, "lights">) => c.lights.findIndex((l) => typeof l.props["gobo"] === "object" && l.props["gobo"] !== null && lightOn(l));

/** The gobo law's reading on an open page (header). Puts every light and the grain back. */
export async function readGobo(c: Ctx): Promise<GoboReading> {
  const i = goboLight(c);
  if (i < 0) return { notRead: "no light with a gobo is on" };
  const height = Number((c.lights[i]!.props["gobo"] as Record<string, unknown>)["height"]);
  const tilt = await c.h.hook<[number, number]>("__paint.tilt()");
  if (tilt[0] !== 0 || tilt[1] !== 0) return { notRead: `the page is tilted (${json(tilt)}), so the pattern's slide on the sheet is not a slide in the frame` };
  const sky = surroundLight(c);
  const grain = await c.h.hook<number>("__paint.grain()");
  try {
    await c.h.hook("__paint.setGrain(0)");
    const skyAs = async (fill0: boolean) => {
      if (sky < 0) return;
      await c.h.hook(`__paint.setLight(${sky}, null)`);
      await c.h.hook(`__paint.setLight(${sky}, ${json(fill0 ? { mirror: 0, fill: 0 } : { mirror: 0 })})`);
    };
    const shotAt = async (step: 0 | 1, p: Record<string, unknown> | null, fill0 = false) => {
      await c.h.hook(`__paint.setLight(${i}, null)`);
      await c.h.hook(`__paint.moveLight(${i}, ${step})`);
      if (p) await c.h.hook(`__paint.setLight(${i}, ${json(p)})`);
      await skyAs(fill0);
      return c.h.shot();
    };
    const dirAt = async (step: 0 | 1) => {
      await c.h.hook(`__paint.setLight(${i}, null)`);
      await c.h.hook(`__paint.moveLight(${i}, ${step})`);
      return c.h.hook<Vec3>(`__paint.lights()[${i}].props.dir`);
    };
    const dirA = await dirAt(0);
    const dirB = await dirAt(1);
    const grid = await readSheet(c.h);
    const onA = await shotAt(0, null);
    const offA = await shotAt(0, { gobo: null });
    const on0 = await shotAt(0, { level: 0 });
    const off0 = await shotAt(0, { level: 0, gobo: null });
    const onB = await shotAt(1, null);
    const offB = await shotAt(1, { gobo: null });
    const fillOn = sky >= 0 ? await shotAt(0, null, true) : null;
    const fillOff0 = sky >= 0 ? await shotAt(0, { level: 0, gobo: null }, true) : null;
    const { w, h } = onA;
    const short = Math.min(w, h);
    const g = goboShift(height, dirA, dirB);
    const expected: [number, number] = [g[0] * short, -g[1] * short];
    if (Math.abs(expected[0]) > w / 2 || Math.abs(expected[1]) > h / 2)
      return { notRead: `the oracle's slide (${round(expected[0], 1)}, ${round(expected[1], 1)}) px is over half the ${w} x ${h} frame on an axis, past the search` };
    // The read set, and the dark and lit parts at position 0.
    const full = c.th("relight.fullCoverage");
    const texel = (p: number) => texelOf(grid, p, w, h);
    const set: number[] = [];
    const dark: number[] = [];
    let litPx = 0;
    for (let p = 0; p < w * h; p++) {
      const t = texel(p);
      if (!isBare(grid, t, full)) continue;
      if (!(yOf(offA, p) > 0 && yOf(offB, p) > 0 && yOf(off0, p) > 0)) continue;
      set.push(p);
      const own = yOf(offA, p) - yOf(off0, p);
      if (!(own > 0)) continue;
      if ((yOf(onA, p) - yOf(on0, p)) / own < 0.5) dark.push(p);
      else litPx++;
    }
    if (dark.length < MIN_SET_PX || litPx < MIN_SET_PX)
      return { notRead: `the pattern shows ${dark.length} dark and ${litPx} lit px at the light's first test position, under ${MIN_SET_PX} in one, so it has nothing to slide` };
    const S = Int32Array.from(set);
    const rA = ratioMap(onA, offA, S);
    const rB = ratioMap(onB, offB, S);
    const r0 = ratioMap(on0, off0, S);
    const measured = peakShift(rA.map, rB.map, w, h, w / 2, h / 2);
    // (b)
    let fill: { shadowed: number; open: number; px: number } | { notRead: string };
    if (!fillOn || !fillOff0) fill = { notRead: "no sky light (a surround) is on, so there is no fill to keep in the pattern's dark part" };
    else {
      let shadowed = 0;
      let openFill = 0;
      let px = 0;
      for (const p of dark) {
        if (overKnee(onA, p) || overKnee(fillOn, p) || overKnee(off0, p) || overKnee(fillOff0, p)) continue;
        px++;
        shadowed += yOf(onA, p) - yOf(fillOn, p);
        openFill += yOf(off0, p) - yOf(fillOff0, p);
      }
      fill = px < MIN_SET_PX ? { notRead: `${px} px of the pattern's dark part are under the finish's shoulder in every frame, under ${MIN_SET_PX}` } : { shadowed, open: openFill, px };
    }
    return { light: i, height, short, dirA, dirB, expected, measured, px: set.length, darkPx: dark.length, litPx, fill, spreadOff: r0.spread, spreadOn: rA.spread };
  } finally {
    await c.h.hook(`__paint.setGrain(${json(grain)})`);
    await restore(c);
  }
}

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function gobo(c: Ctx): Promise<LawResult> {
  return goboVerdict(await readGobo(c), { shift: c.th("relight.goboShift"), fill: c.th("relight.goboFill"), gone: c.th("relight.goboGone") });
}

/** The gobo law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function goboSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<GoboReading> {
  return lawSchemeReading("gobo", target, opts, scheme, readGobo);
}
