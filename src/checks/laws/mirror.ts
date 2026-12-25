// The mirror law (Phase 4 Task 11; spec, "Laws, checks and faults", `mirror`, and Behavior 20, "water mirrors the sky
// more as the view nears grazing, along Schlick's curve, and the mirror goes when the sky goes"). No light or material
// declares it: it needs a grazing view, which the page decides, so a bar lists it in bar.json.
//
// Reading (`readMirror`), on the page frozen at relight's time, text hidden, the finish's grain at 0 (it is added to
// lightness, so it would bend the reflection's share):
// - the sky is the first surround that is on, the mirror the first water material (`materials.water`, the one kit
//   material that sets a mirror share in wave 1), its head-on reflectance f0 = ((n - 1) / (n + 1))^2 (fresnel.ts
//   `f0OfIor`) from the index the first water field reports (`__paint.fields()`, kind "water"), or, with none, the first ocean field's `ior` (`waterIor`);
// - the page must have a tilt option (`__paint.tiltOptions()`), since the eye is fixed: the law turns the surface
//   through `setTilt([0, b])` at the five tilts in TILTS. A tilt [0, b] turns the normal to n = (0, sin b, cos b)
//   (ctx.ts `turnOfTilt`, written from the tilt's contract), so the view's cosine to it is c = cos b, and the mirror
//   direction is r = 2 c n - v with v = +z. A page with no tilt option is partial, unless it draws through a perspective
//   camera (below);
// - a perspective page (Task 23; the camera, Task 22) reads the same quantity along the columns of its frame, with no
//   tilt: the still water's normal is +z, and each pixel's view comes from the camera (view.ts `frameRay`, the shade
//   pass's own ray), so its cosine is c = -d.z for the ray's unit direction d and its mirror direction r = (d.x, d.y,
//   -d.z). The read set (as below, each pixel's texel the one under the sheet point its ray meets) is cut by frame row
//   into CAMERA_BANDS bands of equal rows, ordered head-on to grazing (falling mean c); a band stands in for a tilt. In a
//   band the share is Y(mean A - B) / Y(mean L(r)) and Schlick's prediction is sum(schlick(f0, c) Y(L(r))) / sum(Y(L(r)))
//   over its pixels (`MirrorTilt.want`), so the verdict judges the same ratio. A host camera (HostDraw.camera) is
//   partial: its matrices are not a Camera the law can cast these rays from;
// - at each tilt, two frames: A with the sky at `fill: 0` (its fill changes with the tilt too, so it is switched off)
//   and B with the sky at `fill: 0, mirror: 0`. The reflection alone is A - B in linear light, per channel, over the
//   read set: the water slot's fully covered texels with no ink, whose channels in A are under the finish's shoulder
//   (finish.ts `_shoulder`, knee 0.8 linear: over it a frame is no longer linear) at every tilt;
// - the surround's radiance in the mirror direction, L(r), from the page's tokens (lights/surround-twin.ts `surroundOf`, the
//   TS twin of GLSL `pkSurroundAt`: sky.ts's or studio.ts's, on the ramp the tokens build) and the world's up
//   (`__paint.up()`), so a fault in the engine cannot move the reference. It is read per pixel, from the pixel's sheet
//   point p (short-side units, the sheet's frame, z = 0): a studio's panels sit at a distance, so L(r) varies over the
//   sheet; the sky is at infinity, so its L(r) is one value per tilt. The share of the surround's colour is
//   Y(mean (A - B)) / Y(mean L(r)) over the set (Rec. 709 luminance); Schlick's curve predicts schlick(f0, c), one value
//   per tilt since c is (sum(schlick Y(L)) / sum(Y(L)) is that value whatever L does). The set's mean of L is taken as
//   L_0 + sum(L_i - L_0) / N, so a constant L (the sky) is read bit for bit as the single value it is.
// - (b) at each tilt, B against C, the frame with the sky at level 0 (no sky at all): with its mirror at 0 the sky's
//   reflection must be gone, so B is C, pixel for pixel. Per tilt, the sum over the read set of |Y_B - Y_C| (Rec. 709
//   linear luminance per pixel, so a residual that cancels in a mean still counts) over the sum of Y_C; and how many
//   set pixels C lights (a channel above code 0);
// - (c) at the last tilt (a perspective page: its most grazing band), A and B again with two of the surround's tokens
//   swapped through setPalette (fill.ts `tokenAt`: tokens the ramp places by role; two accents swapped re-sort by
//   lightness, so the ramp would not change), then the palette put back: the sky's zenith and horizon; a studio's walls
//   and its first panel with a `hue` (partial when it has none: a kelvin panel's colour is a temperature, not a token).
//   The reading is a share of the sky's own move (owner item 2), so a pool and a sea are held to one standard; in linear
//   light since its fix round (the owner's ruling: a share read in chromaticity is not linear in a linear mix, so a part
//   stale sky read 0.16 to 0.67 by the swap's brightness ratio, and passed where the swap brightened the reflection about
//   3.5 times). Over the same pixels as (a) at that tilt or band: R and R' are the set's mean of A - B (the reflection
//   alone, linear Rec. 709 RGB, the frames' own space) before and after the swap; E and E' the reflection the law expects
//   there, from the tokens before and after. The reference is the expected reflection, not the plain sky in the mirror
//   direction: what (a) builds, the mean of Schlick's share times the surround's radiance, F L (an ortho tilt:
//   schlick(f0, c) times the set's mean L(r); a perspective band: the mean of schlick(f0, c_i) L_i over its pixels,
//   `bandSky` `refl`; a sea: the mean of F_j L(r_j) over the probed pixels' facets, `seaMeans` `refl`). It must be: on a
//   sea the reflection leans to the grazing facets (their F is larger), whose rays meet the near-horizon sky, so its
//   change is not the unweighted sky's (Task 2d's cause of a sea reading about half), and E carries that weighting.
//     kappa = Y(R) / Y(E) before the swap ((a)'s factor: how much brighter or dimmer than expected the reflection is),
//     move  = ((R' - R) / kappa) . (E' - E) / |E' - E|^2,
//   the share of the expected change the reflection takes, scaled by (a)'s factor so a reflection too bright or too dim
//   by a constant factor (fresnel-constant, fresnel-exponent, whose F does not change with the tokens) still reads 1:
//   the share's size stays (a)'s. Expected: about 1 honest; 0 under a stale palette; 1 - w for a reflection whose sky is
//   a linear mix with weight w on a fixed palette, whatever the swap does to the brightness. Linear RGB, not luminance or
//   another linear space: the swap moves the sky's colour as well as its brightness, and every channel of it is light
//   the reflection must carry.
//   The noise floor (the owner's ruling, fix round 2; rule set before any reading): the noise is the finish's dither, not a
//   whole-frame code shift (a shift of the whole set comes only from a real shading change; relight.mirrorFit's why). The
//   finish (finish.ts `finish`) adds (ign - 0.5) / 255 to each encoded channel, ign uniform on [0, 1), and the 8-bit target
//   rounds: a pixel whose exact value sits a fraction f of a code above a code value rounds up with chance f, so its
//   error, in codes, has mean 0 and variance f (1 - f), at most 1/4. The law takes that bound, a standard deviation of
//   half a code per pixel, so it does not need f. Carried into linear light at each pixel's own code v by the width of
//   that code, LIN8[v + 1] - LIN8[v] (LIN8[255] - LIN8[254] at 255), the error of the set's mean of one frame in
//   channel k has variance sum over the set of (width / 2)^2, over N^2. R' - R takes four frames (A, B, A', B'), counted
//   as independent (the variances add). The noise u is the largest channel's standard deviation of R' - R, over kappa.
//   (c) is partial when |E' - E| is under MOVE_STEPS (10) times u: the share's noise is then at most a tenth (the haze
//   law's HAZE_MIN_SHARE precedent: the read error stays under a tenth of what it reads).
//   Out of (c)'s reach (the owner's ruling): (c) reads at the last tilt only, where the studio page's mirror rays meet the
//   walls, not its hue panel, so test/faults/studio-panel-baked (each panel's colour resolved once, the walls following)
//   reads as the honest studio (0.99302 light, 1.00000 dark in fix round 1). The studio test's own row (c) catches it;
//   it is left out of (c)'s gap rule.
// - C, the frame with no surround: the surround at level 0 (a studio's level scales the whole room, panels too).
// - a sea (Phase 4 Task 2d, Decision 7): on a perspective page with an ocean field the waves turn each pixel's normal, so
//   a flat-water curve is the wrong expectation. The expected share is Schlick's curve averaged over the sea's own
//   normals: for a sample of the band's pixels, `__paint.waterProbe` gives the resolved slope and the slope variance the
//   footprint left out (`spread`) at the pixel's sheet point, at the page's time (`c.t`, relight's unless a reading sets it), with the footprint
//   matrix of the pixel's row (the sheet points one pixel step along x and y apart). From them the law rebuilds the
//   facets the engine's reflection averages (lights/surround.ts `pkSurroundSpread`: the resolved normal tilted along
//   the view by SEA_TAPS strata of a Gaussian of the spread's variance along the view, a stated twin that uses more
//   taps than the engine's 16), each with its own mirror ray and its own Schlick reflectance. The band's sky is the
//   surround's mean radiance in those rays, and the expected share is Y(mean F L) / Y(mean L) over the sample (the
//   flat case is the line above: with no waves every tap is the flat normal). A page with no ocean field reads as before;
// - the page's air is held at density 0 for the whole reading (`__paint.setAir`, put back after): the haze's sky light
//   is in the frame with the sky's mirror at 0 and not in the frame with no sky at all, so with the air on (b) would read
//   the haze, and it dims the reflection by the path's keep. Mirroring is the surface's; the air is the haze law's.
// Partial when no surround is on, the page has no tilt option, no water material, a soft one (`materials.water({ soft })`: its
// mirror is the closed-form blur, which this law has no twin for), no water or ocean field, a token is unset, the read set
// is under MIN_SET_PX, or a tilt's mirror direction meets no sky (at or below the horizon about up: the sky gives
// nothing there, so there is no colour to share; the page sets up so every tilt's mirror direction stays in the sky).
//
// Verdict (`mirrorVerdict`): (a) the share follows Schlick's curve: the worst |ln(share / schlick)| over the five tilts
// is under `relight.mirrorFit` (a log, so a share too small by a factor reads as far off as one too large by it; a
// share at or under 0, no reflection, reads infinitely far). (b) With the sky's mirror at 0 the reflection is gone: the
// worst tilt's |Y_B - Y_C| share is under `relight.mirrorGone`. (b) is partial, not a pass, when C lights under
// MIN_SET_PX of the set at some tilt (no other light: a residual would have nothing to show on, and B and C would
// match by being black). (c) After the
// swap the reflection takes more than `relight.mirrorMove` of the expected reflection's change (the move
// share above). One-sided, a floor only: a reflection that over-follows is (a)'s to catch (sea-fresnel-flat reads well
// over 1 on (c) and fails (a)), and a ceiling would need its own fault. A reflection that is black fails (c). (c) is
// partial when the swap does not reach the sky (fill.ts's rules) or the expected move is under the noise floor
// (MOVE_STEPS times the dither noise u).
import { isBare, readSheet, texelOf } from "./surface.ts";
import { buildRamp, type Vec3 } from "../../engine/palette.ts";
import { f0OfIor, schlick } from "../../engine/glsl/fresnel.ts";
import { surroundOf, type SurroundInfo } from "../../engine/lights/surround-twin.ts";
import type { FieldReport } from "../../engine/types.ts";
import { round } from "../frames.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { frameRay, frameToPage, cameraWhy, lawCamera, type LawView } from "./view.ts";
import { lawVerdict, allTokenNames, RELIGHT_T, inlineTokens, json, KNEE_8BIT, LIN8, MIN_SET_PX, putTokensBack, restore, surroundLight, tokenColours, turnOfTilt, unsetLine, type Ctx, type LawResult, lawSchemeReading, type LawPart } from "./ctx.ts";
import { tokenAt } from "./fill.ts";

/**
 * The tilts the law turns the surface to, degrees about the horizontal axis (`setTilt([0, b])`): head-on to 80 in even
 * steps (the brief's five tilts from 0 to 80). Schlick's curve is flat near f0 to about 40 and rises steeply past 60, so
 * the steps reach both. 80 leaves 10 degrees short of edge-on, where the surface would show no area to the eye.
 */
export const TILTS = [0, 20, 40, 60, 80] as const;

/**
 * The bands a perspective page's read set is cut into by frame row, one for each tilt the ortho reading turns to
 * (builder: as many as TILTS, so the two readings judge as many angles). Each band must hold MIN_SET_PX pixels.
 */
export const CAMERA_BANDS = TILTS.length;

/** One tilt's reading: the turned normal's cosine to the view, the mirror direction's cosine to up, and the means. */
export type MirrorTilt = {
  /** The tilt, degrees; on a perspective page the band's mean view angle from the normal, acos(c). */
  b: number;
  /** A perspective band's Schlick prediction over its pixels (header); unset, schlick(f0, c). */
  want?: number;
  c: number;
  u: number;
  /** The sky's radiance in the mirror direction, from the tokens (linear). */
  sky: Vec3;
  /** The set's mean of A - B (the reflection alone) and of B (the sky's mirror at 0), linear. */
  reflection: Vec3;
  rest: Vec3;
  /** (b): the sum over the set of |Y_B - Y_C|, the sum of Y_C, and the set pixels C lights (C: the sky at level 0). */
  left: { diff: number; base: number; lit: number };
};

/** The mirror law's reading; `notRead` when it cannot read. */
export type MirrorReading =
  | { notRead: string }
  | {
      sky: number;
      material: number;
      f0: number;
      ior: number;
      px: number;
      tilts: MirrorTilt[];
      /** The expected curve was averaged over the sea's normals (header): the pixels probed and the probe's time. */
      sea?: { probed: number; t: number };
      /**
       * (c): the reflection at the last tilt with the zenith and horizon tokens swapped, and the reflection the law expects
       * there (header: the mean F L) before and after the swap; or why not read.
       */
      swap: Swap;
    };

export type MirrorLimits = { fit: number; gone: number; move: number };

const W709 = [0.2126, 0.7152, 0.0722] as const;
const lum = (c: Vec3) => W709[0] * c[0] + W709[1] * c[1] + W709[2] * c[2];

/**
 * (c)'s noise floor (header): (c) is partial when the expected move |E' - E| is under MOVE_STEPS times the dither noise
 * of R' - R, so the share's noise is at most a tenth (the haze law's HAZE_MIN_SHARE precedent). Set before any reading.
 */
export const MOVE_STEPS = 10;

/**
 * (c)'s inputs at the last tilt: the reflection R before and R' after the swap, the expected E and E', and the dither's
 * variance per channel of R' - R (linear, the four frames' variances added: header).
 */
export type MoveInput = { R: Vec3; R2: Vec3; E: Vec3; E2: Vec3; noiseVar: Vec3 };

/**
 * (c)'s move share (header), in linear RGB: kappa = Y(R) / Y(E); the measured change (R' - R) / kappa projected on the
 * expected change E' - E (`raw`, linear), over the expected change's length `want`, is `read`. `noise` is u, the largest
 * channel's dither standard deviation of R' - R over kappa. `share` is `read`, or null when `want` is under MOVE_STEPS
 * times u; `dark` when kappa is not positive (the reflection or the expected one is black).
 */
export function moveShare(m: MoveInput): { share: number | null; read: number; raw: number; want: number; kappa: number; noise: number; dark: boolean } {
  const dE: Vec3 = [m.E2[0] - m.E[0], m.E2[1] - m.E[1], m.E2[2] - m.E[2]];
  const want = Math.hypot(...dE);
  const kappa = lum(m.R) / lum(m.E);
  if (!(kappa > 0) || !Number.isFinite(kappa)) return { share: null, read: NaN, raw: 0, want, kappa, noise: NaN, dark: true };
  const noise = Math.sqrt(Math.max(...m.noiseVar)) / kappa;
  const raw = want > 0 ? ((m.R2[0] - m.R[0]) * dE[0] + (m.R2[1] - m.R[1]) * dE[1] + (m.R2[2] - m.R[2]) * dE[2]) / kappa / want : 0;
  const read = want > 0 ? raw / want : NaN;
  return { share: want >= MOVE_STEPS * noise ? read : null, read, raw, want, kappa, noise, dark: false };
}

/**
 * The numbers the verdict judges: each tilt's share and Schlick's, (a)'s worst |ln(share / schlick)|, (b)'s worst share
 * of B left over C (null when C lights under MIN_SET_PX of the set at some tilt) and the fewest pixels C lights, (c)'s
 * move (null: not read; `dark`: the reflection is black at the last tilt, before or after).
 */
export function mirrorNumbers(r: Exclude<MirrorReading, { notRead: string }>): { shares: number[]; wants: number[]; fit: number; gone: number | null; lit: number; move: number | null; moveRaw: number | null; moveWant: number | null; moveNoise: number | null; moveKappa: number | null; moveRead: number | null; dark: boolean } {
  const shares = r.tilts.map((t) => lum(t.reflection) / lum(t.sky));
  const wants = r.tilts.map((t) => t.want ?? schlick(r.f0, t.c));
  const fit = Math.max(...shares.map((s, k) => (s > 0 ? Math.abs(Math.log(s / wants[k]!)) : Infinity)));
  const last = r.tilts.at(-1)!;
  const lit = Math.min(...r.tilts.map((t) => t.left.lit));
  const gone = lit < MIN_SET_PX || r.tilts.some((t) => !(t.left.base > 0)) ? null : Math.max(...r.tilts.map((t) => t.left.diff / t.left.base));
  let move: number | null = null;
  let moveRaw: number | null = null;
  let moveWant: number | null = null;
  let moveNoise: number | null = null;
  let moveKappa: number | null = null;
  // The share read whatever the noise floor says (measured, never judged): the record for a reading the floor makes partial.
  let moveRead: number | null = null;
  let dark = false;
  if (!("notRead" in r.swap)) {
    const m = moveShare({ R: last.reflection, R2: r.swap.reflection, E: r.swap.expected.before, E2: r.swap.expected.after, noiseVar: r.swap.noiseVar });
    dark = m.dark;
    if (!m.dark) [move, moveRaw, moveWant, moveNoise, moveKappa, moveRead] = [m.share, m.share === null ? null : m.raw, m.want, m.noise, m.kappa, Number.isFinite(m.read) ? m.read : null];
  }
  return { shares, wants, fit, gone, lit, move, moveRaw, moveWant, moveNoise, moveKappa, moveRead, dark };
}

/** The measured keys of a reading (none when it was not read). */
export function mirrorMeasured(r: MirrorReading): Record<string, number> {
  if ("notRead" in r) return {};
  const n = mirrorNumbers(r);
  return {
    // A share at or under 0 reads an infinite fit; measured as 1e9 so the reading stays a finite number in JSON.
    "mirror.fit": Number.isFinite(n.fit) ? n.fit : 1e9,
    ...(n.gone === null ? {} : { "mirror.gone": n.gone }),
    "mirror.goneLit": n.lit,
    ...(n.move === null ? {} : { "mirror.move": n.move }),
    ...(n.moveRaw === null ? {} : { "mirror.moveRaw": n.moveRaw }),
    ...(n.moveWant === null ? {} : { "mirror.moveWant": n.moveWant }),
    ...(n.moveNoise === null ? {} : { "mirror.moveNoise": n.moveNoise }),
    ...(n.moveKappa === null ? {} : { "mirror.moveKappa": n.moveKappa }),
    ...(n.moveRead === null ? {} : { "mirror.moveRead": n.moveRead }),
    ...Object.fromEntries(n.shares.map((s, k) => [`mirror.share${r.tilts[k]!.b}`, s])),
    ...Object.fromEntries(n.wants.map((s, k) => [`mirror.schlick${r.tilts[k]!.b}`, s])),
    "mirror.px": r.px,
  };
}

/** The mirror law's verdict: (a), (b) and (c), each named in the line; a fail outranks a partial. */
export function mirrorVerdict(r: MirrorReading, lim: MirrorLimits): LawResult {
  if ("notRead" in r) return { status: "partial", line: `mirror PARTIAL (${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  const n = mirrorNumbers(r);
  const where = `over ${r.px} px of the water, f0 ${round(r.f0, 4)} from ior ${round(r.ior, 3)}${r.sea ? `; Schlick averaged over the sea's normals at t ${round(r.sea.t, 3)}, ${r.sea.probed} px probed` : ""}`;
  // (a)
  const table = r.tilts.map((t, k) => `${t.b} deg ${round(n.shares[k]!, 4)} (${r.sea ? "sea" : "Schlick"} ${round(n.wants[k]!, 4)})`).join(", ");
  const aText = `the reflection's share of the surround in the mirror direction reads ${table}: the worst |ln(share / ${r.sea ? "the sea's Schlick" : "Schlick"})| is ${round(n.fit, 4)}`;
  parts.push(n.fit < lim.fit ? { tag: "a", status: "pass", text: `${aText}, under ${lim.fit} (${where})` } : { tag: "a", status: "fail", text: `the reflection does not follow Schlick's curve: ${aText}, not under ${lim.fit} (${where})` });
  // (b)
  if (n.gone === null) parts.push({ tag: "b", status: "partial", text: `with the sky off, only ${n.lit} px of the water are lit at some tilt, under ${MIN_SET_PX}: nothing but the sky lights it, so a reflection left with the sky's mirror at 0 would not show` });
  else {
    const bText = `with the surround's mirror at 0 the frame differs from the frame with no surround by ${round(n.gone, 5)} of its linear luminance (per pixel, worst tilt)`;
    parts.push(n.gone < lim.gone ? { tag: "b", status: "pass", text: `${bText}, under ${lim.gone}` } : { tag: "b", status: "fail", text: `the reflection stays with the sky's mirror off: ${bText}, not under ${lim.gone}` });
  }
  // (c)
  if ("notRead" in r.swap) parts.push({ tag: "c", status: "partial", text: r.swap.notRead });
  else if (n.dark) parts.push({ tag: "c", status: "fail", text: `the reflection at ${r.tilts.at(-1)!.b} deg is black, so it cannot follow the sky's tokens` });
  else if (n.move === null)
    parts.push({ tag: "c", status: "partial", text: `the expected reflection changes by ${round(n.moveWant!, 6)} under the swap (linear RGB), under ${MOVE_STEPS} times the dither noise ${round(n.moveNoise!, 7)}, so its share cannot be read above the noise` });
  else {
    const t = `with the surround's two tokens swapped (a sky's zenith and horizon, a studio's walls and hue panel) the reflection at ${r.tilts.at(-1)!.b} deg, divided by its (a) factor ${round(n.moveKappa!, 4)}, moves ${round(n.moveRaw!, 5)} along the expected reflection's change of ${round(n.moveWant!, 5)} (linear RGB; dither noise ${round(n.moveNoise!, 7)}): ${round(n.move, 4)} of it`;
    parts.push(n.move > lim.move ? { tag: "c", status: "pass", text: `${t}, over ${lim.move}` } : { tag: "c", status: "fail", text: `the reflection does not follow the sky's tokens: ${t}, not over ${lim.move}` });
  }
  return lawVerdict("mirror", parts, mirrorMeasured(r), { a: ["mirrorFit"], b: ["mirrorGone"], c: ["mirrorMove"] });
}

/** A tilt [0, b]'s turned normal's cosine to the view (+z), its mirror direction r and r's cosine to `up`. */
export function mirrorGeometry(b: number, up: Vec3): { c: number; u: number; r: Vec3 } {
  const M = turnOfTilt([0, b]);
  const n: Vec3 = [M[0]![2]!, M[1]![2]!, M[2]![2]!];
  const c = n[2];
  const r: Vec3 = [2 * c * n[0], 2 * c * n[1], 2 * c * n[2] - 1];
  return { c, u: r[0] * up[0] + r[1] * up[1] + r[2] * up[2], r };
}

/** The surround's radiance from a sheet point along a unit direction, from these token colours (the ramp built once). */
const surroundWith = (colours: Vec3[], named: Record<string, Vec3>, light: SurroundInfo, up: Vec3): ((p: Vec3, dir: Vec3) => Vec3) => surroundOf(light, buildRamp(colours[0]!, colours[1]!, colours.slice(2), named), up);

/** The mean of L over a set's sheet points along one direction, as L_0 + sum(L_i - L_0) / N (header). */
function meanAlong(L: (p: Vec3, dir: Vec3) => Vec3, ps: readonly Vec3[], dir: Vec3): Vec3 {
  const v0 = L(ps[0]!, dir);
  const d: Vec3 = [0, 0, 0];
  for (let i = 1; i < ps.length; i++) {
    const v = L(ps[i]!, dir);
    for (let k = 0; k < 3; k++) d[k] = d[k]! + (v[k]! - v0[k]!);
  }
  return [v0[0] + d[0] / ps.length, v0[1] + d[1] / ps.length, v0[2] + d[2] / ps.length];
}

/**
 * Two surround tokens a swap exchanges (c): the sky's zenith and horizon (ramp positions), a studio's walls and its first
 * hue panel (ramp positions), an artist sky's zenith and haze (two named tokens, `keys`).
 */
function swapPositions(light: SurroundInfo): { a: number; b: number; names: [string, string]; keys?: undefined } | { keys: [string, string]; names: [string, string]; a?: undefined; b?: undefined } | { notRead: string } {
  if (light.id === "artistSky") {
    const k = (n: string) => (light.props[n] as { token: string }).token;
    return { keys: [k("zenith"), k("haze")], names: ["zenith", "haze"] };
  }
  if (light.id === "studio") {
    const panels = (light.props["panels"] ?? []) as { hue?: number }[];
    const k = panels.findIndex((q) => q.hue !== undefined);
    if (k < 0) return { notRead: "the studio has no hue panel, so no token swap reaches a panel (a kelvin panel's colour is a temperature, not a token)" };
    return { a: Number(light.props["walls"]), b: Number(panels[k]!.hue), names: ["walls", `panel ${k}'s hue`] };
  }
  return { a: Number(light.props["zenith"]), b: Number(light.props["horizon"]), names: ["zenith", "horizon"] };
}

/** The props that turn the surround off for C (header): level 0, for every surround (a studio's level scales the whole room). */
const surroundOff = (): Record<string, unknown> => ({ level: 0 });

/**
 * A perspective page's pixel: its index, row, view cosine c, its mirror direction r (unit) and that direction's cosine
 * to up, and the sheet point q its ray meets (short-side units, the sheet's frame, z = 0).
 */
type CameraPixel = { p: number; row: number; c: number; u: number; r?: Vec3; q?: Vec3 };

/**
 * A perspective page's read set cut into CAMERA_BANDS bands of equal frame rows, ordered head-on to grazing (falling
 * mean c), each band's pixels and means. Null when a band holds under MIN_SET_PX pixels.
 */
export function cameraBands(pix: readonly CameraPixel[], bands = CAMERA_BANDS): { set: Int32Array; c: number; u: number; pix: CameraPixel[] }[] | null {
  if (!pix.length) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const q of pix) [lo, hi] = [Math.min(lo, q.row), Math.max(hi, q.row)];
  const out = Array.from({ length: bands }, () => [] as CameraPixel[]);
  for (const q of pix) out[Math.min(bands - 1, Math.floor(((q.row - lo) * bands) / (hi - lo + 1)))]!.push(q);
  if (out.some((b) => b.length < MIN_SET_PX)) return null;
  const mean = (b: CameraPixel[], k: "c" | "u") => b.reduce((a, q) => a + q[k], 0) / b.length;
  return out.map((b) => ({ set: Int32Array.from(b.map((q) => q.p)), c: mean(b, "c"), u: mean(b, "u"), pix: b })).sort((x, y) => y.c - x.c);
}

/** A band's mean surround radiance in its pixels' mirror directions, from their sheet points, Schlick's prediction over them, and the mean reflection Schlick's curve expects, F L ((c), header). */
export function bandSky(pix: readonly CameraPixel[], sky: (q: CameraPixel) => Vec3, f0: number): { sky: Vec3; want: number; refl: Vec3 } {
  const m: Vec3 = [0, 0, 0];
  const fm: Vec3 = [0, 0, 0];
  let y = 0;
  let fy = 0;
  for (const q of pix) {
    const L = sky(q);
    const f = schlick(f0, q.c);
    for (let k = 0; k < 3; k++) {
      m[k] = m[k]! + L[k]! / pix.length;
      fm[k] = fm[k]! + (f * L[k]!) / pix.length;
    }
    y += lum(L);
    fy += f * lum(L);
  }
  return { sky: m, want: y > 0 ? fy / y : 0, refl: fm };
}

/** The set's means of A - B and of B, linear. */
function means(a: Rgba, b: Rgba, set: Int32Array): { reflection: Vec3; rest: Vec3 } {
  const d: Vec3 = [0, 0, 0];
  const o: Vec3 = [0, 0, 0];
  for (const p of set)
    for (let k = 0; k < 3; k++) {
      const vb = LIN8[b.data[p * 4 + k]!]!;
      d[k] = d[k]! + LIN8[a.data[p * 4 + k]!]! - vb;
      o[k] = o[k]! + vb;
    }
  const n = set.length || 1;
  return { reflection: d.map((v) => v / n) as Vec3, rest: o.map((v) => v / n) as Vec3 };
}

/**
 * (c)'s dither noise (header): per channel, the variance of one frame's mean over `set` from the finish's dither and
 * rounding, half a code's linear width per pixel at its own code (LIN8[v + 1] - LIN8[v], the top code's width at 255),
 * squared and summed, over N^2.
 */
export function ditherVar(a: Rgba, set: Int32Array): Vec3 {
  const d: Vec3 = [0, 0, 0];
  for (const p of set)
    for (let k = 0; k < 3; k++) {
      const v = Math.min(a.data[p * 4 + k]!, 254);
      const w = (LIN8[v + 1]! - LIN8[v]!) / 2;
      d[k] = d[k]! + w * w;
    }
  const n = set.length || 1;
  return d.map((v) => v / (n * n)) as Vec3;
}

/** The four frames' dither variances of R' - R added per channel (header: counted as independent). */
const noiseOf = (frames: readonly Rgba[], set: Int32Array): Vec3 =>
  frames.map((f) => ditherVar(f, set)).reduce((acc, v) => [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]] as Vec3, [0, 0, 0] as Vec3);

/** (b): over the set, the sum of |Y_B - Y_C| per pixel, the sum of Y_C (linear luminance), and the pixels C lights. */
function leftOver(b: Rgba, c: Rgba, set: Int32Array): { diff: number; base: number; lit: number } {
  let diff = 0;
  let base = 0;
  let lit = 0;
  for (const p of set) {
    const yb = W709[0] * LIN8[b.data[p * 4]!]! + W709[1] * LIN8[b.data[p * 4 + 1]!]! + W709[2] * LIN8[b.data[p * 4 + 2]!]!;
    const yc = W709[0] * LIN8[c.data[p * 4]!]! + W709[1] * LIN8[c.data[p * 4 + 1]!]! + W709[2] * LIN8[c.data[p * 4 + 2]!]!;
    diff += Math.abs(yb - yc);
    base += yc;
    if (c.data[p * 4]! > 0 || c.data[p * 4 + 1]! > 0 || c.data[p * 4 + 2]! > 0) lit++;
  }
  return { diff, base, lit };
}

type WaterReport = Extract<FieldReport, { kind: "water" }>;

/**
 * The water's index of refraction the law reads f0 from: the first water field's, or, with none, the first ocean
 * field's report (`ior`, the 1.33 `materials.water({ body })` uses). Else not read, naming both fields.
 */
export function waterIor(reports: readonly FieldReport[]): { ior: number } | { notRead: string } {
  const pool = reports.find((f) => f.kind === "water") as WaterReport | undefined;
  if (pool) return { ior: pool.ior };
  const sea = reports.find((f) => f.kind === "ocean") as Extract<FieldReport, { kind: "ocean" }> | undefined;
  if (sea && typeof sea.ior === "number") return { ior: sea.ior };
  return { notRead: "the page has no water field (fields.water) or ocean field (fields.ocean), so the water's index of refraction is unknown" };
}

type Tokens = { colours: Vec3[]; names: string[]; css: string[]; named: Record<string, Vec3>; namedNames: Record<string, string>; namedCss: Record<string, string> };
type Swap = { reflection: Vec3; expected: { before: Vec3; after: Vec3 }; noiseVar: Vec3 } | { notRead: string };

/**
 * (c), shared by the ortho and the camera reading: the tokens at two of the surround's positions (`swapPositions`)
 * swapped through setPalette, then A and B again (`pair`), and the reflection's mean over `set`, with the reflection the
 * law expects there (`expectWith`, the mean F L from these token colours: header) before and after the swap. `mark` is
 * called just before the palette changes, so the caller's `finally` puts the tokens back.
 */
async function swapReading(c: Ctx, tok: Tokens, light: SurroundInfo, expectWith: (cols: Vec3[], named: Record<string, Vec3>) => Vec3, set: Int32Array, before0: { a: Rgba; b: Rgba }, pair: () => Promise<{ a: Rgba; b: Rgba }>, mark: () => void): Promise<Swap> {
  const pos = swapPositions(light);
  const before = expectWith(tok.colours, tok.named);
  if ("notRead" in pos) return pos;
  const who = light.id === "sky" ? "the sky's" : `the ${light.id}'s`;
  if (pos.keys) {
    // Two named tokens: each key's colour and css value go to the other.
    const [ka, kb] = pos.keys;
    if (ka === kb) return { notRead: `${who} ${pos.names[0]} and ${pos.names[1]} sit on one named token, ${ka}, so a swap changes nothing` };
    const named = { ...tok.named, [ka]: tok.named[kb]!, [kb]: tok.named[ka]! };
    const after = expectWith(tok.colours, named);
    if (Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]) < 1e-9) return { notRead: `swapping ${tok.namedNames[ka]} and ${tok.namedNames[kb]} leaves the sky's colour as it was, so it cannot change` };
    mark();
    await c.h.hook(`__paint.setPalette(${json({ [tok.namedNames[ka]!]: tok.namedCss[kb], [tok.namedNames[kb]!]: tok.namedCss[ka] })})`);
    const s = await pair();
    return { reflection: means(s.a, s.b, set).reflection, expected: { before, after }, noiseVar: noiseOf([before0.a, before0.b, s.a, s.b], set) };
  }
  const zt = tokenAt(tok.colours, pos.a);
  const ht = tokenAt(tok.colours, pos.b);
  if (zt === null || ht === null) return { notRead: `${who} ${zt === null ? `${pos.names[0]} (${pos.a})` : `${pos.names[1]} (${pos.b})`} is not on a token's ramp stop, so no token swap reaches it` };
  if (zt === ht) return { notRead: `${who} ${pos.names[0]} and ${pos.names[1]} sit on one token, ${tok.names[zt]}, so a swap changes nothing` };
  const cols = tok.colours.slice();
  [cols[zt], cols[ht]] = [cols[ht]!, cols[zt]!];
  const after = expectWith(cols, tok.named);
  if (Math.hypot(after[0] - before[0], after[1] - before[1], after[2] - before[2]) < 1e-9) return { notRead: `swapping ${tok.names[zt]} and ${tok.names[ht]} leaves the ramp as it was (the ramp sorts accents by lightness), so the sky's colour cannot change` };
  mark();
  await c.h.hook(`__paint.setPalette(${json({ [tok.names[zt]!]: tok.css[ht], [tok.names[ht]!]: tok.css[zt] })})`);
  const s = await pair();
  return { reflection: means(s.a, s.b, set).reflection, expected: { before, after }, noiseVar: noiseOf([before0.a, before0.b, s.a, s.b], set) };
}

/**
 * The facets a sea's reflection averages over (header, "a sea"): the strata of a unit Gaussian the twin tilts the pixel's
 * normal by. Builder: 32, twice the engine's 16 (lights/surround.ts `PK_SPREAD_TAPS`), so the twin is the finer
 * reference and the engine's 16 are what is judged. Midpoints of equal-probability strata, scaled to unit variance as the
 * engine's are.
 */
export const SEA_TAPS = 32;

/** The sample's pixels the law probes: every SEA_ROW_STEP-th frame row, every SEA_COL_STEP-th column of it (builder: about 1 px in 8 of a band, so a band keeps thousands of pixels and the probe stays near a hundred calls). */
export const SEA_ROW_STEP = 2;
export const SEA_COL_STEP = 4;

/** The inverse of the standard normal's CDF (Acklam's rational approximation, relative error under 1.2e-9). */
export function normalInv(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  const tail = (q: number) => (((((c[0]! * q + c[1]!) * q + c[2]!) * q + c[3]!) * q + c[4]!) * q + c[5]!) / ((((d[0]! * q + d[1]!) * q + d[2]!) * q + d[3]!) * q + 1);
  if (p < lo) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - lo) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0]! * r + a[1]!) * r + a[2]!) * r + a[3]!) * r + a[4]!) * r + a[5]!) * q) / (((((b[0]! * r + b[1]!) * r + b[2]!) * r + b[3]!) * r + b[4]!) * r + 1);
}

/** The strata nodes of a unit-variance Gaussian, n of them (header). */
export function seaNodes(n = SEA_TAPS): number[] {
  const z = Array.from({ length: n }, (_, j) => normalInv((j + 0.5) / n));
  const sd = Math.sqrt(z.reduce((a, v) => a + v * v, 0) / n);
  return z.map((v) => v / sd);
}

/** What `__paint.waterProbe` gives at one pixel: the resolved slope and the slope variance (per sheet axis) the footprint left out. */
export type SeaSample = { slope: [number, number]; spread: [number, number] };

/** One pixel's facets: each tap's Schlick reflectance `f` and mirror ray `r` (3 numbers per tap), flat arrays. */
export type SeaFacets = { f: Float64Array; r: Float64Array };

/**
 * One pixel's facets for the ray direction `d` (unit, from the eye): the resolved normal (-slope, 1) tilted along the
 * view's heading on the plane by each node times the spread's standard deviation along that heading (lights/surround.ts
 * `pkSurroundSpread`: sz^2 = v.x vd.x^2 + v.y vd.y^2), each facet with its Schlick reflectance from f0 and its mirror ray.
 * With no spread every facet is the resolved one; with no slope either, the flat one (the flat curve).
 */
export function seaFacets(s: SeaSample, d: Vec3, f0: number, nodes: readonly number[]): SeaFacets {
  const view: Vec3 = [-d[0], -d[1], -d[2]];
  const len = Math.max(Math.hypot(view[0], view[1]), 1e-6);
  const vd = [view[0] / len, view[1] / len] as const;
  const sz = Math.sqrt(Math.max(s.spread[0] * vd[0] * vd[0] + s.spread[1] * vd[1] * vd[1], 0));
  const f = new Float64Array(nodes.length);
  const r = new Float64Array(nodes.length * 3);
  nodes.forEach((z, j) => {
    const nx = -s.slope[0] + z * sz * vd[0];
    const ny = -s.slope[1] + z * sz * vd[1];
    const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
    const n: Vec3 = [nx * inv, ny * inv, inv];
    f[j] = schlick(f0, n[0] * view[0] + n[1] * view[1] + n[2] * view[2]);
    const k = 2 * (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]);
    r[j * 3] = d[0] - k * n[0];
    r[j * 3 + 1] = d[1] - k * n[1];
    r[j * 3 + 2] = d[2] - k * n[2];
  });
  return { f, r };
}

/**
 * The mean of the surround's radiance in the facets' rays (`sky`) and of the radiance each facet's Schlick reflectance
 * takes (`refl`), over the pixels' facets and their sheet points `qs`, equal weight. `sky` is the first value plus the
 * mean of the differences, so a constant radiance is read bit for bit as itself (as `meanAlong`).
 */
export function seaMeans(facets: readonly SeaFacets[], qs: readonly Vec3[], L: (p: Vec3, dir: Vec3) => Vec3): { sky: Vec3; refl: Vec3 } {
  const d: Vec3 = [0, 0, 0];
  const fl: Vec3 = [0, 0, 0];
  let L0: Vec3 | null = null;
  let n = 0;
  facets.forEach((fc, i) => {
    for (let j = 0; j < fc.f.length; j++) {
      const v = L(qs[i]!, [fc.r[j * 3]!, fc.r[j * 3 + 1]!, fc.r[j * 3 + 2]!]);
      L0 ??= v;
      for (let k = 0; k < 3; k++) {
        d[k] = d[k]! + (v[k]! - L0[k]!);
        fl[k] = fl[k]! + fc.f[j]! * v[k]!;
      }
      n++;
    }
  });
  const o = L0 ?? ([0, 0, 0] as Vec3);
  return { sky: [o[0] + d[0] / n, o[1] + d[1] / n, o[2] + d[2] / n], refl: [fl[0] / n, fl[1] / n, fl[2] / n] };
}

/**
 * A perspective page's sea pixels probed (header): for the sample pixels `px` (frame pixels, each with its sheet point
 * `q`), `__paint.waterProbeRows` at paint time `t`, one row per frame row with that row's mean footprint matrix (the sheet
 * points one pixel step along x and along y from the pixel's own, column major). Null when the probe gives none (no float
 * render targets).
 */
async function seaProbe(c: Ctx, v: LawView, px: readonly CameraPixel[], t: number): Promise<SeaSample[] | null> {
  const hit = (fx: number, fy: number): [number, number] | null => {
    const ray = frameRay(v, [fx, fy]);
    if (!ray || !(ray.dir[2] < 0)) return null;
    const t0 = -ray.origin[2] / ray.dir[2];
    return [ray.origin[0] + t0 * ray.dir[0], ray.origin[1] + t0 * ray.dir[1]];
  };
  const rows = new Map<number, number[]>();
  px.forEach((q, i) => {
    const r = rows.get(q.row) ?? [];
    r.push(i);
    rows.set(q.row, r);
  });
  const out: SeaSample[] = new Array(px.length);
  const batch: { idx: number[]; points: number[][]; foot: number[] }[] = [];
  for (const idx of rows.values()) {
    const foot = [0, 0, 0, 0];
    let nf = 0;
    for (const i of idx) {
      const q = px[i]!;
      const x = q.p % v.w;
      const a = hit((x + 1.5) / v.w, (q.row + 0.5) / v.h);
      const b = hit((x + 0.5) / v.w, (q.row + 1.5) / v.h);
      if (!a || !b) continue;
      foot[0]! += a[0] - q.q![0];
      foot[1]! += a[1] - q.q![1];
      foot[2]! += b[0] - q.q![0];
      foot[3]! += b[1] - q.q![1];
      nf++;
    }
    if (!nf) throw new Error("paint-kit: the mirror law found no footprint for a sea row");
    batch.push({ idx, points: idx.map((i) => [px[i]!.q![0], px[i]!.q![1]]), foot: foot.map((f) => f / nf) });
  }
  // One batched probe for every row (`__paint.waterProbeRows`): the fields drawn once at `t`, each row's result as its own
  // `waterProbe` call gives it.
  const got = await c.h.hook<{ slope: [number, number]; spread: [number, number] }[][] | null>(`__paint.waterProbeRows(${json(batch.map((b) => ({ points: b.points, t, foot: b.foot })))})`);
  if (!got) return null;
  batch.forEach((b, r) => b.idx.forEach((i, k) => (out[i] = { slope: got[r]![k]!.slope, spread: got[r]![k]!.spread })));
  return out;
}

/** The mirror law's reading on an open page (header). Puts every light, the tilt, the grain and the palette back. */
export async function readMirror(c: Ctx): Promise<MirrorReading> {
  const sky = surroundLight(c);
  if (sky < 0) return { notRead: "no surround light (lights.sky, lights.studio) is on, so there is nothing to mirror" };
  const cam = await lawCamera(c);
  if (cam.kind === "host") return { notRead: cameraWhy(cam) };
  const tilt = cam.kind === "perspective" ? null : await c.h.hook<unknown>("__paint.tiltOptions ? __paint.tiltOptions() : null");
  if (cam.kind === "ortho" && tilt === null) return { notRead: "the page has no tilt option, so the law cannot turn the view toward grazing (and it draws through the ortho camera, so no column of its frame turns the view either)" };
  const mats = await c.h.hook<{ id: string; soft?: true }[]>("__paint.materials()");
  const mi = mats.findIndex((m) => m.id === "water");
  if (mi < 0) return { notRead: "no material mirrors the sky (materials.water)" };
  if (mats[mi]!.soft) return { notRead: "the water is soft (materials.water soft), so it mirrors the surround blurred, and the law expects the single mirror ray" };
  const reports = await c.h.hook<FieldReport[]>("__paint.fields ? __paint.fields() : []");
  const pool = waterIor(reports);
  if ("notRead" in pool) return pool;
  const tok = await tokenColours(c);
  if ("unset" in tok) return { notRead: `${unsetLine(tok.unset)}, so the sky's colour is unknown` };
  const light: SurroundInfo = { id: c.lights[sky]!.id, props: c.lights[sky]!.props };
  if (light.id !== "sky" && light.id !== "studio" && light.id !== "artistSky") return { notRead: `the surround is ${light.id}, whose radiance the law has no twin for` };
  const up = await c.h.hook<Vec3>("__paint.up()");
  const geo = cam.kind === "perspective" ? [] : TILTS.map((b) => ({ b, ...mirrorGeometry(b, up) }));
  const below = geo.find((g) => !(g.u > 0));
  if (below) return { notRead: `at ${below.b} deg the mirror direction is at or below the sky's horizon (its cosine to up is ${round(below.u, 3)}), so the sky gives no colour there to share: set the page's up so every tilt's mirror direction stays in the sky` };
  const grain = await c.h.hook<number>("__paint.grain()");
  const tokenNames = allTokenNames(tok);
  const inline = await inlineTokens(c, tokenNames);
  let swapped = false;
  try {
    await c.h.hook("__paint.setGrain(0)");
    // The page's air is held at density 0 for every frame (header) by the law's `LAW_TERMS` row (ctx.ts `airRule`).
    const grid = await readSheet(c.h);
    // setLight lays its props over the light's props now, so the sky is put back (null) before each A: else the B
    // before it would leave its mirror at 0.
    const pair = async () => {
      await c.h.hook(`__paint.setLight(${sky}, null)`);
      await c.h.hook(`__paint.setLight(${sky}, { fill: 0 })`);
      const a = await c.h.shot();
      await c.h.hook(`__paint.setLight(${sky}, { fill: 0, mirror: 0 })`);
      const b = await c.h.shot();
      return { a, b };
    };
    if (cam.kind === "perspective") {
      // One set of frames: the view turns along the frame's columns, not by a tilt (header).
      const ab = await pair();
      await c.h.hook(`__paint.setLight(${sky}, null)`);
      await c.h.hook(`__paint.setLight(${sky}, ${json(surroundOff())})`);
      const C = await c.h.shot();
      await c.h.hook(`__paint.setLight(${sky}, null)`);
      const { a: A, b: B } = ab;
      const v: LawView = { camera: cam, w: A.w, h: A.h };
      const full = c.th("relight.fullCoverage");
      const pix: CameraPixel[] = [];
      let below = 0;
      for (let y = 0; y < A.h; y++)
        for (let x = 0; x < A.w; x++) {
          // The texel under the pixel: the page point its ray meets (view.ts `frameToPage`), floored to the grid.
          const at = frameToPage(v, [(x + 0.5) / A.w, (y + 0.5) / A.h]);
          if (!at) continue;
          const ray = frameRay(v, [(x + 0.5) / A.w, (y + 0.5) / A.h])!;
          const tx = Math.floor(at[0] * grid.w);
          const ty = Math.floor(at[1] * grid.h);
          if (tx < 0 || ty < 0 || tx >= grid.w || ty >= grid.h) continue;
          const t = ty * grid.w + tx;
          if (!isBare(grid, t, full) || Math.round(grid.slot[t]!) !== mi) continue;
          const p = y * A.w + x;
          if (!(A.data[p * 4]! <= KNEE_8BIT && A.data[p * 4 + 1]! <= KNEE_8BIT && A.data[p * 4 + 2]! <= KNEE_8BIT)) continue;
          const d = ray.dir;
          const u = d[0] * up[0] + d[1] * up[1] - d[2] * up[2];
          if (!(u > 0)) {
            below++;
            continue;
          }
          // The sheet point the ray meets on the plane z = 0 (the still water's, as frameToPage's hit).
          const t0 = -ray.origin[2] / d[2];
          pix.push({ p, row: y, c: -d[2], u, r: [d[0], d[1], -d[2]], q: [ray.origin[0] + t0 * d[0], ray.origin[1] + t0 * d[1], 0] });
        }
      if (below) return { notRead: `${below} px of the water see a mirror direction at or below the sky's horizon about up, so the sky gives no colour there to share: set the page's up so every pixel's mirror direction stays in the sky` };
      const bands = cameraBands(pix);
      if (!bands) return { notRead: `${pix.length} px of the water are read (fully covered, no ink, every channel under the finish's shoulder), and some band of ${CAMERA_BANDS} by frame row holds under ${MIN_SET_PX}` };
      const along = (L: (p: Vec3, dir: Vec3) => Vec3) => (q: CameraPixel) => L(q.q!, q.r!);
      const skyNow = along(surroundWith(tok.colours, tok.named, light, up));
      const f0 = f0OfIor(pool.ior);
      const angle = (band: { c: number }) => Math.round((Math.acos(band.c) * 1800) / Math.PI) / 10;
      if (reports.some((f) => f.kind === "ocean")) {
        // A sea (header): the expected share averaged over the sea's own normals, probed at the paint's time.
        const t = c.t ?? RELIGHT_T;
        const nodes = seaNodes();
        const sample = bands.map((band) => band.pix.filter((q) => q.row % SEA_ROW_STEP === 0 && (q.p % A.w) % SEA_COL_STEP === 0));
        if (sample.some((b) => b.length < MIN_SET_PX)) return { notRead: `the sea's probe sample holds under ${MIN_SET_PX} px in some band (${sample.map((b) => b.length).join(", ")} px)` };
        const probed = await seaProbe(c, v, sample.flat(), t);
        if (!probed) return { notRead: "the sea's normals could not be probed (__paint.waterProbe gave none: no float render targets, or no ocean field)" };
        let at = 0;
        const seaBands = sample.map((b) => {
          const rows = b.map((q, i) => ({ facets: seaFacets(probed[at + i]!, [q.r![0], q.r![1], -q.r![2]], f0, nodes), q: [q.q![0], q.q![1], 0] as Vec3 }));
          at += b.length;
          return { facets: rows.map((r) => r.facets), qs: rows.map((r) => r.q) };
        });
        const L0 = surroundWith(tok.colours, tok.named, light, up);
        const tilts: MirrorTilt[] = bands.map((band, k) => {
          const m = seaMeans(seaBands[k]!.facets, seaBands[k]!.qs, L0);
          return { b: angle(band), c: band.c, u: band.u, sky: m.sky, want: lum(m.sky) > 0 ? lum(m.refl) / lum(m.sky) : 0, ...means(A, B, band.set), left: leftOver(B, C, band.set) };
        });
        const lastBand = seaBands.at(-1)!;
        const swap = await swapReading(c, tok, light, (cols, nm) => seaMeans(lastBand.facets, lastBand.qs, surroundWith(cols, nm, light, up)).refl, bands.at(-1)!.set, { a: A, b: B }, pair, () => (swapped = true));
        return { sky, material: mi, f0, ior: pool.ior, px: pix.length, tilts, sea: { probed: sample.flat().length, t }, swap };
      }
      const tilts: MirrorTilt[] = bands.map((band) => {
        const s = bandSky(band.pix, skyNow, f0);
        return { b: angle(band), c: band.c, u: band.u, sky: s.sky, want: s.want, ...means(A, B, band.set), left: leftOver(B, C, band.set) };
      });
      const last = bands.at(-1)!;
      const swap = await swapReading(c, tok, light, (cols, nm) => bandSky(last.pix, along(surroundWith(cols, nm, light, up)), f0).refl, last.set, { a: A, b: B }, pair, () => (swapped = true));
      return { sky, material: mi, f0, ior: pool.ior, px: pix.length, tilts, swap };
    }
    const frames: { a: Rgba; b: Rgba; c: Rgba }[] = [];
    for (const g of geo) {
      await c.h.hook(`__paint.setTilt([0, ${g.b}])`);
      const ab = await pair();
      await c.h.hook(`__paint.setLight(${sky}, null)`);
      await c.h.hook(`__paint.setLight(${sky}, ${json(surroundOff())})`);
      frames.push({ ...ab, c: await c.h.shot() });
    }
    await c.h.hook(`__paint.setLight(${sky}, null)`);
    const f0 = frames[0]!.a;
    const full = c.th("relight.fullCoverage");
    const texel = (p: number) => texelOf(grid, p, f0.w, f0.h);
    const list: number[] = [];
    for (let p = 0; p < f0.w * f0.h; p++) {
      const t = texel(p);
      if (!isBare(grid, t, full) || Math.round(grid.slot[t]!) !== mi) continue;
      if (frames.every(({ a }) => a.data[p * 4]! <= KNEE_8BIT && a.data[p * 4 + 1]! <= KNEE_8BIT && a.data[p * 4 + 2]! <= KNEE_8BIT)) list.push(p);
    }
    if (list.length < MIN_SET_PX) return { notRead: `${list.length} px of the water are read (fully covered, no ink, every channel under the finish's shoulder at every tilt), under ${MIN_SET_PX}` };
    const set = Int32Array.from(list);
    // Each set pixel's sheet point (header): its centre, short-side units about the sheet's centre, y up.
    const side = Math.min(f0.w, f0.h);
    const ps: Vec3[] = list.map((p) => [((p % f0.w) + 0.5 - f0.w / 2) / side, (f0.h / 2 - (Math.floor(p / f0.w) + 0.5)) / side, 0]);
    const skyNow = surroundWith(tok.colours, tok.named, light, up);
    const tilts: MirrorTilt[] = geo.map((g, k) => ({ b: g.b, c: g.c, u: g.u, sky: meanAlong(skyNow, ps, g.r), ...means(frames[k]!.a, frames[k]!.b, set), left: leftOver(frames[k]!.b, frames[k]!.c, set) }));
    // (c): the surround's two tokens, swapped, at the last tilt (where the tilt is still held).
    const last = geo.at(-1)!;
    const lastF = schlick(f0OfIor(pool.ior), last.c);
    const swap = await swapReading(c, tok, light, (cols, nm) => meanAlong(surroundWith(cols, nm, light, up), ps, last.r).map((v) => lastF * v) as Vec3, set, frames.at(-1)!, pair, () => (swapped = true));
    return { sky, material: mi, f0: f0OfIor(pool.ior), ior: pool.ior, px: set.length, tilts, swap };
  } finally {
    if (swapped) await putTokensBack(c, tokenNames, inline);
    if (tilt !== null) await c.h.hook("__paint.setTilt(null)");
    await c.h.hook(`__paint.setGrain(${json(grain)})`);
    await restore(c);
  }
}

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function mirror(c: Ctx): Promise<LawResult> {
  return mirrorVerdict(await readMirror(c), { fit: c.th("relight.mirrorFit"), gone: c.th("relight.mirrorGone"), move: c.th("relight.mirrorMove") });
}

/** The mirror law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs), at `t` (default relight's). */
export async function mirrorSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme, t?: number): Promise<MirrorReading> {
  return lawSchemeReading("mirror", target, opts, scheme, readMirror, t);
}
