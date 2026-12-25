// The highlight law's pure verdict and its centroid helpers (moved here from src/checks/relight.ts in Phase 4 Task 25,
// so the sky law's part (c), src/checks/laws/sky.ts, judges the sun's highlight with the same verdict without an import
// cycle: a law in its own file stands on src/checks/laws/ctx.ts, not on relight.ts). relight.ts re-exports every name.
import { round } from "../frames.ts";
import type { Rgba } from "../harness.ts";
import { srgb8ToLinear as srgbToLinear, type LawResult } from "./ctx.ts";

/** A frame's linear luminance at byte offset o (sRGB 8-bit decoded, Rec. 709 weights). */
export const linLum = (fr: Rgba) => (o: number) => 0.2126 * srgbToLinear(fr.data[o]!) + 0.7152 * srgbToLinear(fr.data[o + 1]!) + 0.0722 * srgbToLinear(fr.data[o + 2]!);

/**
 * The highlight's centroid [x, y] in px: the centroid of `on` minus `off` (linear luminance, positive part, as
 * weights), where the two frames differ only by a light's specular term. Null when the light adds no highlight.
 * `keep(pixel index)` limits it to some pixels (one material's slot).
 */
export function specularCentroid(on: Rgba, off: Rgba, keep?: (pixel: number) => boolean): [number, number] | null {
  const a = linLum(on);
  const b = linLum(off);
  let sx = 0;
  let sy = 0;
  let sw = 0;
  for (let y = 0; y < on.h; y++) {
    for (let x = 0; x < on.w; x++) {
      if (keep && !keep(y * on.w + x)) continue;
      const o = (y * on.w + x) * 4;
      const d = a(o) - b(o);
      if (d <= 0) continue;
      sx += d * (x + 0.5);
      sy += d * (y + 0.5);
      sw += d;
    }
  }
  return sw > 0 ? [sx / sw, sy / sw] : null;
}

/**
 * Centroid [x, y] in px of the brightest `share` of the kept pixels (by luminance), ties included; all pixels when
 * `keep` is not given. The 1% default is the spec's (header, highlight (b)). Null when no pixel is kept.
 */
export function brightCentroid(lum: ArrayLike<number>, w: number, h: number, share = 0.01, keep?: (pixel: number) => boolean): [number, number] | null {
  const read: number[] = [];
  for (let p = 0; p < w * h; p++) if (!keep || keep(p)) read.push(lum[p]!);
  if (!read.length) return null;
  const sorted = Float32Array.from(read).sort();
  const cut = sorted[Math.max(0, Math.floor(sorted.length * (1 - share)))]!;
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if ((!keep || keep(p)) && lum[p]! >= cut) {
        sx += x + 0.5;
        sy += y + 0.5;
        n++;
      }
    }
  }
  return [sx / n, sy / n];
}

/** What the highlight law read at the key's two test positions (`dir`: the key's direction there). */
export type HighlightReading = {
  /** The specular difference's centroid at each position, null where the key adds no highlight. */
  specular: [[number, number] | null, [number, number] | null];
  /** The brightest-1% centroid of the key-only frame's fully covered pixels at each position, null with none. */
  bright: [[number, number] | null, [number, number] | null];
  /** How many frame pixels (b) reads: those whose sheet coverage is at least `relight.fullCoverage`. */
  read: number;
  dir: [number[], number[]];
  /** Declaring materials ("id (slot k)") whose slot has pixels on the frame but no specular difference there. */
  dull: string[];
  /** Declaring materials whose slot has no pixels on the frame. */
  offFrame: string[];
  /** Per declaring material on the frame: its own slot's specular and brightest-1% centroids at each position. */
  slots: { name: string; slot: number; specular: [[number, number] | null, [number, number] | null]; bright: [[number, number] | null, [number, number] | null] }[];
};

/** Shift of centroid `a` to `b` along the light's screen motion (its direction's x right, y up; screen y runs down). */
export function shiftAlong(a: [number, number], b: [number, number], d0: number[], d1: number[]): number {
  const mx = d1[0]! - d0[0]!;
  const my = -(d1[1]! - d0[1]!);
  const ml = Math.hypot(mx, my) || 1;
  return ((b[0] - a[0]) * mx + (b[1] - a[1]) * my) / ml;
}

/** The highlight law's verdict: both conditions must pass; each failing one is named. */
export function highlightVerdict(r: HighlightReading, minShift: number, minBright: number): LawResult {
  const problems: string[] = [];
  const measured: Record<string, number> = {};
  const [s0, s1] = r.specular;
  let facts = "";
  if (!s0 || !s1) {
    const where = !s0 && !s1 ? "at either test position" : `at test position ${s0 ? 1 : 0}`;
    problems.push(`the key puts no specular highlight on the frame ${where}: the frames with its specular term on and off are the same`);
    measured["highlight.shift"] = 0;
  } else {
    const shift = shiftAlong(s0, s1, r.dir[0], r.dir[1]);
    measured["highlight.shift"] = shift;
    facts = `the specular highlight's centroid moves ${round(shift, 1)} px`;
    if (shift < minShift) problems.push(`the specular highlight's centroid moves ${round(shift, 1)} px along the light's motion, under ${minShift}`);
  }
  if (r.dull.length && s0 && s1) {
    problems.push(`the key puts no specular highlight on ${r.dull.join(", ")}, which declares the highlight law: any highlight there is painted on`);
    measured["highlight.dull"] = r.dull.length;
  }
  measured["highlight.read"] = r.read;
  // (b) per material slot: each declaring material's own specular shift and brightest-1% shift. (b) is judged in the
  // slot whose own specular highlight moves farthest along the light: there the gloss has the clearest direction, so
  // a brightest part that stays put is painted on. A random drape's own gloss has no direction (cloth.html's denim:
  // -3.2 to 10.2 px), and the brightest 1% of a slot with many peaks jumps between them (its denim: -22.9 to 32.4 px).
  let judged: { name: string; slot: number; shift: number; bright: number } | undefined;
  for (const sl of r.slots ?? []) {
    const [a0, a1] = sl.specular;
    const [c0, c1] = sl.bright;
    const shift = a0 && a1 ? shiftAlong(a0, a1, r.dir[0], r.dir[1]) : NaN;
    const bright = c0 && c1 ? shiftAlong(c0, c1, r.dir[0], r.dir[1]) : NaN;
    if (Number.isFinite(shift)) measured[`highlight.shift.slot${sl.slot}`] = shift;
    if (Number.isFinite(bright)) measured[`highlight.brightShift.slot${sl.slot}`] = bright;
    if (Number.isFinite(shift) && Number.isFinite(bright) && (!judged || shift > judged.shift)) judged = { name: sl.name, slot: sl.slot, shift, bright };
  }
  const [b0, b1] = r.bright;
  if (b0 && b1) measured["highlight.brightShift.frame"] = shiftAlong(b0, b1, r.dir[0], r.dir[1]);
  if (judged) {
    measured["highlight.brightShift"] = judged.bright;
    measured["highlight.brightSlot"] = judged.slot;
    if (judged.bright < minBright) problems.push(`the brightest 1% of ${judged.name} moves ${round(judged.bright, 1)} px along the light's motion, under ${minBright}, while its own specular highlight moves ${round(judged.shift, 1)} px: its brightest part stays put, as a highlight painted into the colour does`);
  }
  if (problems.length) return { status: "fail", line: `highlight FAIL (${problems.join("; ")})`, measured };
  if (!judged) return { status: "partial", line: `highlight PARTIAL (no material that declares the highlight law has fully covered pixels and its own specular highlight at both test positions, so the brightest 1% of its slot cannot be read; ${facts})`, measured };
  const all = `${facts} and the brightest 1% of ${judged.name} ${round(judged.bright, 1)} px along the light's motion, where its own specular highlight moves ${round(judged.shift, 1)} px`;
  if (r.offFrame.length) {
    measured["highlight.offFrame"] = r.offFrame.length;
    return { status: "partial", line: `highlight PARTIAL (${r.offFrame.join(", ")} declares the highlight law but has no pixels on the frame, so its own highlight cannot be read; ${all})`, measured };
  }
  return { status: "pass", line: `highlight pass (${all})`, measured };
}
