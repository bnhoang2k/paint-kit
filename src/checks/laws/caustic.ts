// The caustic law: light through water draws bright lines that move with the light.
//
// - caustic: on each light through water (`throughWater`) in its turn. The caustic alone is read as the frame with the
//   light's caustic on over the frame with it off (`setLight(i, { caustic: 0 })`: the same light through still
//   water), minus 1, in linear luminance, so the floor's own picture cancels (light on a tone of the picture scales
//   both frames alike) and a caustic painted into the picture reads as nothing. It is read at one exposure that
//   leaves it the pure light concentration c - 1 (caustic fix, 2026-11-14): every other light at level 0 (with any
//   ambient, on / off is k(c - 1) / (a + k) + 1, which moves with the page's light split), the finish's grain at 0
//   (it is added to OKLab lightness, so it does not scale with the light), and the light through water halved from
//   its declared level (at most CAUSTIC_DIMS times) until the finish's knee (KNEE_8BIT, the falloff law's rule)
//   cannot change what the law reads: a clipped line core reads flat, and the brightest 5% then follow the
//   floor's grain and joints instead of the light. The guard judges only the pixels the law reads (`kneeBiases`,
//   Phase 2 Task 4): it halves while a read pixel reaches the knee in its caustic-off frame, or in a caustic-on frame
//   with its c - 1 at or under that frame's cut. The knee only lowers an on frame, so a read pixel clipped above the
//   cut stays above it and the cut and the brightest 5% are exact; a clipped pixel the law does not read (not water,
//   or too dark to divide by) changes nothing. Until Task 4 any clipped water pixel halved the whole read, so bar 05's
//   bright card frame in dark (32 px at the bottom edge) dropped its dark floor under CAUSTIC_DARK. Pixels whose caustic-off frame is under CAUSTIC_DARK linear
//   luminance are left out (a ratio over near-black is noise). Water that absorbs with depth (`absorb`) is read with
//   its absorption off (`setMaterial(i, { absorb: null })` on every slot `__paint.materials()` marks `absorb`, put back
//   by `restore`), as relief sets `gobo: null`: the on and off frames share one path, so absorption cancels in their
//   ratio and only moves pixels under CAUSTIC_DARK (bar 05 in dark kept 15.5% of its water with absorption on, Phase 4
//   Task 13). "Inside the water" is the pixels whose sheet slot is a
//   `water` material (the whole frame when no material is water). It is read at t = 2 and t = 2.5 (`setTime`). Two
//   conditions, both required:
//   (a) the lines move: the brightest 5% of the water's pixels at the two times overlap (intersection over union)
//   under `relight.causticOverlap`. A static caustic (one baked once: the water-static-caustics fault) lights the
//   same pixels in both frames however much the surface moves.
//   (b) the lines are thin: in each frame the concentration, the cut of c - 1 at the brightest 5%, is at least
//   `relight.causticConcentration`. Light is conserved, so 5% of the floor that gets 1 + cut times still water's
//   light is a set of concentrated lines; a soft pool (a floor far nearer than the waves' focus) spreads the same
//   light, and its brightest 5% sit near still water's. This replaced a mean line width (area over skeleton length),
//   which moved with exposure (clipped speckle read thin) and, read unclipped, could not tell soft pools from lines
//   (the 5% mask's width is set by how many cells the net has, not by how sharp they are).
//   A light that adds no caustic at all (the frames on and off are the same) fails both.
import { round } from "../frames.ts";
import { onlyMeasured } from "../measured.ts";
import type { PageHandle, Rgba } from "../harness.ts";
import { type Ctx, firstOf, json, type LawResult, type LightInfo, RELIGHT_T, restore, type RestoreCtx, setMaterial, MIN_SET_PX } from "./ctx.ts";
import { atKnee, linLum } from "./pixels.ts";
import { overlap } from "./sample.ts";
import { SHEET_READ, texelOf } from "./surface.ts";

/** Linear luminance under which a caustic-off pixel is too dark to divide by (8-bit sRGB about 25). */
const CAUSTIC_DARK = 0.01;

/** The caustic law's share of the water's pixels that are its lines (the plan's "brightest 5%"). */
const CAUSTIC_SHARE = 0.05;

/** The caustic law's second frame, seconds after the first (the plan's "frames 0.5 s apart"). */
const CAUSTIC_GAP = 0.5;

/** The most times the light through water is halved to bring its caustic under the knee (to 1/256 of its level). */
const CAUSTIC_DIMS = 8;

/** The caustic alone per pixel: linear luminance on over off, minus 1; NaN where off is under CAUSTIC_DARK. */
export function causticAlone(on: Rgba, off: Rgba): Float32Array {
  const a = linLum(on);
  const b = linLum(off);
  const out = new Float32Array(on.w * on.h);
  for (let p = 0; p < out.length; p++) {
    const d = b(p * 4);
    out[p] = d < CAUSTIC_DARK ? NaN : a(p * 4) / d - 1;
  }
  return out;
}

/** The brightest `share` of the pixels `keep` marks (finite values only), ties included, as a 0/1 mask, and its cut. */
export function brightMask(v: Float32Array, keep: Uint8Array, share = CAUSTIC_SHARE): { mask: Uint8Array; cut: number } {
  const vals: number[] = [];
  for (let p = 0; p < v.length; p++) if (keep[p] && Number.isFinite(v[p]!)) vals.push(v[p]!);
  const mask = new Uint8Array(v.length);
  if (!vals.length) return { mask, cut: NaN };
  const sorted = Float32Array.from(vals).sort();
  const cut = sorted[Math.max(0, Math.floor(sorted.length * (1 - share)))]!;
  for (let p = 0; p < v.length; p++) if (keep[p] && v[p]! >= cut) mask[p] = 1;
  return { mask, cut };
}

/** What the caustic law read: the brightest 5%'s overlap across the two times, each time's concentration, and how many water pixels it read them on. */
export type CausticReading = { overlap: number; concentration: [number, number]; px: number };

/** The caustic law's verdict: both conditions must pass; each failing one is named. Under MIN_SET_PX pixels it is partial. */
export function causticVerdict(r: CausticReading, minConcentration: number, maxOverlap: number, level = 1): LawResult {
  const [c0, c1] = r.concentration;
  const low = Math.min(c0, c1);
  const measured: Record<string, number> = { "caustic.overlap": r.overlap, "caustic.concentration": low, "caustic.level": level, "caustic.px": r.px };
  if (r.px < MIN_SET_PX) return { status: "partial", line: `caustic PARTIAL (${r.px} px of the water are lit enough to read the caustic, under ${MIN_SET_PX})`, measured };
  if (!(c0 > 0) || !(c1 > 0))
    return { status: "fail", line: "caustic FAIL (the light draws no caustic: the frames with its caustic on and off are the same)", measured };
  const facts = `the brightest 5% overlap ${round(r.overlap, 3)} across ${CAUSTIC_GAP} s, concentration ${round(c0, 2)} / ${round(c1, 2)}, read alone at ${round(level, 4)} x its level`;
  const problems: string[] = [];
  if (r.overlap >= maxOverlap) problems.push(`the caustic lines stand still: the brightest 5% at t ${RELIGHT_T} and ${RELIGHT_T + CAUSTIC_GAP} overlap ${round(r.overlap, 3)}, at or over ${maxOverlap}`);
  if (low < minConcentration) problems.push(`the brightest 5% get only ${round(1 + low, 2)} x still water's light (concentration ${round(low, 2)}, under ${minConcentration}): pools of light, not lines`);
  return problems.length ? { status: "fail", line: `caustic FAIL (${problems.join("; ")}; ${facts})`, measured } : onlyMeasured("caustic", { status: "pass", line: `caustic pass (${facts})`, measured }, r);
}


/**
 * True when the finish's knee can change what the caustic law reads (header, caustic; Phase 2 Task 4). Only the
 * pixels the law reads count (`keep`: water, readable in both caustic-off frames). One of them biases the read when it
 * reaches the knee in its caustic-off frame (its ratio is then raised, unbounded), or in a caustic-on frame with its
 * c - 1 at or under that frame's cut. The knee only lowers an on frame, so a pixel clipped above the cut would read
 * above it unclipped too: the cut and the brightest 5% (concentration and overlap) are exact. A clipped pixel the law
 * leaves out changes nothing.
 */
export function kneeBiases(on: [Rgba, Rgba], off: [Rgba, Rgba], v: [Float32Array, Float32Array], keep: Uint8Array): boolean {
  for (const n of [0, 1] as const) {
    const { cut } = brightMask(v[n], keep);
    for (let p = 0; p < keep.length; p++) {
      if (!keep[p]) continue;
      if (atKnee(off[n], p)) return true;
      if (atKnee(on[n], p) && !(v[n][p]! > cut)) return true;
    }
  }
  return false;
}

/** What `readCaustic` took: the caustic alone at the two times, the water's readable pixels, and the light's level. */
export type CausticFrames = { v: [Float32Array, Float32Array]; w: number; h: number; keep: Uint8Array; level: number; clear: boolean };

/**
 * The caustic law's exposure (header, caustic): every light but light `i` off, grain 0, light `i` at `level` x its
 * declared level, or, when `level` is not given, halved from 1 until the knee cannot change what the law reads
 * (`kneeBiases`; `clear` false when it still can at the last level), with every absorbing water slot's `absorb` off.
 * Puts the lights, the grain and those materials back before it returns.
 */
export async function readCaustic(h: PageHandle, lights: LightInfo[], i: number, level?: number): Promise<CausticFrames> {
  const props = lights[i]!.props;
  const declared = (props.caustic as number | undefined) ?? 1;
  const own = (props.level as number | undefined) ?? 1;
  const grain = await h.hook<number>("__paint.grain()");
  const mats = await h.hook<{ id: string; absorb?: true }[]>("__paint.materials()");
  const absorbing = [...mats.entries()].filter(([, m]) => m.absorb).map(([k]) => k);
  const parts: RestoreCtx = { h, lights };
  const waterSlots = new Set([...mats.entries()].filter(([, m]) => m.id === "water").map(([k]) => k));
  const grid = waterSlots.size
    ? await h.hookPacked<{ slot: number[]; coverage: number[]; w: number; h: number }>(SHEET_READ)
    : null;
  try {
    for (const j of lights.keys()) if (j !== i) await h.hook(`__paint.setLight(${j}, { level: 0 })`);
    for (const k of absorbing) await setMaterial(parts, k, { absorb: null });
    await h.hook("__paint.setGrain(0)");
    let water: Uint8Array | null = null;
    const waterOf = (w: number, hh: number) => {
      if (water) return water;
      water = new Uint8Array(w * hh);
      for (let p = 0; p < water.length; p++) {
        if (grid) {
          const g = texelOf(grid, p, w, hh);
          if (!waterSlots.has(grid.slot[g]!) || !(grid.coverage[g]! > 0)) continue;
        }
        water[p] = 1;
      }
      return water;
    };
    // The frames at k x the light's level: caustic on, then off, at both times; the caustic alone and the read pixels.
    const at = async (k: number) => {
      await h.hook(`__paint.setLight(${i}, { level: ${json(own * k)}, caustic: ${json(declared)} })`);
      const on: Rgba[] = [];
      for (const t of [RELIGHT_T, RELIGHT_T + CAUSTIC_GAP]) {
        await h.hook(`__paint.setTime(${t})`);
        on.push(await h.shot());
      }
      await h.hook(`__paint.setLight(${i}, { caustic: 0 })`);
      const off: Rgba[] = [];
      for (const t of [RELIGHT_T, RELIGHT_T + CAUSTIC_GAP]) {
        await h.hook(`__paint.setTime(${t})`);
        off.push(await h.shot());
      }
      const v = [causticAlone(on[0]!, off[0]!), causticAlone(on[1]!, off[1]!)] as [Float32Array, Float32Array];
      const { w, h: hh } = on[0]!;
      const keep = Uint8Array.from(waterOf(w, hh));
      for (let p = 0; p < keep.length; p++) if (!Number.isFinite(v[0][p]!) || !Number.isFinite(v[1][p]!)) keep[p] = 0;
      return { on: on as [Rgba, Rgba], off: off as [Rgba, Rgba], v, w, h: hh, keep };
    };
    let k = level ?? 1;
    let r = await at(k);
    let clear = !kneeBiases(r.on, r.off, r.v, r.keep);
    for (let n = 0; level === undefined && !clear && n < CAUSTIC_DIMS; n++) {
      k /= 2;
      r = await at(k);
      clear = !kneeBiases(r.on, r.off, r.v, r.keep);
    }
    return { v: r.v, w: r.w, h: r.h, keep: r.keep, level: k, clear };
  } finally {
    await h.hook(`__paint.setTime(${RELIGHT_T})`);
    await h.hook(`__paint.setGrain(${json(grain)})`);
    for (const [j, l] of lights.entries()) await h.hook(`__paint.setLight(${j}, ${json(l.props)})`);
    if (parts.partsChanged) await restore(parts);
  }
}

export async function caustic(c: Ctx): Promise<LawResult> {
  const i = firstOf(c, ["throughWater"]);
  if (i < 0) return { status: "partial", line: "caustic PARTIAL (no light through water)", measured: {} };
  const r = await readCaustic(c.h, c.lights, i);
  if (!r.clear) return { status: "partial", line: `caustic PARTIAL (the water reaches the finish's knee even at ${round(r.level, 4)} x the light's level, so the caustic cannot be read)`, measured: {} };
  const ma = brightMask(r.v[0], r.keep);
  const mb = brightMask(r.v[1], r.keep);
  return causticVerdict({ overlap: overlap(ma.mask, mb.mask), concentration: [ma.cut, mb.cut], px: r.keep.reduce((n, v) => n + v, 0) }, c.th("relight.causticConcentration"), c.th("relight.causticOverlap"), r.level);
}
