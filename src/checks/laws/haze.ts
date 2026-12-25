// The haze law (Phase 4 Task 26; spec, "Laws, checks and faults", `haze`, and Behavior 28: "far surfaces fade toward the
// sky's colour at the horizon, by distance, and the haze follows the sky's token"). No light declares it: it needs air,
// a sky and a perspective camera, which the page decides, so a bar lists it in bar.json. Its camera rule (relight.ts
// `CAMERA_MAPS`) is `{ needs }`: under the ortho camera every pixel is the same distance away and no haze is drawn, so
// the law reads partial and names the camera before this file reads anything; a host camera reads partial the same way.
//
// Reading (`readHaze`), on the page frozen at relight's time, text hidden, in the linear output (`__paint.linear`:
// scene-linear RGB, premultiplied, no shoulder, grain, encode or dither, RGBA16F, rows top down). The pixels read are
// found from the camera's own maths (view.ts `frameToPage`, `frameRay`; camera.ts `hitPlane`), never from a reading:
// each pixel whose ray meets the plane on the sheet, on a texel fully covered (relight.fullCoverage) with no ink, whose
// texels within HAZE_ERODE all share its slot and are fully covered too (so no pixel mixes two stripes or the bare
// ground). The pixels are grouped by slot: on a flat matte under directional and even light each slot is one colour C0
// before the haze, so within a slot only the haze changes a pixel's colour. Each pixel's distance d is the ray's length
// from the eye to the plane (hitPlane's `dist`, the shade pass's `s.dist`), its row the frame row it sits on.
// H is the haze's light: the sky's radiance a hair (glsl/air.ts HORIZON_LIFT) above the horizon, from the page's tokens
// (`skyColours` on the tokens' ramp, `skyRadiance`), so a fault in the engine cannot move the reference. The honest
// haze gives C = C0 keep + H (1 - keep) with keep = exp(-density x d x metres), so C - H = (C0 - H) keep and
// ln |C - H| = ln |C0 - H| - density x metres x d: a line in d, per slot.
// Past the sheet: on a page with an unbounded field (`__paint.unbounded()`, PK_FIELD_UNBOUNDED: fields.ocean, fields.water
// with `horizon`) the surface runs to the horizon with the sheet's reads clamped to its edge, so every pixel whose ray
// meets the plane is read, in the slot of the nearest edge texel (`hazePixels`); a page with none reads the sheet only.
// (c)'s test density: where the page's own air changes ln keep by under `hazeTestSpan` over the tipped view's read
// distances (known from the camera before any frame), a fit would read the half-float error, so that view is read with
// `setAir` at `hazeTestDensity` (keep 0.5 at the view's farthest distance); the page's air is put back and the line names it.
// The page is read twice at one time with the same lights: C_on with the page's air, C_off with the air at density 0
// (`__paint.setAir`, keep 1: the haze adds nothing). For an honest haze C_on - H = (C_off - H) keep(d) at every pixel,
// whatever C_off is, so per pixel keepHat = (C_on - H) . (C_off - H) / |C_off - H|^2 is keep(d) for a surface of waves
// or many colours as for a flat one (`keepHatLn`). A pixel counts where |C_off - H| is at least HAZE_MIN_CONTRAST of
// |C_off| + |H| and at least HALF_MIN_NORMAL (2^-14, half float's smallest normal value: under it the frame's steps are
// absolute, and with the sky at level 0, H = 0, the relative rule alone drops nothing) and keepHat is above 0; a slot with under MIN_SET_PX counted pixels (of at least MIN_SET_PX offered) reads
// its part partial.
// - (a) per slot, ln keepHat against d: the line fit's misfit (`lineFit`: sqrt(1 - r^2), the RMS residual over the
//   spread of ln keepHat; 0 on a line, 1 when d explains nothing).
// - (b) the sky's tokens and its level. Frames with the sky at `fill: 0, mirror: 0` (so the sky lights no surface and
//   only the haze carries its light) and at level 0: D = C(L) - C(0) per pixel is the light the haze takes from the sky,
//   H (1 - keep) when honest; every surface's own colour cancels in it. Then the tokens at the sky's zenith and horizon
//   swapped through `setPalette` (fill.ts's swap) and the same two frames again, D'. (b1) the far colour's move: over
//   the farthest tenth of the read pixels, the sum of (D' - D) . (H' - H) / |H' - H|^2 (the share of the sky's colour
//   change the far ground takes) over the sum of the haze share the page's own air predicts there, 1 - keep(d)
//   (`__paint.air()`, glsl/air.ts `airKeep`, d as (a) reads it): about 1 for an honest haze and 0 for a haze whose
//   light does not come from the sky, whatever the air's density. Not judged when the predicted share's mean is under
//   HAZE_MIN_SHARE (or the page has no air): there is too little haze to divide by. (b2) with
//   the sky at level 0 (H is 0): per slot, ln keepHat = ln (C_on . C_off / |C_off|^2) against d fits a line (misfit), the
//   line falls (slope under 0) and no keepHat is over 1 + HAZE_READ_ERROR: the far ground only darkens, at the air's own
//   rate, and the air adds no light.
// - (c) the camera tipped up by HAZE_PITCH degrees about its right axis, eye kept (`hazePitched`, `setCamera`), the
//   declared lights (down by HAZE_PITCH where the tip up has no slot of MIN_SET_PX pixels; the line names it): per slot,
//   the fit of (a) against d (misfit), and against the pixel's row (misfit). A haze that follows
//   the distance still fits d; a haze painted on the screen fits the row instead.
// Partial when no sky light is on (a `lights.studio` surround reads partial: no twin), the camera is not a perspective one (`readHaze` checks it again for a direct caller),
// the sky's zenith or horizon is not on a token's stop or both sit on one (b1 alone), the linear read throws the
// float-targets error (headroom.ts `linearReadError`), or no slot holds MIN_SET_PX pixels (per frame). A page with no air
// draws the same frame with the air at density 0 (`setAir` returns false), so keepHat is 1 everywhere and (a) fails. Any other error
// from the linear read fails the law with its message.
//
// Verdict (`hazeVerdict`): (a) every slot's misfit is under `relight.hazeFit`; (b1) the move share is over
// `relight.hazeMove`; (b2) every slot's misfit at level 0 is under `relight.hazeFit` and its slope is under 0; (c) every
// slot's distance misfit is under `relight.hazeFit` and its row misfit is at or over it (the fit against the screen row
// does not hold). A fail outranks a partial.
import { isBare, readSheet } from "./surface.ts";
import { hitPlane } from "../../engine/camera.ts";
import { airKeep, HORIZON_LIFT, horizonDirOf } from "../../engine/glsl/air.ts";
import { skyColours, skyRadiance } from "../../engine/lights/sky.ts";
import { surroundOf, type SurroundInfo } from "../../engine/lights/surround-twin.ts";
import { buildRamp, type Vec3 } from "../../engine/palette.ts";
import type { AirOptions, Camera } from "../../engine/types.ts";
import { round } from "../frames.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lawVerdict, allTokenNames, inlineTokens, json, MIN_SET_PX, putTokensBack, restore, surroundLight, tokenColours, unsetLine, type Ctx, type LawResult, lawSchemeReading, type LawPart } from "./ctx.ts";
import { tokenAt } from "./fill.ts";
import { linearReadError } from "./headroom.ts";
import { frameRay, frameToPage, lawCamera, onSheet, type LawView } from "./view.ts";
import type { ThresholdName } from "../threshold.ts";

/**
 * (c)'s tip (builder), degrees: the view turned up about the camera's right axis by half of the STEEP camera's 40-degree
 * fovY (test/pages/camera/scene.js), so the near half of the tipped frame still meets the sheet while its far rows run
 * past the sheet's far edge toward the horizon. test/pages/haze/notes.md has the misfit this tip gives a row fit,
 * computed from the camera's maths before any reading.
 */
export const HAZE_PITCH = 20;

/** Texels (builder) every read pixel's texel keeps from a texel of another slot or one not fully covered: two, so the GPU's filtering at a stripe's edge or the sheet's edge reaches no read pixel. */
export const HAZE_ERODE = 2;
/**
 * (b1)'s floor (builder): the least mean haze share, 1 - keep over the farthest tenth, the page's air must predict for
 * (b1) to divide by it. Each pixel's D' - D comes from four RGBA16F reads, each rounded by up to 2^-11 of its value
 * (half float's 10-bit mantissa), so a share of the sky's change reads with an error of about 4 x 2^-11 = 0.002 per unit
 * of colour over |H' - H|. At a predicted share of 0.02 that error is a tenth of it, and the normalised reading is good
 * to about 0.1 of 1; under it the error grows past what the gap rule's 1.5x margin (on a value near 0.5) can absorb.
 */
export const HAZE_MIN_SHARE = 0.02;

/**
 * The least distance (builder, fixed before any reading) a pixel's air-off colour must lie from the haze's light to be
 * counted, as a share of |C_off| + |H|. A pixel that near H has no haze to read: C_on - H and C_off - H are both read
 * error. Half float rounds a read by up to 2^-11 of its value (about 2^-9 over the four reads a difference takes);
 * 0.02 is ten times that.
 */
export const HAZE_MIN_CONTRAST = 0.02;
/**
 * Half float's smallest normal value, 2^-14 (a format constant, not a tuned threshold). Under it half float's steps are
 * absolute (multiples of 2^-24), not relative, so a pixel whose |C_off - H| is under it carries steps of tens of percent
 * and is not read. It matters where H is 0 (the sky at level 0, part b), when the relative floor drops nothing.
 */
export const HALF_MIN_NORMAL = 2 ** -14;
/** The read error (2^-9, relative; half float's mantissa through a difference): the air adds no light when no keepHat is over 1 plus it. */
export const HAZE_READ_ERROR = 2 ** -9;

/**
 * The least span of ln keep (c) needs over its read set, from the read error and the limit, fixed before any reading: the
 * misfit of a line through points with per-pixel noise e over a spread of standard deviation s is about e / s; the spread of
 * ln keep over distances d_min..d_max is at most span / sqrt(12) (uniform), the noise is HAZE_READ_ERROR, and an honest
 * page must read 1.5 times under `relight.hazeFit` (the gap rule's margin): span >= 1.5 x sqrt(12) x HAZE_READ_ERROR / fit
 * (0.31 at fit 0.033).
 */
export const hazeTestSpan = (fit: number) => (1.5 * Math.sqrt(12) * HAZE_READ_ERROR) / fit;
/** The test density (per metre) for (c) when the page's air spans too little: keep falls to 0.5 at the tipped view's farthest read distance `dMax` (short sides). */
export const hazeTestDensity = (dMax: number, metres: number) => Math.LN2 / (dMax * metres);

/** A least-squares line through (x, y): its slope, and its misfit sqrt(1 - r^2) (0 on a line; 1 when x explains none of y, or y does not change). */
export type LineFit = { slope: number; misfit: number; n: number };

/** The least-squares line of y on x (`LineFit`); null with under two points or no spread in x. */
export function lineFit(x: ArrayLike<number>, y: ArrayLike<number>): LineFit | null {
  const n = x.length;
  if (n < 2) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i]!;
    my += y[i]!;
  }
  mx /= n;
  my /= n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const a = x[i]! - mx;
    const b = y[i]! - my;
    sxx += a * a;
    syy += b * b;
    sxy += a * b;
  }
  if (!(sxx > 0)) return null;
  const slope = sxy / sxx;
  const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 0;
  return { slope, misfit: Math.sqrt(Math.max(0, 1 - r2)), n };
}

/** The page's perspective camera tipped up by `deg` degrees about its right axis (forward x up), eye kept: (c)'s camera. */
export function hazePitched(cam: Extract<Camera, { kind: "perspective" }>, deg: number): Extract<Camera, { kind: "perspective" }> {
  const f = [cam.target[0] - cam.eye[0], cam.target[1] - cam.eye[1], cam.target[2] - cam.eye[2]];
  const u = cam.up;
  const r = [f[1]! * u[2] - f[2]! * u[1], f[2]! * u[0] - f[0]! * u[2], f[0]! * u[1] - f[1]! * u[0]];
  const rl = Math.hypot(r[0]!, r[1]!, r[2]!);
  const k = [r[0]! / rl, r[1]! / rl, r[2]! / rl];
  // Rodrigues: f turned by +deg about k (k = forward x up, so a positive turn lifts the view toward up).
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const kf = k[0]! * f[0]! + k[1]! * f[1]! + k[2]! * f[2]!;
  const kxf = [k[1]! * f[2]! - k[2]! * f[1]!, k[2]! * f[0]! - k[0]! * f[2]!, k[0]! * f[1]! - k[1]! * f[0]!];
  const t = [0, 1, 2].map((i) => f[i]! * c + kxf[i]! * s + k[i]! * kf * (1 - c));
  return { ...cam, eye: [...cam.eye] as Vec3, target: [cam.eye[0] + t[0]!, cam.eye[1] + t[1]!, cam.eye[2] + t[2]!] };
}

/** One slot's fit: its slot, how many pixels, and the line fit (null: no spread); `row` in (c) only. */
export type SlotFit = { slot: number; px: number; fit: LineFit | null; row?: LineFit | null; /** the greatest keepHat read (b2). */ keepMax?: number; /** the least and greatest distance read (short sides). */ dMin?: number; dMax?: number; /** the slot has pixels to read but under MIN_SET_PX count (HAZE_MIN_CONTRAST): its part is partial. */ short?: boolean };

/** The haze law's reading; `notRead` when it cannot read at all, `broken` when the linear read fails with another error. */
export type HazeReading =
  | { notRead: string }
  | { broken: string }
  | {
      sky: number;
      /** (a): per slot, ln |C - H| against the distance, under the page's camera. */
      near: SlotFit[] | { notRead: string };
      /**
       * (b1): the farthest tenth's move toward the swapped sky as a share of the sky's change (`raw`), over the haze
       * share the page's air predicts there (`predicted`, the mean 1 - keep): `share` = raw / predicted; or why not read.
       */
      move: { share: number; raw: number; predicted: number; px: number } | { notRead: string };
      /** (b2): per slot, ln |C| against the distance with the sky at level 0. */
      dark: SlotFit[] | { notRead: string };
      /** (c): per slot under the tipped camera, against the distance (`fit`) and against the row (`row`). */
      pitch: { camera: Camera; deg: number; slots: SlotFit[]; /** the test density (per metre) the tipped view was read at, and the span of ln keep the page's air gave over it. */ testDensity?: number; pageSpan?: number } | { notRead: string };
    };

/** The limits: `relight.hazeFit` (a line fit holds when its misfit is under it) and `relight.hazeMove` (b1). */
export type HazeLimits = { fit: number; move: number };

const WORD = { pass: "pass", fail: "FAIL", partial: "PARTIAL" } as const;
const slots = (s: SlotFit[]) => s.filter((x) => x.fit);
const worst = (s: SlotFit[], pick: (x: SlotFit) => number | undefined, max = true) => {
  const v = s.map(pick).filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  return v.length ? (max ? Math.max(...v) : Math.min(...v)) : undefined;
};

/** The measured keys of a reading (none when it was not read). */
export function hazeMeasured(r: HazeReading): Record<string, number> {
  if ("notRead" in r || "broken" in r) return {};
  const m: Record<string, number> = {};
  const put = (k: string, v: number | undefined) => {
    if (v !== undefined) m[k] = v;
  };
  if (Array.isArray(r.near)) {
    const n = r.near.filter((x) => !x.short);
    put("haze.fit", worst(n, (x) => x.fit?.misfit));
    put("haze.slope", worst(n, (x) => x.fit?.slope));
    put("haze.px", worst(n, (x) => x.px, false));
  }
  if (!("notRead" in r.move)) {
    m["haze.move"] = r.move.share;
    m["haze.moveRaw"] = r.move.raw;
    m["haze.movePredicted"] = r.move.predicted;
    m["haze.movePx"] = r.move.px;
  }
  if (Array.isArray(r.dark)) {
    const n = r.dark.filter((x) => !x.short);
    put("haze.darkFit", worst(n, (x) => x.fit?.misfit));
    put("haze.darkSlope", worst(n, (x) => x.fit?.slope));
    put("haze.darkKeepMax", worst(n, (x) => x.keepMax));
  }
  if (!("notRead" in r.pitch)) {
    const n = r.pitch.slots.filter((x) => !x.short);
    put("haze.pitchFit", worst(n, (x) => x.fit?.misfit));
    put("haze.rowFit", worst(n, (x) => x.row?.misfit, false));
    put("haze.pitchPx", worst(n, (x) => x.px, false));
    put("haze.pitchDeg", r.pitch.deg);
    if (r.pitch.testDensity !== undefined) put("haze.pitchTestDensity", r.pitch.testDensity);
    if (r.pitch.pageSpan !== undefined) put("haze.pitchPageSpan", r.pitch.pageSpan);
    put("haze.pitchDMin", worst(n, (x) => x.dMin, false));
    put("haze.pitchDMax", worst(n, (x) => x.dMax));
  }
  return m;
}

const fits = (s: SlotFit[]) => s.map((x) => `slot ${x.slot} ${x.short ? "short" : x.fit ? round(x.fit.misfit, 4) : "no spread"} over ${x.px} px`).join(", ");
const shortText = (s: SlotFit[]) => `slot ${s.map((x) => x.slot).join(", ")} counts under ${MIN_SET_PX} px whose air-off colour is ${HAZE_MIN_CONTRAST} of its own or more, and 2^-14 or more, from the sky's colour`;

/** The haze law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export function hazeVerdict(r: HazeReading, lim: HazeLimits): LawResult {
  if ("broken" in r) return { status: "fail", line: `haze FAIL (the reading throws: ${r.broken})`, measured: {} };
  if ("notRead" in r) return { status: "partial", line: `haze PARTIAL (${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  const noFit = (s: SlotFit[]) => s.filter((x) => !x.fit && !x.short);
  const isShort = (s: SlotFit[]) => s.filter((x) => x.short);
  // (a)
  if (!Array.isArray(r.near)) parts.push({ tag: "a", status: "partial", text: r.near.notRead });
  else {
    const bad = r.near.filter((x) => !x.short && (!x.fit || x.fit.misfit >= lim.fit));
    const sh = isShort(r.near);
    const t = `ln of the share of its own colour each pixel keeps (the air's frame against the air-off frame, measured from the horizon sky's colour) against its distance from the eye fits a line with misfit ${fits(r.near)}`;
    parts.push(bad.length ? { tag: "a", status: "fail", text: `the ground does not fade toward the sky's colour by an exponential in distance: ${t}; not under ${lim.fit} for slot ${bad.map((x) => x.slot).join(", ")}` } : sh.length ? { tag: "a", status: "partial", text: `${shortText(sh)}: ${t}` } : { tag: "a", status: "pass", text: `${t}, under ${lim.fit}` });
  }
  // (b1)
  if ("notRead" in r.move) parts.push({ tag: "b", status: "partial", text: r.move.notRead });
  else {
    const t = `with the sky's zenith and horizon tokens swapped, the light the haze takes from the sky on the farthest tenth (${r.move.px} px) moves ${round(r.move.raw, 4)} of the sky's own change, ${round(r.move.share, 4)} of the ${round(r.move.predicted, 4)} the page's air predicts there`;
    parts.push(r.move.share > lim.move ? { tag: "b", status: "pass", text: `${t}, over ${lim.move}` } : { tag: "b", status: "fail", text: `the haze does not follow the sky's tokens: ${t}, not over ${lim.move}` });
  }
  // (b2)
  if (!Array.isArray(r.dark)) parts.push({ tag: "b", status: "partial", text: r.dark.notRead });
  else {
    const over = 1 + HAZE_READ_ERROR;
    const bad = r.dark.filter((x) => !x.short && (!x.fit || x.fit.misfit >= lim.fit || !(x.fit.slope < 0) || (x.keepMax ?? 0) > over));
    const sh = isShort(r.dark);
    const t = `with the sky at level 0, ln of the share of its own light each pixel keeps against its distance fits a line with misfit ${fits(r.dark)}, slope ${slots(r.dark).map((x) => round(x.fit!.slope, 4)).join(", ")} and greatest share kept ${r.dark.filter((x) => !x.short).map((x) => round(x.keepMax ?? 0, 4)).join(", ")}`;
    parts.push(bad.length ? { tag: "b", status: "fail", text: `with the sky at level 0 the air adds light or does not darken the far ground by distance: ${t}; slot ${bad.map((x) => x.slot).join(", ")} is not under ${lim.fit} with a falling slope and no share over ${round(over, 4)}` } : sh.length ? { tag: "b", status: "partial", text: `${shortText(sh)}: ${t}` } : { tag: "b", status: "pass", text: `${t}: under ${lim.fit}, each falling, none over ${round(over, 4)}` });
  }
  // (c)
  if ("notRead" in r.pitch) parts.push({ tag: "c", status: "partial", text: r.pitch.notRead });
  else {
    const s = r.pitch.slots.filter((x) => !x.short);
    const sh = isShort(r.pitch.slots);
    const off = s.filter((x) => !x.fit || x.fit.misfit >= lim.fit);
    const screen = s.filter((x) => x.row && x.row.misfit < lim.fit);
    const rows = s.map((x) => `slot ${x.slot} ${x.row ? round(x.row.misfit, 4) : "no spread"}`).join(", ");
    const t = `with the camera tipped ${r.pitch.deg > 0 ? "up" : "down"} ${Math.abs(r.pitch.deg)} degrees${r.pitch.testDensity !== undefined ? ` at a test air density of ${round(r.pitch.testDensity, 6)} per metre (the page's own air changes ln of the share kept by only ${round(r.pitch.pageSpan ?? 0, 4)} over this view, under the ${round(hazeTestSpan(lim.fit), 3)} a fit needs to rise above the read error)` : ""}, the fit against distance reads misfit ${fits(s)}, and the fit against the screen row ${rows}`;
    const why = [off.length ? `the fit against distance does not hold for slot ${off.map((x) => x.slot).join(", ")} (not under ${lim.fit})` : "", screen.length ? `the fit against the screen row holds for slot ${screen.map((x) => x.slot).join(", ")} (under ${lim.fit})` : ""].filter(Boolean);
    parts.push(!why.length && !noFit(s).length && sh.length ? { tag: "c", status: "partial", text: `${shortText(sh)}: ${t}` } : why.length || noFit(s).length ? { tag: "c", status: "fail", text: `the haze does not move with the distance when the camera tips: ${t}; ${why.join("; ") || "a slot has no spread"}` } : { tag: "c", status: "pass", text: `${t}: distance under ${lim.fit}, row at or over it` });
  }
  return lawVerdict("haze", parts, hazeMeasured(r), { a: ["hazeFit"], b: ["hazeMove", "hazeFit"], c: ["hazeFit"] });
}

type Grid = { slot: number[]; ink: number[]; coverage: number[]; w: number; h: number };

/** One slot's read pixels: frame index, distance and row. */
export type SlotPixels = { slot: number; p: Int32Array; d: Float32Array; row: Float32Array };

/** The read pixels of a view, by slot (header): on the sheet, fully covered, no ink, HAZE_ERODE texels inside their slot. */
export function hazePixels(v: LawView, grid: Grid, full: number, unbounded = false): SlotPixels[] {
  const inner = new Uint8Array(grid.w * grid.h);
  const ok = (t: number) => isBare(grid, t, full);
  // Past the sheet, on a page with an unbounded field (`__paint.unbounded()`), the surface runs to the horizon with the
  // sheet's reads clamped to its edge (shade.ts PK_FIELD_UNBOUNDED): a pixel there reads the slot of the nearest edge
  // texel, kept where that texel and every texel within HAZE_ERODE of it (the grid clamped to its edge) share its slot and are fully covered.
  const outer = new Uint8Array(grid.w * grid.h);
  if (unbounded)
    for (let ty = 0; ty < grid.h; ty++)
      for (let tx = 0; tx < grid.w; tx++) {
        const t = ty * grid.w + tx;
        if (!ok(t)) continue;
        const s = Math.round(grid.slot[t]!);
        let all = true;
        for (let dy = -HAZE_ERODE; dy <= HAZE_ERODE && all; dy++)
          for (let dx = -HAZE_ERODE; dx <= HAZE_ERODE && all; dx++) {
            const u = Math.min(grid.h - 1, Math.max(0, ty + dy)) * grid.w + Math.min(grid.w - 1, Math.max(0, tx + dx));
            all = ok(u) && Math.round(grid.slot[u]!) === s;
          }
        outer[t] = all ? 1 : 0;
      }
  for (let ty = HAZE_ERODE; ty < grid.h - HAZE_ERODE; ty++)
    for (let tx = HAZE_ERODE; tx < grid.w - HAZE_ERODE; tx++) {
      const t = ty * grid.w + tx;
      if (!ok(t)) continue;
      const s = Math.round(grid.slot[t]!);
      let all = true;
      for (let dy = -HAZE_ERODE; dy <= HAZE_ERODE && all; dy++)
        for (let dx = -HAZE_ERODE; dx <= HAZE_ERODE && all; dx++) {
          const u = (ty + dy) * grid.w + tx + dx;
          all = ok(u) && Math.round(grid.slot[u]!) === s;
        }
      inner[t] = all ? 1 : 0;
    }
  const by = new Map<number, { p: number[]; d: number[]; row: number[] }>();
  for (let y = 0; y < v.h; y++)
    for (let x = 0; x < v.w; x++) {
      const f: [number, number] = [(x + 0.5) / v.w, (y + 0.5) / v.h];
      const at = frameToPage(v, f);
      if (!at) continue;
      const off = !onSheet(at);
      if (off && !unbounded) continue;
      const tx = Math.min(grid.w - 1, Math.max(0, Math.floor(at[0] * grid.w)));
      const ty = Math.min(grid.h - 1, Math.max(0, Math.floor(at[1] * grid.h)));
      const t = ty * grid.w + tx;
      if (!(off ? outer[t] : inner[t])) continue;
      const ray = frameRay(v, f);
      const hit = ray && hitPlane(ray.origin, ray.dir);
      if (!hit) continue;
      const s = Math.round(grid.slot[t]!);
      if (!by.has(s)) by.set(s, { p: [], d: [], row: [] });
      const e = by.get(s)!;
      e.p.push(y * v.w + x);
      e.d.push(hit.dist);
      e.row.push(y);
    }
  return [...by].sort((a, b) => a[0] - b[0]).map(([slot, e]) => ({ slot, p: Int32Array.from(e.p), d: Float32Array.from(e.d), row: Float32Array.from(e.row) }));
}

/**
 * ln of each pixel's linear RGB distance to `to`, with the distances and rows of the pixels where it is above 0. `to` is
 * one colour (three numbers: the same haze light at every pixel) or one per pixel (`3 x s.p.length` numbers, in the slot's
 * pixel order: an artist sky's haze light differs by the pixel's view direction, `hazeLightFn`).
 */
export function lnTo(data: ArrayLike<number>, s: SlotPixels, to: ArrayLike<number>): { d: number[]; row: number[]; ln: number[] } {
  const d: number[] = [];
  const row: number[] = [];
  const ln: number[] = [];
  const per = to.length > 3;
  for (let i = 0; i < s.p.length; i++) {
    const k = 4 * s.p[i]!;
    const j = per ? 3 * i : 0;
    const e = Math.hypot(data[k]! - to[j]!, data[k + 1]! - to[j + 1]!, data[k + 2]! - to[j + 2]!);
    if (!(e > 0)) continue;
    d.push(s.d[i]!);
    row.push(s.row[i]!);
    ln.push(Math.log(e));
  }
  return { d, row, ln };
}

/**
 * The share of the ground's own colour the air keeps at each read pixel, `keepHat`, from two frames of the same page at the
 * same time and lights: `on` with the page's air and `off` with density 0 (the haze adds nothing). The honest haze gives
 * C_on - H = (C_off - H) keep(d), so per pixel keepHat = (C_on - H) . (C_off - H) / |C_off - H|^2 is keep(d), whatever C_off
 * is (waves, many colours). `to` is H: one colour (three numbers) or one per pixel (`3 x s.p.length`). A pixel counts where
 * |C_off - H| is at least HAZE_MIN_CONTRAST of |C_off| + |H| and at least HALF_MIN_NORMAL (under it half float's steps are
 * absolute, not relative) and keepHat is above 0. Returns ln keepHat with its distances
 * and rows, the greatest keepHat, and how many pixels the slot offered.
 */
export function keepHatLn(on: ArrayLike<number>, off: ArrayLike<number>, s: SlotPixels, to: ArrayLike<number>): { d: number[]; row: number[]; ln: number[]; max: number; offered: number } {
  const d: number[] = [];
  const row: number[] = [];
  const ln: number[] = [];
  let max = -Infinity;
  const per = to.length > 3;
  for (let i = 0; i < s.p.length; i++) {
    const k = 4 * s.p[i]!;
    const j = per ? 3 * i : 0;
    const e0 = off[k]! - to[j]!;
    const e1 = off[k + 1]! - to[j + 1]!;
    const e2 = off[k + 2]! - to[j + 2]!;
    const e = Math.hypot(e0, e1, e2);
    const scale = Math.hypot(off[k]!, off[k + 1]!, off[k + 2]!) + Math.hypot(to[j]!, to[j + 1]!, to[j + 2]!);
    if (!(e > 0) || e < Math.max(HAZE_MIN_CONTRAST * scale, HALF_MIN_NORMAL)) continue;
    const keep = ((on[k]! - to[j]!) * e0 + (on[k + 1]! - to[j + 1]!) * e1 + (on[k + 2]! - to[j + 2]!) * e2) / (e * e);
    if (!(keep > 0)) continue;
    d.push(s.d[i]!);
    row.push(s.row[i]!);
    ln.push(Math.log(keep));
    if (keep > max) max = keep;
  }
  return { d, row, ln, max, offered: s.p.length };
}

/**
 * The slots' fits of ln keepHat (`keepHatLn`) on the frames `on` (the page's air) and `off` (air density 0) against `to`
 * (one colour, or a function of the slot that gives its per-pixel colours), rows too when `withRow`. A slot with under
 * MIN_SET_PX pixels to read is left out; one that offers MIN_SET_PX but counts fewer is kept as `short` (its part is partial).
 */
export function fitKeep(on: ArrayLike<number>, off: ArrayLike<number>, sets: SlotPixels[], to: ArrayLike<number> | ((s: SlotPixels) => ArrayLike<number>), withRow: boolean): SlotFit[] {
  return sets.flatMap<SlotFit>((s) => {
    const l = keepHatLn(on, off, s, typeof to === "function" ? to(s) : to);
    if (l.offered < MIN_SET_PX) return [];
    if (l.ln.length < MIN_SET_PX) return [{ slot: s.slot, px: l.ln.length, fit: null, short: true }];
    return [{ slot: s.slot, px: l.ln.length, fit: lineFit(l.d, l.ln), keepMax: l.max, dMin: l.d.reduce((a, b) => Math.min(a, b), Infinity), dMax: l.d.reduce((a, b) => Math.max(a, b), 0), ...(withRow ? { row: lineFit(l.row, l.ln) } : {}) }];
  });
}

/** The haze's light from the page's tokens: the sky's radiance HORIZON_LIFT (a sine) above the horizon. */
export function hazeLight(colours: Vec3[], props: Record<string, unknown>, named: Record<string, Vec3> = {}): Vec3 {
  const ramp = buildRamp(colours[0]!, colours[1]!, colours.slice(2), named);
  const z = skyColours({ level: Number(props["level"] ?? 1), zenith: Number(props["zenith"]), horizon: Number(props["horizon"]) }, ramp);
  return skyRadiance(z.zenith, z.horizon, HORIZON_LIFT / Math.hypot(1, HORIZON_LIFT));
}

/**
 * The haze's light as a function of a pixel's view direction, from the page's tokens: `lights.sky`'s is one colour at every
 * direction (`hazeLight`, bit for bit as before); an artist sky's is its radiance along the direction's horizon, lifted
 * HORIZON_LIFT (a sine) above it, as glsl/air.ts reads it: `surroundOf` at `normalize(horizonDirOf(dir) + HORIZON_LIFT up)`.
 */
export function hazeLightFn(light: SurroundInfo, colours: Vec3[], named: Record<string, Vec3>, up: Vec3): (dir: Vec3) => Vec3 {
  if (light.id !== "artistSky") {
    const H = hazeLight(colours, light.props, named);
    return () => H;
  }
  const L = surroundOf(light, buildRamp(colours[0]!, colours[1]!, colours.slice(2), named), up);
  return (dir) => {
    const h = horizonDirOf(dir, up);
    const v: Vec3 = [h[0] + HORIZON_LIFT * up[0], h[1] + HORIZON_LIFT * up[1], h[2] + HORIZON_LIFT * up[2]];
    const l = Math.hypot(v[0], v[1], v[2]);
    return L([0, 0, 0], [v[0] / l, v[1] / l, v[2] / l]);
  };
}

/** The haze's light at pixels `p` (frame indexes) of view `v`: three numbers a pixel, from each pixel's own ray. */
export function pixelsHazeLight(v: LawView, p: ArrayLike<number>, H: (dir: Vec3) => Vec3): Float64Array {
  const out = new Float64Array(3 * p.length);
  for (let i = 0; i < p.length; i++) {
    const ray = frameRay(v, [((p[i]! % v.w) + 0.5) / v.w, (Math.floor(p[i]! / v.w) + 0.5) / v.h])!;
    out.set(H(ray.dir), 3 * i);
  }
  return out;
}

/**
 * (b1)'s raw share: the mean over `far` of (D' - D) . dH / |dH|^2, D = on - off per pixel in linear RGB. `dH` is one
 * change (three numbers, the same at every pixel) or one per pixel (`3 x far.length` numbers: an artist sky's change
 * depends on the view direction), each pixel then taken against its own.
 */
export function moveShare(far: ArrayLike<number>, on: ArrayLike<number>, off: ArrayLike<number>, onS: ArrayLike<number>, offS: ArrayLike<number>, dH: ArrayLike<number>): number {
  if (dH.length > 3) {
    let each = 0;
    for (let i = 0; i < far.length; i++) {
      const k = 4 * far[i]!;
      const d = 3 * i;
      let dot = 0;
      for (let c = 0; c < 3; c++) dot += (onS[k + c]! - offS[k + c]! - (on[k + c]! - off[k + c]!)) * dH[d + c]!;
      each += dot / (dH[d]! ** 2 + dH[d + 1]! ** 2 + dH[d + 2]! ** 2);
    }
    return far.length ? each / far.length : 0;
  }
  const n2 = dH[0]! ** 2 + dH[1]! ** 2 + dH[2]! ** 2;
  let sum = 0;
  for (let i = 0; i < far.length; i++) {
    const k = 4 * far[i]!;
    for (let c = 0; c < 3; c++) sum += (onS[k + c]! - offS[k + c]! - (on[k + c]! - off[k + c]!)) * dH[c]!;
  }
  return far.length ? sum / n2 / far.length : 0;
}

/**
 * (b1): the raw share (`moveShare`) over the haze share the air predicts at the same pixels, the mean of 1 - keep(d)
 * over `dist` (glsl/air.ts `airKeep`). Not judged (a reason) when that mean is under HAZE_MIN_SHARE or there is no air.
 */
export function moveOfAir(raw: number, dist: ArrayLike<number>, air: AirOptions | null): { share: number; raw: number; predicted: number } | { notRead: string } {
  if (!air) return { notRead: "the page has no air, so it predicts no haze to divide the move by" };
  let sum = 0;
  for (let i = 0; i < dist.length; i++) sum += 1 - airKeep(air, dist[i]!);
  const predicted = dist.length ? sum / dist.length : 0;
  if (!(predicted >= HAZE_MIN_SHARE)) return { notRead: `the page's air predicts a haze share of ${round(predicted, 4)} over the farthest tenth, under ${HAZE_MIN_SHARE}, too little haze to judge the move by (its read error would be over a tenth of it)` };
  return { share: raw / predicted, raw, predicted };
}

/**
 * The whole frame's linear RGBA (`__paint.linear`, rows top down), sent from the page as base64 bytes, as the harness's
 * `linearLuminance` sends its luminance and `PageHandle.linear` now sends its floats. (A plain number array was about
 * seven times slower for a frame: 45 s a scheme for this law's six frames in the first measured run.)
 */
export async function linearRgba(c: Pick<Ctx, "h">, w: number, h: number): Promise<Float32Array> {
  const b64 = await c.h.hook<string>(
    `(() => { const l = __paint.linear(0, 0, ${w}, ${h}); const b = new Uint8Array(l.data.buffer, l.data.byteOffset, l.data.byteLength); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); })()`,
  );
  const buf = Buffer.from(b64, "base64");
  return new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

const grid = (c: Ctx) => readSheet(c.h);

/** The haze law's reading on an open page (header). Puts every light, the palette and the camera back. */
export async function readHaze(c: Ctx): Promise<HazeReading> {
  const sky = surroundLight(c);
  if (sky < 0) return { notRead: "no sky light (a surround) is on, so the haze has no sky colour to fade toward" };
  const id = c.lights[sky]!.id;
  if (id !== "sky" && id !== "artistSky") return { notRead: `the surround is lights.${id}: the law reads the haze's colour from lights.sky's zenith and horizon (hazeLight) or lights.artistSky's radiance along the horizon (hazeLightFn), and has no twin for this surround` };
  const cam = await lawCamera(c);
  if (cam.kind !== "perspective") return { notRead: `the page draws through ${cam.kind === "ortho" ? "the ortho camera, where every pixel is the same distance away" : "a host camera"}, so there is no distance the haze can follow` };
  const tok = await tokenColours(c);
  if ("unset" in tok) return { notRead: `${unsetLine(tok.unset)}, so the sky's colour is unknown` };
  const props = c.lights[sky]!.props;
  const light: SurroundInfo = { id, props };
  const artist = id === "artistSky";
  const up = artist ? await c.h.hook<Vec3>("__paint.up()") : ([0, 0, 1] as Vec3);
  // H per pixel: lights.sky's is one colour (the same at every direction); an artist sky's follows each pixel's view direction.
  const Hf = hazeLightFn(light, tok.colours, tok.named, up);
  const H = artist ? null : Hf([0, 0, 0]);
  const hazeTo = (v: LawView) => (H ?? ((s: SlotPixels) => pixelsHazeLight(v, s.p, Hf)));
  const full = c.th("relight.fullCoverage");
  const tokenNames = allTokenNames(tok);
  const inline = await inlineTokens(c, tokenNames);
  let swapped = false;
  let tipped = false;
  let airChanged = false;
  try {
    const [w, h] = await c.h.hook<[number, number]>("[innerWidth, innerHeight]");
    const read = () => linearRgba(c, w, h);
    // The page's air with density 0 (the haze adds nothing: keep 1), same metres; false on a page with no air (the frame stays the same).
    const pageAir = await c.h.hook<AirOptions | null>("__paint.air()");
    const readAirOff = async () => {
      airChanged = true;
      await c.h.hook(`__paint.setAir(${json({ density: 0, metres: pageAir?.metres ?? 1 })})`);
      const f = await read();
      await c.h.hook("__paint.setAir(null)");
      return f;
    };
    const setSky = async (p: Record<string, unknown> | null) => {
      await c.h.hook(`__paint.setLight(${sky}, null)`);
      if (p) await c.h.hook(`__paint.setLight(${sky}, ${json(p)})`);
    };
    const v: LawView = { camera: cam, w, h };
    const unbounded = await c.h.hook<boolean>("__paint.unbounded()");
    const sets = hazePixels(v, await grid(c), full, unbounded);
    const none = `no slot holds ${MIN_SET_PX} px whose ray meets the sheet on a fully covered texel with no ink, ${HAZE_ERODE} texels inside its slot`;
    let near: SlotFit[] | { notRead: string };
    let dark: SlotFit[] | { notRead: string };
    let move: { share: number; raw: number; predicted: number; px: number } | { notRead: string };
    let pitch: { camera: Camera; deg: number; slots: SlotFit[]; testDensity?: number; pageSpan?: number } | { notRead: string };
    try {
      const declared = await read();
      const n = fitKeep(declared, await readAirOff(), sets, hazeTo(v), false);
      near = n.length ? n : { notRead: none };
      // (b): the sky lights no surface, then the sky at level 0.
      await setSky({ fill: 0, mirror: 0 });
      const on = await read();
      await setSky({ level: 0 });
      const off = await read();
      const offAir = await readAirOff();
      await setSky(null);
      const d = fitKeep(off, offAir, sets, [0, 0, 0], false);
      dark = d.length ? d : { notRead: none };
      // (b1): the tokens at the sky's zenith and horizon, swapped (fill.ts's swap).
      // An artist sky has no ramp stops: it swaps its zenith's and its haze's named tokens, and its change is read per pixel.
      const zt = artist ? null : tokenAt(tok.colours, Number(props["zenith"]));
      const ht = artist ? null : tokenAt(tok.colours, Number(props["horizon"]));
      const zk = artist ? (props["zenith"] as { token: string }).token : "";
      const hk = artist ? (props["haze"] as { token: string }).token : "";
      const all = sets.flatMap((s) => [...s.p].map((p, i) => ({ p, d: s.d[i]! })));
      all.sort((a, b) => b.d - a.d);
      const tenth = all.slice(0, Math.floor(all.length / 10));
      const far = Int32Array.from(tenth, (x) => x.p);
      if (!artist && (zt === null || ht === null)) move = { notRead: `the sky's ${zt === null ? `zenith (${props["zenith"]})` : `horizon (${props["horizon"]})`} is not on a token's ramp stop, so no token swap reaches it` };
      else if (!artist && zt === ht) move = { notRead: `the sky's zenith and horizon sit on one token, ${tok.names[zt!]}, so a swap changes nothing` };
      else if (artist && zk === hk) move = { notRead: `the sky's zenith and haze sit on one named token, ${zk}, so a swap changes nothing` };
      else if (Math.floor(all.length / 10) < MIN_SET_PX) move = { notRead: `the farthest tenth of the read pixels holds ${Math.floor(all.length / 10)} px, under ${MIN_SET_PX}` };
      else {
        // The swap: ramp tokens exchange two colours; named tokens exchange two keys' colours and css values.
        const cols = tok.colours.slice();
        const nm = { ...tok.named };
        if (artist) [nm[zk], nm[hk]] = [nm[hk]!, nm[zk]!];
        else [cols[zt!], cols[ht!]] = [cols[ht!]!, cols[zt!]!];
        const swappedNames = artist ? [tok.namedNames[zk]!, tok.namedNames[hk]!] : [tok.names[zt!]!, tok.names[ht!]!];
        const swappedCss = artist ? [tok.namedCss[hk]!, tok.namedCss[zk]!] : [tok.css[ht!]!, tok.css[zt!]!];
        const Hs = hazeLightFn(light, cols, nm, up);
        // dH: one change for lights.sky; one per far pixel (its own view direction) for an artist sky.
        const dH: ArrayLike<number> = artist
          ? (() => {
              const was = pixelsHazeLight(v, far, Hf);
              const now = pixelsHazeLight(v, far, Hs);
              return now.map((x, i) => x - was[i]!);
            })()
          : [Hs([0, 0, 0])[0] - H![0], Hs([0, 0, 0])[1] - H![1], Hs([0, 0, 0])[2] - H![2]];
        let least = Infinity;
        for (let i = 0; i + 2 < dH.length; i += 3) least = Math.min(least, Math.hypot(dH[i]!, dH[i + 1]!, dH[i + 2]!));
        if (least < 1e-6) move = { notRead: `swapping ${swappedNames.join(" and ")} leaves the haze's sky colour as it was${artist ? " at some far pixel" : ""}, so it cannot move` };
        else {
          swapped = true;
          await c.h.hook(`__paint.setPalette(${json({ [swappedNames[0]!]: swappedCss[0], [swappedNames[1]!]: swappedCss[1] })})`);
          await setSky({ fill: 0, mirror: 0 });
          const onS = await read();
          await setSky({ level: 0 });
          const offS = await read();
          await setSky(null);
          await putTokensBack(c, tokenNames, inline);
          swapped = false;
          const m = moveOfAir(moveShare(far, on, off, onS, offS, dH), Float64Array.from(tenth, (x) => x.d), await c.h.hook<AirOptions | null>("__paint.air()"));
          move = "notRead" in m ? m : { ...m, px: far.length };
        }
      }
      // (c): the camera tipped up.
      // The tip is +HAZE_PITCH degrees; where that view has no slot of MIN_SET_PX pixels, -HAZE_PITCH (named in the line).
      pitch = { notRead: "" };
      for (const deg of [HAZE_PITCH, -HAZE_PITCH]) {
        const tip = hazePitched(cam, deg);
        tipped = true;
        await c.h.hook(`__paint.setCamera(${json(tip)})`);
        const vt: LawView = { camera: tip, w, h };
        const tsets = hazePixels(vt, await grid(c), full, unbounded);
        if (!tsets.some((x) => x.p.length >= MIN_SET_PX)) {
          pitch = { notRead: `with the camera tipped up ${HAZE_PITCH} degrees or down ${HAZE_PITCH} degrees, ${none}` };
          continue;
        }
        // The tipped view's distances, from the camera's maths (the read set, before any frame). Where the page's own air
        // changes ln keep by less than hazeTestSpan over them, the fit would read the half-float error: the view is read at a test density (`hazeTestDensity`).
        let dLo = Infinity;
        let dHi = 0;
        for (const x of tsets)
          for (const q of x.d) {
            dLo = Math.min(dLo, q);
            dHi = Math.max(dHi, q);
          }
        const pageSpan = pageAir ? pageAir.density * pageAir.metres * (dHi - dLo) : 0;
        const test = pageAir && pageAir.density > 0 && pageSpan < hazeTestSpan(c.th("relight.hazeFit")) ? hazeTestDensity(dHi, pageAir.metres) : null;
        let onT: Float32Array;
        if (test !== null) {
          airChanged = true;
          await c.h.hook(`__paint.setAir(${json({ density: test, metres: pageAir!.metres })})`);
          onT = await read();
          await c.h.hook("__paint.setAir(null)");
        } else onT = await read();
        const p = fitKeep(onT, await readAirOff(), tsets, hazeTo(vt), true);
        pitch = p.length ? { camera: tip, deg, slots: p, ...(test !== null ? { testDensity: test, pageSpan } : {}) } : { notRead: `with the camera tipped ${deg > 0 ? "up" : "down"} ${Math.abs(deg)} degrees, ${none}` };
        break;
      }
    } catch (e) {
      // The block also sets the camera, the palette and the lights, so an error here is the reading's, not only the linear
      // read's: the verdict words a `broken` one "the reading throws"; the float-targets case keeps its own wording.
      return linearReadError(e);
    }
    return { sky, near, move, dark, pitch };
  } finally {
    if (swapped) await putTokensBack(c, tokenNames, inline);
    if (tipped) await c.h.hook("__paint.setCamera(null)");
    if (airChanged) await c.h.hook("__paint.setAir(null)");
    await restore(c);
  }
}

/** The haze law's limits from the thresholds. */
export const hazeLimits = (th: (n: ThresholdName) => number): HazeLimits => ({ fit: th("relight.hazeFit"), move: th("relight.hazeMove") });

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function haze(c: Ctx): Promise<LawResult> {
  return hazeVerdict(await readHaze(c), hazeLimits(c.th));
}

/** The haze law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function hazeSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<HazeReading> {
  return lawSchemeReading("haze", target, opts, scheme, readHaze);
}
