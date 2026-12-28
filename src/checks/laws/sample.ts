// What several laws read from two frames in the same way: a patch round a point of the sheet, how much two masks share, how
// far each pixel's colour moved, and which texels held still.
import type { Rgba } from "../harness.ts";
import { srgbToOklab } from "../image.ts";
import { frameToPage, type LawView, onSheet, pageToFrame } from "./view.ts";

/** Half-size of a sampled patch, px: a 15 x 15 mean averages out grain and dither. */
export const PATCH = 7;

/** Mean of `f(pixel offset)` over a square patch around a page-fraction point. */
export function patch(fr: Rgba, [fx, fy]: [number, number], f: (o: number) => number): number {
  const cx = Math.round(fx * fr.w);
  const cy = Math.round(fy * fr.h);
  let s = 0;
  let n = 0;
  for (let y = cy - PATCH; y <= cy + PATCH; y++) {
    for (let x = cx - PATCH; x <= cx + PATCH; x++) {
      s += f((y * fr.w + x) * 4);
      n++;
    }
  }
  return s / n;
}

/** Least-squares slope of y on x. */
export function slope(x: number[], y: number[]): number {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (x[i]! - mx) * (y[i]! - my);
    den += (x[i]! - mx) ** 2;
  }
  return den === 0 ? NaN : num / den;
}

const onPage = (p: [number, number] | null, w: number, h: number): p is [number, number] =>
  p !== null && p[0] * w > PATCH + 2 && p[0] * w < w - PATCH - 2 && p[1] * h > PATCH + 2 && p[1] * h < h - PATCH - 2;

/**
 * Where a page point (a point of the sheet) shows on the frame, as a frame point a patch can be read about; null when
 * it does not. Ortho: the point itself when `onPage` keeps it. A camera: the point must be on the sheet, the frame
 * point that shows it on the page (Task 23, the shared helper view.ts `pageToFrame`), and its patch must have a sheet
 * footprint (`footprint`: every corner's ray meets the plane), so `sampleSheet` can read the sheet under it.
 */
export function seen(v: LawView, p: [number, number] | null): [number, number] | null {
  if (v.camera.kind === "ortho") return onPage(p, v.w, v.h) ? p : null;
  if (!onSheet(p)) return null;
  const f = pageToFrame(v, p);
  return onPage(f, v.w, v.h) && footprint(v, p) ? f : null;
}

/**
 * The sheet box (page fractions: x0, y0, x1, y1) under a falloff patch about page point `p` under a camera: the box
 * round the page points the patch's four corner pixels show. Null when the point is not seen or a corner's ray misses.
 */
export function footprint(v: LawView, p: [number, number]): [number, number, number, number] | null {
  const f = pageToFrame(v, p);
  if (!f) return null;
  const cx = Math.round(f[0] * v.w);
  const cy = Math.round(f[1] * v.h);
  const corners = [[-PATCH, -PATCH], [PATCH + 1, -PATCH], [-PATCH, PATCH + 1], [PATCH + 1, PATCH + 1]].map(([dx, dy]) => frameToPage(v, [(cx + dx!) / v.w, (cy + dy!) / v.h]));
  if (corners.some((q) => q === null)) return null;
  const xs = corners.map((q) => q![0]);
  const ys = corners.map((q) => q![1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Intersection over union of two 0/1 masks (0 when both are empty). */
export function overlap(a: Uint8Array, b: Uint8Array): number {
  let both = 0;
  let either = 0;
  for (let p = 0; p < a.length; p++) {
    both += a[p]! & b[p]!;
    either += a[p]! | b[p]!;
  }
  return either ? both / either : 0;
}

/**
 * The distance of two OKLab colours in the chroma plane alone (a, b; lightness left out). The iridescence law reads
 * (a), (b) and (d) here: a grating's colour is hue and chroma, and a groove-aware white highlight (a band flattened to
 * its luminance, or an anisotropic metal) moves and differs in lightness alone (test/faults/iridescence-white).
 */
export const chromaDistance = (p: ArrayLike<number>, q: ArrayLike<number>): number => Math.hypot(p[1]! - q[1]!, p[2]! - q[2]!);

/**
 * (a) per point (Task 14 round 4, the owner: "Per-point change"): the mean, over the pixels `keep` holds, of each pixel's
 * own chroma distance (`chromaDistance`) between frames `a` and `b`. Not the change of the mean: two frames whose pixels
 * trade colours keep their mean and still read their whole change here. On the same frames it is never under the
 * change of the mean (the norm of a mean is at most the mean of the norms). 0 when no pixel is kept.
 */
export function pointChromaShift(a: Rgba, b: Rgba, keep: (p: number) => boolean): number {
  let s = 0;
  let n = 0;
  for (let p = 0; p < a.w * a.h; p++) {
    if (!keep(p)) continue;
    const pa = srgbToOklab(a.data[p * 4]!, a.data[p * 4 + 1]!, a.data[p * 4 + 2]!);
    const pb = srgbToOklab(b.data[p * 4]!, b.data[p * 4 + 1]!, b.data[p * 4 + 2]!);
    s += Math.hypot(pa[1] - pb[1], pa[2] - pb[2]);
    n++;
  }
  return n ? s / n : 0;
}

/**
 * Per texel, 1 where two reads of the sheet (`__paint.sheetRegion`, same region, `w` x `h`, rows top down) agree
 * exactly in height, coverage, slot, ink, direction and param (a film's thickness) at that texel and at every texel within `reach` of it (a
 * square), else 0: the surface held there between them. The neighbours count because a pixel's colour reads them: the
 * shade pass's normal is a central difference over +-1 texel (+-3 on the 8-bit sheet) and the sheet is sampled
 * bilinearly, so a texel whose own height held by chance while the ground around it moved still turns. A still field
 * draws the same values again, so exact equality; a drifting one changes them. Self-contained (no imports): the law
 * runs its source in the page.
 */
export function sheetHeld(
  a: { height: ArrayLike<number>; coverage: ArrayLike<number>; slot: ArrayLike<number>; ink: ArrayLike<number>; dir?: ArrayLike<ArrayLike<number>>; param?: ArrayLike<number> },
  b: { height: ArrayLike<number>; coverage: ArrayLike<number>; slot: ArrayLike<number>; ink: ArrayLike<number>; dir?: ArrayLike<ArrayLike<number>>; param?: ArrayLike<number> },
  w: number,
  h: number,
  reach: number,
): number[] {
  const n = w * h;
  const same: number[] = new Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    let eq = a.height[k] === b.height[k] && a.coverage[k] === b.coverage[k] && a.slot[k] === b.slot[k] && a.ink[k] === b.ink[k];
    if (eq && (a.dir || b.dir)) eq = !!a.dir && !!b.dir && a.dir[k]![0] === b.dir[k]![0] && a.dir[k]![1] === b.dir[k]![1];
    if (eq && (a.param || b.param)) eq = !!a.param && !!b.param && a.param[k] === b.param[k];
    same[k] = eq ? 1 : 0;
  }
  // Held only where the whole square of side 2 reach + 1 held: a row pass, then a column pass (texels past the edge
  // do not count against it).
  const rows: number[] = new Array(n).fill(0);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let all = 1;
      for (let d = -reach; d <= reach && all; d++) {
        const xx = x + d;
        if (xx >= 0 && xx < w && same[y * w + xx] === 0) all = 0;
      }
      rows[y * w + x] = all;
    }
  const out: number[] = new Array(n).fill(0);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let all = 1;
      for (let d = -reach; d <= reach && all; d++) {
        const yy = y + d;
        if (yy >= 0 && yy < h && rows[yy * w + x] === 0) all = 0;
      }
      out[y * w + x] = all;
    }
  return out;
}

/** Texels around a foil texel that must hold for (c): the 8-bit sheet's normal stencil, +-3 (shade.ts K), covers the float sheet's +-1 and the bilinear sample. */
export const HELD_REACH = 3;

/** The foil's mean absolute 8-bit RGB difference between two frames (0..1), over the pixels `keep` holds. */
export function meanAbsDiffIn(a: Rgba, b: Rgba, keep: (p: number) => boolean): number {
  let s = 0;
  let n = 0;
  for (let p = 0; p < a.w * a.h; p++) {
    if (!keep(p)) continue;
    for (let k = 0; k < 3; k++) s += Math.abs(a.data[p * 4 + k]! - b.data[p * 4 + k]!);
    n++;
  }
  return n ? s / (n * 3 * 255) : 0;
}
