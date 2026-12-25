// The headroom law (Phase 4 Task 16 part B; spec, "The `headroom` law" and "Laws, checks and faults", `headroom`, and
// Behaviors 3, 4 and 10: in linear output doubling a light's level doubles the light it adds, with no ceiling; the
// display output equals the linear output put through the finish; with no float buffers `headroom` reads partial). The
// paint-kit half of the research's `hdr-bloom`: it tests that light above white stays above 1.0 in the linear output,
// not bloom. `lights.sun` declares it (Task 25); until then a test page lists it in bar.json, and the law reads the
// page's key (else its lamp).
//
// Reading (`readHeadroom`), on the page frozen at relight's time, text hidden, the finish's grain at 0:
// - the light: the first light that declares headroom and is on, else the first key, else the first lamp that is on.
//   Its declared level L is `props.level`;
// - three frames, each read twice: with the light at level 0, at L and at 2L (`setLight(i, { level })`), the display
//   frame (a screenshot, rows top down, 8-bit) and the linear frame (`__paint.linear` over the whole viewport, the
//   shade pass drawn once in linear output, RGBA16F, premultiplied, rows top down as the screenshot's);
// - (a) per pixel, the light's own linear contribution (Rec. 709 luminance Y, on minus level 0) at 2L over that at L:
//   r = (Y2 - Y0) / (Y1 - Y0), at lit pixels (Y1 - Y0 above `litFloor`: k binary16 steps of the pixel's own total, with
//   k = 3 / `relight.headroomRatio`, so the rounding alone moves a lit pixel's r by at most the threshold over 1.5). The
//   reading is the largest |r - 2| over the lit pixels, raw: the half-float target's rounding is not taken off (the
//   owner, 2026-11-27), so it stays in the reading and the threshold's gap rule sits above it (thresholds.json
//   `relight.headroomRatio`);
// - (b) the brightest patch: the largest mean linear luminance of a PATCH x PATCH block of the linear frame at L;
// - (c) in each of the three frames, per pixel and channel, the linear frame laid over the ground token on the CPU
//   (premultiplied over: rgb + (1 - a) ground) and put through the finish on the CPU with grain 0 (`_shoulder`, then
//   `srgbEncode`, finish.ts; the dither is left to the bound) against the display frame, in 8-bit levels, less the
//   half-float rounding's effect after the finish. The reading is the largest over every pixel, channel and frame. On a
//   page whose halftone screen draws, only fully covered pixels (a = 1) are read: the display screens the colour already
//   mixed with the ground, so elsewhere it prints dots the linear frame does not hold (REFERENCE.md, `linear`).
// Partial when the linear read throws the named float-targets error (`LINEAR_NEEDS_FLOAT`: no float render targets,
// `?nofloat=1`, the 2D fallback; the line names it); any other error from the linear read fails the law with its
// message (an engine fault, such as an incomplete float target, is not a missing capability). Partial when no such light is on, when the light's level is not a number above 0, when the page's ground token is
// unset, or when fewer than MIN_SET_PX pixels are lit.
//
// Verdict (`headroomVerdict`): (a) the largest |r - 2| is under `relight.headroomRatio`; (b) for a light whose
// declared level is above white (L above WHITE, 1: spec, "a source that declares a level above white reads above
// 1.0"), the brightest patch reads above `relight.headroomAboveWhite` (one half-float step past 1.0); at level 1 or
// under, (b) is not judged and the line says "(b) not judged" with the level; (c) the largest finish difference is at
// or under `relight.headroomFinish`. A light whose contribution is 0 everywhere is partial (no lit pixel).
import { LINEAR_NEEDS_FLOAT } from "../../engine/hook.ts";
import type { Vec3 } from "../../engine/palette.ts";
import { lightOn } from "../../engine/types.ts";
import { round } from "../frames.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lawVerdict, json, MIN_SET_PX, restore, SHOULDER_KNEE, tokenColours, unsetLine, type Ctx, type LawResult, lawSchemeReading, type LawPart } from "./ctx.ts";

/**
 * The binary16 step (unit in the last place) at v, as IEEE 754 binary16 defines it: 2^(e - 10) for a normal value with
 * 2^e <= |v| < 2^(e + 1) (e from -14 to 15), and 2^-24 for a subnormal or zero (|v| < 2^-14). It is NaN for a value that is not finite.
 * Round to nearest stores a value off by at most half of it.
 */
export function halfStep(v: number): number {
  const a = Math.abs(v);
  if (!Number.isFinite(a)) return NaN;
  if (a < 2 ** -14) return 2 ** -24;
  return 2 ** (Math.min(Math.floor(Math.log2(a)), 15) - 10);
}

/**
 * The rounding bound behind the lit floor, in binary16 steps of the pixel's total. (a) combines three rounded reads:
 * with each read's luminance off by e0, e1, e2, and the light's true contribution doubling exactly (c2 = 2 c1),
 * r - 2 = (c2 + e2 - e0) / (c1 + e1 - e0) - 2 = (e2 + e0 - 2 e1) / c1', with c1' the share as read. Each |e| is at most half a
 * step s (round to nearest; s is the Rec. 709 weighting of each channel's step at its largest value over the three
 * frames, so the bound holds for every frame), so |e2 + e0 - 2 e1| <= (1 + 1 + 2) x s / 2 = 2 s: rounding alone moves r
 * by at most 2 s / c1'.
 */
export const ROUNDING_STEPS = 2;
/** The owner's 1.5x margin for every bound: honest rounding stays 1.5x inside `relight.headroomRatio` by construction. */
export const ROUNDING_MARGIN = 1.5;

/**
 * k, the lit floor in binary16 steps, from (a)'s threshold (read at run time, so the floor follows it): a share of
 * k steps lets rounding move r by at most ROUNDING_STEPS / k, and that must be at most the threshold over the margin,
 * so k = ROUNDING_STEPS x ROUNDING_MARGIN / ratio = 3 / ratio (34.48 at 0.087). The floor is the law's own resolution:
 * a pixel under it is one where the format cannot resolve r to the threshold.
 */
export function litSteps(ratio: number): number {
  return (ROUNDING_STEPS * ROUNDING_MARGIN) / ratio;
}

/**
 * The lit floor of one pixel: k binary16 steps of its own total, where `rgb` is each channel's largest linear value
 * (premultiplied, as stored) over the three frames, and the step is their Rec. 709 weighting. A pixel is lit when the
 * light's share (Y1 - Y0) is above it. Pure; (a) reads the pixels above it raw (the owner, 2026-11-27).
 */
export function litFloor(rgb: ArrayLike<number>, ratio: number): number {
  return litSteps(ratio) * (W709[0] * halfStep(rgb[0]!) + W709[1] * halfStep(rgb[1]!) + W709[2] * halfStep(rgb[2]!));
}

/** Each pixel's lit floor over three linear frames of one size (`litFloor` on each channel's largest |value|). */
export function litFloors(frames: readonly Lin[], ratio: number): Float64Array {
  const n = frames[0]!.w * frames[0]!.h;
  const out = new Float64Array(n);
  const rgb = [0, 0, 0];
  for (let p = 0; p < n; p++) {
    for (let k = 0; k < 3; k++) {
      let m = 0;
      for (const f of frames) m = Math.max(m, Math.abs(f.data[p * 4 + k]!));
      rgb[k] = m;
    }
    out[p] = litFloor(rgb, ratio);
  }
  return out;
}
/** (b)'s patch side in drawing-buffer px. Builder (set before any reading): about a 1 mm dot at 96 dpi, small enough to find a lamp's hot spot, large enough that one pixel does not decide it. */
export const PATCH = 8;
/**
 * White as a declared level (spec, "Light units": 1.0 is the token colour's reflectance under a key of level 1). It
 * decides only whether (b) is judged (a light declaring a level above it); (b)'s pass bound is the threshold
 * `relight.headroomAboveWhite`, and (c)'s is `relight.headroomFinish` (src/checks/thresholds.json, each with its why).
 */
export const WHITE = 1;
/** RGBA16F keeps 11 significant bits: a value's rounding is at most 2^-11 of it ((c) takes it off; (a) reads raw). */
const HALF = 2 ** -11;
const W709 = [0.2126, 0.7152, 0.0722] as const;

/** The headroom law's reading; `notRead` when it cannot read. */
export type HeadroomReading =
  | { notRead: string }
  /** The linear read threw an error other than the named float-targets one: the law fails with its message. */
  | { broken: string }
  | {
      light: number;
      id: string;
      /** The light's declared level, and whether it declares headroom itself (else bar.json lists the law). */
      level: number;
      declares: boolean;
      /** Lit pixels (a). */
      px: number;
      /** (a): the largest |r - 2| over lit pixels, raw; and r's least and largest, and the ratio of the sums. */
      ratio: number;
      ratioLeast: number;
      ratioMost: number;
      ratioSums: number;
      /** (b): the brightest patch's mean linear luminance at the level. */
      bright: number;
      /** (c): the largest finish difference in 8-bit levels, and the frame it was found in (the factor on L: 0, 1 or 2). */
      finish: number;
      finishAt: number;
      /** (c) read only fully covered pixels (the page's halftone screen draws). */
      screened: boolean;
    };

/** (a)'s `relight.headroomRatio`, (b)'s `relight.headroomAboveWhite`, (c)'s `relight.headroomFinish`. */
export type HeadroomLimits = { ratio: number; white: number; finish: number };

/** The measured keys of a reading (none when it was not read). */
export function headroomMeasured(r: HeadroomReading): Record<string, number> {
  if ("notRead" in r || "broken" in r) return {};
  return {
    "headroom.ratio": r.ratio,
    "headroom.ratioLeast": r.ratioLeast,
    "headroom.ratioMost": r.ratioMost,
    "headroom.ratioSums": r.ratioSums,
    "headroom.bright": r.bright,
    "headroom.finish": r.finish,
    "headroom.px": r.px,
    "headroom.level": r.level,
  };
}

/** The headroom law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export function headroomVerdict(r: HeadroomReading, lim: HeadroomLimits): LawResult {
  if ("notRead" in r) return { status: "partial", line: `headroom PARTIAL (${r.notRead})`, measured: {} };
  if ("broken" in r) return { status: "fail", line: `headroom FAIL (the linear read throws: ${r.broken})`, measured: {} };
  const who = `light ${r.light} (${r.id}${r.declares ? "" : ", listed in bar.json"}) at level ${r.level}`;
  const parts: LawPart[] = [];
  const a = `doubling ${who} multiplies its own linear light by ${round(r.ratioLeast, 4)} to ${round(r.ratioMost, 4)} over ${r.px} lit px (${round(r.ratioSums, 4)} summed): at worst ${round(r.ratio, 4)} from 2`;
  parts.push(r.ratio < lim.ratio ? { tag: "a", status: "pass", text: `${a}, under ${lim.ratio}` } : { tag: "a", status: "fail", text: `the light has a ceiling: ${a}, not under ${lim.ratio}` });
  const b = `its brightest ${PATCH} x ${PATCH} px patch reads ${round(r.bright, 4)} linear luminance`;
  if (!(r.level > WHITE)) parts.push({ tag: "b", status: "pass", text: `not judged: level ${r.level} is not above white (${WHITE}), so the light declares no light above white (${b})` });
  else parts.push(r.bright > lim.white ? { tag: "b", status: "pass", text: `${b}, above ${lim.white}` } : { tag: "b", status: "fail", text: `light above white does not stay above it: ${b}, not above ${lim.white}` });
  const c = `the display frame against the linear frame put through the finish (grain 0) differs by at most ${round(r.finish, 3)} 8-bit levels (at level ${r.finishAt} x ${r.level}${r.screened ? ", fully covered px only: the halftone screen draws" : ""})`;
  parts.push(r.finish <= lim.finish ? { tag: "c", status: "pass", text: `${c}, within ${lim.finish}` } : { tag: "c", status: "fail", text: `the display is not the linear output's finish: ${c}, over ${lim.finish}` });
  return lawVerdict("headroom", parts, headroomMeasured(r), { a: ["headroomRatio"], b: ["headroomAboveWhite"], c: ["headroomFinish"] });
}

/** The light the law reads: the first that declares headroom and is on, else the first key, else the first lamp that is on; -1 when none. */
export function headroomLight(c: Pick<Ctx, "lights">): number {
  const own = c.lights.findIndex((l) => l.laws.includes("headroom") && lightOn(l));
  if (own >= 0) return own;
  const key = c.lights.findIndex((l) => l.id === "key" && lightOn(l));
  return key >= 0 ? key : c.lights.findIndex((l) => l.id === "lamp" && lightOn(l));
}

/** sRGB encode and the finish's shoulder (finish.ts `srgbEncode`, `_shoulder`), on the CPU. */
export const encode = (c: number) => (c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
export const shoulder = (c: number) => Math.min(c, SHOULDER_KNEE) + (1 - SHOULDER_KNEE) * (1 - Math.exp(-Math.max(c - SHOULDER_KNEE, 0) / (1 - SHOULDER_KNEE)));
/** The CPU finish with grain 0 and no dither, in 8-bit levels. */
export const finish8 = (c: number) => 255 * encode(shoulder(Math.max(c, 0)));

type Lin = { w: number; h: number; data: Float32Array };

/** Each pixel's Rec. 709 luminance of a linear frame. */
export function luminance(f: Lin): Float64Array {
  const y = new Float64Array(f.w * f.h);
  for (let p = 0; p < y.length; p++) y[p] = W709[0] * f.data[p * 4]! + W709[1] * f.data[p * 4 + 1]! + W709[2] * f.data[p * 4 + 2]!;
  return y;
}

/** (a) from the luminance at level 0, L and 2L: the largest |r - 2| (raw, the rounding left in), r's range and the ratio of the sums, over lit pixels (the share above each pixel's `floor`, `litFloors`). */
export function ratioOf(y0: ArrayLike<number>, y1: ArrayLike<number>, y2: ArrayLike<number>, floor: ArrayLike<number>): { px: number; ratio: number; least: number; most: number; sums: number } {
  let px = 0;
  let worst = 0;
  let least = Infinity;
  let most = -Infinity;
  let s1 = 0;
  let s2 = 0;
  for (let p = 0; p < y0.length; p++) {
    const c1 = y1[p]! - y0[p]!;
    if (!(c1 > floor[p]!)) continue;
    const c2 = y2[p]! - y0[p]!;
    px++;
    s1 += c1;
    s2 += c2;
    const r = c2 / c1;
    least = Math.min(least, r);
    most = Math.max(most, r);
    worst = Math.max(worst, Math.abs(r - 2));
  }
  return { px, ratio: worst, least, most, sums: s1 > 0 ? s2 / s1 : 0 };
}

/** (b): the largest mean luminance of a PATCH x PATCH block (whole blocks only). */
export function brightestPatch(y: ArrayLike<number>, w: number, h: number): number {
  let best = -Infinity;
  for (let by = 0; by + PATCH <= h; by += PATCH)
    for (let bx = 0; bx + PATCH <= w; bx += PATCH) {
      let s = 0;
      for (let yy = by; yy < by + PATCH; yy++) for (let xx = bx; xx < bx + PATCH; xx++) s += y[yy * w + xx]!;
      best = Math.max(best, s / (PATCH * PATCH));
    }
  return best;
}

/**
 * (c) on one frame: the largest |finish(linear over ground) - display| in 8-bit levels, less the half-float rounding's
 * effect; with `coveredOnly`, a = 1 pixels only. The premultiplied-over step (`(1 - a) * ground`, ground from the
 * page's CSS token) and the screened path (`coveredOnly`) are proven by unit rows only: both test pages are a fully
 * covered matte with no screen. A page with bare ground that lists headroom (lights.sun, Task 25) runs them on a page.
 */
export function finishDiff(lin: Lin, shot: Rgba, ground: Vec3, coveredOnly: boolean): number {
  let worst = 0;
  for (let p = 0; p < lin.w * lin.h; p++) {
    const a = lin.data[p * 4 + 3]!;
    if (coveredOnly && a < 1) continue;
    for (let k = 0; k < 3; k++) {
      const over = lin.data[p * 4 + k]! + (1 - a) * ground[k]!;
      const v = finish8(over);
      const slack = Math.abs(finish8(over * (1 + HALF)) - v);
      worst = Math.max(worst, Math.abs(v - shot.data[p * 4 + k]!) - slack);
    }
  }
  return worst;
}

/**
 * What a throw from the linear read makes of the reading: partial on the named float-targets error only (no float
 * render targets is a missing capability); any other error (an incomplete float target, a hook TypeError) breaks the
 * law, which fails with the error's first line.
 */
export function linearReadError(e: unknown): { notRead: string } | { broken: string } {
  const first = (e instanceof Error ? e.message : String(e)).split("\n")[0]!;
  if (first.includes(LINEAR_NEEDS_FLOAT)) return { notRead: `the linear read throws: ${LINEAR_NEEDS_FLOAT}` };
  return { broken: first.replace(/^.*?(paint-kit: )/, "$1") };
}

/** The headroom law's reading on an open page (header). Puts the light and the grain back. */
export async function readHeadroom(c: Ctx): Promise<HeadroomReading> {
  const i = headroomLight(c);
  if (i < 0) return { notRead: "no light that declares headroom, and no key or lamp, is on" };
  const L = c.lights[i]!;
  const level = L.props["level"];
  if (typeof level !== "number" || !(level > 0)) return { notRead: `light ${i}'s level is ${json(level)}, not a number above 0` };
  const tok = await tokenColours(c);
  if ("unset" in tok) return { notRead: `${unsetLine(tok.unset)}, so the ground the linear frame is laid over is unknown` };
  const ground = tok.colours[0]!;
  const grain = await c.h.hook<number>("__paint.grain()");
  try {
    await c.h.hook("__paint.setGrain(0)");
    const screened = await c.h.hook<boolean>("__paint.screen ? __paint.screen() : false");
    const [vw, vh] = await c.h.hook<[number, number]>("[innerWidth, innerHeight]");
    const frames: { lin: Lin; shot: Rgba; y: Float64Array }[] = [];
    for (const f of [0, 1, 2]) {
      await c.h.hook(`__paint.setLight(${i}, ${json({ level: f * level })})`);
      let lin: Lin;
      try {
        lin = await c.h.linear(0, 0, vw, vh);
      } catch (e) {
        return linearReadError(e);
      }
      const shot = await c.h.shot();
      if (lin.w !== shot.w || lin.h !== shot.h) return { notRead: `the linear frame is ${lin.w} x ${lin.h} and the display frame ${shot.w} x ${shot.h}, so their pixels do not pair` };
      frames.push({ lin, shot, y: luminance(lin) });
    }
    const [f0, f1, f2] = frames as [(typeof frames)[0], (typeof frames)[0], (typeof frames)[0]];
    const ratioLimit = c.th("relight.headroomRatio");
    const a = ratioOf(f0.y, f1.y, f2.y, litFloors(frames.map((f) => f.lin), ratioLimit));
    if (a.px < MIN_SET_PX) return { notRead: `${a.px} px are lit by light ${i} above ${round(litSteps(ratioLimit), 2)} binary16 steps of their own total, under ${MIN_SET_PX}` };
    let finish = -Infinity;
    let finishAt = 0;
    frames.forEach((f, k) => {
      const d = finishDiff(f.lin, f.shot, ground, screened);
      if (d > finish) [finish, finishAt] = [d, k];
    });
    return {
      light: i,
      id: L.id,
      level,
      declares: L.laws.includes("headroom"),
      px: a.px,
      ratio: a.ratio,
      ratioLeast: a.least,
      ratioMost: a.most,
      ratioSums: a.sums,
      bright: brightestPatch(f1.y, f1.lin.w, f1.lin.h),
      finish,
      finishAt,
      screened,
    };
  } finally {
    await c.h.hook(`__paint.setGrain(${json(grain)})`);
    await restore(c);
  }
}

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function headroom(c: Ctx): Promise<LawResult> {
  return headroomVerdict(await readHeadroom(c), { ratio: c.th("relight.headroomRatio"), white: c.th("relight.headroomAboveWhite"), finish: c.th("relight.headroomFinish") });
}

/** The headroom law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function headroomSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<HeadroomReading> {
  return lawSchemeReading("headroom", target, opts, scheme, readHeadroom);
}
