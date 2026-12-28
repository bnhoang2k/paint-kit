// The falloff law: a lamp's light fades with the square of the distance, inside its cone, about its aim.
//
// - falloff: on each lamp in its turn (`eachLight`). Up to nine points on the sheet across the full-light part of its cone (where the
//   cone factor is exactly 1): along and across the aim, at up to 0.85 x (cone - soft) degrees off it. A point is
//   kept only when it is on the page and no pixel of its patch, lamp on or off, reaches the finish's highlight
//   knee (8-bit 231), where light can no longer be read back; when fewer than 4 are kept, the lamp is dimmed by
//   halves (at most to 0.25 x its level) for the fit, since the law is about shape, not level. At each kept point the
//   lamp's own diffuse light is the linear luminance with the lamp on, its specular term off (`specular: 0`; a gloss
//   lobe is not inverse square), minus with it off. Divided by the lambert factor of a flat sheet there (bulb height
//   / distance), what is left must fall as distance^-p. Points are ordered by distance from the bulb, and p is fitted
//   by least squares on log-log axes (points whose patch has any ink, or coverage under 1, in the sheet are left out
//   first: page text under the lamp darkens by its print, not by the light); it must be within
//   `relight.falloffSlack` of 2 (inverse square). The fit needs at least 4 kept points spanning ln(dmax / dmin) of at
//   least `relight.falloffSpan` (4) x the page's own fit rms (Phase 2 Task 3; it was one global span, 0.064): the rms
//   of the log residuals about the fitted line of the page's widest fit, the cone opened as below (the declared fit's
//   when the declared cone is already that wide). Measured: lights-overhead-nofalloff's declared cone (span 0.0217)
//   reads rms 0.0047 / 0.0052 / 0.0040 light and exponent -0.46 / 1.06 / -0.13; at seed 2 the exponent is off by about
//   1.2 (1.06 against the about -0.15 its wrap bias gives with no falloff), where 2 x 0.0052 / 0.0217 = 0.48 predicts
//   much less. So a narrow fit's own rms is not a safe noise measure, and the widest fit's is used.
//   Span by construction (check-fix (c)): a lamp straight above its aim with a narrow cone has all its full-light
//   points nearly equidistant from the bulb (lights-overhead.html: ln-distance 0.022 at cone 20, soft 6). When the
//   declared cone's kept samples span under `relight.falloffSpan` x the page's fit rms, the fit opens the lamp's
//   cone (and only the cone: same bulb, aim, level and falloff) so its outermost samples sit `WIDE_REACH` (45)
//   degrees off the aim; for an overhead lamp that spans ln(1 / cos 45) = 0.347. Rejected: comparing two lamp
//   heights, because a lamp's `level` is defined at its aim point (the shader scales by aim distance^2 / distance^2),
//   so the aim reads the same at any height, with or without falloff; and sampling the declared pool radially, which
//   is the 0.022 span again. If the opened cone's points still do not span enough (off the page, under the knee or
//   over ink), the law is partial ("the lamp's geometry cannot resolve its falloff").
//   The slot rule (Phase 2 Task 2d): inverse-square falloff compares like surface with like surface, and a material
//   of a different albedo is not distance. So the fit also leaves out every point whose patch has a texel on a
//   material slot other than the pool's slot (`poolSlot`): of the fully covered sheet texels on the page whose
//   centre, seen from the bulb, lies within (cone - soft) degrees of the declared aim, the slot with the most
//   texels (a tie goes to the lower slot). The pool's slot is read once, from the declared cone, and holds for the
//   opened fit too. A page with one material has every covered texel on slot 0, so the rule leaves out nothing there.
//   Points on another slot are counted apart from ink ("n on a material slot other than the pool's slot s").
//   The lamp must also light its aim point (encoded luminance gain above `relight.ambientBand`), still light its
//   new aim after `moveLight(i, 1)` (a painted pool stays behind), and outside its cone match the lamp-off frame
//   within `relight.ambientBand`. That point is on the first ring of `OUTSIDE_RINGS` (1.5 x the cone angle, then
//   down by 0.05 to 1.05 x) that has one on the page; on a ring, the first of `OUTSIDE_AZIMUTHS`: the four turns
//   along and across the aim first, in the order the probe always used (along away from the foot, along toward it,
//   across right, across left), then the rest of the ring every 15 degrees (Phase 2 Task 2d: core.html's dark lamp
//   has all four turns off the page, but its ring crosses the upper left). A point on a ring under 1.5 counts only
//   when its whole patch lies outside the cone. Every page the 1.5 ring reaches keeps its point; the tighter rings
//   are for a high lamp whose 1.5 ring falls past the page's edge (Phase 4: bar 01's lamp at z 0.35, the 1.5 ring
//   meets the sheet 40 px under the page). When no ring has a point on the page, the law is partial.
import { type LampOptions, lampRingPoint, lampSheetPoint, pageToSheet } from "../../engine/lights/lamp.ts";
import { round } from "../frames.ts";
import { onlyMeasured } from "../measured.ts";
import type { Rgba } from "../harness.ts";
import { type Ctx, firstOf, json, type LawResult, type LightInfo, shot } from "./ctx.ts";
import { atKnee, encLum, linLum } from "./pixels.ts";
import { footprint, patch, PATCH, seen, slope } from "./sample.ts";
import { SHEET_READ } from "./surface.ts";
import { cameraWhy, frameToPage, hostVerdict, lawCamera, type LawView, pageToFrame } from "./view.ts";

/** Falloff needs at least this many usable samples for its fit. */
const MIN_SAMPLES = 4;

/**
 * Degrees off the aim of the outermost falloff samples when the declared cone is too narrow to resolve the falloff:
 * a flat sheet there gets lambert cos 45 = 0.71, so matte's wrap (0.15) biases the fitted exponent by about
 * -0.15 / (0.71 + 0.15) = -0.17 at most, and for a lamp straight above its aim the samples span ln(1 / cos 45) = 0.347.
 */
const WIDE_REACH = 45;

/** A patch is usable for falloff only when no pixel in it, on or off, reaches the finish's knee. */
function belowKnee(frames: Rgba[], p: [number, number]): boolean {
  return frames.every((fr) => patch(fr, p, (o) => (atKnee(fr, o / 4) ? 1 : 0)) === 0);
}

/**
 * The falloff law's span rule, per page: the page's noise is the rms of its widest fit's log residuals (`widest`; the
 * declared fit's when the widest has none). A narrow fit's own rms is not a safe noise measure: the overhead fault's
 * declared cone (span 0.0217, rms 0.0052 at seed 2) misses its exponent by about 1.2 where 2 x 0.0052 / 0.0217 = 0.48
 * predicts much less (header, falloff). The declared cone is read when its samples span at least `ratio` x that noise; else the
 * cone is opened (`open`). Either fit resolves the falloff only when its own span is at least `ratio` x `noise`.
 */
export function falloffPlan(declared: { span: number; rms: number }, widest: { rms: number }, ratio: number): { open: boolean; noise: number } {
  const noise = Number.isFinite(widest.rms) ? widest.rms : declared.rms;
  return { open: !(declared.span >= ratio * noise) && Number.isFinite(noise), noise };
}

/**
 * What the sheet under a sample patch is: "bare" surface (no ink, full coverage, every texel on `slot`), "ink" (any
 * ink, or coverage under 1) or "slot" (bare of ink, but some texel is on a material slot other than `slot`). Ink (page
 * text) under a lamp darkens a sample by its own albedo, not by the light, so an inked patch would corrupt the falloff
 * fit; a patch on another material is left out for the same reason (header, falloff: the slot rule). Ink is judged
 * first, so a patch with both counts as ink.
 */
async function sampleSheet(c: Ctx, [fx, fy]: [number, number], slot: number, v?: LawView): Promise<"bare" | "ink" | "slot"> {
  // Under a camera the patch's own sheet footprint: the box round the sheet points its four corners show (view.ts).
  const box = v && v.camera.kind !== "ortho" ? footprint(v, [fx, fy]) : null;
  // `seen` keeps only points with a footprint, so a sample here always has one.
  if (v && v.camera.kind !== "ortho" && !box) throw new Error(`falloff: the sample at page point [${fx}, ${fy}] has no sheet footprint under the camera, yet seen() kept it`);
  const s = await c.h.hook<{ ink: number[]; coverage: number[]; slot: number[] }>(
    box
      ? `__paint.sheetRegion(${box[0]} * innerWidth, ${box[1]} * innerHeight, ${box[2] - box[0]} * innerWidth, ${box[3] - box[1]} * innerHeight)`
      : `(() => { const d = devicePixelRatio || 1, r = ${PATCH} / d; return __paint.sheetRegion(${fx} * innerWidth - r, ${fy} * innerHeight - r, 2 * r + 1 / d, 2 * r + 1 / d); })()`,
  );
  if (!(s.ink.every((v) => v <= 0) && s.coverage.every((v) => v >= 1))) return "ink";
  return s.slot.every((v) => v === slot) ? "bare" : "slot";
}

/**
 * The falloff law's slot rule (Phase 2 Task 2d): the material slot the lamp's declared full-light pool mostly falls on.
 * Of the sheet texels (`grid`, the whole page, rows top down) that are fully covered (coverage at least 1, as a kept
 * sample must be) and whose centre, seen from the bulb, lies within `cone - soft` degrees of the lamp's aim, it is the
 * slot with the most texels; a tie goes to the lower slot. -1 when no texel qualifies. A texel's centre is
 * ((x + 0.5) / w, (y + 0.5) / h) in the page frame at z 0 (the sheet's own height is ignored, as in
 * `lampSheetPoint`). The falloff fit then leaves out every sample whose patch has a texel on any other slot.
 * Self-contained (no imports; it repeats `pageToSheet`'s scale), because the check runs its source in the page so the
 * whole sheet is not copied out to node (copying it made relight about 4 x slower on lights.html: 37.6 s, not 8.8 s).
 */
export function poolSlot(
  grid: { slot: ArrayLike<number>; coverage: ArrayLike<number>; w: number; h: number },
  lamp: Pick<LampOptions, "at" | "aim" | "cone" | "soft">,
  aspect: number,
): number {
  // pageToSheet: x right, y up, short-side units, centred.
  const [sx, sy] = aspect >= 1 ? [aspect, 1] : [1, 1 / aspect];
  const toSheet = (x: number, y: number, z: number) => [(x - 0.5) * sx, (0.5 - y) * sy, z];
  const L = toSheet(lamp.at[0], lamp.at[1], lamp.at[2]);
  const A = toSheet(lamp.aim[0], lamp.aim[1], lamp.aim[2]);
  const ax = [A[0]! - L[0]!, A[1]! - L[1]!, A[2]! - L[2]!];
  const al = Math.hypot(ax[0]!, ax[1]!, ax[2]!) || 1;
  const cosFull = Math.cos(((lamp.cone - lamp.soft) * Math.PI) / 180);
  const count = new Map<number, number>();
  for (let ty = 0; ty < grid.h; ty++)
    for (let tx = 0; tx < grid.w; tx++) {
      const k = ty * grid.w + tx;
      if (!(grid.coverage[k]! >= 1)) continue;
      const P = toSheet((tx + 0.5) / grid.w, (ty + 0.5) / grid.h, 0);
      const d = [P[0]! - L[0]!, P[1]! - L[1]!, P[2]! - L[2]!];
      const dl = Math.hypot(d[0]!, d[1]!, d[2]!) || 1;
      if ((d[0]! * ax[0]! + d[1]! * ax[1]! + d[2]! * ax[2]!) / (dl * al) < cosFull) continue;
      count.set(grid.slot[k]!, (count.get(grid.slot[k]!) ?? 0) + 1);
    }
  let best = -1;
  let most = 0;
  for (const [sl, n] of [...count.entries()].sort((p, q) => p[0] - q[0])) if (n > most) [best, most] = [sl, n];
  return best;
}

/**
 * The azimuths (degrees around the aim; 0 along away from the foot, 90 across toward screen right) the falloff law's
 * outside probe tries on the 1.5 x cone ring, in order: the four turns the probe always tried, in their old order
 * (along away from the foot, along toward it, across right, across left), then the rest of the ring every 15 degrees.
 * The first that lands on the page is read, so a page whose old probe found a point keeps that point (Phase 2 Task 2d).
 */
export const OUTSIDE_AZIMUTHS: readonly number[] = [0, 180, 90, 270, ...Array.from({ length: 24 }, (_, k) => k * 15).filter((a) => a % 90 !== 0)];

/**
 * The rings, as multiples of the cone angle, the falloff law's outside probe tries in order: 1.5 (the probe's own
 * ring since Task 5a, so every page it reaches keeps its point), then down by 0.05 to 1.05. Beyond the cone the lamp
 * adds exactly nothing (the soft edge lies inside it), so any ring past 1 reads the law; the steps only keep the
 * probe as far from the edge as the page allows. Rule set before measuring (Phase 4, bar 01's high lamp).
 */
export const OUTSIDE_RINGS: readonly number[] = Array.from({ length: 10 }, (_, k) => Math.round((1.5 - 0.05 * k) * 100) / 100);

/**
 * True when every pixel on the edge of the probe's patch about frame point `p` is more than `cone` degrees off the
 * lamp's aim. `v`: the frame's camera (view.ts), which takes each edge pixel back to the sheet point it shows (ortho: the
 * pixel's own page point); a pixel whose ray misses the plane cannot be judged, so the patch is not outside.
 */
export function patchOutsideCone(lamp: Pick<LampOptions, "at" | "aim" | "cone">, aspect: number, p: [number, number], w: number, h: number, v: LawView = { camera: { kind: "ortho" }, w, h }): boolean {
  const L = pageToSheet(lamp.at, aspect);
  const A = pageToSheet(lamp.aim, aspect);
  const ax = [A[0] - L[0], A[1] - L[1], A[2] - L[2]];
  const al = Math.hypot(ax[0]!, ax[1]!, ax[2]!);
  const cosCone = Math.cos((lamp.cone * Math.PI) / 180);
  const cx = Math.round(p[0] * w);
  const cy = Math.round(p[1] * h);
  for (let k = -PATCH; k <= PATCH; k++)
    for (const [x, y] of [[cx + k, cy - PATCH], [cx + k, cy + PATCH], [cx - PATCH, cy + k], [cx + PATCH, cy + k]] as [number, number][]) {
      const q = frameToPage(v, [x / w, y / h]);
      if (!q) return false;
      const P = pageToSheet([q[0], q[1], 0], aspect);
      const d = [P[0] - L[0], P[1] - L[1], P[2] - L[2]];
      if ((d[0]! * ax[0]! + d[1]! * ax[1]! + d[2]! * ax[2]!) / (Math.hypot(d[0]!, d[1]!, d[2]!) * al) >= cosCone) return false;
    }
  return true;
}

/**
 * The falloff law's outside probe point: the first ring of OUTSIDE_RINGS, and on it the first of OUTSIDE_AZIMUTHS, with a
 * usable point; or null. `point` is the page point (on the sheet), `frame` the frame point that shows it (`seen`; the
 * same point under the ortho camera).
 */
export function outsideProbe(lamp: Pick<LampOptions, "at" | "aim" | "cone">, aspect: number, w: number, h: number, v: LawView = { camera: { kind: "ortho" }, w, h }): { ring: number; azimuth: number; point: [number, number]; frame: [number, number] } | null {
  for (const ring of OUTSIDE_RINGS)
    for (const azimuth of OUTSIDE_AZIMUTHS) {
      const point = lampRingPoint(lamp, aspect, ring * lamp.cone, azimuth);
      const frame = seen(v, point);
      if (frame && (ring === 1.5 || patchOutsideCone(lamp, aspect, frame, w, h, v))) return { ring, azimuth, point: point!, frame };
    }
  return null;
}

export async function falloff(c: Ctx): Promise<LawResult> {
  const i = firstOf(c, ["lamp"]);
  const partial = (why: string, measured: Record<string, number> = {}): LawResult => ({ status: "partial", line: `falloff PARTIAL (${why})`, measured });
  if (i < 0) return partial("no lamp light");
  const lamp = c.lights[i]!.props as unknown as LampOptions;
  const cam = await lawCamera(c);
  if (cam.kind === "host") return hostVerdict("falloff", cam)!;
  const on = await shot(c);
  await c.h.hook(`__paint.setLight(${i}, { level: 0 })`);
  const off = await shot(c);
  const aspect = on.w / on.h;
  // Every sample, aim and probe is a page point (on the sheet); `px` is the frame point a patch is read about there
  // (Task 23: through the camera, view.ts; the point itself under the ortho camera).
  const v: LawView = { camera: cam, w: on.w, h: on.h };
  const camNote = cam.kind === "ortho" ? "" : ` (${cameraWhy(cam)})`;
  const px = (p: [number, number]): [number, number] => pageToFrame(v, p) ?? [NaN, NaN];
  const full = lamp.cone - lamp.soft;
  if (!(full >= 2)) return partial(`the lamp's full-light cone (${full} degrees) is too narrow to sample`);
  const aim = lampSheetPoint(lamp, aspect, 0);
  if (!seen(v, aim)) return partial(cam.kind === "ortho" ? "the lamp's aim point is off the page" : `the lamp's aim point is not in the frame the camera draws${camNote}`);
  // The outside probe: the first usable point on the rings of OUTSIDE_RINGS, in OUTSIDE_AZIMUTHS order (outsideProbe).
  const probe = outsideProbe(lamp, aspect, on.w, on.h, v);
  if (probe === null) return partial(`no point on the rings at 1.5 down to 1.05 x the cone angle, swept every 15 degrees, lands on the page${camNote}`);
  const { ring: outsideRing, azimuth: outsideAzimuth, point: outside } = probe;
  // The slot rule: the slot the declared full-light pool mostly falls on (poolSlot); samples on another slot are left out.
  // Run in the page on the whole sheet (rows top down), so only the slot number comes back.
  const geo = { at: lamp.at, aim: lamp.aim, cone: lamp.cone, soft: lamp.soft };
  const pool = await c.h.hook<number>(
    `(${poolSlot.toString()})(${SHEET_READ}, ${json(geo)}, ${json(aspect)})`,
  );

  // Samples across the full-light part of the cone (where the cone factor is exactly 1): along the aim and across
  // it, at up to 0.85 of its angle. Kept only on the page and below the knee; then ordered by distance.
  const L = pageToSheet(lamp.at, aspect);
  const sampleAt = (fitCone: number) => {
    const reach = 0.85 * (fitCone - lamp.soft);
    const turns: [number, boolean][] = [-1, -0.5, 0, 0.5, 1].map((k) => [k * reach, false] as [number, boolean]);
    turns.push(...[-1, -0.5, 0.5, 1].map((k) => [k * reach, true] as [number, boolean]));
    return turns.map(([deg, across]) => lampSheetPoint(lamp, aspect, deg, across)).filter((p): p is [number, number] => seen(v, p) !== null);
  };
  const distOf = (p: [number, number]) => {
    const P = pageToSheet([p[0], p[1], 0], aspect);
    return Math.hypot(L[0] - P[0], L[1] - P[1], L[2] - P[2]);
  };
  // The page's own fit at a cone: kept points ordered by distance, its exponent, its span and the rms scatter of its
  // log residuals about the fitted line (the noise the span has to beat).
  const fitAt = async (cone: number) => {
    const onPagePoints = sampleAt(cone);
    // Patches over ink or partial coverage are left out: they measure the print, not the light. So are patches on a
    // material slot other than the pool's (the slot rule): a different albedo is not distance.
    const points: [number, number][] = [];
    let otherSlot = 0;
    for (const p of onPagePoints) {
      const kind = await sampleSheet(c, p, pool, v);
      if (kind === "bare") points.push(p);
      else if (kind === "slot") otherSlot++;
    }
    // The fit reads the lamp's diffuse light alone: its specular term is off (on a glossy material the lobe adds a
    // shape that is not inverse square). A bright lamp pushes its pool into the knee. The law is about shape, not
    // level, so the lamp is dimmed by halves (at most twice) until enough points read below the knee.
    await c.h.hook(`__paint.setLight(${i}, { level: ${json(lamp.level)}, specular: 0, cone: ${json(cone)} })`);
    let fit = await shot(c);
    let dim = 1;
    let kept = points.filter((p) => belowKnee([fit, off], px(p)));
    for (const k of [0.5, 0.25]) {
      if (kept.length >= MIN_SAMPLES) break;
      await c.h.hook(`__paint.setLight(${i}, { level: ${json(lamp.level * k)} })`);
      const f = await shot(c);
      const k2 = points.filter((p) => belowKnee([f, off], px(p)));
      if (k2.length > kept.length) [fit, dim, kept] = [f, k, k2];
    }
    const samples = kept
      .map((p) => {
        const d = distOf(p);
        return { d, lambert: L[2] / d, gain: patch(fit, px(p), linLum(fit)) - patch(off, px(p), linLum(off)) };
      })
      .sort((a, b) => a.d - b.d);
    const span = samples.length >= 2 ? Math.log(samples.at(-1)!.d / samples[0]!.d) : 0;
    const lit = samples.every((s) => s.gain > 0);
    const exponent = samples.length >= 2 && lit ? -slope(samples.map((s) => Math.log(s.d)), samples.map((s) => Math.log(s.gain / s.lambert))) : NaN;
    const xs = samples.map((s) => Math.log(s.d));
    const ys = samples.map((s) => Math.log(Math.max(s.gain, 1e-6) / s.lambert));
    const mx = xs.reduce((p, q) => p + q, 0) / Math.max(xs.length, 1);
    const my = ys.reduce((p, q) => p + q, 0) / Math.max(ys.length, 1);
    const rms = Number.isFinite(exponent) ? Math.sqrt(xs.reduce((acc, x, k) => acc + (ys[k]! - (my - exponent * (x - mx))) ** 2, 0) / xs.length) : NaN;
    return { samples, dim, inked: onPagePoints.length - points.length - otherSlot, otherSlot, span, lit, exponent, rms };
  };
  // The page's own noise is the rms of its widest fit: the cone opened so the outer samples sit WIDE_REACH off the
  // aim (the declared cone when that is already as wide), not the narrow fit's own rms, which the overhead fault
  // showed is not a safe noise measure (header, falloff). The declared cone is read when its samples span at least
  // `relight.falloffSpan` x that rms; otherwise the shade is opened for the fit only, and the law is read there.
  const ratio = c.th("relight.falloffSpan");
  const wide = Math.max(lamp.cone, lamp.soft + WIDE_REACH / 0.85);
  const declared = await fitAt(lamp.cone);
  const widest = wide === lamp.cone ? declared : await fitAt(wide);
  const { open, noise } = falloffPlan(declared, widest, ratio);
  const fitCone = open ? wide : lamp.cone;
  const { samples, dim, inked, otherSlot, span, lit, exponent } = fitCone === lamp.cone ? declared : widest;
  const rms = noise;
  const aimGain = patch(on, px(aim!), encLum(on)) - patch(off, px(aim!), encLum(off));
  // The aim is read under the same rule as the samples and the moved aim: over a burned hole, ink or another material
  // the lamp has nothing to light, so a zero there is not a lamp that ignores setLight (issue #3, flaw 1).
  const aimKind = await sampleSheet(c, aim!, pool, v);
  const outsideDiff = Math.abs(patch(on, px(outside), encLum(on)) - patch(off, px(outside), encLum(off)));

  // The lamp moved to its second test position must light its new aim point (a painted pool stays behind).
  await c.h.hook(`__paint.setLight(${i}, { level: ${json(lamp.level)}, specular: ${json(lamp.specular ?? 1)}, cone: ${json(lamp.cone)} })`);
  await c.h.hook(`__paint.moveLight(${i}, 1)`);
  const moved = (await c.h.hook<LightInfo[]>("__paint.lights()"))[i]!.props as unknown as LampOptions;
  const movedAim = lampSheetPoint(moved, aspect, 0);
  let movedGain = NaN;
  // The new aim is read only where the samples are: on full coverage with no ink, on the pool's slot. A point over a
  // burned hole, ink or another material has nothing the lamp can light, so the move reads partial there (issue #3).
  const movedKind = seen(v, movedAim) ? await sampleSheet(c, movedAim!, pool, v) : null;
  if (movedKind === "bare") {
    const mOn = await shot(c);
    await c.h.hook(`__paint.setLight(${i}, { level: 0 })`);
    const mOff = await shot(c);
    movedGain = patch(mOn, px(movedAim!), encLum(mOn)) - patch(mOff, px(movedAim!), encLum(mOff));
  }

  const band = c.th("relight.ambientBand");
  const slack = c.th("relight.falloffSlack");
  const measured: Record<string, number> = {
    "falloff.rms": rms,
    "falloff.exponent": exponent,
    "falloff.span": span,
    "falloff.samples": samples.length,
    "falloff.inked": inked,
    "falloff.otherSlot": otherSlot,
    "falloff.poolSlot": pool,
    "falloff.outsideAzimuth": outsideAzimuth,
    "falloff.outsideRing": outsideRing,
    "falloff.dim": dim,
    "falloff.cone": fitCone,
    "falloff.declaredSpan": declared.span,
    ...(Number.isFinite(declared.rms) ? { "falloff.declaredRms": declared.rms } : {}), // NaN: too few samples in the declared cone, and the opened one is read
    "falloff.fitRms": fitCone === lamp.cone ? declared.rms : widest.rms,
    "falloff.minSpan": ratio * rms,
    "falloff.cosMax": samples[0]?.lambert ?? NaN,
    "falloff.cosMin": samples.at(-1)?.lambert ?? NaN,
    "falloff.aimGain": aimGain,
    "falloff.movedGain": movedGain,
    "falloff.outsideDiff": outsideDiff,
  };
  const facts = `exponent ${round(exponent, 2)} (inverse square is 2) over ${samples.length} samples (${inked} left out over ink${otherSlot ? `, ${otherSlot} on a material slot other than the pool's slot ${pool}` : ""}) at ${dim} x level${fitCone !== lamp.cone ? ` with the cone opened from ${lamp.cone} to ${round(fitCone, 1)} degrees (the declared one's samples span ln-distance ${round(declared.span, 3)}, under ${ratio} x the page's fit rms ${round(noise, 4)})` : ""} spanning ln-distance ${round(span, 3)} (the page's fit rms ${round(noise, 4)}), aim gain ${round(aimGain)}, moved-aim gain ${round(movedGain)}, at ${outsideRing} x cone${OUTSIDE_AZIMUTHS.indexOf(outsideAzimuth) >= 4 ? ` (ring azimuth ${outsideAzimuth} degrees)` : ""} ${round(outsideDiff)} from lamp off`;
  const problems: string[] = [];
  if (aimKind === "bare" && aimGain <= band) problems.push(`turning the lamp off changes its aim point by ${round(aimGain)}, at or under ${band}: the light does not answer setLight`);
  else if (Number.isFinite(movedGain) && movedGain <= band) problems.push(`moved to its second test position, the lamp adds ${round(movedGain)} at its new aim, at or under ${band}: the light does not follow the lamp`);
  if (outsideDiff > band) problems.push(`at ${outsideRing} x the cone angle (ring azimuth ${outsideAzimuth} degrees) the lamp still adds ${round(outsideDiff)}, over ${band}`);
  if (problems.length) return { status: "fail", line: `falloff FAIL (${problems.join("; ")}; ${facts})`, measured };
  const onWhat = (k: "ink" | "slot" | "bare") => (k === "ink" ? "ink or partial coverage (a burned hole, the print)" : k === "slot" ? `a material slot other than the pool's slot ${pool}` : "the pool's surface, yet its patch read no number");
  if (aimKind !== "bare") return partial(`the lamp's aim point lands on ${onWhat(aimKind)}, which the lamp's samples leave out; ${facts}`, measured);
  if (!Number.isFinite(movedGain)) {
    const where = movedKind === null ? `aims off the page${camNote}` : `aims at ${onWhat(movedKind)}, which the lamp's samples leave out`;
    return partial(`the lamp's second test position ${where}; ${facts}`, measured);
  }
  if (samples.length < MIN_SAMPLES) return partial(`only ${samples.length} samples in the full-light cone are on the page and under the finish's knee, needs ${MIN_SAMPLES}; ${facts}`, measured);
  // The span gate: span against the widest fit's rms (`falloffPlan`), never the narrow fit's own.
  if (!(span >= ratio * rms) && lit) return partial(`the lamp's geometry cannot resolve its falloff: its full-light samples span ln-distance ${round(span, 3)}, under ${ratio} x the page's own fit rms ${round(noise, 4)}; ${facts}`, measured);
  if (!lit || !(Math.abs(exponent - 2) <= slack)) return { status: "fail", line: `falloff FAIL (the lamp's light falls with distance^${round(exponent, 2)}, not within ${slack} of inverse square; ${facts})`, measured };
  return onlyMeasured("falloff", { status: "pass", line: `falloff pass (${facts})`, measured }, measured);
}
