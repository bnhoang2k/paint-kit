// The reflect law (Phase 4 Task 32 part B; spec, "Laws, checks and faults", `reflect`, and Behaviors 32 and 33: "a glossy
// slot reflects the surround, the reflection moves with the tilt as a mirror's does, and a rough slot blurs it while
// keeping its light"). No light or material declares it: it needs a tilt and a studio, which the page decides, so a bar
// lists it in bar.json.
//
// Reading (`readReflect`), on the page frozen at relight's time, text hidden, the finish's grain at 0 (it is added to
// lightness, so it would bend the reflection's sums):
// - the surround is the first that is on, and it must be a studio with a lit panel: the law reads where one panel's image
//   sits, and a sky has no panel (`mirrorShift` needs a panel's direction and the studio's distance). The panel is the
//   studio's brightest (the choice of lights/studio.ts `studioBright`, the grating share's light: the most luminance x
//   solid angle, the first on a tie), resolved from the page's tokens (`studioColours`);
// - the glossy slots are the slots whose material is sheen, foil or film (`__paint.materials()`): the kit materials that
//   set a mirror share in part A; and a paper slot whose `varnish` prop is above 0 (Task 33, `isGlossy`: the varnish's
//   mirror share, from the slot's props as `__paint.materials()` reports it, so an unvarnished paper is not read). None
//   is partial;
// - the page must have a tilt option (`__paint.tiltOptions()`) and draw through the ortho camera: the law turns the card
//   through `setTilt` to the two tilts in REFLECT_TILTS and predicts the move with the ortho eye at +z. A perspective or
//   host camera is partial (relight.ts `CAMERA_MAPS`);
// - at each tilt, five frames, the surround put back (null) before each, as mirror.ts does:
//     A  the surround at `fill: 0` (its fill changes with the tilt too, so it is switched off);
//     B  `fill: 0, mirror: 0`: the reflection alone is A - B (driver's ruling 7);
//     W  `fill: 0` with every panel at level 0;
//     Wb `fill: 0, mirror: 0` with every panel at level 0;
//     C  `level: 0`, no surround at all.
//   The panel's image is I = (A - B) - (W - Wb), per channel in linear light, then Rec. 709 luminance. A panel at level 0
//   is black in the room (studio.ts `studioColours`: its colour times its level; the walls show only around it), so W - Wb
//   is the walls' reflection with a black hole where the panel was, and I is the blurred reflection of the panel's own
//   light over black: the walls' even reflection, which would dilute the centroid, is gone. Foil's grating share is not
//   scaled by the surround's `mirror` prop (ruling 3), so it cancels in A - B and in W - Wb: on a grating the reading is
//   the mirror-direction term alone, and grooved pixels stay in (unlike `highlight`'s header, "Gratings"), or bar 10's foil
//   would have nothing to read. A grating texel grooved whole (direction length 1) is read too: its grooves' zeroth order
//   mirrors FOIL_ZERO_ORDER of the surround (foil.ts; part C ruling 5, the owner's call of 2026-11-30), so (a) and (d)
//   read it as any glossy slot (part B had left such a slot out, when its mirror term was 0). I is signed: the rounding of four 8-bit frames leaves noise of either sign, which cancels
//   in a sum and in a moment, where a positive part would add a floor that grows with the slot's size;
// - the read set, per glossy slot: the frame pixels whose sheet texel (mapped as mirror.ts maps it) is that slot, fully
//   covered (`relight.fullCoverage`), with no ink (ink is print, not gloss: `highlight`'s header, the owner's ruling of
//   2026-11-25), and whose channels in A are under the finish's shoulder at both tilts (finish.ts `_shoulder`, knee 0.8
//   linear, KNEE_8BIT; A is the brightest of the five frames);
// - per slot and tilt, I's sum, its centroid (frame px, x right, y down: mirrorShift's frame) and its standard deviation
//   along the predicted move's direction (the width across the band, which is what the blur widens); the distinct
//   frame columns the slot's set holds (the band's length on the slot); and the band's peak in 8-bit codes, A - W at the
//   brightest set pixel at the first tilt (how many 8-bit steps tall the panel's image stands);
// - (b): at the first tilt, A again one second later (`__paint.setTime(RELIGHT_T + 1)`), compared with A pixel for pixel over
//   every slot's set; the time is put back;
// - (c): at each tilt, B against C over the glossy texels with no ink and no grooves (a grooved pixel's grating share is
//   in B by design, ruling 3): the sum of |Y_B - Y_C| over the sum of Y_C (mirror.ts `leftOver`), and how many of them C
//   lights. A page whose glossy pixels are all grooved has no such texel, and (c) reads partial and says so.
//
// Verdict (`reflectVerdict`):
// (a) the panel's image moves as a mirror's: per slot, the centroid's move between the tilts lies within
//     `relight.reflectShift` px of `mirrorShift(tiltA, tiltB, ...)` (ctx.ts, exact from panelPixel), and along it (a
//     positive dot product); the worst slot is read. A reflection that reads the untilted normal stands still
//     (test/faults/reflect-fixed); one whose ray's sign is flipped moves the wrong way (test/faults/reflect-with-tilt).
//     A slot whose image sums to 0 or less at a tilt has no reflection to place, and fails. That fail reads over every
//     glossy slot, fit or not, and comes before the fit's partial (Task 33 fix 1: a clip moves a centroid, but it cannot
//     make a lit slot sum to 0, so a slot that reflects nothing fails whether it fits or not). A slot that keeps some of
//     its reflection sums above 0 and is not caught here (bar 10: its face's varnish lost, ink's small mirror left; its
//     notes.md, "Studio readings"). The move itself (a) reads only on the slots that fit (below); with none, (a) is
//     partial ("not measurable here") and names each slot and why;
// (b) the reflection holds still with the clock: the two frames are equal, every channel of every set pixel. No
//     threshold: the page is frozen and nothing on it moves with time, so any change is a fault (planted as a temporary
//     clock term, the task-32b report);
// (c) with the surround's mirror at 0 the reflection is gone: B's worst-tilt share of |dY| against C is under
//     `relight.reflectGone` (its own threshold, set against test/faults/reflect-painted, the panel painted into the
//     albedo, which no surround switch removes). Partial when C lights under MIN_SET_PX of the set at some tilt, as the
//     mirror law's (b);
// (d) across the slots of one material id with two or more glossy slots, ordered by their reported roughness (`rough`
//     in `__paint.materials()`), the band's width at the first tilt rises strictly, and its light per unit band length
//     (sum / distinct columns) stays within `relight.reflectEnergy` of the sharpest slot's: the worst |ln(E_k / E_0)|
//     (spec 33: the blur's weights are normalised, so a rough slot spreads the light it reflects and keeps it).
//     Partial when no material id has two glossy slots.
//
// Where (a) reads (Task 33 continuation; the owner's call of 2026-11-30, "Measure only if fits", in the shape the driver
// ruled: "fits along the move"). (a) compares how far the image's centroid moves along the predicted move. A slot that
// clips the image along the move pulls the centroid toward the slot's inside and shortens the move (bar 10: the image
// travels 153 px between the tilts, about the slots' own size, and both centroids moved a third or less of it). A clip
// across the move does not: the image moves only along u (a tilt about the horizontal axis moves it straight down the
// frame), so the same lines along u are cut at both tilts, and no line's centroid along u changes. The across part of the
// measured move, which (a) still checks against the predicted ~0 as before, is likewise unbiased: the image's profile
// across u is the same at both tilts, and so is the cut. So a slot is read in (a) only if, at both tilts:
// - every line along u (frame pixels with one floor of the across coordinate; `reflectFits`) that holds a pixel of the
//   slot, inside the grown image's across range, holds slot pixels over the grown image's whole extent along u, and
//   that extent lies on the frame. A ring's hole on the image's path fails (its line loses part of the extent); a band
//   much wider than the slot across u fits (the reflect page's 150-degree panel, whose band crosses every strip);
// - the grown image is the panel's sharp image (`panelImage`: its four corners carried along the mirror ray onto the
//   sheet, as panelPixel carries its centre), widened by k sigma at each end, along and across. k = REFLECT_FIT_K = 2
//   (builder, chosen before any reading: +-2 sigma holds 95.4% of a Gaussian's light);
// - sigma in px is the blur's spread on the sheet, from the GLSL `pkSurroundBlur` (lights/surround.ts header, "The ray
//   as a Gaussian"): the slope sigma (`blurSlopeSigma`: 1 / sqrt(mix(8, 128, 1 - r)) for a round lobe, r the varnish's
//   blurRough or the slot's rough; the streak's wider axis), times 2 (the ray turns twice the facet: |g| = 2 sigma
//   |nv t + (t.v) n| <= 2 sigma, so this bounds the ray's spread at any view), times t, the distance along the mirror ray
//   to the panel (panelPixel's C.z / r.z, short sides), times the frame's short side in px. The panel's 1-degree soft
//   edge (about 2 px at the studio pages' distances) is left out;
// - the slot's shape is its read set (above): the same pixels (a) sums (Task 33 fix 1). Ink and the pixels over the
//   finish's shoulder at a tilt are left out of the sum, so they lie at fixed frame places that the image moves across,
//   as the foil window does on bar 10's face, and they bias the centroid the same way; so the fit counts them as holes.
// The fit's smallest gap along the move per slot is measured as `reflect.fitGap<slot>` (px; below 0 where it crosses).
//
// Partial when no surround is on, the surround is not a studio with a lit panel, the page has no tilt option, draws
// through a camera that is not the ortho one, has no glossy slot, a slot's set is under MIN_SET_PX, or the panel's
// centre is off the sheet at a tilt.
import { luminance } from "../../engine/colour.ts";
import { overKnee, yOf } from "./pixels.ts";
import { isBare, readSheet, texelOf } from "./surface.ts";
import { buildRamp, type Vec3 } from "../../engine/palette.ts";
import { panelFrame, panelSolidAngle, studioColours, type StudioOptions, type StudioPanel } from "../../engine/lights/studio.ts";
import { blurFrame } from "../../engine/lights/surround.ts";
import { VARNISH_ROUGH } from "../../engine/materials/paper.ts";
import { round } from "../frames.ts";
import type { Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { cameraWhy, lawCamera } from "./view.ts";
import { lawVerdict, json, lawSchemeReading, MIN_SET_PX, mirrorShift, RELIGHT_T, restore, surroundLight, tokenColours, turnOfTilt, unsetLine, type Ctx, type LawResult, type LawPart } from "./ctx.ts";

/**
 * The two tilts the law turns the card to, degrees (`setTilt([0, b])`, about the horizontal axis). Builder: small, so a
 * panel straight overhead at the reflect page's distance shows its image inside the strips at both (test/pages/reflect
 * notes.md: about +-38 px from the centre row, a 77 px move), and symmetric about head-on, so neither tilt is favoured.
 */
export const REFLECT_TILTS: readonly [[number, number], [number, number]] = [
  [0, -6],
  [0, 6],
];

/**
 * k, the fit rule's growth in blur sigmas (header, "Where (a) reads"). Builder, chosen before any reading: a Gaussian
 * keeps 95.4% of its light within +-2 sigma on an axis, so a slot that holds the image grown by 2 sigma along the move
 * clips only the tails, and a clip moves the centroid by at most the tails' share.
 */
export const REFLECT_FIT_K = 2;

/**
 * A glossy slot's blur lobe as a slope sigma (header, "Where (a) reads"): the wider of `blurFrame`'s two slope widths
 * (lights/surround.ts, the TS twin of the GLSL `pkSurroundBlur`'s lobe, so the formula lives in one TS place). A
 * varnished paper's lobe is round at the varnish's VARNISH_ROUGH (its `blurRough`; paper writes no aniso); any other
 * slot's is its reported `rough` and `aniso`. A streaked lobe's wider axis lies along the grain, so the fit is judged
 * against the wider spread whichever way the grain turns: the grain is set to x here, and the widths do not depend on
 * it. Null when the slot reports no roughness.
 */
export function blurSlopeSigma(m: { id: string; rough?: number; aniso?: number; varnish?: number }): number | null {
  const varnished = m.id === "paper" && typeof m.varnish === "number" && m.varnish > 0;
  if (!varnished && typeof m.rough !== "number") return null;
  const lobe = varnished ? { rough: m.rough ?? 1, aniso: 0, grain: [1, 0, 0] as Vec3, blurRough: VARNISH_ROUGH } : { rough: m.rough!, aniso: typeof m.aniso === "number" ? m.aniso : 0, grain: [1, 0, 0] as Vec3 };
  const sig = blurFrame([0, 0, 1], lobe).sig;
  return Math.max(sig[0], sig[1]);
}

/**
 * The panel's sharp image on the frame at one card normal (header, "Where (a) reads"): its four corners (panelFrame's
 * centre +- each half-extent along its axes) carried along the mirror ray onto the sheet plane z = 0, as `panelPixel`
 * carries the centre, in frame px (x right, y down); and `t`, the centre's distance along the ray to the panel in short
 * sides (panelPixel's t = C.z / r.z). Unlike panelPixel a corner may land off the sheet: the fit rule reads the frame's
 * edge as the slot's. Null when the ray does not rise (r.z <= 0) or a corner is behind it.
 */
export function panelImage(panel: Pick<StudioPanel, "dir" | "size">, distance: number, up: Vec3, normal: Vec3, sheet: { w: number; h: number }): { corners: [number, number][]; t: number } | null {
  const nl = Math.hypot(normal[0], normal[1], normal[2]);
  const n: Vec3 = [normal[0] / nl, normal[1] / nl, normal[2] / nl];
  // reflect(-view, n) with the view +z: 2 (n.z) n - z.
  const r: Vec3 = [2 * n[2] * n[0], 2 * n[2] * n[1], 2 * n[2] * n[2] - 1];
  if (!(r[2] > 0)) return null;
  const f = panelFrame(panel, distance, up);
  const side = Math.min(sheet.w, sheet.h);
  const corners: [number, number][] = [];
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const X = [0, 1, 2].map((q) => f.c[q]! + i * f.half[0] * f.ew[q]! + j * f.half[1] * f.eh[q]!);
    const s = X[2]! / r[2];
    if (!(s > 0)) return null;
    corners.push([sheet.w / 2 + (X[0]! - s * r[0]) * side, sheet.h / 2 - (X[1]! - s * r[1]) * side]);
  }
  return { corners, t: f.c[2] / r[2] };
}

/** One tilt's fit (header, "Where (a) reads"). */
export type FitTilt = {
  fits: boolean;
  /** The smallest gap along the move between the grown image and a pixel off the slot (or the frame's edge), px; below 0 where it crosses. */
  gap: number;
  /** The lines along the move that cross the slot inside the grown image's across-extent. */
  lines: number;
  /** The grown image's extent along the move, px. */
  span: number;
  /** The longest the slot runs along the move on any of those lines (its first to last slot pixel), px. */
  slotSpan: number;
  /** A pixel off the slot inside the grown extent lies between slot pixels on its line: a hole on the image's path. */
  hole: boolean;
};

/**
 * The fit rule (header, "Where (a) reads"), pure. `mask` is the slot's shape on the frame (1 a slot pixel), `u` the
 * predicted move's unit direction (frame px), `image` the panel's sharp image corners at one tilt, `sigma` its blur in
 * px. Frame pixel (i, j) has its centre at (i + 0.5, j + 0.5), along coordinate a = centre . u and across c = centre . u'
 * (u' = (-u.y, u.x)); a line along the move is the pixels with one floor(c). The grown image spans the corners' a and c
 * ranges, each widened by k sigma at both ends. Every line inside the grown across range that holds a slot pixel must
 * hold slot pixels over the whole grown along range (each pixel taken as [a - 0.5, a + 0.5]), and that range must lie
 * on the frame. Fits when it holds on every such line and at least one line crosses the slot.
 */
export function reflectFits(mask: { w: number; h: number; data: ArrayLike<number> }, u: [number, number], image: [number, number][], sigma: number, k: number): FitTilt {
  const al = (x: number, y: number) => x * u[0] + y * u[1];
  const ac = (x: number, y: number) => -x * u[1] + y * u[0];
  const as = image.map(([x, y]) => al(x, y));
  const cs = image.map(([x, y]) => ac(x, y));
  const g = k * sigma;
  const A0 = Math.min(...as) - g;
  const A1 = Math.max(...as) + g;
  const C0 = Math.min(...cs) - g;
  const C1 = Math.max(...cs) + g;
  type Line = { lo: number; hi: number; slotLo: number; slotHi: number; off: number[] };
  const lines = new Map<number, Line>();
  for (let j = 0; j < mask.h; j++)
    for (let i = 0; i < mask.w; i++) {
      const x = i + 0.5;
      const y = j + 0.5;
      const b = Math.floor(ac(x, y));
      if (!(b + 1 > C0 && b < C1)) continue;
      const a = al(x, y);
      let L = lines.get(b);
      if (!L) lines.set(b, (L = { lo: Infinity, hi: -Infinity, slotLo: Infinity, slotHi: -Infinity, off: [] }));
      L.lo = Math.min(L.lo, a);
      L.hi = Math.max(L.hi, a);
      if (mask.data[j * mask.w + i]) {
        L.slotLo = Math.min(L.slotLo, a);
        L.slotHi = Math.max(L.slotHi, a);
      } else L.off.push(a);
    }
  let gap = Infinity;
  let n = 0;
  let slotSpan = 0;
  let hole = false;
  for (const L of lines.values()) {
    if (!(L.slotHi >= L.slotLo)) continue;
    n++;
    slotSpan = Math.max(slotSpan, L.slotHi - L.slotLo + 1);
    gap = Math.min(gap, A0 - (L.lo - 0.5), L.hi + 0.5 - A1);
    for (const a of L.off) {
      const d = a - 0.5 >= A1 ? a - 0.5 - A1 : a + 0.5 <= A0 ? A0 - (a + 0.5) : -Math.min(a + 0.5 - A0, A1 - (a - 0.5));
      gap = Math.min(gap, d);
      if (d < 0 && a > L.slotLo && a < L.slotHi) hole = true;
    }
  }
  return { fits: n > 0 && gap >= 0, gap: n > 0 ? gap : -Infinity, lines: n, span: A1 - A0, slotSpan, hole };
}

/** Why a slot does not fit at a tilt (header): no line of the slot under the image, a hole on its path, the image longer than the slot, or the slot's edge crossed. */
export function fitWhy(f: FitTilt, sigma: number, tilt: [number, number]): string {
  const grown = `the image grown by ${REFLECT_FIT_K} sigma (sigma ${round(sigma, 1)} px)`;
  if (!f.lines) return `at ${json(tilt)} no line of the slot along the move crosses ${grown}`;
  if (f.hole) return `at ${json(tilt)} a hole in the slot lies on the path of ${grown} along the move (an off-slot pixel lies ${round(-f.gap, 1)} px inside the grown image)`;
  if (f.span > f.slotSpan) return `at ${json(tilt)} ${grown} spans ${round(f.span, 1)} px along the move, and the slot spans at most ${round(f.slotSpan, 1)} px on any line`;
  return `at ${json(tilt)} ${grown} crosses the slot's edge along the move by ${round(-f.gap, 1)} px`;
}

/**
 * A glossy slot's fit (header): whether (a) reads it (it fits at both tilts), the smallest gap along the move over both
 * tilts (px, below 0 where it crosses; null when not measured), the blur's sigma per tilt in px, and why it does not fit
 * (null when it fits).
 */
export type ReflectFit = { fits: boolean; gap: number | null; sigma: [number, number] | null; why: string | null };

/** The kit materials that set a mirror share (part A): the glossy slots the law reads. */
export const GLOSSY_IDS: readonly string[] = ["sheen", "foil", "film"];

/**
 * A slot is glossy (header) when its material is one of GLOSSY_IDS, or paper with a varnish above 0: the report's
 * `varnish` (hook.ts `materialReport`, from the slot's props).
 */
export function isGlossy(m: { id: string; varnish?: number }): boolean {
  return GLOSSY_IDS.includes(m.id) || (m.id === "paper" && typeof m.varnish === "number" && m.varnish > 0);
}

/** One glossy slot's reading (header). Per tilt: I's sum, centroid and width; `px` the set's pixels, `cols` its columns. */
export type ReflectSlot = {
  slot: number;
  id: string;
  /** The roughness the material reports (`__paint.materials()`), or null when it reports none. */
  rough: number | null;
  px: number;
  cols: number;
  /** Per tilt (REFLECT_TILTS' order). */
  sum: [number, number];
  centroid: [[number, number], [number, number]];
  width: [number, number];
  /** The band's peak, A - W in 8-bit codes at the brightest set pixel, at the first tilt. */
  peak: number;
  /** Whether (a) reads this slot (header, "Where (a) reads"). */
  fit: ReflectFit;
};

/** The reflect law's reading; `notRead` when it cannot read. */
export type ReflectReading =
  | { notRead: string }
  | {
      surround: number;
      panel: number;
      tilts: [[number, number], [number, number]];
      /** mirrorShift between the tilts, frame px. */
      want: [number, number];
      slots: ReflectSlot[];
      /** (b): set pixels whose channels differ one second later, and the largest code difference. */
      still: { px: number; max: number };
      /** (c): per tilt, over the glossy texels with no ink and no grooves; or why not read. */
      gone: { diff: number; base: number; lit: number }[] | { notRead: string };
    };

export type ReflectLimits = { shift: number; gone: number; energy: number };


/** The panel's image at one pixel (header): Y((A - B) - (W - Wb)), linear. Luminance is linear, so it is taken per frame. */
const imageAt = (f: { a: Rgba; b: Rgba; w: Rgba; wb: Rgba }, p: number) => yOf(f.a, p) - yOf(f.b, p) - (yOf(f.w, p) - yOf(f.wb, p));

/**
 * A slot's image over its set at one tilt: the signed sum, the centroid (frame px, pixel centres) and the standard
 * deviation along the unit direction `u`. Null centroid and width when the sum is 0 or less.
 */
export function bandMoments(values: ArrayLike<number>, xs: ArrayLike<number>, ys: ArrayLike<number>, u: [number, number]): { sum: number; centroid: [number, number] | null; width: number | null } {
  let s = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < values.length; i++) {
    s += values[i]!;
    sx += values[i]! * xs[i]!;
    sy += values[i]! * ys[i]!;
  }
  if (!(s > 0)) return { sum: s, centroid: null, width: null };
  const cx = sx / s;
  const cy = sy / s;
  let v = 0;
  for (let i = 0; i < values.length; i++) {
    const d = (xs[i]! - cx) * u[0] + (ys[i]! - cy) * u[1];
    v += values[i]! * d * d;
  }
  return { sum: s, centroid: [cx, cy], width: Math.sqrt(Math.max(0, v / s)) };
}

/**
 * The (d) groups: each material id with two or more glossy slots of different roughness, ordered by roughness (header).
 * Slots of one roughness give bands of one width, so they are one step of the comparison: the first of them stands for it.
 */
export function roughGroups(slots: readonly ReflectSlot[]): ReflectSlot[][] {
  const by = new Map<string, ReflectSlot[]>();
  for (const s of slots) if (s.rough !== null) by.set(s.id, [...(by.get(s.id) ?? []), s]);
  return [...by.values()]
    .map((g) => [...g].sort((x, y) => x.rough! - y.rough!).filter((s, k, all) => k === 0 || s.rough !== all[k - 1]!.rough))
    .filter((g) => g.length >= 2);
}

/**
 * The numbers the verdict judges: (a) each slot's move (null when its image sums to 0 or less at a tilt), `dark` the
 * slots with no move over every glossy slot, fit or not (header, (a)), and the worst distance from the want and the least
 * share along the want (move . want / |want|^2; 1 is a mirror's, 0 a reflection that stands still, below 0 the wrong
 * way), over the slots that fit (header, "Where (a) reads"; both null when none fits); (c) the worst tilt's share, null when C lights under MIN_SET_PX at a tilt or (c) was not read; (d) per group the
 * widths and energies, the least width ratio between neighbours and the worst |ln(E_k / E_0)|, null with no group.
 */
export function reflectNumbers(r: Exclude<ReflectReading, { notRead: string }>): {
  moves: ([number, number] | null)[];
  dark: number[];
  shift: number | null;
  along: number | null;
  gone: number | null;
  lit: number | null;
  rise: number | null;
  energy: number | null;
  groups: { id: string; widths: (number | null)[]; energies: number[] }[];
} {
  const wl2 = r.want[0] * r.want[0] + r.want[1] * r.want[1];
  const moves = r.slots.map((s) => (s.sum[0] > 0 && s.sum[1] > 0 ? ([s.centroid[1][0] - s.centroid[0][0], s.centroid[1][1] - s.centroid[0][1]] as [number, number]) : null));
  const dark = moves.flatMap((m, k) => (m ? [] : [k]));
  const read = moves.filter((_, k) => r.slots[k]!.fit.fits);
  const shift = read.length ? Math.max(...read.map((m) => (m ? Math.hypot(m[0] - r.want[0], m[1] - r.want[1]) : Infinity))) : null;
  const along = read.length ? Math.min(...read.map((m) => (m ? (m[0] * r.want[0] + m[1] * r.want[1]) / wl2 : -Infinity))) : null;
  let gone: number | null = null;
  let lit: number | null = null;
  if (!("notRead" in r.gone)) {
    lit = Math.min(...r.gone.map((g) => g.lit));
    gone = lit < MIN_SET_PX || r.gone.some((g) => !(g.base > 0)) ? null : Math.max(...r.gone.map((g) => g.diff / g.base));
  }
  const groups = roughGroups(r.slots).map((g) => ({ id: g[0]!.id, widths: g.map((s) => (s.sum[0] > 0 ? s.width[0] : null)), energies: g.map((s) => s.sum[0] / s.cols) }));
  let rise: number | null = null;
  let energy: number | null = null;
  for (const g of groups) {
    for (let k = 1; k < g.widths.length; k++) {
      const a = g.widths[k - 1];
      const b = g.widths[k];
      const q = a !== null && b !== null && a! > 0 ? b! / a! : 0;
      rise = rise === null ? q : Math.min(rise, q);
    }
    const e0 = g.energies[0]!;
    for (const e of g.energies.slice(1)) {
      const d = e0 > 0 && e > 0 ? Math.abs(Math.log(e / e0)) : Infinity;
      energy = energy === null ? d : Math.max(energy, d);
    }
  }
  return { moves, dark, shift, along, gone, lit, rise, energy, groups };
}

/** The measured keys of a reading (none when it was not read). Infinite values are measured as 1e9, so JSON keeps them. */
export function reflectMeasured(r: ReflectReading): Record<string, number> {
  if ("notRead" in r) return {};
  const n = reflectNumbers(r);
  const fin = (v: number) => (Number.isFinite(v) ? v : v > 0 ? 1e9 : -1e9);
  const out: Record<string, number> = {
    ...(n.shift === null ? {} : { "reflect.shift": fin(n.shift) }),
    ...(n.along === null ? {} : { "reflect.along": fin(n.along) }),
    "reflect.want": Math.hypot(r.want[0], r.want[1]),
    "reflect.still": r.still.px,
    "reflect.stillMax": r.still.max,
    ...(n.gone === null ? {} : { "reflect.gone": n.gone }),
    ...(n.lit === null ? {} : { "reflect.goneLit": n.lit }),
    ...(n.rise === null ? {} : { "reflect.rise": n.rise }),
    ...(n.energy === null ? {} : { "reflect.energy": fin(n.energy) }),
    "reflect.px": r.slots.reduce((a, s) => a + s.px, 0),
  };
  for (const s of r.slots) {
    out[`reflect.width${s.slot}`] = s.width[0];
    out[`reflect.sum${s.slot}`] = s.sum[0] / s.cols;
    out[`reflect.peak${s.slot}`] = s.peak;
    if (s.fit.gap !== null) out[`reflect.fitGap${s.slot}`] = fin(s.fit.gap);
  }
  return out;
}

/** The reflect law's verdict: (a) to (d), each named in the line; a fail outranks a partial. */
export function reflectVerdict(r: ReflectReading, lim: ReflectLimits): LawResult {
  if ("notRead" in r) return { status: "partial", line: `reflect PARTIAL (${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  const n = reflectNumbers(r);
  const name = (s: ReflectSlot) => `${s.id} (slot ${s.slot}${s.rough === null ? "" : `, roughness ${round(s.rough, 3)}`})`;
  // (a), over the slots that fit (header, "Where (a) reads").
  const unfit = r.slots.filter((s) => !s.fit.fits).map((s) => `${name(s)}: ${s.fit.why}`);
  const table = r.slots.flatMap((s, k) => (s.fit.fits ? [`${name(s)} ${n.moves[k] ? `[${round(n.moves[k]![0], 1)}, ${round(n.moves[k]![1], 1)}]` : "no reflection"}`] : [])).join(", ");
  const aText = `between tilts ${json(r.tilts[0])} and ${json(r.tilts[1])} the panel's image moves ${table} px against the mirror's [${round(r.want[0], 1)}, ${round(r.want[1], 1)}] px: the worst slot is ${round(n.shift ?? 0, 2)} px off, and the least share along the mirror's move is ${round(n.along ?? 0, 3)}${unfit.length ? ` (not measurable on ${unfit.join("; ")})` : ""}`;
  // A slot with no reflection fails over every glossy slot, before the fit's partial (header, (a)).
  const dark = n.dark.map((k) => `${name(r.slots[k]!)} sums [${r.slots[k]!.sum.map((v) => round(v, 5)).join(", ")}]`);
  if (dark.length) parts.push({ tag: "a", status: "fail", text: `a glossy slot shows no panel reflection at a tilt (its image sums to 0 or less): ${dark.join(", ")}` });
  else if (n.shift === null || n.along === null) parts.push({ tag: "a", status: "partial", text: `not measurable here: no glossy slot holds the panel's image along the move at both tilts, so a clipped centroid would not show a mirror's move: ${unfit.join("; ")}` });
  // A share that prints as 0.000 is an image that stood still: its sign is the last bit's, so it does not pick the words.
  else if (!(Number(round(n.along, 3)) > 0)) parts.push({ tag: "a", status: "fail", text: `the reflection does not move the mirror's way: ${aText}` });
  else parts.push(n.shift < lim.shift ? { tag: "a", status: "pass", text: `${aText}, within ${lim.shift}` } : { tag: "a", status: "fail", text: `the reflection does not move as a mirror's: ${aText}, not within ${lim.shift}` });
  // (b)
  const bText = `one second later at ${json(r.tilts[0])}, ${r.still.px} px of the glossy slots differ (largest ${r.still.max} codes)`;
  parts.push(r.still.px === 0 ? { tag: "b", status: "pass", text: bText } : { tag: "b", status: "fail", text: `the reflection moves with the clock: ${bText}` });
  // (c)
  if ("notRead" in r.gone) parts.push({ tag: "c", status: "partial", text: r.gone.notRead });
  else if (n.gone === null) parts.push({ tag: "c", status: "partial", text: `with the surround off, only ${n.lit} px of the glossy slots with no grooves are lit at some tilt, under ${MIN_SET_PX}: a reflection left with the mirror at 0 would not show` });
  else {
    const cText = `with the surround's mirror at 0 the frame differs from the frame with no surround by ${round(n.gone, 5)} of its linear luminance (per pixel, worst tilt, glossy slots with no ink or grooves)`;
    parts.push(n.gone < lim.gone ? { tag: "c", status: "pass", text: `${cText}, under ${lim.gone}` } : { tag: "c", status: "fail", text: `the reflection stays with the mirror off: ${cText}, not under ${lim.gone}` });
  }
  // (d)
  if (!n.groups.length) parts.push({ tag: "d", status: "partial", text: "no material has two or more glossy slots of different roughness, so no blur can be compared" });
  else {
    const g = n.groups.map((x) => `${x.id}: widths ${x.widths.map((w) => (w === null ? "none" : round(w, 2))).join(", ")} px, light per column ${x.energies.map((e) => round(e, 5)).join(", ")}`).join("; ");
    const dText = `by rising roughness, ${g}: the least width ratio is ${round(n.rise ?? 0, 3)} and the worst |ln(E / E_sharpest)| ${round(n.energy ?? Infinity, 4)}`;
    if (!((n.rise ?? 0) > 1)) parts.push({ tag: "d", status: "fail", text: `the band does not widen with roughness: ${dText}` });
    else parts.push(n.energy! < lim.energy ? { tag: "d", status: "pass", text: `${dText}, within ${lim.energy}` } : { tag: "d", status: "fail", text: `the blur does not keep the reflected light: ${dText}, not within ${lim.energy}` });
  }
  return lawVerdict("reflect", parts, reflectMeasured(r), { a: ["reflectShift"], c: ["reflectGone"], d: ["reflectEnergy"] }, r, { answers: /^still\.px$/ });
}

/** The studio's brightest panel's index (studioBright's rule: the most luminance x solid angle, the first on a tie), or -1 with none lit. */
export function brightestPanel(opts: StudioOptions, colours: Vec3[]): number {
  const room = studioColours(opts, buildRamp(colours[0]!, colours[1]!, colours.slice(2)));
  let best = 0;
  let k = -1;
  opts.panels.forEach((panel, j) => {
    const P = room.panels[j]!;
    const e = luminance(P) * panelSolidAngle(panel.size);
    if (e > best) [best, k] = [e, j];
  });
  return k;
}

/** (c) per tilt, over `set`: the sum of |Y_B - Y_C|, the sum of Y_C, and the pixels C lights (mirror.ts `leftOver`). */
function leftOver(b: Rgba, c: Rgba, set: Int32Array): { diff: number; base: number; lit: number } {
  let diff = 0;
  let base = 0;
  let lit = 0;
  for (const p of set) {
    const yc = yOf(c, p);
    diff += Math.abs(yOf(b, p) - yc);
    base += yc;
    if (c.data[p * 4]! > 0 || c.data[p * 4 + 1]! > 0 || c.data[p * 4 + 2]! > 0) lit++;
  }
  return { diff, base, lit };
}

type TiltFrames = { a: Rgba; b: Rgba; w: Rgba; wb: Rgba; c: Rgba };

/** The reflect law's reading on an open page (header). Puts every light, the tilt, the time and the grain back. */
export async function readReflect(c: Ctx): Promise<ReflectReading> {
  const s = surroundLight(c);
  if (s < 0) return { notRead: "no surround light (lights.studio) is on, so there is nothing to reflect" };
  const light = c.lights[s]!;
  if (light.id !== "studio") return { notRead: `the surround is ${light.id}, which has no panel whose image the law can place (the law reads lights.studio)` };
  const cam = await lawCamera(c);
  if (cam.kind !== "ortho") return { notRead: cam.kind === "host" ? cameraWhy(cam) : "the page draws through a perspective camera; the law predicts the reflection's move with the ortho eye" };
  const tilt = await c.h.hook<unknown>("__paint.tiltOptions ? __paint.tiltOptions() : null");
  if (tilt === null) return { notRead: "the page has no tilt option, so the law cannot turn the card" };
  const mats = await c.h.hook<{ id: string; grating?: true; laws: string[]; rough?: number; aniso?: number; varnish?: number }[]>("__paint.materials()");
  const glossy = mats.flatMap((m, k) => (isGlossy(m) ? [k] : []));
  if (!glossy.length) return { notRead: `no glossy slot (${GLOSSY_IDS.join(", ")}, or a varnished paper) is on the page` };
  const tok = await tokenColours(c);
  if ("unset" in tok) return { notRead: `${unsetLine(tok.unset)}, so the studio's panel colours are unknown` };
  const opts = light.props as unknown as StudioOptions;
  const panel = brightestPanel(opts, tok.colours);
  if (panel < 0) return { notRead: "the studio has no lit panel, so no panel's image can be placed" };
  const grain = await c.h.hook<number>("__paint.grain()");
  const up = await c.h.hook<Vec3>("__paint.up()");
  const t0 = c.t ?? RELIGHT_T;
  try {
    await c.h.hook("__paint.setGrain(0)");
    const grid = await readSheet(c.h);
    const dark = { panels: opts.panels.map((p) => ({ ...p, level: 0 })) };
    const shotWith = async (props: Record<string, unknown>) => {
      await c.h.hook(`__paint.setLight(${s}, null)`);
      await c.h.hook(`__paint.setLight(${s}, ${json(props)})`);
      return c.h.shot();
    };
    const frames: TiltFrames[] = [];
    for (const t of REFLECT_TILTS) {
      await c.h.hook(`__paint.setTilt(${json(t)})`);
      frames.push({
        a: await shotWith({ fill: 0 }),
        b: await shotWith({ fill: 0, mirror: 0 }),
        w: await shotWith({ fill: 0, ...dark }),
        wb: await shotWith({ fill: 0, mirror: 0, ...dark }),
        c: await shotWith({ level: 0 }),
      });
    }
    // (b): the first tilt's A, one second on.
    await c.h.hook(`__paint.setTilt(${json(REFLECT_TILTS[0])})`);
    await c.h.hook(`__paint.setTime(${json(t0 + 1)})`);
    const later = await shotWith({ fill: 0 });
    await c.h.hook(`__paint.setTime(${json(t0)})`);
    await c.h.hook(`__paint.setLight(${s}, null)`);
    const f = frames[0]!.a;
    const want = mirrorShift(REFLECT_TILTS[0], REFLECT_TILTS[1], { panel: opts.panels[panel]!, distance: opts.distance, w: f.w, h: f.h });
    if (!want) return { notRead: `panel ${panel}'s centre shows off the sheet at a tilt in ${json(REFLECT_TILTS)}, so its image cannot be placed` };
    const wl = Math.hypot(want[0], want[1]);
    const u: [number, number] = wl > 0 ? [want[0] / wl, want[1] / wl] : [0, 1];
    const full = c.th("relight.fullCoverage");
    const texel = (p: number) => texelOf(grid, p, f.w, f.h);
    const under = (fr: Rgba, p: number) => !overKnee(fr, p);
    const sets = new Map<number, number[]>(glossy.map((k) => [k, []]));
    const plain: number[] = [];
    for (let p = 0; p < f.w * f.h; p++) {
      const t = texel(p);
      const k = Math.round(grid.slot[t]!);
      const list = sets.get(k);
      if (!list || !isBare(grid, t, full)) continue;
      const d = grid.dir?.[t];
      const groove = mats[k]!.grating && d !== undefined ? Math.hypot(d[0], d[1]) : 0;
      if (!frames.every((fr) => under(fr.a, p))) continue;
      list.push(p);
      if (!(groove > 0)) plain.push(p);
    }
    const thin = [...sets].find(([, l]) => l.length < MIN_SET_PX);
    if (thin) return { notRead: `${thin[1].length} px of ${mats[thin[0]]!.id} (slot ${thin[0]}) are read (fully covered, no ink, every channel under the finish's shoulder at both tilts), under ${MIN_SET_PX}` };
    // The fit (header, "Where (a) reads"): the slot's shape on the frame, the panel's image at each tilt, its blur in px.
    const side = Math.min(f.w, f.h);
    const images = REFLECT_TILTS.map((t) => {
      const T = turnOfTilt(t);
      return panelImage(opts.panels[panel]!, opts.distance, up, [T[0]![2]!, T[1]![2]!, T[2]![2]!], f);
    });
    const fitOf = (k: number): ReflectFit => {
      const slope = blurSlopeSigma(mats[k]!);
      if (slope === null) return { fits: false, gap: null, sigma: null, why: "it reports no roughness, so its blur's width is unknown" };
      if (!images[0] || !images[1]) return { fits: false, gap: null, sigma: null, why: "the panel's image does not reach the sheet at a tilt" };
      // The slot's shape is its read set (header): ink and over-shoulder pixels are holes.
      const mask = new Uint8Array(f.w * f.h);
      for (const p of sets.get(k)!) mask[p] = 1;
      const sigma = images.map((im) => 2 * slope * im!.t * side) as [number, number];
      const at = images.map((im, j) => reflectFits({ w: f.w, h: f.h, data: mask }, u, im!.corners, sigma[j]!, REFLECT_FIT_K));
      const bad = at.findIndex((x) => !x.fits);
      return { fits: bad < 0, gap: Math.min(at[0]!.gap, at[1]!.gap), sigma, why: bad < 0 ? null : fitWhy(at[bad]!, sigma[bad]!, REFLECT_TILTS[bad]!) };
    };
    const slots: ReflectSlot[] = [];
    for (const [k, list] of sets) {
      const xs = Float64Array.from(list, (p) => (p % f.w) + 0.5);
      const ys = Float64Array.from(list, (p) => Math.floor(p / f.w) + 0.5);
      const at = frames.map((fr) => bandMoments(Float64Array.from(list, (p) => imageAt(fr, p)), xs, ys, u));
      let peak = 0;
      for (const p of list) {
        const fa = frames[0]!.a.data;
        const fw = frames[0]!.w.data;
        peak = Math.max(peak, ...[0, 1, 2].map((j) => fa[p * 4 + j]! - fw[p * 4 + j]!));
      }
      const rough = mats[k]!.rough;
      slots.push({
        slot: k,
        id: mats[k]!.id,
        rough: typeof rough === "number" ? rough : null,
        px: list.length,
        cols: new Set(xs).size,
        sum: [at[0]!.sum, at[1]!.sum],
        centroid: [at[0]!.centroid ?? [NaN, NaN], at[1]!.centroid ?? [NaN, NaN]],
        width: [at[0]!.width ?? NaN, at[1]!.width ?? NaN],
        peak,
        fit: fitOf(k),
      });
    }
    let still = { px: 0, max: 0 };
    for (const list of sets.values())
      for (const p of list) {
        let m = 0;
        for (let j = 0; j < 3; j++) m = Math.max(m, Math.abs(later.data[p * 4 + j]! - frames[0]!.a.data[p * 4 + j]!));
        if (m > 0) still = { px: still.px + 1, max: Math.max(still.max, m) };
      }
    const plainSet = Int32Array.from(plain);
    const gone = plain.length ? frames.map((fr) => leftOver(fr.b, fr.c, plainSet)) : { notRead: "every glossy pixel is grooved (a grating that shows its grooves' shine by design), so no texel can show the reflection gone" };
    return { surround: s, panel, tilts: [REFLECT_TILTS[0], REFLECT_TILTS[1]], want, slots, still, gone };
  } finally {
    await c.h.hook("__paint.setTilt(null)");
    await c.h.hook(`__paint.setTime(${json(t0)})`);
    await c.h.hook(`__paint.setGrain(${json(grain)})`);
    await restore(c);
  }
}

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function reflect(c: Ctx): Promise<LawResult> {
  return reflectVerdict(await readReflect(c), { shift: c.th("relight.reflectShift"), gone: c.th("relight.reflectGone"), energy: c.th("relight.reflectEnergy") });
}

/** The reflect law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function reflectSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<ReflectReading> {
  return lawSchemeReading("reflect", target, opts, scheme, readReflect);
}
