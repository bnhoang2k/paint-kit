// The iridescence law on foil (a grating). iridescence.ts picks the foil or the film branch by the page's materials.
//
// - iridescence (Phase 2 Task 14): foil colour comes from the light and the view, never from the clock, the pointer
//   or the place on the page. On each key light in its turn (none is partial: a lamp gives each point its own light
//   direction, so the colour of one groove would sweep in bands, as it should). The foil pixels are the frame pixels
//   whose sheet texel (mapped as the highlight law maps them) sits on a slot whose material declares the law
//   (`__paint.materials()`), with coverage at least `relight.fullCoverage` and no ink (ink covers the foil:
//   materials.foil); none on the frame is partial. Colours are compared in the OKLab chroma plane, a and b, lightness
//   left out (`chromaDistance`, Task 14 fix round 1): a grating's colour is hue and chroma, and a groove-aware white
//   highlight (a band flattened to its luminance, or an anisotropic metal brushed along the grooves) moves and differs
//   between grooves in lightness alone; read in full OKLab it passed (a) and (d) (test/faults/iridescence-white).
//   The texels are grouped in the page (`foilTexels`), twice. For (d), by groove direction (the direction image's
//   angle as a line, 0 to 180, in GROOVE_BIN = 5 degree bins: the spec's "within 5 degrees"; no direction image runs
//   every groove along +x, as the shade pass does), groove share (the direction's length, in 0.1 bins) and normal (its
//   tilt about each sheet axis, NORMAL_BIN = 2 degree bins). For (b) and (e), by groove, share and the grating's
//   u = |X.(l + v)| in GRATING_U_BIN = 0.0025 bins (5 nm of first order at 2.0 um), computed in check code from the
//   grating equation and the frame's own geometry, never from the engine's grating code: 2 degrees of normal moves a
//   grating's first order about 50 nm, so "same tilt" is read as same u. Five conditions, all required:
//   (a) the colour moves with the light and the view, per point (the owner: "Per-point change"): every other light as
//   declared and the tilt held at [0, 0], the key moved between its test positions moves the foil pixels' colour by
//   more than `relight.iridescenceShift` (`iridescence.light`), read as the mean over the foil pixels of each pixel's
//   own chroma distance between the two frames (`pointChromaShift`); and on a page that tilts
//   (`__paint.tiltOptions()`, max above 0), `setTilt([max / 2, 0])` against [0, 0] with nothing else moved does too
//   (`iridescence.tilt`). Per point, not the change of the mean: a sunburst whose wedges trade colours keeps its mean.
//   A page with no tilt has no tilt to move: the tilt is not read and the line says so. A rainbow painted from the
//   pointer's x has no light in it and stands still under both (test/faults/iridescence-pointer-x); a grating that
//   holds the key's direction (engine fault spec-fixed-light, test/faults/iridescence-fixed-light) stands still under
//   the key move; one whose surface stays unturned (engine fault tilt-surface-fixed,
//   test/faults/iridescence-fixed-surface) stands still under the tilt. One 8-bit step is 0.0011 to 0.0023 in OKLab chroma per pixel (greys 40, 128, 220),
//   and the dither is spatial only (finish.ts takes it from fragCoord), so a fault's reading never falls below that
//   floor where its colour moves at all; no pixel is blurred or averaged before the reading.
//   (c) the colour holds when only time passes: the frame at t = 3 against t = 2, the foil pixels' mean absolute
//   8-bit difference (0..1) under `relight.ambientBand` (`iridescence.time`), judged only on foil pixels whose
//   surface held. Nothing else may move: the sheet is read at t and again at t + 1 (`sheetHeld`), and only foil
//   pixels whose texel, and every texel within HELD_REACH (3) of it that its normal and its sample read, kept its
//   height, direction, coverage, slot and ink count (`iridescence.still`, their share).
//   Foil on a drifting sheet changes because its surface moved, which is real light; where every foil texel moved,
//   (c) cannot be read and the law is partial ("the surface moves with the clock", test/pages/foil-drift.html). A
//   light that moves with the clock is held still the same way: restore() sets each light to the props
//   `__paint.lights()` read at t, so a light whose place is a function of time (a moving glow's `at`) stands at its
//   place at t for (c); a light through water draws its caustic from the clock in its own shader, so (c) reads it
//   through still water (`caustic: 0`, the caustic law's switch). A hue cycled on the clock on a still sheet moves
//   (test/faults/iridescence-clock).
//   (b), (d) and (e) are read under the key alone (every other light at level 0) at detail 0 (`__paint.setDetail(0)`,
//   the dial put back from `__paint.detail()` after): the film grain (materials.foil FOIL_GRAIN) tilts the engine's
//   normal at detail above 0 and is not in the sheet's height, so the law's u could not see it. They read region
//   means: the finish's grain tips each pixel a little, zero-mean, so per-pixel colours of one group scatter where
//   region means agree. Assumption: one view direction for the whole frame (orthographic: the eye at +z), as the shade
//   pass draws it. A tilt turns the surface, not the eye (Task 16): the normal and the grooves turn by the tilt
//   (`turnOfTilt`) and v stays +z. The law reads (b), (d) and (e) with the tilt held at [0, 0] (the turn is then the
//   identity), so their readings do not depend on it.
//   (b) one groove and u, one colour: in each (b) group of at least GROOVE_MIN_PX (400) pixels, split once at its
//   median column and once at its median row, the halves' mean colours differ by less than
//   `relight.iridescenceMatch`; the worst group decides (`iridescence.match`, its groove `.match.groove`, u
//   `.match.u`, size `.match.px`). Under a directional key and an orthographic view a grating's wavelengths are a
//   function of groove spacing and u alone, so the halves agree; a colour keyed to the place on the page does not
//   (test/faults/iridescence-place-hue: a wavelength ramp across the canvas, 20 nm between one group's
//   half-centres). Honest curved foil reads a little here (the lobe and the diffuse light scale chroma inside one u
//   contour). No group that size is partial.
//   (d) different grooves, different colours: the largest grooved group (share above 0) of at least GROOVE_MIN_PX
//   pixels and the largest such group with the same normal and share whose groove runs at least GROOVE_APART (30, the
//   plan's value) degrees from it must differ in mean colour by more than `relight.iridescenceApart`
//   (`iridescence.apart`, `.apart.angle`). The same normal and share, so only the groove differs between them. The
//   angle is taken between 5-degree bin centres, so the true cut lies about 25 to 35 degrees; "at least", as on bin
//   centres "more than 30" would mean 35 or more, a boundary the plan never set. Foil that ignores the groove reads
//   one colour (test/faults/iridescence-no-groove); a white highlight differs in lightness only
//   (test/faults/iridescence-white). No such pair (a single groove direction) is partial.
//   (e) ours, not the spec's, the converse of (b) (Task 14 fix round 3; (b) alone passes a grating that ignores the
//   surface): within one groove, far-apart u gives different colour. In each groove region (groove bin and share
//   above 0), the most-populated (b) group of at least GROOVE_MIN_PX pixels against the most-populated one at least
//   U_SPAN (0.02 in u: 20 nm of first order at 1.0 um) from it; their mean colours differ by more than
//   `relight.iridescenceSpread`, and the weakest region decides (`uSpread`; `iridescence.spread`, `.spread.du`). A
//   grating whose frame ignores the surface normal reads one colour across a curve
//   (test/faults/iridescence-flat-normal on foil-drift's copy, -flat-normal-foil on foil.html's bevelled rim). Where no
//   groove spans U_SPAN (a flat foil under a directional key has one u per groove), (e) is not read, the line says
//   "(e) not read: no groove spans 0.02 in u" (`E_NOT_READ`) and the verdict comes from (a) to (d). (e) can fail
//   honest foil where both bins show no grating colour (the lobe under 1e-5, or every order outside 380 to 780 nm).
//   Known gap, logged (no fault row claims it): a grating that ignores its declared spacing (a constant in place of
//   the material's spacing) keeps its colour a function of u, so it passes (a) to (e) by design (round 2 scratch on
//   foil-drift, light seed 1: (a) 0.024, (b) 0.0162, (d) 0.101, mean form). The fix is a wavelength oracle: d x u
//   through the CIE 1931 table, against the spacing `__paint.materials()` declares; a later phase.
//   The tilt is handed back to the pointer (`setTilt(null)`) after the law; restore() puts the lights back.
import type { Vec3 } from "../../engine/palette.ts";
import { round } from "../frames.ts";
import { onlyMeasured } from "../measured.ts";
import type { Rgba } from "../harness.ts";
import { srgbToOklab } from "../image.ts";
import { type Ctx, json, type LawPart, type LawResult, type LightInfo, MIN_SET_PX, restore, shot, turnOfTilt } from "./ctx.ts";
import { chromaDistance, pointChromaShift } from "./sample.ts";
import { SHEET_READ, texelOf } from "./surface.ts";
import { clockChange, heldFlat, tiltShift } from "./tilt-clock.ts";

/** Degrees per groove-direction bin of the iridescence law's groups: the spec's "same groove" is within 5 degrees. */
export const GROOVE_BIN = 5;

/** Degrees per normal bin (the normal's tilt about each sheet axis): the spec's "same normal" is within 2 degrees. */
export const NORMAL_BIN = 2;

/** Groove-share bin (the direction's length, the grating's share of the highlight): a graded groove is another groove. */
export const GROOVE_SHARE_BIN = 0.1;

/**
 * (b)'s grating bin: u = |X.(l + v)| in steps of 0.0025. The first order shows lambda = d u, so at the widest spacing
 * the spec allows (2.0 um, materials.foil FOIL_SPACING) one step moves it 2000 x 0.0025 = 5 nm, one step of the CIE
 * 1931 table (5 nm). Task 14 fix round 2: the plan's 2-degree normal bin was too coarse for a grating, as 2 degrees of
 * normal moves the first order about 50 nm.
 */
export const GRATING_U_BIN = 0.0025;

/**
 * (d): two groups' grooves are apart when their directions differ by at least this many degrees. Plan: the plan's
 * Task 14 sets 30 (the spec says only "different groove directions"). The comparison runs on the 5-degree bin
 * centres (GROOVE_BIN), so two pixels' true grooves at the cut differ by about 25 to 35 degrees; "at least" because on
 * bin centres "more than 30" would mean 35 or more, a boundary the plan never set.
 */
export const GROOVE_APART = 30;

/**
 * The fewest frame pixels a group needs to be judged in (b) and (d). Builder: 400 px puts at least about 200 in each
 * half (b) compares, so the film grain and the finish's grain (zero-mean, a few pixels across) average out of a half's
 * mean; a smaller group (a rim's slope ring, a corner) is left out of (b) and (d), never failed by them.
 */
export const GROOVE_MIN_PX = MIN_SET_PX;

/** One group of foil texels: its groove bin (degrees 0..180, 0 when it has no grooves), share bin and normal bin (degrees). */
export type FoilGroup = { groove: number; share: number; normal: [number, number] };

/** One (b) group of foil texels: its groove bin, share bin and grating bin `u` (X.(l + v), see `foilTexels`). */
export type FoilUGroup = { groove: number; share: number; u: number };

/**
 * The foil texels of the sheet, by group: `id` per texel, rows top down (-1 not foil), and the groups; with a light,
 * `uid` and `ugroups` too, the texels by groove, share and grating bin (for (b)).
 */
export type FoilTexels = { id: number[]; groups: FoilGroup[]; uid?: number[]; ugroups?: FoilUGroup[]; w: number; h: number };

/**
 * The iridescence law's foil texels and their groups. A texel is foil when its slot is in `slots` (a material that
 * declares the law), its coverage is at least `full` and it holds no ink (ink covers the foil: materials.foil). Its
 * group is its groove direction (the direction image's angle, 0..180 degrees, binned by `bin.groove`; a sheet with no
 * direction image runs every groove along +x at share 1, as the shade pass does), its groove share (the direction's
 * length, capped at 1, binned by `bin.share`; share 0 has no grooves and groove 0) and its normal's tilt about each
 * sheet axis (atan of the height's central-difference slope in short-side units, as the shade pass's normal, binned
 * by `bin.normal`). `grid` is the sheet at its own resolution, rows top down, as `__paint.sheetRegion` reads it.
 *
 * With `light` (`l` the unit direction to the key in the sheet's frame: x right, y up, z toward the viewer; the eye v
 * is +z; `turn`, the tilt's rotation as rows, `turnOfTilt`, turns the surface's normal and grooves, none the identity),
 * each texel also gets its grating bin for (b): from the grating equation for a
 * reflection grating, d (sin theta_i + sin theta_m) = m lambda (Stam, "Diffraction Shaders", GPU Gems chapter 8), the
 * two sines across the grooves are X.l and X.v, so the order m shows lambda = d |X.(l + v)| / m, and every point with
 * the same groove spacing and the same u = |X.(l + v)| shows the same wavelengths. X is the unit direction across the
 * grooves in the surface's tangent plane: the normal n from the height's central difference, the groove G from the
 * direction image laid into that plane (G - n (G.n), normalised), and X = n x G, n and G first turned by `turn` (the
 * card turned under a fixed eye and light). u is binned by `bin.u`. Written here
 * from the equation and the frame's own geometry, never from the engine's grating code: a bug in the engine must not
 * also live in its judge. Self-contained (no imports): the law runs its source in the page.
 */
export function foilTexels(
  grid: { height: ArrayLike<number>; coverage: ArrayLike<number>; ink: ArrayLike<number>; slot: ArrayLike<number>; dir?: ArrayLike<ArrayLike<number>>; w: number; h: number },
  slots: number[],
  full: number,
  bin: { groove: number; share: number; normal: number; u: number },
  light?: { l: number[]; turn?: number[][] },
): {
  id: number[];
  groups: { groove: number; share: number; normal: [number, number] }[];
  uid?: number[];
  ugroups?: { groove: number; share: number; u: number }[];
  w: number;
  h: number;
} {
  const w = grid.w;
  const h = grid.h;
  const side = Math.min(w, h);
  const deg = 180 / Math.PI;
  const id: number[] = new Array(w * h).fill(-1);
  const uid: number[] = new Array(w * h).fill(-1);
  const groups: { groove: number; share: number; normal: [number, number] }[] = [];
  const ugroups: { groove: number; share: number; u: number }[] = [];
  const keys = new Map<string, number>();
  const ukeys = new Map<string, number>();
  const at = (x: number, y: number) => grid.height[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]!;
  const grooveBins = Math.round(180 / bin.groove);
  // l + v with the eye at +z.
  const lv = light ? [light.l[0]!, light.l[1]!, light.l[2]! + 1] : [0, 0, 0];
  const R = light?.turn ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const turned = (v: number[]) => R.map((row) => row[0]! * v[0]! + row[1]! * v[1]! + row[2]! * v[2]!);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (!slots.includes(Math.round(grid.slot[k]!)) || !(grid.coverage[k]! >= full) || grid.ink[k]! > 0) continue;
      const d = grid.dir ? grid.dir[k]! : [1, 0];
      const share = Math.round(Math.min(1, Math.hypot(d[0]!, d[1]!)) / bin.share);
      let a = (Math.atan2(d[1]!, d[0]!) * deg) % 180;
      if (a < 0) a += 180;
      const groove = share > 0 ? Math.round(a / bin.groove) % grooveBins : 0;
      // Slopes in short-side units, x right and y up (rows run top down here, so up the sheet is the row above).
      const sx = (at(x + 1, y) - at(x - 1, y)) * side * 0.5;
      const sy = (at(x, y - 1) - at(x, y + 1)) * side * 0.5;
      const nx = Math.round((Math.atan(sx) * deg) / bin.normal);
      const ny = Math.round((Math.atan(sy) * deg) / bin.normal);
      const key = `${groove}|${share}|${nx}|${ny}`;
      let g = keys.get(key);
      if (g === undefined) {
        g = groups.length;
        keys.set(key, g);
        groups.push({ groove: groove * bin.groove, share: share * bin.share, normal: [nx * bin.normal, ny * bin.normal] });
      }
      id[k] = g;
      if (!light) continue;
      // The grating's u = |X.(l + v)| at this texel (see above); 0 where there are no grooves.
      let ub = 0;
      if (share > 0) {
        const nl = Math.hypot(sx, sy, 1);
        const n = turned([-sx / nl, -sy / nl, 1 / nl]);
        const gl = Math.hypot(d[0]!, d[1]!);
        const G = turned([d[0]! / gl, d[1]! / gl, 0]);
        const gn = G[0]! * n[0]! + G[1]! * n[1]! + G[2]! * n[2]!;
        const t = [G[0]! - n[0]! * gn, G[1]! - n[1]! * gn, G[2]! - n[2]! * gn];
        const tl = Math.hypot(t[0]!, t[1]!, t[2]!);
        const along = [t[0]! / tl, t[1]! / tl, t[2]! / tl];
        const X = [n[1]! * along[2]! - n[2]! * along[1]!, n[2]! * along[0]! - n[0]! * along[2]!, n[0]! * along[1]! - n[1]! * along[0]!];
        ub = Math.round(Math.abs(X[0]! * lv[0]! + X[1]! * lv[1]! + X[2]! * lv[2]!) / bin.u);
      }
      const ukey = `${groove}|${share}|${ub}`;
      let q = ukeys.get(ukey);
      if (q === undefined) {
        q = ugroups.length;
        ukeys.set(ukey, q);
        ugroups.push({ groove: groove * bin.groove, share: share * bin.share, u: ub * bin.u });
      }
      uid[k] = q;
    }
  return light ? { id, groups, uid, ugroups, w, h } : { id, groups, w, h };
}

/**
 * Each frame pixel's foil group (-1: not foil), frame pixels mapped to sheet texels as the highlight law maps them.
 * `ids` is the per-texel group list to map (`t.id` unless given: `t.uid` for (b)).
 */
export function pixelGroups(t: FoilTexels, fw: number, fh: number, ids: ArrayLike<number> = t.id): Int32Array {
  const out = new Int32Array(fw * fh);
  for (let p = 0; p < out.length; p++) out[p] = ids[texelOf(t, p, fw, fh)]!;
  return out;
}

/** The difference in degrees of two groove directions, which are lines (0 and 180 are one direction): 0..90. */
export const grooveApart = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 180;
  return Math.min(d, 180 - d);
};

/**
 * One group's colour on a frame: its pixel count, its mean OKLab colour, and `spread`, the larger chroma distance
 * (`chromaDistance`) between its halves' mean colours, split once at the group's median column and once at its median row (null when a
 * half would hold under a quarter of `GROOVE_MIN_PX`). Region means, so the zero-mean grain does not decide it.
 */
export type GroupColour = { n: number; mean: Vec3; spread: number | null };

export function groupColours(f: Rgba, ids: Int32Array, count: number): GroupColour[] {
  const n = new Float64Array(count);
  const xs = Array.from({ length: count }, () => new Float64Array(f.w));
  const ys = Array.from({ length: count }, () => new Float64Array(f.h));
  for (let p = 0; p < ids.length; p++) {
    const g = ids[p]!;
    if (g < 0) continue;
    n[g]!++;
    xs[g]![p % f.w]!++;
    ys[g]![Math.floor(p / f.w)]!++;
  }
  // The median column and row: the first whose running count reaches half the group.
  const median = (hist: Float64Array, total: number) => {
    let seen = 0;
    for (let i = 0; i < hist.length; i++) if ((seen += hist[i]!) >= total / 2) return i;
    return hist.length - 1;
  };
  const mx = Array.from(n, (total, g) => median(xs[g]!, total));
  const my = Array.from(n, (total, g) => median(ys[g]!, total));
  // Per group: sums of L, a, b and counts for the whole, and the halves left / right (x <= median or not) and top /
  // bottom (y <= median or not).
  const sum = new Float64Array(count * 5 * 4);
  for (let p = 0; p < ids.length; p++) {
    const g = ids[p]!;
    if (g < 0) continue;
    const lab = srgbToOklab(f.data[p * 4]!, f.data[p * 4 + 1]!, f.data[p * 4 + 2]!);
    const x = p % f.w;
    const y = Math.floor(p / f.w);
    for (const part of [0, x <= mx[g]! ? 1 : 2, y <= my[g]! ? 3 : 4]) {
      const o = (g * 5 + part) * 4;
      sum[o]! += lab[0];
      sum[o + 1]! += lab[1];
      sum[o + 2]! += lab[2];
      sum[o + 3]!++;
    }
  }
  const meanOf = (g: number, part: number): Vec3 | null => {
    const o = (g * 5 + part) * 4;
    const k = sum[o + 3]!;
    return k > 0 ? [sum[o]! / k, sum[o + 1]! / k, sum[o + 2]! / k] : null;
  };
  const halfMin = GROOVE_MIN_PX / 4;
  return Array.from({ length: count }, (_, g) => {
    const splits: number[] = [];
    for (const [a, b] of [[1, 2], [3, 4]] as const) {
      const pa = meanOf(g, a);
      const pb = meanOf(g, b);
      if (pa && pb && sum[(g * 5 + a) * 4 + 3]! >= halfMin && sum[(g * 5 + b) * 4 + 3]! >= halfMin) splits.push(chromaDistance(pa, pb));
    }
    return { n: n[g]!, mean: meanOf(g, 0) ?? [0, 0, 0], spread: splits.length ? Math.max(...splits) : null };
  });
}

/** (b): the group that differs most within itself, of the groups of at least `GROOVE_MIN_PX` pixels; null when none can be read. */
export function grooveMatch(colours: GroupColour[]): { spread: number; group: number } | null {
  let best: { spread: number; group: number } | null = null;
  colours.forEach((c, g) => {
    if (c.n < GROOVE_MIN_PX || c.spread === null) return;
    if (!best || c.spread > best.spread) best = { spread: c.spread, group: g };
  });
  return best;
}

/**
 * (d): the largest grooved group (share above 0) of at least `GROOVE_MIN_PX` pixels, and the largest grooved group of
 * that size with the same normal and groove share whose groove direction is at least `GROOVE_APART` degrees from it,
 * so only the groove differs between them; the chroma distance (`chromaDistance`) of their mean colours. Null when no such pair exists.
 */
export function grooveApartPair(groups: FoilGroup[], colours: GroupColour[]): { dist: number; first: number; second: number; angle: number } | null {
  const order = groups
    .map((g, k) => ({ g, k, n: colours[k]!.n }))
    .filter((e) => e.g.share > 0 && e.n >= GROOVE_MIN_PX)
    .sort((p, q) => q.n - p.n || p.k - q.k);
  const first = order[0];
  if (!first) return null;
  const same = (p: FoilGroup, q: FoilGroup) => p.share === q.share && p.normal[0] === q.normal[0] && p.normal[1] === q.normal[1];
  const second = order.find((e) => e !== first && same(e.g, first.g) && grooveApart(e.g.groove, first.g.groove) >= GROOVE_APART - 1e-9);
  if (!second) return null;
  return { dist: chromaDistance(colours[first.k]!.mean, colours[second.k]!.mean), first: first.k, second: second.k, angle: grooveApart(first.g.groove, second.g.groove) };
}

/**
 * (e)'s span in u: two grating bins of one groove region must be at least this far apart to be compared. Task 14 fix
 * round 3: at the narrowest spacing the spec allows (1.0 um, materials.foil FOIL_SPACING) the first order moves
 * 1000 x 0.02 = 20 nm, four steps of the CIE 1931 table (5 nm): a shift a grating's colour shows.
 */
export const U_SPAN = 0.02;

/**
 * (e): in each groove region (groove bin and share above 0), the most-populated grating bin of at least
 * `GROOVE_MIN_PX` pixels, and the most-populated such bin at least `U_SPAN` from it in u; the chroma distance of their
 * mean colours. The smallest over the regions that have such a pair decides; null when no region spans `U_SPAN`
 * (a flat foil under a directional key has one u per groove, so there is nothing to compare).
 */
export function uSpread(ugroups: FoilUGroup[], colours: GroupColour[]): { dist: number; du: number; groove: number } | null {
  const regions = new Map<string, number[]>();
  ugroups.forEach((g, k) => {
    if (g.share <= 0 || colours[k]!.n < GROOVE_MIN_PX) return;
    const key = `${g.groove}|${g.share}`;
    regions.set(key, [...(regions.get(key) ?? []), k]);
  });
  let worst: { dist: number; du: number; groove: number } | null = null;
  for (const ks of regions.values()) {
    const order = [...ks].sort((p, q) => colours[q]!.n - colours[p]!.n || p - q);
    const first = order[0]!;
    const second = order.find((k) => Math.abs(ugroups[k]!.u - ugroups[first]!.u) >= U_SPAN - 1e-9);
    if (second === undefined) continue;
    const dist = chromaDistance(colours[first]!.mean, colours[second]!.mean);
    if (!worst || dist < worst.dist) worst = { dist, du: Math.abs(ugroups[second]!.u - ugroups[first]!.u), groove: ugroups[first]!.groove };
  }
  return worst;
}

/**
 * The iridescence law's reading: `foil` foil pixels on the frame; (a) `light`, the mean over the foil pixels of each
 * pixel's chroma distance between the key's test positions (`pointChromaShift`), and `tilt`, the same between tilt
 * [0, 0] and [max / 2, 0] (null on a page that does not tilt: no `tilt` option, or `max` 0); (c) `time`, the mean
 * absolute 8-bit difference (0..1) between t and t + 1 of the foil pixels whose texel did not change (null under MIN_SET_PX
 * of them: the surface moves with the clock), `still`, their share of the foil pixels, and `stillPx`, how many; (b) `match`, the largest
 * half-to-half spread in one group of groove, share and u (null when no group can be read); (d) `apart`, the distance
 * between the two largest groups whose grooves are apart (null when there is no such pair); (e) `spread`, the chroma
 * distance of two grating bins of one groove `U_SPAN` or more apart (null when no groove spans that: not read).
 */
export type IridescenceReading = {
  foil: number;
  light: number;
  tilt: number | null;
  time: number | null;
  still: number;
  stillPx: number;
  match: { spread: number; groove: number; u: number; n: number } | null;
  apart: { dist: number; grooves: [number, number]; angle: number } | null;
  spread: { dist: number; du: number; groove: number } | null;
};

/** The limits of the iridescence law's verdict, one per condition's threshold (header, iridescence). */
export type IridescenceLimits = { shift: number; match: number; apart: number; band: number; spread: number };

/** The line (e) gives when no groove spans `U_SPAN` in u: not read, the verdict comes from (a) to (d). */
export const E_NOT_READ = `(e) not read: no groove spans ${U_SPAN} in u`;

/** The colour law's five conditions as parts: failed with its problem, not read (partial; (e), which decides nothing, skip), or passed. */
export function colourParts(problems: { tag: string; text: string }[], unread: Partial<Record<string, boolean>>): LawPart[] {
  return ["a", "b", "c", "d", "e"].flatMap((tag): LawPart[] => {
    const bad = problems.filter((p) => p.tag === tag);
    if (bad.length) return bad.map((p) => ({ tag, status: "fail", text: p.text }));
    return [unread[tag] ? { tag, status: tag === "e" ? "skip" : "partial", text: "not read" } : { tag, status: "pass", text: "holds" }];
  });
}

/**
 * The iridescence law's verdict (header, iridescence): (a) to (e) on the reading. A fail line lists only the
 * conditions that fail, each with its reading; (e) unread is said in a pass or partial line and decides nothing.
 */
export function iridescenceVerdict(r: IridescenceReading, lim: IridescenceLimits, mover = "the key light"): LawResult {
  const measured: Record<string, number> = { "iridescence.foil": r.foil };
  const partial = (why: string, parts: LawPart[] = []): LawResult => ({ status: "partial", line: `iridescence PARTIAL (${why})`, measured, parts });
  if (r.foil === 0) return partial("no pixel on the frame is a fully covered, uninked texel of a material that declares the iridescence law, so there is no foil to read");
  measured["iridescence.light"] = r.light;
  if (r.tilt !== null) measured["iridescence.tilt"] = r.tilt;
  if (r.time !== null) measured["iridescence.time"] = r.time;
  measured["iridescence.still"] = r.still;
  if (r.match) {
    measured["iridescence.match"] = r.match.spread;
    measured["iridescence.match.groove"] = r.match.groove;
    measured["iridescence.match.px"] = r.match.n;
    measured["iridescence.match.u"] = r.match.u;
  }
  if (r.apart) {
    measured["iridescence.apart"] = r.apart.dist;
    measured["iridescence.apart.angle"] = r.apart.angle;
  }
  if (r.spread) {
    measured["iridescence.spread"] = r.spread.dist;
    measured["iridescence.spread.du"] = r.spread.du;
  }
  const problems: { tag: string; text: string }[] = [];
  if (r.light <= lim.shift) problems.push({ tag: "a", text: `moving ${mover} between its test positions moves the foil's colour ${round(r.light, 4)} per point in OKLab chroma, at or under ${lim.shift}: its colour does not come from the light` });
  if (r.tilt !== null && r.tilt <= lim.shift) problems.push({ tag: "a", text: `tilting the surface by half its max moves the foil's colour ${round(r.tilt, 4)} per point in OKLab chroma, at or under ${lim.shift}: its colour does not come from the view` });
  if (r.time !== null && r.time >= lim.band)
    problems.push({ tag: "c", text: `with nothing moved (the surface still under ${round(100 * r.still, 1)}% of the foil), the foil changes ${round(r.time, 4)} (mean absolute 8-bit difference) from t to t + 1, at or over ${lim.band}: its colour moves with the clock` });
  if (r.match && r.match.spread >= lim.match)
    problems.push({ tag: "b", text: `foil of one groove (${r.match.groove} degrees), share and grating u (${round(r.match.u, 4)}) differs ${round(r.match.spread, 4)} in OKLab chroma between its halves, at or over ${lim.match}: under one key its colour is not a function of its groove and u` });
  if (r.apart && r.apart.dist <= lim.apart)
    problems.push({ tag: "d", text: `the two largest foil groups whose grooves run ${round(r.apart.angle, 1)} degrees apart (${r.apart.grooves[0]} and ${r.apart.grooves[1]}) differ ${round(r.apart.dist, 4)} in OKLab chroma, at or under ${lim.apart}: its colour ignores the groove direction` });
  if (r.spread && r.spread.dist <= lim.spread)
    problems.push({ tag: "e", text: `two grating bins of one groove (${r.spread.groove} degrees) ${round(r.spread.du, 4)} apart in u differ ${round(r.spread.dist, 4)} in OKLab chroma, at or under ${lim.spread}: its colour does not follow the grating's u across the surface` });
  const parts = colourParts(problems, { b: !r.match, c: r.time === null, d: !r.apart, e: !r.spread });
  if (problems.length) return { status: "fail", line: `iridescence FAIL (${problems.map((p) => `(${p.tag}) ${p.text}`).join("; ")})`, measured, parts };
  const eLine = r.spread ? `(e) two bins ${round(r.spread.du, 4)} apart in u differ ${round(r.spread.dist, 4)}` : E_NOT_READ;
  const tilt = r.tilt === null ? "the page does not tilt" : `tilting it ${round(r.tilt, 4)}`;
  const time = r.time === null ? "the surface moves with the clock" : `time ${round(r.time, 4)}`;
  const facts = `moving ${mover} moves the foil's colour ${round(r.light, 4)} per point, ${tilt}, ${time}; ${eLine}`;
  if (r.time === null) return partial(`${r.stillPx ? `only ${r.stillPx} foil px, under ${MIN_SET_PX}, keep their` : "no foil texel keeps its"} height, direction, coverage, slot and ink from t to t + 1: the surface moves with the clock, so (c) cannot be read; ${facts}`, parts);
  if (!r.match) return partial(`no foil group of one groove, share and grating u holds ${GROOVE_MIN_PX} pixels in two readable halves, so (b) cannot be read; ${facts}`, parts);
  if (!r.apart) return partial(`the foil has no two groups of at least ${GROOVE_MIN_PX} pixels, one normal and one groove share, whose grooves run ${GROOVE_APART} degrees or more apart, so (d) cannot be read; ${facts}`, parts);
  const pass: LawResult = {
    status: "pass",
    line: `iridescence pass (${facts}; one groove's halves differ at most ${round(r.match.spread, 4)}, two grooves ${round(r.apart.angle, 1)} degrees apart ${round(r.apart.dist, 4)})`,
    measured,
    parts,
  };
  return onlyMeasured("iridescence", pass, r);
}

/** The iridescence law on the page's foil slots (header, iridescence). */
export async function iridescenceFoil(c: Ctx, i: number, slots: number[]): Promise<LawResult> {
  const bin = { groove: GROOVE_BIN, share: GROOVE_SHARE_BIN, normal: NORMAL_BIN, u: GRATING_U_BIN };
  const tex = await c.h.hookPacked<FoilTexels>(
    `(${foilTexels.toString()})(${SHEET_READ}, ${json(slots)}, ${c.th("relight.fullCoverage")}, ${json(bin)})`,
  );
  return heldFlat(c, async (max) => {
    // (a) the light: the key between its test positions, every other light as declared, no tilt.
    await c.h.hook(`__paint.moveLight(${i}, 0)`);
    const a0 = await shot(c);
    const ids = pixelGroups(tex, a0.w, a0.h);
    const foil = (p: number) => ids[p]! >= 0;
    let count = 0;
    for (let p = 0; p < ids.length; p++) if (ids[p]! >= 0) count++;
    await c.h.hook(`__paint.moveLight(${i}, 1)`);
    const a1 = await shot(c);
    await restore(c);
    const tilt = await tiltShift(c, max, foil);
    const clock = await clockChange(c, tex, foil);
    // (b) and (d): under the key alone, at detail 0 (the film grain tilts the engine's normal at detail above 0 and is
    // not in the sheet's height, so the law's u could not see it). The sheet is read again there, with each foil
    // texel's grating bin u from the key's direction and the view as drawn.
    for (const j of c.lights.keys()) if (j !== i) await c.h.hook(`__paint.setLight(${j}, { level: 0 })`);
    const detail = await c.h.hook<number>("__paint.detail()");
    await c.h.hook("__paint.setDetail(0)");
    let m: { spread: number; group: number } | null;
    let d: { dist: number; first: number; second: number; angle: number } | null;
    let e: { dist: number; du: number; groove: number } | null;
    let geo: FoilTexels;
    let mColours: GroupColour[];
    try {
      const dir = (await c.h.hook<LightInfo[]>("__paint.lights()"))[i]!.props.dir as number[];
      const dl = Math.hypot(dir[0]!, dir[1]!, dir[2]!);
      const light = { l: [dir[0]! / dl, dir[1]! / dl, dir[2]! / dl], turn: turnOfTilt(await c.h.hook<[number, number]>("__paint.tilt()")) };
      const ubin = { groove: GROOVE_BIN, share: GROOVE_SHARE_BIN, normal: NORMAL_BIN, u: GRATING_U_BIN };
      geo = await c.h.hookPacked<FoilTexels>(
        `(${foilTexels.toString()})(${SHEET_READ}, ${json(slots)}, ${c.th("relight.fullCoverage")}, ${json(ubin)}, ${json(light)})`,
      );
      const keyed = await shot(c);
      mColours = groupColours(keyed, pixelGroups(geo, keyed.w, keyed.h, geo.uid), geo.ugroups!.length);
      m = grooveMatch(mColours);
      e = uSpread(geo.ugroups!, mColours);
      const dColours = groupColours(keyed, pixelGroups(geo, keyed.w, keyed.h), geo.groups.length);
      d = grooveApartPair(geo.groups, dColours);
    } finally {
      await c.h.hook(`__paint.setDetail(${json(detail)})`);
    }
    return iridescenceVerdict(
      {
        foil: count,
        light: pointChromaShift(a0, a1, foil),
        tilt,
        ...clock,
        match: m ? { spread: m.spread, groove: geo.ugroups![m.group]!.groove, u: geo.ugroups![m.group]!.u, n: mColours[m.group]!.n } : null,
        apart: d ? { dist: d.dist, grooves: [geo.groups[d.first]!.groove, geo.groups[d.second]!.groove], angle: d.angle } : null,
        spread: e,
      },
      { shift: c.th("relight.iridescenceShift"), match: c.th("relight.iridescenceMatch"), apart: c.th("relight.iridescenceApart"), band: c.th("relight.ambientBand"), spread: c.th("relight.iridescenceSpread") },
      `${c.lights[i]!.id} ${i}`,
    );
  });
}
