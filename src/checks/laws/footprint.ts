// The footprint law (Phase 4 Task 28 part C; spec, "Laws, checks and faults", `footprint` [no-shimmer], and Behaviors
// 30, "Under a perspective camera, detail smaller than a pixel's footprint is not drawn, and far water stays rough and
// bright; under the ortho camera nothing is filtered", and 31, "A half-pixel camera move does not make the far part of
// the frame shimmer"). No light or material declares it: it needs a perspective camera and far detail, which the page
// decides, so a bar lists it in bar.json. Its camera rule (relight.ts `CAMERA_MAPS`) is `{ needs }`: under the ortho
// camera every pixel's footprint is one texel, nothing is filtered, and the law reads partial and names the camera.
//
// Reading (`readFootprint`), on the page frozen at relight's time, text hidden, the lights as declared (the halo off,
// ctx.ts LAW_TERMS). Every rule below was written before any reading.
// - The read pixels (`farThird`). Each frame pixel's centre goes through the camera's own maths (view.ts `frameToPage`,
//   the shade pass's ray and plane). A pixel is surface when its ray meets the plane and its linear coverage (the
//   linear output's alpha, `__paint.linear`) is at least relight.fullCoverage: on the sheet, and past it only where the
//   page's surface runs to the horizon (fields.water's `horizon`), never on bare ground. Its slot is the sheet texel's
//   under its page point, clamped to the sheet's edge (where the sheet's reads clamp past it). A pixel is read when it
//   and every pixel within FOOT_ERODE px of it (a square) are surface on one slot, so no read pixel sits on the
//   horizon, the sheet's edge or a slot's edge, each of which a half-pixel move shifts by design. Of the read pixels'
//   rows, top (nearest the horizon) to bottom, the far third is the rows above top + (bottom - top + 1) / 3.
// - (a) the shimmer, judged by the truth (driver's ruling 2, Task 28 part C, fixed before any reading under it; the
//   principle the owner chose for near sharpness, F1). The display frame (8-bit sRGB, as the eye sees it), then the
//   camera turned so the image moves half a pixel sideways (right) at the frame's centre, then half a pixel down
//   (`footShifted`: lab/footprint-baked's and EXP-001's half-pixel shift), each through `setCamera`, then the camera put
//   back. Each shift's change is the far third's mean absolute change over pixels and R, G, B, in 8-bit levels. The
//   4x reference (below) is shifted the same way (the same camera turn: half a page pixel is REF_SCALE / 2 of its own
//   pixels, `footShifted` at its own height), its three display frames box-averaged REF_SCALE x REF_SCALE down to the
//   page's frame (`boxDownRgb`), and its change read over the same far-third pixels. Each shift's reading is the
//   page's change minus the reference's (`shimmerExcess`): the honest motion of the scene (the sky's gradient that a
//   move down carries, a slope's own drift) moves the reference as much as the page, and only the alias a missing
//   filter adds is left. (a) judges the larger of the two shifts' readings.
// - (b) the reference. The same page (its URL: seed, time and detail) opened at REF_SCALE times the frame's width and
//   height at device ratio 1, in the same scheme, text hidden: the sheet and the frame are REF_SCALE times larger, so
//   each pixel's footprint is 1 / REF_SCALE of the page's and the engine draws the detail the page fades. Its linear
//   luminance (Rec. 709 weights on scene-linear RGB) is box-averaged REF_SCALE x REF_SCALE down to the page's frame,
//   in the page. The page's own linear luminance is read the same way at scale 1. Over the far third:
//   - the mean: the mean luminance of each; the reading is |page / reference - 1|;
//   - the sun's path, read only where the page's bar.json declares one (`footprint: { sunPath: true }`, driver's
//     ruling 3: a page with no glint, such as footprint-cloth, has no path, and its brightest run is a material's
//     half, clipped), and reported, never judged (the owner's decision, Task 28 part C): per column, the mean luminance over the column's far-third pixels (`columnProfile`); its width
//     at half height (`halfWidth`: the run of columns round the profile's peak at or over the base plus half the
//     peak's rise over the base, the base the profile's least value, each edge linearly interpolated); the reading is
//     |page / reference - 1|. Not read when the profile has no rise. Why it is not judged: it cannot separate the
//     fault it was meant for. footprint-dropped (the slope spread not returned) reads 0.005005 at its nearest, under
//     the honest water page's 0.04769 (scripts/measure.mjs, 30 cells at 26842e3), an inverted margin, so no
//     `relight.footprintWidth` exists; the mean catches that fault with a margin of 3.60 under it (limit 0.012; 3.36 over the weakest honest reading).
// - (b) is read over 16 instants (the owner's item 1, 2026-12-02; `footprintInstants`): the ratio of the page's far-third
//   means summed over the instants to the reference's, minus 1. The pixels, the reference's scale and the width (read
//   at the law's own time) are as above; (a) is read at the law's own time.
// Partial when the camera is not a perspective one (`readFootprint` checks it again for a direct caller), or the far
// third holds under MIN_SET_PX pixels. The linear read throwing the float-targets error makes the law partial; any
// other error from it fails the law with its message (headroom.ts `linearReadError`).
//
// Verdict (`footprintVerdict`): (a) the larger shift's reading (the page's change over the reference's) is under
// `relight.footprintShimmer`; (b) the mean's reading is under `relight.footprintMean`. Where a sun path is declared,
// the line prints the width as information; it never moves the status. A fail outranks a partial.
import { lumAt } from "../../engine/colour.ts";
import type { Vec3 } from "../../engine/palette.ts";
import type { Camera } from "../../engine/types.ts";
import { cross, sub, unit } from "../../engine/vec.ts";
import { hideText, round } from "../frames.ts";
import { openPage, type PageHandle, type Rgba } from "../harness.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { lawVerdict, airLightsOff, json, lawSchemeReading, MIN_SET_PX, RELIGHT_T, restore, type Ctx, type LawResult, type LightInfo, type LawPart } from "./ctx.ts";
import { linearRgba } from "./haze.ts";
import { linearReadError } from "./headroom.ts";
import { SHEET_READ } from "./surface.ts";
import { frameToPage, lawCamera, type LawView } from "./view.ts";
import type { ThresholdName } from "../threshold.ts";

/** Pixels (builder) every read pixel keeps from the horizon, bare ground and another slot: a half-pixel move shifts an edge by half a pixel and the GPU's filtering spreads it about one more, so two clear both. */
export const FOOT_ERODE = 2;

/**
 * The reference's scale (the spec's "a reference drawn at four times the size and averaged down"). The brief's rule
 * (Task 28 driver's ruling 5): time it, and open it at twice the view when a row passes 100 s; thresholds.json's
 * `relight.footprintMean` says which scale the readings used and how long the reference took.
 */
export const REF_SCALE = 4;

/**
 * (b)'s instants (the owner's item 1, 2026-12-02, fixed before any reading under it): 16 times, `t0 + 30 frac(k phi)`
 * for k = 0 to 15, phi = 0.6180339887, so k = 0 is the law's own time and the rest are a golden-ratio low-discrepancy
 * set over 30 s: no instant locks to a wave period. One instant of a moving sea scatters the far mean by a standard
 * deviation of 0.021 to 0.032 (.planning/sdd/2026-12-01-phase-4-bar15-water/footprint-6c-diagnosis.md, section 2).
 */
export const FOOT_INSTANTS = 16;
export const FOOT_SPAN = 30;
export const footprintInstants = (t0: number): number[] => Array.from({ length: FOOT_INSTANTS }, (_, k) => t0 + FOOT_SPAN * ((k * 0.6180339887) % 1));

type Perspective = Extract<Camera, { kind: "perspective" }>;


/**
 * The camera turned about its eye so the image moves by (dx, dy) px (x right, y down) at the frame's centre, in a
 * frame `h` px high (lab/footprint-baked scene.mjs `shifted`, EXP-001's half-pixel shift): the target moves along the
 * camera's right and up by -dx and +dy pixels' worth of the view's height at the target's distance.
 */
export function footShifted(cam: Perspective, dx: number, dy: number, h: number): Perspective {
  const f = sub(cam.target, cam.eye);
  const dist = Math.hypot(f[0], f[1], f[2]);
  const fw = unit(f);
  const r = unit(cross(fw, cam.up));
  const u = cross(r, fw);
  const px = ((2 * Math.tan((cam.fovY * Math.PI) / 360)) / h) * dist;
  const t: Vec3 = [0, 1, 2].map((i) => cam.target[i]! - r[i]! * dx * px + u[i]! * dy * px) as Vec3;
  return { ...cam, eye: [...cam.eye] as Vec3, target: t };
}

/** The sheet's slot grid, at its full resolution, rows top down (`__paint.sheetRegion` over the canvas). */
export type SlotGrid = { slot: ArrayLike<number>; w: number; h: number };

/** The far third (header): its pixels (frame indices, rows top down) and the read rows' top, cut and bottom. */
export type FarThird = { px: Int32Array; top: number; cut: number; bottom: number };

/**
 * The far third of a view (header). `covered(p)` says whether frame pixel p is fully covered in the linear output;
 * null when no pixel is read.
 */
export function farThird(v: LawView, grid: SlotGrid, covered: (p: number) => boolean): FarThird | null {
  const n = v.w * v.h;
  const slot = new Int32Array(n).fill(-1);
  for (let y = 0; y < v.h; y++)
    for (let x = 0; x < v.w; x++) {
      const p = y * v.w + x;
      if (!covered(p)) continue;
      const at = frameToPage(v, [(x + 0.5) / v.w, (y + 0.5) / v.h]);
      if (!at) continue;
      const tx = Math.min(grid.w - 1, Math.max(0, Math.floor(at[0] * grid.w)));
      const ty = Math.min(grid.h - 1, Math.max(0, Math.floor(at[1] * grid.h)));
      slot[p] = Math.max(0, Math.round(grid.slot[ty * grid.w + tx]!));
    }
  const e = FOOT_ERODE;
  const read: number[] = [];
  let top = Infinity;
  let bottom = -Infinity;
  for (let y = e; y < v.h - e; y++)
    for (let x = e; x < v.w - e; x++) {
      const s = slot[y * v.w + x]!;
      if (s < 0) continue;
      let all = true;
      for (let dy = -e; dy <= e && all; dy++) for (let dx = -e; dx <= e && all; dx++) all = slot[(y + dy) * v.w + x + dx] === s;
      if (!all) continue;
      read.push(y * v.w + x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  if (!read.length) return null;
  const cut = top + (bottom - top + 1) / 3;
  return { px: Int32Array.from(read.filter((p) => Math.floor(p / v.w) < cut)), top, cut, bottom };
}

/** The mean absolute change between two display frames over pixels `px` and R, G, B, in 8-bit levels. */
export function meanAbsRgb(a: { data: ArrayLike<number> }, b: { data: ArrayLike<number> }, px: Int32Array): number {
  let s = 0;
  for (const p of px) for (let c = 0; c < 3; c++) s += Math.abs(a.data[p * 4 + c]! - b.data[p * 4 + c]!);
  return px.length ? s / (3 * px.length) : 0;
}

/** A display frame box-averaged `k` x `k` down (R, G, B and A as floats, 8-bit levels): the 4x reference's frame on the page's pixels. */
export function boxDownRgb(f: Rgba, k: number): { w: number; h: number; data: Float32Array } {
  const w = Math.floor(f.w / k);
  const h = Math.floor(f.h / k);
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h * k; y++) {
    const row = Math.floor(y / k) * w;
    for (let x = 0; x < w * k; x++) {
      const i = (y * f.w + x) * 4;
      const o = (row + Math.floor(x / k)) * 4;
      for (let c = 0; c < 4; c++) out[o + c]! += f.data[i + c]! / (k * k);
    }
  }
  return { w, h, data: out };
}

/** (a)'s reading per shift (header, driver's ruling 2): the page's change minus its reference's under the same shift. */
export const shimmerExcess = (s: { x: number; y: number; refX: number; refY: number }) => ({ x: s.x - s.refX, y: s.y - s.refY });

/** (a)'s reading: the larger of the two shifts' (header). */
export const shimmerReading = (s: { x: number; y: number; refX: number; refY: number }) => {
  const e = shimmerExcess(s);
  return Math.max(e.x, e.y);
};

/** The mean of `y` over pixels `px`. */
export function meanOver(y: ArrayLike<number>, px: Int32Array): number {
  let s = 0;
  for (const p of px) s += y[p]!;
  return px.length ? s / px.length : 0;
}

/** Per column of a `w` px wide frame, the mean of `y` over that column's pixels in `px`; NaN for a column with none. */
export function columnProfile(y: ArrayLike<number>, w: number, px: Int32Array): Float64Array {
  const sum = new Float64Array(w);
  const cnt = new Float64Array(w);
  for (const p of px) {
    sum[p % w]! += y[p]!;
    cnt[p % w]! += 1;
  }
  return Float64Array.from(sum, (s, x) => (cnt[x]! > 0 ? s / cnt[x]! : NaN));
}

/** A profile's width at half height (header): the run round its peak, its edges, and whether a run reaches a gap or the end (clipped). */
export type HalfWidth = { width: number; left: number; right: number; peakAt: number; peak: number; base: number; clipped: boolean };

/** The width at half height of a column profile (header); null when it has no finite value or no rise over its base. */
export function halfWidth(p: ArrayLike<number>): HalfWidth | null {
  let peakAt = -1;
  let peak = -Infinity;
  let base = Infinity;
  for (let i = 0; i < p.length; i++) {
    const v = p[i]!;
    if (!Number.isFinite(v)) continue;
    if (v > peak) (peak = v), (peakAt = i);
    base = Math.min(base, v);
  }
  if (peakAt < 0 || !(peak > base)) return null;
  const level = base + (peak - base) / 2;
  const ok = (i: number) => i >= 0 && i < p.length && Number.isFinite(p[i]!) && p[i]! >= level;
  let clipped = false;
  let l = peakAt;
  while (ok(l - 1)) l--;
  let left: number;
  if (l - 1 >= 0 && Number.isFinite(p[l - 1]!)) left = l - 1 + (level - p[l - 1]!) / (p[l]! - p[l - 1]!);
  else (left = l - 0.5), (clipped = true);
  let r = peakAt;
  while (ok(r + 1)) r++;
  let right: number;
  if (r + 1 < p.length && Number.isFinite(p[r + 1]!)) right = r + (p[r]! - level) / (p[r]! - p[r + 1]!);
  else (right = r + 0.5), (clipped = true);
  return { width: right - left, left, right, peakAt, peak, base, clipped };
}

/** The footprint law's reading; `notRead` when it cannot read at all, `broken` when the linear read fails with another error. */
export type FootprintReading =
  | { notRead: string }
  | { broken: string }
  | {
      px: number;
      rows: { top: number; cut: number; bottom: number };
      /** (a): the far third's mean absolute 8-bit change after the half-pixel turn sideways (x, right) and down (y), the page's and its reference's (refX, refY). */
      shimmer: { x: number; y: number; refX: number; refY: number };
      /** (b): the far third's mean linear luminance over the instants (the sum over them / their count), the page's and the reference's, and the instants (s); pageEach and refEach are the per-instant means they average (one per instant, so a reading that skipped the time steps shows 16 equal values). */
      mean: { page: number; ref: number; instants: readonly number[]; pageEach: readonly number[]; refEach: readonly number[] };
      /** (b): the sun's path's width at half height, px, the page's and the reference's; why not read; or null when bar.json declares no sun path. */
      width: { page: HalfWidth; ref: HalfWidth } | { notRead: string } | null;
      /** The reference: its scale, and how long opening and reading it took (ms). */
      ref: { scale: number; ms: number };
      /** Wall time of the whole reading, ms (the page's and the reference's instants included). */
      readMs?: number;
    };

/** The limits: `relight.footprintShimmer` (8-bit levels) and `relight.footprintMean` (relative). The width has none (header). */
export type FootprintLimits = { shimmer: number; mean: number };

const rel = (a: number, b: number) => Math.abs(a / b - 1);

/** How far the instants' means lie apart, over their mean: 0 when nothing moved, or when the time was not stepped. */
const spreadOf = (v: readonly number[]) => (Math.max(...v) - Math.min(...v)) / (v.reduce((a, b) => a + b, 0) / v.length);

/** How many instants a reading holds on the page and on the reference: what was read, not what was planned. */
const instantsRead = (r: Extract<FootprintReading, { px: number }>) => Math.min(r.mean.pageEach.length, r.mean.refEach.length);

/** The measured keys of a reading (none when it was not read). */
export function footprintMeasured(r: FootprintReading): Record<string, number> {
  if ("notRead" in r || "broken" in r) return {};
  const m: Record<string, number> = {
    "footprint.shimmer": shimmerReading(r.shimmer),
    "footprint.shimmerX": shimmerExcess(r.shimmer).x,
    "footprint.shimmerY": shimmerExcess(r.shimmer).y,
    "footprint.shimmerPageX": r.shimmer.x,
    "footprint.shimmerPageY": r.shimmer.y,
    "footprint.shimmerRefX": r.shimmer.refX,
    "footprint.shimmerRefY": r.shimmer.refY,
    "footprint.mean": rel(r.mean.page, r.mean.ref),
    "footprint.meanPage": r.mean.page,
    "footprint.meanRef": r.mean.ref,
    "footprint.px": r.px,
    "footprint.refScale": r.ref.scale,
    "footprint.refMs": r.ref.ms,
    "footprint.instants": instantsRead(r),
    "footprint.pageSpread": spreadOf(r.mean.pageEach),
    "footprint.refSpread": spreadOf(r.mean.refEach),
  };
  if (r.readMs !== undefined) m["footprint.readMs"] = r.readMs;
  if (r.width && !("notRead" in r.width)) {
    m["footprint.width"] = rel(r.width.page.width, r.width.ref.width);
    m["footprint.widthPage"] = r.width.page.width;
    m["footprint.widthRef"] = r.width.ref.width;
  }
  return m;
}

/** The footprint law's verdict: (a) and (b), each named in the line; a fail outranks a partial. */
export function footprintVerdict(r: FootprintReading, lim: FootprintLimits): LawResult {
  if ("broken" in r) return { status: "fail", line: `footprint FAIL (the reading throws: ${r.broken})`, measured: {} };
  if ("notRead" in r) return { status: "partial", line: `footprint PARTIAL (${r.notRead})`, measured: {} };
  const parts: LawPart[] = [];
  const where = `over the far third (${r.px} px, rows ${r.rows.top} to ${Math.ceil(r.rows.cut) - 1})`;
  {
    const s = shimmerReading(r.shimmer);
    const e = shimmerExcess(r.shimmer);
    const t = `${where} a half-pixel turn changes the frame by ${round(r.shimmer.x, 4)} levels sideways and ${round(r.shimmer.y, 4)} down, the ${r.ref.scale}x reference by ${round(r.shimmer.refX, 4)} and ${round(r.shimmer.refY, 4)}, so ${round(e.x, 4)} and ${round(e.y, 4)} over the reference`;
    parts.push(s < lim.shimmer ? { tag: "a", status: "pass", text: `${t}, under ${lim.shimmer}` } : { tag: "a", status: "fail", text: `the far part shimmers: ${t}, not under ${lim.shimmer}` });
  }
  {
    const m = rel(r.mean.page, r.mean.ref);
    const mt = `the mean luminance over ${instantsRead(r)} instants is ${round(r.mean.page, 5)} against the ${r.ref.scale}x reference's ${round(r.mean.ref, 5)}, off by ${round(m, 4)}`;
    const mOk = m < lim.mean;
    // The width is information only (header): printed where a sun path is declared, never judged.
    let wt = "";
    if (r.width === null) wt = "";
    else if ("notRead" in r.width) wt = `; the sun's path's width (reported, not judged) is not read: ${r.width.notRead}`;
    else wt = `; the sun's path is ${round(r.width.page.width, 2)} px wide at half height against the reference's ${round(r.width.ref.width, 2)} px, off by ${round(rel(r.width.page.width, r.width.ref.width), 4)} (reported, not judged)`;
    parts.push(mOk ? { tag: "b", status: "pass", text: `${where} ${mt}, under ${lim.mean}${wt}` } : { tag: "b", status: "fail", text: `the far mean departs from the reference (${mt}, not under ${lim.mean})${wt}` });
  }
  return lawVerdict("footprint", parts, footprintMeasured(r), { a: ["footprintShimmer"], b: ["footprintMean"] }, r);
}

/** Rows of the page's frame, top down: from `top`, up to but not with `end`. */
export type Rows = { top: number; end: number };

/** The rows the far third's pixels lie in: the only part of a frame the law reads once it has them. */
export const farRows = (far: FarThird): Rows => ({ top: far.top, end: Math.ceil(far.cut) });

/** A frame `w` x `h` px of `n` values a pixel, 0 outside `rows`: a band's values where the far third's indices look for them. */
export function inFrame(band: ArrayLike<number>, w: number, h: number, rows: Rows, n: number): Float32Array {
  const out = new Float32Array(w * h * n);
  out.set(band, rows.top * w * n);
  return out;
}

/**
 * The linear luminance of `rows` of the open page's frame, box-averaged `k` x `k` down (`rows` counts averaged rows): only
 * those rows are drawn and read, and they are reduced in the page, so a reference frame of REF_SCALE^2 times the pixels
 * sends only the page's frame's worth back. `w` and `h` are the whole averaged frame's; `y` is 0 outside `rows`.
 */
export async function linearLumDown(h: PageHandle, k: number, rows: Rows): Promise<{ w: number; h: number; y: Float32Array }> {
  const r = await h.hookPacked<{ w: number; h: number; y: number[] }>(
    `(() => { const W = innerWidth, k = ${k}, w = Math.floor(W / k), n = ${rows.end - rows.top}; const out = new Float32Array(w * n); const l = __paint.linear(0, ${rows.top * k}, W, n * k); const d = l.data; for (let y = 0; y < n * k; y++) { const row = Math.floor(y / k) * w; for (let x = 0; x < w * k; x++) { const i = (y * W + x) * 4; out[row + Math.floor(x / k)] += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / (k * k); } } return { w, h: Math.floor(innerHeight / k), y: Array.from(out) }; })()`,
  );
  return { w: r.w, h: r.h, y: inFrame(r.y, r.w, r.h, rows, 1) };
}

/** The footprint law's reading on an open page (header). Puts the camera and every light back. */
export async function readFootprint(c: Ctx, scale = REF_SCALE): Promise<FootprintReading> {
  const cam = await lawCamera(c);
  if (cam.kind !== "perspective") return { notRead: "the page does not draw through a perspective camera, so every pixel's footprint is one texel and nothing is filtered" };
  const tStart = Date.now();
  try {
    const [w, h] = await c.h.hook<[number, number]>("[innerWidth, innerHeight]");
    const grid = await c.h.hookPacked<SlotGrid>(`(() => { const { slot, w, h } = ${SHEET_READ}; return { slot, w, h }; })()`);
    const lin = await linearRgba(c, w, h);
    const full = c.th("relight.fullCoverage");
    const far = farThird({ camera: cam, w, h }, grid, (p) => lin[p * 4 + 3]! >= full);
    if (!far || far.px.length < MIN_SET_PX) return { notRead: `the far third holds ${far?.px.length ?? 0} px whose ray meets the plane on a fully covered surface, ${FOOT_ERODE} px inside its slot, under ${MIN_SET_PX}` };
    const lum = new Float32Array(w * h);
    for (let p = 0; p < lum.length; p++) lum[p] = lumAt(lin, p * 4);
    // (a), the page's frames
    const base = await c.h.shot();
    const camX = footShifted(cam, 0.5, 0, h);
    const camY = footShifted(cam, 0, 0.5, h);
    await c.h.hook(`__paint.setCamera(${json(camX)})`);
    const sx = await c.h.shot();
    await c.h.hook(`__paint.setCamera(${json(camY)})`);
    const sy = await c.h.shot();
    await c.h.hook(`__paint.setCamera(${json(cam)})`);
    // (b) over the instants: k = 0 is the law's time (read above); the rest step the open page's time.
    const rows = farRows(far);
    const t0 = c.t ?? RELIGHT_T;
    const instants = footprintInstants(t0);
    const pageEach = [meanOver(lum, far.px)];
    try {
      for (const t of instants.slice(1)) {
        await c.h.hook(`__paint.setTime(${t})`);
        pageEach.push(meanOver((await linearLumDown(c.h, 1, rows)).y, far.px));
      }
    } finally {
      await c.h.hook(`__paint.setTime(${t0})`);
    }
    // (b) and (a)'s reference
    const tRef = Date.now();
    const ref = await reference(c, cam, w, h, scale, far);
    const ms = Date.now() - tRef;
    const shimmer = { x: meanAbsRgb(base, sx, far.px), y: meanAbsRgb(base, sy, far.px), refX: meanAbsRgb(ref.base, ref.x, far.px), refY: meanAbsRgb(ref.base, ref.y, far.px) };
    const refEach = [meanOver(ref.lum, far.px), ...ref.later];
    const avg = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    const mean = { page: avg(pageEach), ref: avg(refEach), instants, pageEach, refEach };
    let width: { page: HalfWidth; ref: HalfWidth } | { notRead: string } | null = null;
    if (c.target.bar?.footprint?.sunPath === true) {
      const pw = halfWidth(columnProfile(lum, w, far.px));
      const rw = halfWidth(columnProfile(ref.lum, w, far.px));
      width = pw && rw ? { page: pw, ref: rw } : { notRead: `the far third's column profile has no rise over its least value (${pw ? "the reference's" : "the page's"})` };
    }
    return { px: far.px.length, rows: { top: far.top, cut: far.cut, bottom: far.bottom }, shimmer, mean, width, ref: { scale, ms }, readMs: Date.now() - tStart };
  } catch (e) {
    return linearReadError(e);
  } finally {
    await c.h.hook(`__paint.setCamera(${json(cam)})`).catch(() => undefined);
    await restore(c);
  }
}

/** The reference's far rows: their linear luminance and their three display frames (unmoved, turned sideways, turned down), each box-averaged down to the page's frame, and the far third's mean at each later instant. */
type Reference = { lum: Float32Array; later: number[]; base: { data: Float32Array }; x: { data: Float32Array }; y: { data: Float32Array } };

/** The reference (header): the page's URL opened at `scale` times the frame, the same scheme, its luminance and display frames box-averaged down, in the far third's rows. */
async function reference(c: Ctx, cam: Perspective, w: number, h: number, scale: number, far: FarThird): Promise<Reference> {
  const rows = farRows(far);
  const dark = await c.h.hook<boolean>("matchMedia('(prefers-color-scheme: dark)').matches");
  const r = await openPage(c.h.url, { width: w * scale, height: h * scale, dpr: 1, dark, readyTimeout: 120_000, hold: true, paints: true });
  try {
    await hideText(r);
    await airLightsOff({ h: r, lights: await r.hook<LightInfo[]>("__paint.lights()") });
    // The law's camera first, so the luminance and the display frames read the same view even where the page's own
    // paint-time camera differs from the one the law read.
    await r.hook(`__paint.setCamera(${json(cam)})`);
    const down = await linearLumDown(r, scale, rows);
    if (down.w !== w || down.h !== h) throw new Error(`footprint: the reference reads ${down.w} x ${down.h} after averaging down, not the page's ${w} x ${h}`);
    const frame = async () => {
      const f = boxDownRgb(await r.shot(undefined, { x: 0, y: rows.top * scale, width: w * scale, height: (rows.end - rows.top) * scale }), scale);
      if (f.w !== w || f.h !== rows.end - rows.top) throw new Error(`footprint: the reference's display frame reads ${f.w} x ${f.h} after averaging down, not the ${w} x ${rows.end - rows.top} of the page's far rows`);
      return { data: inFrame(f.data, w, h, rows, 4) };
    };
    const base = await frame();
    await r.hook(`__paint.setCamera(${json(footShifted(cam, 0.5 * scale, 0, h * scale))})`);
    const x = await frame();
    await r.hook(`__paint.setCamera(${json(footShifted(cam, 0, 0.5 * scale, h * scale))})`);
    const y = await frame();
    // (b)'s later instants (k >= 1): the same open reference stepped with setTime; only the far third's mean is kept.
    await r.hook(`__paint.setCamera(${json(cam)})`);
    const later: number[] = [];
    for (const t of footprintInstants(c.t ?? RELIGHT_T).slice(1)) {
      await r.hook(`__paint.setTime(${t})`);
      later.push(meanOver((await linearLumDown(r, scale, rows)).y, far.px));
    }
    return { lum: down.y, later, base, x, y };
  } finally {
    await r.close();
  }
}

/** The footprint law's limits from the thresholds (the width has none: header). */
export const footprintLimits = (th: (n: ThresholdName) => number): FootprintLimits => ({ shimmer: th("relight.footprintShimmer"), mean: th("relight.footprintMean") });

/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function footprint(c: Ctx): Promise<LawResult> {
  return footprintVerdict(await readFootprint(c), footprintLimits(c.th));
}

/** The footprint law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function footprintSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<FootprintReading> {
  return lawSchemeReading("footprint", target, opts, scheme, readFootprint);
}
