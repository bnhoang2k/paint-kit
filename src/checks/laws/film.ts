// The iridescence law on a thin film. iridescence.ts picks the foil or the film branch by the page's materials.
//
//   The film branch (Phase 2 Task 18, task-18-law-design.md): a material with `film` in `__paint.materials()` is read here
//   and never as foil. A page with both reads both, and the worse status decides (`iridescenceJoin`). A film's colour is
//   set by its optical path difference (OPD), OPD = 2 ior d cos(theta_t), read at the half vector: with the eye at +z only
//   the key's angle off the eye enters. So a key that turns off the eye shifts the hue a little. A key that swings about
//   the view axis holds it, and a tilt does not shift film hue: a tilt turns the normal, so the highlight moves and the
//   hue holds. Under one key, one thickness shows one hue across a curve. The law bins the film by slot and OPD at the
//   key's declared place (FILM_OPD_BIN, 5 nm) and reads the key's highlight alone (specular on minus specular off, in
//   linear light, at detail 0 and grain 0) as a tint, (a / L, b / L) in OKLab, so the lobe's brightness does not read as
//   colour. A turn of FILM_KEY_TURN (30 degrees, builder) gives the second key position. Five conditions:
//   (a) the key's turn, and a tilt of half the page's max, each change the film's colour per point by more than
//   `relight.filmShift` (`pointChromaShift`; `iridescence.film.key`, `.tilt`). The tilt reading sees the highlight move, so
//   it proves that the surface turns, not that the hue moved.
//   (b) equal thickness and equal angle give equal colour, wherever the film is. Each counted bin is split once at its
//   median column, row and n.v, and each half keeps its mean OPD at A. A 5 nm bin holds a thickness gradient, so its
//   halves can differ in mean OPD (on a ramp that runs one way, its row halves do: Task 18c read that as a mismatch).
//   So each split reads | (tint(h1) - tint(h2)) - (f(OPD(h1)) - f(OPD(h2))) |, its colour difference less what the
//   film's own ramp gives for its thickness difference (Task 18e, task-18e-b-design.md). f is the bin's curve
//   (`filmCurve`): the parabola through three neighbouring counted bins of its slot (the bin and both neighbours, else
//   the bin and the two on its one counted side), never across a gap of uncounted bins. A bin with no such curve is not
//   read. The worst split of the worst bin is under `relight.filmMatch` (`iridescence.film.match`). The n.v split
//   catches a film that reads n.v. Known gaps, logged: a film whose counted bins lie only in runs of fewer than 3
//   neighbouring bins (separate uniform patches, say) has no curve and leaves (b) unread. An error that is a smooth function of thickness alone looks like a
//   different ramp, and the correction absorbs the part of a place error that runs along the ramp's own direction on
//   the page; it enters the curve with the bin's own weight at a gap's edge. (d), (e) and film.test.ts's band-order
//   row, not (b), catch those. The half's OPD is a pixel mean while its tint is of the summed highlight, so where the
//   lobe's brightness varies inside a half the two weigh it differently (at most 0.1 of the limit on the pages read).
//   (c) only time passing changes nothing: as foil's (c), under `relight.ambientBand`, on film whose sheet held, `param`
//   included (`iridescence.film.time`, `.still`). Film whose surface or thickness moves everywhere is partial.
//   (d) different thickness shows different colour: the mean tint distance to the bin about 275 nm further along in OPD
//   (at most half the slot's span) is over `relight.filmApart` (`iridescence.film.apart`).
//   (e) ours, the converse of (b): turning the key acts as a move along the film's own thickness ramp. The ratio of how
//   far each bin lands from the ramp's colour at its new OPD, over how far it would land had its colour not moved, is
//   under `relight.filmSpread` (`iridescence.film.spread`): near 0 for an honest film, 1 for a film that ignores the angle.
//   The ramp's colour is read only between two neighbouring counted bins: a bin whose new OPD falls in a gap of uncounted
//   bins is not read, as the ramp never measured a colour there.
//   (e) is read only when the page's own (b) reading over (e)'s denominator is under `relight.filmSpread`, so noise alone
//   cannot reach the limit. Otherwise the line says FILM_E_NOT_READ and the verdict comes from (a) to (d).
//   Known gaps, logged (no row claims them): a film that ignores its `ior` or `range` passes (a) to (e), and needs a later
//   wavelength oracle. Where (e) is not read, a film that ignores the angle passes. A reversed range passes the law, and
//   only film.test.ts's band-order row catches it. A page that drifts only part of its film passes (c) on the part that
//   holds. The steel page counts no bin from about 39 to 47 nm of oxide (OPD 180 to 220 nm), each under FILM_SPEC_MIN at
//   the key's two positions, so (b), (d) and (e) say nothing there.
import { linearToSrgb, luminance } from "../../engine/colour.ts";
import { linearToOklab, type Vec3 } from "../../engine/palette.ts";
import { round } from "../frames.ts";
import { onlyMeasured } from "../measured.ts";
import type { Rgba } from "../harness.ts";
import { srgb8ToLinear } from "../image.ts";
import type { ThresholdName } from "../threshold.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, firstOf, json, KEY_KINDS, type LawMaterial, type LawPart, type LawResult, lawSchemeReading, type LightInfo, LIN8, RELIGHT_T, restore, shot, MIN_SET_PX } from "./ctx.ts";
import { colourParts, GROOVE_MIN_PX } from "./foil.ts";
import { overKnee } from "./pixels.ts";
import { pointChromaShift } from "./sample.ts";
import { SHEET_READ, texelOf } from "./surface.ts";
import { clockChange, heldFlat, tiltShift } from "./tilt-clock.ts";

/**
 * The film branch of the iridescence law (Phase 2 Task 18, task-18-law-design.md). A film's colour is set by its
 * optical path difference (OPD), so the law bins the film by OPD and reads the highlight alone. Every number here is
 * geometry, a citation or a builder value named as one. The limits are `FilmLimits`: this file holds none of their
 * values.
 */
/** OPD per bin, nm: 5 nm of first-order bright wavelength at phase 0, one step of the CIE 1931 table. */
export const FILM_OPD_BIN = 5;

/** Degrees position B turns the key from position A in the x-z plane. Builder: it sets no limit, as (e) is a ratio. */
export const FILM_KEY_TURN = 30;

/**
 * The dimmest mean highlight a bin or a half is read at, linear light. Builder: under it, rounding decides the tint.
 */
export const FILM_SPEC_MIN = 1 / 255;

/** (d)'s distance along the ramp, nm of OPD: half a wave at 550 nm, the research file's coating example. Builder. */
export const FILM_APART = 275;

/** (d) reads a slot whose OPD spans at least this, nm: four bins. */
export const FILM_MIN_SPAN = 20;

/** The line (e) gives when it is not read: the verdict then comes from (a) to (d). */
export const FILM_E_NOT_READ = "(e) not read: the key's turn moves the film along its own ramp too little to tell from the page's own noise";

/**
 * The film's optical path difference in nm, at thickness `d` nm and index `ior` under a key at direction `l` (outside
 * index 1): OPD = 2 ior d cos(theta_t). The eye is at +z and a rough film shows the facets whose normal is the half
 * vector, so cos^2(theta_i) = (v.h)^2 = (1 + l.z) / 2 for a unit l, and Snell's law gives theta_t. Only the key's angle
 * off the eye enters. Written from the equation, never from the engine's film code.
 */
export function filmOpd(d: number, ior: number, l: readonly number[]): number {
  const cos2 = (1 + l[2]! / Math.hypot(l[0]!, l[1]!, l[2]!)) / 2;
  return 2 * ior * d * Math.sqrt(Math.max(0, 1 - (1 - cos2) / (ior * ior)));
}

/** The film texels of the sheet: `k` each texel's index (rows top down), its `slot`, `param` and n.v at tilt [0, 0]. */
export type FilmTexels = { k: number[]; slot: number[]; param: number[]; nv: number[]; w: number; h: number };

/**
 * The iridescence law's film texels: a texel is film when its slot is in `slots`, its coverage is at least `full` and
 * it holds no ink (foil's rule). The normal comes from the height's central difference in short-side units, as
 * `foilTexels`. Self-contained (no imports): the law runs its source in the page.
 */
export function filmTexels(
  grid: { height: ArrayLike<number>; coverage: ArrayLike<number>; ink: ArrayLike<number>; slot: ArrayLike<number>; param: ArrayLike<number>; w: number; h: number },
  slots: number[],
  full: number,
): { k: number[]; slot: number[]; param: number[]; nv: number[]; w: number; h: number } {
  const w = grid.w;
  const h = grid.h;
  const side = Math.min(w, h);
  const at = (x: number, y: number) => grid.height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]!;
  const out: { k: number[]; slot: number[]; param: number[]; nv: number[]; w: number; h: number } = { k: [], slot: [], param: [], nv: [], w, h };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      const slot = Math.round(grid.slot[k]!);
      if (!slots.includes(slot) || !(grid.coverage[k]! >= full) || grid.ink[k]! > 0) continue;
      const sx = (at(x + 1, y) - at(x - 1, y)) * side * 0.5;
      const sy = (at(x, y - 1) - at(x, y + 1)) * side * 0.5;
      out.k.push(k);
      out.slot.push(slot);
      out.param.push(grid.param[k]!);
      out.nv.push(1 / Math.hypot(sx, sy, 1));
    }
  return out;
}

/**
 * The key's two positions: A the declared direction (unit), B that direction rotated `turn` degrees in the x-z plane,
 * toward the side of its x (+x when x is 0), or back toward the eye when the key is over 45 degrees off it.
 */
export function filmKeyTurn(dir: readonly number[], turn = FILM_KEY_TURN): { a: Vec3; b: Vec3 } {
  const len = Math.hypot(dir[0]!, dir[1]!, dir[2]!);
  const a: Vec3 = [dir[0]! / len, dir[1]! / len, dir[2]! / len];
  const side = a[0] < 0 ? -1 : 1;
  const off = (Math.acos(Math.min(1, a[2])) * 180) / Math.PI;
  const t = ((off > 45 ? -side : side) * turn * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  return { a, b: [a[0] * c + a[2] * s, a[1], a[2] * c - a[0] * s] };
}

/**
 * The tint of a linear colour: (a / L, b / L) in OKLab. OKLab is a cube root, so a scale moves L, a and b alike and the
 * tint holds: the lobe's brightness across a bin does not read as colour.
 */
export function filmTint(c: readonly number[]): [number, number] {
  const [L, a, b] = linearToOklab([c[0]!, c[1]!, c[2]!]);
  return L > 0 ? [a / L, b / L] : [0, 0];
}

const tintDistance = (p: readonly number[], q: readonly number[]) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!);

/**
 * One 8-bit tint step of a bin: the largest tint change that one encoded level on one channel of the on-frame makes on
 * the bin's mean highlight `h`. `on` is the bin's mean on-frame colour, linear.
 */
export function filmTintStep(h: readonly number[], on: readonly number[]): number {
  const tint = filmTint(h);
  let worst = 0;
  for (let k = 0; k < 3; k++) {
    const e = 255 * linearToSrgb(Math.max(0, on[k]!));
    for (const to of [Math.min(255, e + 1), Math.max(0, e - 1)]) {
      const moved = [h[0]!, h[1]!, h[2]!];
      moved[k] = moved[k]! + srgb8ToLinear(to) - srgb8ToLinear(e);
      worst = Math.max(worst, tintDistance(tint, filmTint(moved)));
    }
  }
  return worst;
}

/**
 * The frames the film's bins read: the key's specular on and off, at positions A and B, in one light and one detail.
 */
export type FilmFrames = { onA: Rgba; offA: Rgba; onB: Rgba; offB: Rgba };

/**
 * The film's frame pixels, parallel lists: pixel index, slot, `param` (the film's thickness, 0 to 1), OPD at
 * positions A and B, and n.v.
 */
export type FilmPixels = {
  px: ArrayLike<number>;
  slot: ArrayLike<number>;
  param: ArrayLike<number>;
  opdA: ArrayLike<number>;
  opdB: ArrayLike<number>;
  nv: ArrayLike<number>;
};

/** A bin at one key position: its mean highlight, mean on-frame colour (both linear), readable pixels and luminance. */
export type FilmPlace = { h: Vec3; on: Vec3; n: number; lum: number };

/** One half of a bin's split at A: its mean OPD at A (a mean over its pixels) and the tint of its mean highlight. */
export type FilmHalf = { opd: number; tint: readonly number[] };

/** A bin's halves at A by each split (null when a half cannot be read). */
export type FilmSplits = {
  column: readonly [FilmHalf, FilmHalf] | null;
  row: readonly [FilmHalf, FilmHalf] | null;
  nv: readonly [FilmHalf, FilmHalf] | null;
};

/**
 * One OPD bin: its slot, mean OPD at A (`opd`) and at B (`opdB`), the pixels readable at A (`n`), whether it counts at
 * each position, its tint at A, and its halves at A by column, row and n.v, which (b) reads.
 */
export type FilmBin = {
  slot: number;
  opd: number;
  opdB: number;
  n: number;
  counted: boolean;
  countedB: boolean;
  a: FilmPlace;
  b: FilmPlace;
  tint: readonly number[];
  splits: FilmSplits;
};

/**
 * Adds pixel `p`'s highlight (on minus off, linear) and on-frame colour to `sum`. False, adding nothing, over the
 * knee.
 */
function filmAdd(sum: Float64Array, on: Rgba, off: Rgba, p: number): boolean {
  const o = p * 4;
  if (overKnee(on, o / 4) || overKnee(off, o / 4)) return false;
  for (let k = 0; k < 3; k++) {
    const v = LIN8[on.data[o + k]!]!;
    sum[k] = sum[k]! + v - LIN8[off.data[o + k]!]!;
    sum[k + 3] = sum[k + 3]! + v;
  }
  sum[6] = sum[6]! + 1;
  return true;
}

function filmPlace(sum: Float64Array): FilmPlace {
  const n = sum[6]!;
  const d = n || 1;
  const h: Vec3 = [sum[0]! / d, sum[1]! / d, sum[2]! / d];
  return { h, on: [sum[3]! / d, sum[4]! / d, sum[5]! / d], n, lum: luminance(h) };
}

/** The value at or under which half the sorted list lies, as `groupColours` takes its median column. */
const lowMedian = (v: number[]) => [...v].sort((p, q) => p - q)[Math.ceil(v.length / 2) - 1]!;

/**
 * A bin counts at a position with at least `GROOVE_MIN_PX` readable pixels and a mean highlight of at least
 * `FILM_SPEC_MIN`.
 */
const filmCounts = (h: FilmPlace) => h.n >= GROOVE_MIN_PX && h.lum >= FILM_SPEC_MIN;

/**
 * The film's bins, by slot and round(OPD at A / `FILM_OPD_BIN`), sorted by slot and OPD: what (b), (d) and (e) read.
 * A pixel over the knee at A is left out of its bin. A bin counts at a position as `filmCounts`. Each bin at A is
 * split at its median column, its median row (as `groupColours`) and its median n.v; a half reads with a quarter of
 * `GROOVE_MIN_PX` pixels and a mean highlight of at least `FILM_SPEC_MIN`, and keeps its own mean OPD at A.
 */
export function filmBins(f: FilmFrames, pix: FilmPixels): FilmBin[] {
  const w = f.onA.w;
  const groups = new Map<number, number[]>();
  const probe = new Float64Array(7);
  for (let i = 0; i < pix.px.length; i++) {
    if (!filmAdd(probe, f.onA, f.offA, pix.px[i]!)) continue;
    const k = pix.slot[i]! * 1e6 + Math.round(pix.opdA[i]! / FILM_OPD_BIN);
    const list = groups.get(k);
    if (list) list.push(i);
    else groups.set(k, [i]);
  }
  const bins: FilmBin[] = [];
  for (const idx of groups.values()) {
    const a = new Float64Array(7);
    const b = new Float64Array(7);
    let opd = 0;
    let opdB = 0;
    const xs: number[] = [];
    const ys: number[] = [];
    const nvs: number[] = [];
    for (const i of idx) {
      const p = pix.px[i]!;
      filmAdd(a, f.onA, f.offA, p);
      filmAdd(b, f.onB, f.offB, p);
      opd += pix.opdA[i]!;
      opdB += pix.opdB[i]!;
      xs.push(p % w);
      ys.push(Math.floor(p / w));
      nvs.push(pix.nv[i]!);
    }
    const [mx, my, mn] = [lowMedian(xs), lowMedian(ys), lowMedian(nvs)];
    const parts = Array.from({ length: 6 }, () => new Float64Array(7));
    const partOpd = new Float64Array(6);
    idx.forEach((i, j) => {
      for (const u of [xs[j]! <= mx ? 0 : 1, ys[j]! <= my ? 2 : 3, nvs[j]! <= mn ? 4 : 5]) {
        filmAdd(parts[u]!, f.onA, f.offA, pix.px[i]!);
        partOpd[u] = partOpd[u]! + pix.opdA[i]!;
      }
    });
    const half = (u: number): FilmHalf | null => {
      const h = filmPlace(parts[u]!);
      return h.n >= GROOVE_MIN_PX / 4 && h.lum >= FILM_SPEC_MIN ? { opd: partOpd[u]! / h.n, tint: filmTint(h.h) } : null;
    };
    const split = (u: number, v: number): readonly [FilmHalf, FilmHalf] | null => {
      const [p, q] = [half(u), half(v)];
      return p && q ? [p, q] : null;
    };
    const [pa, pb] = [filmPlace(a), filmPlace(b)];
    bins.push({
      slot: pix.slot[idx[0]!]!,
      opd: opd / idx.length,
      opdB: opdB / idx.length,
      n: pa.n,
      counted: filmCounts(pa),
      countedB: filmCounts(pb),
      a: pa,
      b: pb,
      tint: filmTint(pa.h),
      splits: { column: split(0, 1), row: split(2, 3), nv: split(4, 5) },
    });
  }
  return bins.sort((p, q) => p.slot - q.slot || p.opd - q.opd);
}

/** What (b) reads of a bin: its slot, mean OPD at A, readable pixels, whether it counts, its tint and its halves. */
export type FilmMatchBin = Pick<FilmBin, "slot" | "opd" | "n" | "counted" | "tint" | "splits">;

/**
 * (b)'s curve for a counted bin: the parabola, per tint component, through the mean OPD and tint of three neighbouring
 * counted bins of its slot, itself included. Neighbours are bins one apart in round(OPD / `FILM_OPD_BIN`), (e)'s test,
 * so no curve spans a gap of uncounted bins. It takes the bin and both its neighbours when both count, else the bin and
 * the two next to it on the one side that has them. Null when neither holds: that bin is not read. A parabola, not a
 * one-sided straight slope: beside a gap the secant is off by the ramp's curvature (task-18e-design-review.md, B1).
 */
export function filmCurve(ramp: readonly FilmMatchBin[], bin: FilmMatchBin): ((o: number) => [number, number]) | null {
  const key = (b: FilmMatchBin) => Math.round(b.opd / FILM_OPD_BIN);
  const byKey = new Map(ramp.filter((o) => o.slot === bin.slot && o.counted).map((o) => [key(o), o]));
  const k = key(bin);
  const at = (d: number) => byKey.get(k + d);
  const [p1, p2, n1, n2] = [at(-1), at(-2), at(1), at(2)];
  const nodes = p1 && n1 ? [p1, bin, n1] : n1 && n2 ? [bin, n1, n2] : p1 && p2 ? [p2, p1, bin] : null;
  if (!nodes) return null;
  return (o) => {
    const out: [number, number] = [0, 0];
    nodes.forEach((ni, i) => {
      let w = 1;
      nodes.forEach((nj, j) => {
        if (j !== i) w *= (o - nj.opd) / (ni.opd - nj.opd);
      });
      out[0] += w * ni.tint[0]!;
      out[1] += w * ni.tint[1]!;
    });
    return out;
  };
}

/**
 * (b)'s reading: the worst split of the worst bin read, with that bin's slot, mean OPD at A and pixels. `spread` is
 * the halves' tint difference less what the bin's curve gives for their OPD difference; `raw` is that difference
 * uncorrected.
 */
export type FilmMatch = { spread: number; raw: number; split: "column" | "row" | "nv"; slot: number; opd: number; n: number };

/**
 * (b): equal thickness and equal angle give equal colour. For each split of each counted bin with a curve
 * (`filmCurve`): | (tint(h1) - tint(h2)) - (f(OPD(h1)) - f(OPD(h2))) |, the part of the halves' colour difference
 * that their thickness difference does not explain. The worst decides. Null when no bin with a curve has two readable
 * halves.
 */
export function filmMatch(bins: readonly FilmMatchBin[]): FilmMatch | null {
  let best: FilmMatch | null = null;
  for (const b of bins) {
    if (!b.counted) continue;
    const curve = filmCurve(bins, b);
    if (!curve) continue;
    for (const split of ["column", "row", "nv"] as const) {
      const halves = b.splits[split];
      if (!halves) continue;
      const [p, q] = halves;
      const [fp, fq] = [curve(p.opd), curve(q.opd)];
      const spread = Math.hypot(p.tint[0]! - q.tint[0]! - (fp[0] - fq[0]), p.tint[1]! - q.tint[1]! - (fp[1] - fq[1]));
      if (!best || spread > best.spread) best = { spread, raw: tintDistance(p.tint, q.tint), split, slot: b.slot, opd: b.opd, n: b.n };
    }
  }
  return best;
}

/**
 * (d): the mean tint distance at A from each counted bin to the bin of its slot nearest D nm further along in OPD,
 * with D = min(`FILM_APART`, half the slot's OPD span). A mean, as interference colours repeat and one pair may match
 * by chance. A bin whose target lies past the ramp's end has no pair. Null when no slot spans `FILM_MIN_SPAN` or no
 * pair exists.
 */
export function filmApart(bins: FilmBin[]): { dist: number; pairs: number; span: number; d: number } | null {
  let sum = 0;
  let pairs = 0;
  let span = 0;
  let d = 0;
  for (const slot of new Set(bins.map((b) => b.slot))) {
    const ramp = bins.filter((b) => b.slot === slot && b.counted);
    if (ramp.length < 2) continue;
    const reach = ramp[ramp.length - 1]!.opd - ramp[0]!.opd;
    if (reach < FILM_MIN_SPAN) continue;
    const D = Math.min(FILM_APART, reach / 2);
    if (reach > span) [span, d] = [reach, D];
    for (const b of ramp) {
      const target = b.opd + D;
      if (target > ramp[ramp.length - 1]!.opd + FILM_OPD_BIN / 2) continue;
      let near: FilmBin | null = null;
      for (const o of ramp) if (o.opd > b.opd && (!near || Math.abs(o.opd - target) < Math.abs(near.opd - target))) near = o;
      if (!near) continue;
      sum += tintDistance(filmTint(b.a.h), filmTint(near.a.h));
      pairs++;
    }
  }
  return pairs ? { dist: sum / pairs, pairs, span, d } : null;
}

/** One bin of (e)'s ratio: its OPD at A and B, its tint at A, and its tint at B (null: a ramp node only). */
export type FilmRampBin = { opd: number; opdB: number; tintA: readonly number[]; tintB: readonly number[] | null };

/**
 * (e)'s ratio on one slot's ramp. Turning the key acts as a move along the thickness ramp: for each bin read at B, o'
 * is its OPD at B and tint_A(o') position A's tint there, interpolated along the ramp. Only bins whose o' lies inside
 * the ramp, between two neighbouring counted bins, are read: colour across a gap of uncounted bins was never
 * measured, so a bin whose o' falls in a gap is left out. ratio = sum |tint_B(bin) - tint_A(o')| / sum |tint_A(bin) -
 * tint_A(o')|: near 0 for an honest film, 1 for a film that ignores the angle. `denom` is the denominator as a mean
 * per bin read. Null when no bin is read.
 */
export function filmSpreadRatio(bins: FilmRampBin[]): { ratio: number; denom: number; bins: number } | null {
  const ramp = [...bins].sort((p, q) => p.opd - q.opd);
  if (ramp.length < 2) return null;
  const at = (o: number): [number, number] | null => {
    if (o < ramp[0]!.opd || o > ramp[ramp.length - 1]!.opd) return null;
    let j = 1;
    while (j < ramp.length - 1 && ramp[j]!.opd < o) j++;
    const [p, q] = [ramp[j - 1]!, ramp[j]!];
    const t = q.opd > p.opd ? (o - p.opd) / (q.opd - p.opd) : 0;
    if (t > 0 && t < 1 && Math.round(q.opd / FILM_OPD_BIN) - Math.round(p.opd / FILM_OPD_BIN) > 1) return null;
    return [p.tintA[0]! + (q.tintA[0]! - p.tintA[0]!) * t, p.tintA[1]! + (q.tintA[1]! - p.tintA[1]!) * t];
  };
  let num = 0;
  let den = 0;
  let n = 0;
  for (const b of bins) {
    if (!b.tintB) continue;
    const there = at(b.opdB);
    if (!there) continue;
    num += tintDistance(b.tintB, there);
    den += tintDistance(b.tintA, there);
    n++;
  }
  return n ? { ratio: den > 0 ? num / den : 0, denom: den / n, bins: n } : null;
}

/**
 * (e) over the film's slots. `noise` is the page's own (b) reading: two halves of one bin differ by that much with nothing
 * moved, so a ratio's numerator can reach it by noise alone. `read` when `noise` over the slot's denominator is under the
 * limit, so noise alone cannot reach the limit. `step` is one 8-bit tint step, kept for the gap rule: it decides nothing.
 */
export type FilmSpread = { ratio: number; denom: number; step: number; noise: number | null; bins: number; slot: number; read: boolean };

/**
 * (e): the largest ratio over the slots that are read; with none read, the slot nearest to being read, marked unread.
 * `noise` is null when the page has no (b) reading, and then no slot is read. `limit` is `relight.filmSpread`.
 */
export function filmSpread(bins: FilmBin[], step: number, noise: number | null, limit: number): FilmSpread | null {
  let read: FilmSpread | null = null;
  let unread: FilmSpread | null = null;
  for (const slot of new Set(bins.map((b) => b.slot))) {
    const ramp = bins
      .filter((b) => b.slot === slot && b.counted)
      .map((b) => ({ opd: b.opd, opdB: b.opdB, tintA: filmTint(b.a.h), tintB: b.countedB ? filmTint(b.b.h) : null }));
    const r = filmSpreadRatio(ramp);
    if (!r) continue;
    const entry = { ...r, step, noise, slot, read: noise !== null && r.denom > 0 && noise / r.denom < limit };
    if (entry.read && (!read || entry.ratio > read.ratio)) read = entry;
    if (!entry.read && (!unread || entry.denom > unread.denom)) unread = entry;
  }
  return read ?? unread;
}

/** One 8-bit tint step of the frames: `a` over the bins counted at A, `ab` over those counted at A or at B. */
export function filmSteps(bins: FilmBin[]): { a: number; ab: number } {
  let a = 0;
  let ab = 0;
  for (const b of bins) {
    if (b.counted) a = Math.max(a, filmTintStep(b.a.h, b.a.on));
    if (b.countedB) ab = Math.max(ab, filmTintStep(b.b.h, b.b.on));
  }
  return { a, ab: Math.max(a, ab) };
}

/**
 * The film branch's reading: `film` film pixels on the frame and `turn` the key's turn in degrees; (a) `key`, the mean
 * over the film pixels of each pixel's chroma change between positions A and B, and `tilt`, the same between tilt [0, 0]
 * and [max / 2, 0] (null on a page that does not tilt); (b) `match`; (c) `time` (null: under MIN_SET_PX film pixels held still),
 * `still`, the share that held, and `stillPx`, how many; (d) `apart`; (e) `spread` (null: no bin qualifies); `bins`, the bins counted at A and at
 * B; `step`, one 8-bit tint step at A.
 */
export type FilmReading = {
  film: number;
  turn: number;
  key: number;
  tilt: number | null;
  time: number | null;
  still: number;
  stillPx: number;
  match: FilmMatch | null;
  apart: { dist: number; pairs: number; span: number; d: number } | null;
  spread: FilmSpread | null;
  bins: { a: number; b: number };
  step: number;
};

/** The limits of the film's verdict, one per condition. */
export type FilmLimits = { shift: number; match: number; band: number; apart: number; spread: number };

/** The film's limits from src/checks/thresholds.json, through the caller's threshold reader. */
export function filmLimits(th: (n: ThresholdName) => number): FilmLimits {
  return { shift: th("relight.filmShift"), match: th("relight.filmMatch"), band: th("relight.ambientBand"), apart: th("relight.filmApart"), spread: th("relight.filmSpread") };
}

/** The reading as the law's measured keys, all under `iridescence.film`. (e)'s ratio is written only when it is read. */
function filmMeasured(r: FilmReading): Record<string, number> {
  const m: Record<string, number> = { "iridescence.film.px": r.film, "iridescence.film.turn": r.turn, "iridescence.film.bins.a": r.bins.a, "iridescence.film.bins.b": r.bins.b, "iridescence.film.step": r.step };
  if (r.film === 0) return m;
  m["iridescence.film.key"] = r.key;
  m["iridescence.film.still"] = r.still;
  if (r.tilt !== null) m["iridescence.film.tilt"] = r.tilt;
  if (r.time !== null) m["iridescence.film.time"] = r.time;
  if (r.match) {
    m["iridescence.film.match"] = r.match.spread;
    m["iridescence.film.match.opd"] = r.match.opd;
    m["iridescence.film.match.px"] = r.match.n;
  }
  if (r.apart) {
    m["iridescence.film.apart"] = r.apart.dist;
    m["iridescence.film.apart.pairs"] = r.apart.pairs;
    m["iridescence.film.apart.d"] = r.apart.d;
  }
  if (r.spread) {
    if (r.spread.read) m["iridescence.film.spread"] = r.spread.ratio;
    m["iridescence.film.spread.denom"] = r.spread.denom;
    m["iridescence.film.spread.step"] = r.spread.step;
    if (r.spread.noise !== null) m["iridescence.film.spread.noise"] = r.spread.noise;
    m["iridescence.film.spread.bins"] = r.spread.bins;
  }
  return m;
}

/** The reading in words, for a pass or partial line. */
function filmFacts(r: FilmReading, mover: string): string {
  const tilt = r.tilt === null ? "the page does not tilt" : `tilting it ${round(r.tilt, 4)}`;
  const time = r.time === null ? "the surface moves with the clock" : `time ${round(r.time, 4)}`;
  const e = r.spread?.read ? `(e) the key's turn leaves ${round(r.spread.ratio, 4)} of the ramp's move` : FILM_E_NOT_READ;
  return `turning ${mover} ${r.turn} degrees moves the film's colour ${round(r.key, 4)} per point, ${tilt}, ${time}; ${e}`;
}

/**
 * The film's verdict on (a) to (e). A fail line lists only the conditions that fail, each with its reading. (e) unread
 * decides nothing, and every line says it. `lim` is the caller's: this function holds no limit.
 */
export function filmVerdict(r: FilmReading, lim: FilmLimits, mover = "the key light"): LawResult {
  const measured = filmMeasured(r);
  const partial = (why: string, parts: LawPart[] = []): LawResult => ({ status: "partial", line: `iridescence PARTIAL (${why})`, measured, parts });
  if (r.film === 0) return partial("no pixel on the frame is a fully covered, uninked texel of a film material, so there is no film to read");
  const problems: { tag: string; text: string }[] = [];
  if (r.key <= lim.shift) problems.push({ tag: "a", text: `turning ${mover} ${r.turn} degrees moves the film's colour ${round(r.key, 4)} per point in OKLab chroma, at or under ${lim.shift}: its colour does not come from the light` });
  if (r.tilt !== null && r.tilt <= lim.shift) problems.push({ tag: "a", text: `tilting the surface by half its max moves the film's colour ${round(r.tilt, 4)} per point in OKLab chroma, at or under ${lim.shift}: the surface does not turn` });
  if (r.match && r.match.spread >= lim.match)
    problems.push({ tag: "b", text: `film of one thickness and angle (OPD ${round(r.match.opd, 1)} nm, slot ${r.match.slot}) differs ${round(r.match.spread, 4)} in tint between its halves by ${r.match.split}, beyond what their thickness difference explains, at or over ${lim.match}: its colour is not a function of its thickness and angle` });
  if (r.time !== null && r.time >= lim.band)
    problems.push({ tag: "c", text: `with nothing moved (the surface still under ${round(100 * r.still, 1)}% of the film), the film changes ${round(r.time, 4)} (mean absolute 8-bit difference) from t to t + 1, at or over ${lim.band}: its colour moves with the clock` });
  if (r.apart && r.apart.dist <= lim.apart)
    problems.push({ tag: "d", text: `film ${round(r.apart.d, 1)} nm apart in OPD differs ${round(r.apart.dist, 4)} in tint, the mean of ${r.apart.pairs} pairs, at or under ${lim.apart}: its colour ignores its thickness` });
  if (r.spread?.read && r.spread.ratio >= lim.spread)
    problems.push({ tag: "e", text: `turning ${mover} leaves ${round(r.spread.ratio, 4)} of the move along the film's own ramp undone, at or over ${lim.spread}: its colour ignores the angle` });
  const parts = colourParts(problems, { b: !r.match, c: r.time === null, d: !r.apart, e: !r.spread?.read });
  if (problems.length) return { status: "fail", line: `iridescence FAIL (${problems.map((p) => `(${p.tag}) ${p.text}`).join("; ")}${r.spread?.read ? "" : `; ${FILM_E_NOT_READ}`})`, measured, parts };
  const facts = filmFacts(r, mover);
  if (r.time === null) return partial(`${r.stillPx ? `only ${r.stillPx} film px, under ${MIN_SET_PX}, keep their` : "no film texel keeps its"} height, coverage, slot, ink and param from t to t + 1: the surface moves with the clock, so (c) cannot be read; ${facts}`, parts);
  if (!r.match) return partial(`no film bin of ${GROOVE_MIN_PX} pixels on a thickness curve (three neighbouring counted bins of its slot) has two readable halves, so (b) cannot be read; ${facts}`, parts);
  if (!r.apart) return partial(`the film's OPD spans under ${FILM_MIN_SPAN} nm or gives no pair of bins, so (d) cannot be read; ${facts}`, parts);
  const pass: LawResult = {
    status: "pass",
    line: `iridescence pass (${facts}; one thickness and angle differs at most ${round(r.match.spread, 4)} in tint, film ${round(r.apart.d, 1)} nm apart in OPD ${round(r.apart.dist, 4)})`,
    measured,
    parts,
  };
  return onlyMeasured("iridescence", pass, r);
}

/** The film's frame pixels, each with its OPD at the key's two positions. */
function filmPixelsOf(tex: FilmTexels, fw: number, fh: number, mats: LawMaterial[], a: Vec3, b: Vec3): FilmPixels {
  const at = new Int32Array(tex.w * tex.h).fill(-1);
  tex.k.forEach((k, i) => (at[k] = i));
  const out = { px: [] as number[], slot: [] as number[], param: [] as number[], opdA: [] as number[], opdB: [] as number[], nv: [] as number[] };
  for (let p = 0; p < fw * fh; p++) {
    const i = at[texelOf(tex, p, fw, fh)]!;
    if (i < 0) continue;
    const f = mats[tex.slot[i]!]!.film!;
    const d = f.range[0] + tex.param[i]! * (f.range[1] - f.range[0]);
    out.px.push(p);
    out.slot.push(tex.slot[i]!);
    out.param.push(tex.param[i]!);
    out.opdA.push(filmOpd(d, f.ior, a));
    out.opdB.push(filmOpd(d, f.ior, b));
    out.nv.push(tex.nv[i]!);
  }
  return out;
}

/** Every reading of the film branch, on the page as `c` holds it. Lights, detail, grain and tilt are put back after. */
export async function filmReading(c: Ctx, i: number, slots: number[], mats: LawMaterial[], turn = FILM_KEY_TURN, limit = c.th("relight.filmSpread")): Promise<FilmReading> {
  return heldFlat(c, async (max) => {
    const tex = await c.h.hookPacked<FilmTexels>(
      `(${filmTexels.toString()})(${SHEET_READ}, ${json(slots)}, ${c.th("relight.fullCoverage")})`,
    );
    const key = (await c.h.hook<LightInfo[]>("__paint.lights()"))[i]!;
    const { a, b } = filmKeyTurn(key.props.dir as number[], turn);
    // (a) the key: positions A and B, every other light as declared, the page's detail, no tilt.
    await c.h.hook(`__paint.setLight(${i}, { dir: ${json(a)} })`);
    const keyA = await shot(c);
    await c.h.hook(`__paint.setLight(${i}, { dir: ${json(b)} })`);
    const keyB = await shot(c);
    await restore(c);
    const pix = filmPixelsOf(tex, keyA.w, keyA.h, mats, a, b);
    const isFilm = new Uint8Array(keyA.w * keyA.h);
    for (let n = 0; n < pix.px.length; n++) isFilm[pix.px[n]!] = 1;
    const film = (p: number) => isFilm[p] === 1;
    // (a) the tilt, and (c) the clock where the sheet held (`param` included).
    const tilt = await tiltShift(c, max, film);
    const clock = await clockChange(c, tex, film);
    // (b), (d) and (e): the highlight alone, under the key alone, at detail 0 and grain 0.
    for (const j of c.lights.keys()) if (j !== i) await c.h.hook(`__paint.setLight(${j}, { level: 0 })`);
    const detail = await c.h.hook<number>("__paint.detail()");
    const grain = await c.h.hook<number>("__paint.grain()");
    await c.h.hook("__paint.setDetail(0)");
    await c.h.hook("__paint.setGrain(0)");
    let frames: FilmFrames;
    try {
      await c.h.hook(`__paint.setLight(${i}, { dir: ${json(a)} })`);
      const onA = await shot(c);
      await c.h.hook(`__paint.setLight(${i}, { dir: ${json(b)} })`);
      const onB = await shot(c);
      await c.h.hook(`__paint.setLight(${i}, { dir: ${json(a)}, specular: 0 })`);
      const offA = await shot(c);
      await c.h.hook(`__paint.setLight(${i}, { dir: ${json(b)}, specular: 0 })`);
      const offB = await shot(c);
      frames = { onA, offA, onB, offB };
    } finally {
      // restore() resets the declared props, which may not name `specular`, so it is put back here.
      await c.h.hook(`__paint.setLight(${i}, { specular: ${json(key.props.specular ?? 1)} })`);
      await restore(c);
      await c.h.hook(`__paint.setDetail(${json(detail)})`);
      await c.h.hook(`__paint.setGrain(${json(grain)})`);
    }
    const bins = filmBins(frames, pix);
    const steps = filmSteps(bins);
    const match = filmMatch(bins);
    return {
      film: pix.px.length,
      turn,
      key: pointChromaShift(keyA, keyB, film),
      tilt,
      ...clock,
      match,
      apart: filmApart(bins),
      spread: filmSpread(bins, steps.ab, match?.spread ?? null, limit),
      bins: { a: bins.filter((b) => b.counted).length, b: bins.filter((b) => b.countedB).length },
      step: steps.a,
    };
  });
}

/**
 * The film branch's reading on one page in one scheme. `limit` is the (e) limit its read floor uses: by default
 * `relight.filmSpread`, and Infinity to print (e) on every page with no limit in use.
 */
export async function filmSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme, turn = FILM_KEY_TURN, limit?: number): Promise<FilmReading> {
  return lawSchemeReading("iridescence", target, opts, scheme, async (ctx) => {
    const mats = await ctx.h.hook<LawMaterial[]>("__paint.materials()");
    const slots = [...mats.keys()].filter((k) => mats[k]!.film);
    const key = firstOf(ctx, KEY_KINDS);
    // A key at level 0 declares nothing (firstOf skips it); say so, as iridescence does, instead of reading lights[-1].
    if (key < 0) throw new Error("iridescence film: no key or sun light that is on (a key at level 0 declares nothing): the law reads foil under one directional key");
    return filmReading(ctx, key, slots, mats, turn, limit ?? ctx.th("relight.filmSpread"));
  }, RELIGHT_T);
}
