// The halo law (Phase 4 Task 27; spec, "Laws, checks and faults", `halo`, and Behavior 29: "a lamp's halo is centred
// on the lamp, moves with it, shows over bare ground, and does not band"). A lamp declares it when it sets `scatter`
// (lamp.ts `laws`). It is the one law that reads the light in the air: every other law reads with the halo off
// (ctx.ts `LAW_TERMS`). Its camera rule (relight.ts `CAMERA_MAPS`) is `{ maps }`: the profile is
// fitted to the ortho ray's closed form (t infinite, b the surface's height less the bulb's), and under a camera each
// pixel's ray has its own h, b and t, which this law does not follow; it reads partial there and names the camera.
//
// Reading (`readHalo`), on the page frozen at relight's time, text hidden, in the linear output (`__paint.linear`:
// scene-linear RGB, premultiplied, no shoulder, grain, encode or dither, RGBA16F, rows top down), on the first light in
// the air (`inAir`) that is on. The halo alone is the frame as declared minus the frame with that light's `scatter: null`
// (only the halo differs: the light in the air is added over the sheet and the bare ground alike, shade.ts
// AIR_ON_PLANE and LINEAR_AIR_UNCOVERED), as linear luminance (Rec. 709 weights) per pixel. Under the ortho camera a
// page fraction (x, y) is the frame pixel (x w, y h), and the bulb's foot is its `at` with z dropped.
// - (a) at both test positions (`moveLight(i, 0 | 1)`): the centroid of the pixels whose halo alone is over half the
//   frame's largest (the bright core round the bulb, as the sky law's disc) lies within `relight.haloCentre` px of the
//   bulb's foot. A halo painted at a fixed place stays behind when the lamp moves.
// - (b) at test position 0, along the frame row through the bulb's foot: the halo alone against the closed form,
//   m(x) = haloIntegral(sqrt(d^2 + r^2), -L.z, Infinity) (lamp.ts; d the pixel's distance to the foot in short sides, r
//   the bulb's radius HALO_BULB / air.metres, b = -L.z as on the plane z 0; the sheet's warp moves b by a few
//   hundredths of L.z), scaled by the least-squares K (sum y m / sum m^2). Misfit: sqrt(sum (y - K m)^2 / sum y^2), the
//   RMS residual over the RMS reading (0 on the closed form).
// - (c) on the bare ground: every pixel whose sheet texel, and every texel within HALO_ERODE of it, has coverage 0
//   (under 1 - relight.fullCoverage) reads a halo alone above 0, at test position 0; and with the lamp at level 0 the
//   halo alone is 0 at every pixel (its light is the lamp's colour times its level, so 0 is exact). A page with no
//   bare ground at all (no sheet texel under 1 - relight.fullCoverage, counted before the erosion: `bareTexels`) has
//   nothing for the first half to read: it is skipped there and named in the line, "bare ground: none on this page;
//   shown on test/pages/halo" (the owner's ruling, Task 29: bar 01 is paper edge to edge), and the level-0 half still
//   reads and judges. A page whose bare ground the erosion leaves no pixel inside (texels under the line, no pixel 2
//   texels in) is still partial: the bare ground is there and was not read.
// - (d) along (b)'s row: the halo alone as 8-bit values, round(255 x min(1, y)), on the pixels where the fitted closed
//   form K m changes by at least `banding.smoothMax` per px (the central difference; a pixel off that mask ends a run).
//   Each run of equal values is divided by the run a perfect 8-bit ramp of K m makes there: one level over K m's slope
//   at the run's centre, 1 / (255 x slope) px per level (the slope is the central difference at a whole-pixel centre,
//   the difference of the two middle pixels at a half-pixel centre, and never under the floor), and never under 1 px:
//   sampled once per pixel, a ramp steeper than a level per px still makes runs of 1 px (it skips levels). The reading
//   is the largest ratio. A perfect ramp reads about 1 (at most ceil(ideal) / ideal, the run's whole pixels against
//   its ideal length, so under 2); a flat the closed form does not have reads its width over the ideal run there. The
//   slope floor is
//   `banding.smoothMax`, 1 / (255 x banding.maxRun), chosen before any reading: it keeps the ideal run finite (at most
//   banding.maxRun px) and reads only where the closed form moves, the same floor the banding check uses for "the ramp
//   moves". A ratio over `relight.haloBand` fails. (d) is partial when the mask holds fewer px than the shortest run
//   that could fail, floor(relight.haloBand) + 1 against the 1 px least ideal run (`bandFloor`): on fewer, no run can
//   go over the limit, so (d) would pass unread (a page whose closed form is everywhere flatter than the floor).
// Partial when no light in the air is on, the page has no air, the bulb's foot is off the frame at a test position, or
// the page has bare ground and no bare-ground pixel is read (c's first half). Any error from the linear read fails the law with its message.
import { readSheet } from "./surface.ts";
import { haloIntegral, HALO_BULB, pageToSheet } from "../../engine/lights/lamp.ts";
import type { Vec3 } from "../../engine/palette.ts";
import type { AirOptions } from "../../engine/types.ts";
import { round } from "../frames.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lawVerdict, json, restore, type Ctx, type LawResult, type LightInfo, lawSchemeReading, type LawPart } from "./ctx.ts";
import { linearRgba } from "./haze.ts";
import { linearReadError } from "./headroom.ts";
import type { ThresholdName } from "../threshold.ts";

/** Texels (builder) every bare-ground pixel keeps from a covered texel: two, so the sheet's filtering at the strip's edge reaches no read pixel (haze.ts HAZE_ERODE's reason). */
export const HALO_ERODE = 2;

/** Linear luminance of one RGBA pixel (Rec. 709 weights). */
const lum = (d: ArrayLike<number>, k: number) => 0.2126 * d[k]! + 0.7152 * d[k + 1]! + 0.0722 * d[k + 2]!;

/** The halo alone per pixel: the luminance of `on` minus that of `off`. */
export function haloAlone(on: ArrayLike<number>, off: ArrayLike<number>, n: number): Float32Array {
  const out = new Float32Array(n);
  for (let p = 0; p < n; p++) out[p] = lum(on, 4 * p) - lum(off, 4 * p);
  return out;
}

/** (a): the centroid (frame px, centres) of the pixels over half the largest value; null when nothing is above 0. */
export function halfMaxCentroid(v: ArrayLike<number>, w: number, h: number): { at: [number, number]; px: number; peak: number } | null {
  let peak = 0;
  for (let p = 0; p < w * h; p++) peak = Math.max(peak, v[p]!);
  if (!(peak > 0)) return null;
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let p = 0; p < w * h; p++)
    if (v[p]! > peak / 2) {
      n++;
      sx += (p % w) + 0.5;
      sy += Math.floor(p / w) + 0.5;
    }
  return { at: [sx / n, sy / n], px: n, peak };
}

/** The closed form along a frame row through the bulb's foot (header (b)): m(x) per pixel x, under the ortho camera. */
export function haloModelRow(at: Vec3, row: number, w: number, h: number, air: AirOptions): Float64Array {
  const aspect = w / h;
  const L = pageToSheet(at, aspect);
  const r = HALO_BULB / Math.max(air.metres, 1e-6);
  const m = new Float64Array(w);
  for (let x = 0; x < w; x++) {
    const P = pageToSheet([(x + 0.5) / w, (row + 0.5) / h, 0], aspect);
    const d2 = (P[0] - L[0]) ** 2 + (P[1] - L[1]) ** 2;
    m[x] = haloIntegral(Math.sqrt(d2 + r * r), -L[2], Infinity);
  }
  return m;
}

/** (b): the least-squares scale K of `model` to `y`, and the misfit sqrt(sum (y - K m)^2 / sum y^2). */
export function profileFit(y: ArrayLike<number>, model: ArrayLike<number>): { k: number; misfit: number } {
  let ym = 0;
  let mm = 0;
  let yy = 0;
  for (let i = 0; i < y.length; i++) {
    ym += y[i]! * model[i]!;
    mm += model[i]! * model[i]!;
    yy += y[i]! * y[i]!;
  }
  const k = mm > 0 ? ym / mm : 0;
  let rr = 0;
  for (let i = 0; i < y.length; i++) rr += (y[i]! - k * model[i]!) ** 2;
  return { k, misfit: yy > 0 ? Math.sqrt(rr / yy) : 1 };
}

/** (d)'s worst run: its length and ideal length (px), the ratio, and the mask's size. */
export type BandRead = { ratio: number; run: number; ideal: number; px: number };

/**
 * (d)'s least mask (header (d)): the shortest run that can fail, floor(limit) + 1 px against the 1 px least ideal run.
 * A mask with fewer px cannot hold a failing run, so (d) reads partial there rather than passing unread.
 */
export const bandFloor = (limit: number) => Math.floor(limit) + 1;

/**
 * (d): each run of equal 8-bit values, round(255 x min(1, max(0, y))), over the pixels where the fitted closed form
 * `fit` (K m) changes by at least `floor` per px (central difference; a pixel off that mask ends a run), against the
 * run a perfect ramp of `fit` makes at the run's centre, max(1, 1 / (255 x max(floor, slope))) px (header (d)). Returns the run
 * with the largest ratio; ratio 0 when the mask is empty.
 */
export function idealRunRatio(y: ArrayLike<number>, fit: ArrayLike<number>, floor: number): BandRead {
  const n = y.length;
  const steep = (x: number) => x > 0 && x < n - 1 && Math.abs(fit[x + 1]! - fit[x - 1]!) / 2 >= floor;
  const slopeAt = (s: number, e: number) =>
    (s + e) % 2 === 0 ? Math.abs(fit[(s + e) / 2 + 1]! - fit[(s + e) / 2 - 1]!) / 2 : Math.abs(fit[(s + e + 1) / 2]! - fit[(s + e - 1) / 2]!);
  let best: BandRead = { ratio: 0, run: 0, ideal: 0, px: 0 };
  let px = 0;
  const close = (s: number, e: number) => {
    const ideal = Math.max(1, 1 / (255 * Math.max(floor, slopeAt(s, e))));
    const run = e - s + 1;
    if (run / ideal > best.ratio) best = { ratio: run / ideal, run, ideal, px: 0 };
  };
  let start = -1;
  let prev = NaN;
  for (let x = 0; x < n; x++) {
    if (!steep(x)) {
      if (start >= 0) close(start, x - 1);
      start = -1;
      prev = NaN;
      continue;
    }
    px++;
    const q = Math.round(255 * Math.min(1, Math.max(0, y[x]!)));
    if (q !== prev) {
      if (start >= 0) close(start, x - 1);
      start = x;
      prev = q;
    }
  }
  // No close after the loop: x = n - 1 is never steep (it has no right neighbour), so the loop closes every run.
  return { ...best, px };
}

/** One test position's (a): the bulb's foot and the half-max centroid, frame px, and how far apart. */
export type HaloPlace = { foot: [number, number]; centroid: [number, number]; off: number; px: number; peak: number };

/** The halo law's reading; `notRead` when it cannot read at all, `broken` when the linear read fails with another error. */
export type HaloReading =
  | { notRead: string }
  | { broken: string }
  | {
      light: number;
      /** (a): at test positions 0 and 1, or why not read. */
      places: HaloPlace[] | { notRead: string };
      /** (b): the profile along the foot's row at test position 0. */
      profile: { row: number; k: number; misfit: number };
      /**
       * (c): the bare ground's least and mean halo alone and its px; `none` when the page has no bare ground (the
       * sheet texels read, none under the line), so the first half is skipped; or why not read. `zero`: the largest
       * |halo alone| at level 0.
       */
      bare: { least: number; mean: number; px: number } | { none: number } | { notRead: string };
      zero: number;
      /** (d): the run with the largest ratio to a perfect ramp's run on the steep part of the row, and that part's px. */
      band: BandRead;
    };

/** The limits: `relight.haloCentre` px, `relight.haloFit`, `relight.haloBand` (a ratio). */
export type HaloLimits = { centre: number; fit: number; band: number };

const WORD = { pass: "pass", fail: "FAIL", partial: "PARTIAL" } as const;

/** The measured keys of a reading (none when it was not read). */
export function haloMeasured(r: HaloReading): Record<string, number> {
  if ("notRead" in r || "broken" in r) return {};
  const m: Record<string, number> = {};
  if (Array.isArray(r.places)) {
    r.places.forEach((p, s) => (m[`halo.centre${s}`] = p.off));
    m["halo.centre"] = Math.max(...r.places.map((p) => p.off));
    m["halo.peak"] = r.places[0]!.peak;
    m["halo.corePx"] = Math.min(...r.places.map((p) => p.px));
  }
  m["halo.fit"] = r.profile.misfit;
  // No key for a page with no bare ground (`none`): its first half was skipped, not read.
  if (!("notRead" in r.bare) && !("none" in r.bare)) {
    m["halo.bareLeast"] = r.bare.least;
    m["halo.bareMean"] = r.bare.mean;
    m["halo.barePx"] = r.bare.px;
  }
  m["halo.zero"] = r.zero;
  m["halo.band"] = r.band.ratio;
  m["halo.bandRun"] = r.band.run;
  m["halo.bandIdeal"] = r.band.ideal;
  m["halo.runPx"] = r.band.px;
  return m;
}

/** The halo law's verdict: (a) to (d), each named in the line; a fail outranks a partial. */
export function haloVerdict(r: HaloReading, lim: HaloLimits): LawResult {
  if ("broken" in r) return { status: "fail", line: `halo FAIL (the reading throws: ${r.broken})`, measured: {} };
  if ("notRead" in r) return { status: "partial", line: `halo PARTIAL (${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  // (a)
  if (!Array.isArray(r.places)) parts.push({ tag: "a", status: "partial", text: r.places.notRead });
  else {
    const t = r.places.map((p, s) => `at test position ${s} the core's centroid (${p.px} px over half the peak) is ${round(p.off, 2)} px from the bulb's foot (${round(p.foot[0], 1)}, ${round(p.foot[1], 1)})`).join("; ");
    const bad = r.places.filter((p) => !(p.off <= lim.centre));
    parts.push(bad.length ? { tag: "a", status: "fail", text: `the halo is not centred on the lamp: ${t}; over ${lim.centre} px` } : { tag: "a", status: "pass", text: `${t}, within ${lim.centre} px` });
  }
  // (b)
  {
    const t = `along row ${r.profile.row} the halo alone fits the closed form with misfit ${round(r.profile.misfit, 4)}`;
    parts.push(r.profile.misfit < lim.fit ? { tag: "b", status: "pass", text: `${t}, under ${lim.fit}` } : { tag: "b", status: "fail", text: `the halo's profile does not fit the closed form: ${t}, not under ${lim.fit}` });
  }
  // (c)
  {
    const zeroOk = r.zero === 0;
    const zeroText = `with the lamp at level 0 the largest |halo alone| is ${r.zero === 0 ? "0" : r.zero.toExponential(3)}`;
    if ("none" in r.bare) parts.push({ tag: "c", status: zeroOk ? "pass" : "fail", text: `${zeroOk ? "" : "the halo stays with the lamp off: "}${NO_BARE} (none of its ${r.bare.none} sheet texels has coverage 0); ${BARE_SHOWN}; ${zeroText}` });
    else if ("notRead" in r.bare) parts.push(zeroOk ? { tag: "c", status: "partial", text: `${r.bare.notRead}; ${zeroText}` } : { tag: "c", status: "fail", text: `the halo stays with the lamp off: ${zeroText}; ${r.bare.notRead}` });
    else {
      const bareOk = r.bare.least > 0;
      const bareText = `over the bare ground (${r.bare.px} px) the halo alone is at least ${r.bare.least.toExponential(3)} (mean ${r.bare.mean.toExponential(3)})`;
      const why = [bareOk ? "" : "the halo does not show over the bare ground", zeroOk ? "" : "the halo stays with the lamp off"].filter(Boolean);
      parts.push(why.length ? { tag: "c", status: "fail", text: `${why.join(" and ")}: ${bareText}; ${zeroText}` } : { tag: "c", status: "pass", text: `${bareText}, above 0; ${zeroText}` });
    }
  }
  // (d)
  {
    const b = r.band;
    const least = bandFloor(lim.band);
    const t = `over ${b.px} px where the closed form moves, the worst run of equal 8-bit values is ${b.run} px against a perfect ramp's ${round(b.ideal, 2)} px there, ratio ${round(b.ratio, 3)}`;
    parts.push(
      b.ratio > lim.band
        ? { tag: "d", status: "fail", text: `the halo bands: ${t}, over ${lim.band}` }
        : b.px < least
          ? { tag: "d", status: "partial", text: `the closed form moves on ${b.px} px of the row, under the ${least} px the shortest run over ${lim.band} needs, so no banding can be read` }
          : { tag: "d", status: "pass", text: `${t}, at or under ${lim.band}` },
    );
  }
  return lawVerdict("halo", parts, haloMeasured(r), { a: ["haloCentre"], b: ["haloFit"], d: ["haloBand"] });
}

/** (c)'s skip on a page with no bare ground: the words the line names it by, and where the first half is proven. */
export const NO_BARE = "bare ground: none on this page";
export const BARE_SHOWN = "shown on test/pages/halo";

type Grid = { coverage: number[]; w: number; h: number };

/**
 * (c)'s first half, which of three cases a page is in. `skip`: the page has no bare texel at all (`texels` 0), so the
 * half does not apply. `partial`: bare texels exist but the erosion leaves no frame pixel inside them (`erodedPixels`
 * 0), so the bare ground is there and unread. `read`: there are pixels to read.
 */
export function bareCase(texels: number, erodedPixels: number): "skip" | "partial" | "read" {
  if (texels === 0) return "skip";
  return erodedPixels === 0 ? "partial" : "read";
}

/** (c): the sheet texels on bare ground (coverage under `bare`), before the erosion: 0 means the page has none. */
export function bareTexels(g: Grid, bare: number): number {
  let n = 0;
  for (const v of g.coverage) if (v < bare) n++;
  return n;
}
const grid = (c: Pick<Ctx, "h">) => readSheet(c.h);

/** (c): the frame pixels on bare ground, HALO_ERODE texels inside it (coverage under `bare` at every texel near). */
export function barePixels(g: Grid, w: number, h: number, bare: number): Int32Array {
  const ok = new Uint8Array(g.w * g.h);
  for (let ty = HALO_ERODE; ty < g.h - HALO_ERODE; ty++)
    for (let tx = HALO_ERODE; tx < g.w - HALO_ERODE; tx++) {
      let all = true;
      for (let dy = -HALO_ERODE; dy <= HALO_ERODE && all; dy++) for (let dx = -HALO_ERODE; dx <= HALO_ERODE && all; dx++) all = g.coverage[(ty + dy) * g.w + tx + dx]! < bare;
      ok[ty * g.w + tx] = all ? 1 : 0;
    }
  const out: number[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const tx = Math.min(g.w - 1, Math.floor(((x + 0.5) / w) * g.w));
      const ty = Math.min(g.h - 1, Math.floor(((y + 0.5) / h) * g.h));
      if (ok[ty * g.w + tx]) out.push(y * w + x);
    }
  return Int32Array.from(out);
}

/** The halo law's reading on an open page (header). Puts every light back. */
export async function readHalo(c: Ctx): Promise<HaloReading> {
  const i = c.lights.findIndex((l) => l.inAir && (l.level === undefined || l.level > 0));
  if (i < 0) return { notRead: "no light in the air (a lamp with scatter) is on" };
  const air = await c.h.hook<AirOptions | null>("__paint.air()");
  if (!air) return { notRead: "the page has no air, so no halo can be drawn" };
  const declared = c.lights[i]!.props;
  try {
    const [w, h] = await c.h.hook<[number, number]>("[innerWidth, innerHeight]");
    const n = w * h;
    const alone = async () => {
      const on = await linearRgba(c, w, h);
      await c.h.hook(`__paint.setLight(${i}, { scatter: null })`);
      const off = await linearRgba(c, w, h);
      await c.h.hook(`__paint.setLight(${i}, { scatter: ${json(declared["scatter"])} })`);
      return haloAlone(on, off, n);
    };
    const places: HaloPlace[] = [];
    let offFrame: string | null = null;
    let first: Float32Array | null = null;
    let at0: Vec3 | null = null;
    for (const step of [0, 1] as const) {
      await c.h.hook(`__paint.moveLight(${i}, ${step})`);
      const at = (await c.h.hook<LightInfo[]>("__paint.lights()"))[i]!.props["at"] as Vec3;
      const foot: [number, number] = [at[0] * w, at[1] * h];
      if (!(foot[0] >= 0 && foot[0] < w && foot[1] >= 0 && foot[1] < h)) {
        offFrame = `at test position ${step} the bulb's foot (${round(foot[0], 1)}, ${round(foot[1], 1)}) is off the ${w} x ${h} frame`;
        if (step === 0) return { notRead: offFrame };
        break;
      }
      const v = await alone();
      if (step === 0) {
        first = v;
        at0 = at;
      }
      const core = halfMaxCentroid(v, w, h);
      if (!core) return { notRead: `at test position ${step} the halo alone is nowhere above 0` };
      places.push({ foot, centroid: core.at, off: Math.hypot(core.at[0] - foot[0], core.at[1] - foot[1]), px: core.px, peak: core.peak });
    }
    await c.h.hook(`__paint.moveLight(${i}, 0)`);
    // (b) and (d): the row through the foot at test position 0.
    const row = Math.min(h - 1, Math.floor(at0![1] * h));
    const y = first!.subarray(row * w, row * w + w);
    const model = haloModelRow(at0!, row, w, h, air);
    const fit = profileFit(y, model);
    const scaled = Float64Array.from(model, (m) => fit.k * m);
    const band = idealRunRatio(y, scaled, c.th("banding.smoothMax"));
    // (c): the bare ground, then the lamp at level 0.
    const g = await grid(c);
    const line = 1 - c.th("relight.fullCoverage");
    const texels = bareTexels(g, line);
    const bareAt = barePixels(g, w, h, line);
    let bare: { least: number; mean: number; px: number } | { none: number } | { notRead: string };
    // No bare texel at all: the page has none, so the first half is skipped. Bare texels the erosion leaves no pixel
    // inside: the bare ground is there and unread, so partial.
    const bareKind = bareCase(texels, bareAt.length);
    if (bareKind === "skip") bare = { none: g.w * g.h };
    else if (bareKind === "partial") bare = { notRead: `no frame pixel lies ${HALO_ERODE} texels inside bare ground (coverage 0): ${texels} sheet texels are bare` };
    else {
      let least = Infinity;
      let sum = 0;
      for (const p of bareAt) {
        least = Math.min(least, first![p]!);
        sum += first![p]!;
      }
      bare = { least, mean: sum / bareAt.length, px: bareAt.length };
    }
    await c.h.hook(`__paint.setLight(${i}, { level: 0 })`);
    const dark = await alone();
    let zero = 0;
    for (const v of dark) zero = Math.max(zero, Math.abs(v));
    return { light: i, places: offFrame ? { notRead: offFrame } : places, profile: { row, k: fit.k, misfit: fit.misfit }, bare, zero, band };
  } catch (e) {
    return linearReadError(e);
  } finally {
    await restore(c);
  }
}

/** The halo law's limits from the thresholds. */
export const haloLimits = (th: (n: ThresholdName) => number): HaloLimits => ({ centre: th("relight.haloCentre"), fit: th("relight.haloFit"), band: th("relight.haloBand") });

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function halo(c: Ctx): Promise<LawResult> {
  return haloVerdict(await readHalo(c), haloLimits(c.th));
}

/** The halo law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function haloSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<HaloReading> {
  return lawSchemeReading("halo", target, opts, scheme, readHalo);
}
