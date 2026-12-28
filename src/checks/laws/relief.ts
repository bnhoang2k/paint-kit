// The relief law: a key that moves changes the light on the sheet's relief.
//
// - relief: the first key light (else the first lamp) is moved between its two test positions, frames A and B; the
//   change relative to the page's own brightness must be above `relight.reliefDiff` (Phase 2 Task 2b, `reliefChange`):
//     change = (sum over pixels and R, G, B of |A - B|) / (sum over pixels and R, G, B of (A + B) / 2),
//   that is the frames' mean absolute RGB difference over their mean RGB brightness, both in 8-bit units, so the
//   ratio has no unit (0 when both frames are black). Shading scales with the colour it falls on, so the raw
//   difference of the same relief shrinks with a dark palette by about the ground's lightness (bar 03 dark: ground
//   OKLCH L 0.95 -> 0.23, raw difference 0.0347 -> 0.0091); the ratio does not. A key is preferred because it lights the
//   whole sheet's relief, where a lamp's moving pool changes the frame even on a flat sheet. Floor: the
//   `sheet()` height range must be above `relight.minRelief`, so a flat sheet cannot pass by having nothing to light.
//   A sea is the one flat sheet that has relief: a page with an ocean field and a sheet at or under that floor reads
//   the sea's own relief instead, the rms slope of its waves over a 16 x 16 grid of one 200 m square at the paint time
//   (laws/sea-slope.ts, `__paint.waterProbe`, a footprint of 1e-4 m), which must be over `relight.minSeaSlope`,
//   moved with the slope the declared wind raises (`seaSlopeFloor`: the limit itself at 10 m/s)
//   (test/faults/sea-flat: a sea with no waves reads 0). The frame change and raw floor below are unchanged.
//   A swatch (`tile.metres`) is judged by the slope light sees, not by its height range: the rms slope of the surface's own
//   normal (laws/surface-slope.ts), over `relight.minSwatchSlope`, with its own frame-change and raw floors. One way out is
//   declared: a page whose every material is plain paint (`materials.matte({ plain })`) skips the law with its reason on the
//   line, and fails it when its slope is over the floor (test/faults/relight-wood-claims-plain). One is read from the page: at
//   detail 0 a surface whose only relief is fine structure is flat by design (`fineReliefOnly`: writing paper).
//   A flat sheet with no ocean field still fails.
//   Raw floor (Task 2b fix round 3, the owner: "Add a raw floor"): the raw change, mean absolute RGB difference / 255,
//   must also be above `relight.reliefRawFloor`. As the frames near black the ratio's denominator nears 0, so a tiny
//   change reads large: mud on a ground of OKLCH L 0.12 reads 0.0167 relative but 0.0008 raw
//   (test/faults/relight-mud-near-black). The pure verdict is `reliefVerdict`.
//   Measured too: `relief.rawDiff` (the old mean absolute difference over 255) and `relief.brightness` (the mean RGB
//   brightness over 255), for the record.
import { plainOf } from "../colour-led.ts";
import { round } from "../frames.ts";
import { onlyMeasured } from "../measured.ts";
import type { Rgba } from "../harness.ts";
import { isSwatchScale } from "../threshold.ts";
import { type Ctx, firstOf, KEY_KINDS, type LawResult, MIN_SET_PX, shot } from "./ctx.ts";
import { readPictureSlope } from "./picture-slope.ts";
import { readOcean, readSeaSlope, seaSlopeFloor } from "./sea-slope.ts";
import { readSurfaceSlope } from "./surface-slope.ts";
import { cameraWhy, frameToPage, lawCamera, type LawView, onSheet } from "./view.ts";

/**
 * The two relief frames' mean absolute RGB difference and mean RGB brightness, each over 255 (0..1): over the whole
 * frame, or over the pixels `only` lists (indices into the frame, rows top down) when it is given (`sheetPixels`).
 */
export function reliefSums(a: Rgba, b: Rgba, only?: Int32Array): { raw: number; brightness: number } {
  let d = 0;
  let sum = 0;
  let n = 0;
  const add = (p: number) => {
    for (let k = 0; k < 3; k++) {
      const x = a.data[p + k]!;
      const y = b.data[p + k]!;
      d += Math.abs(x - y);
      sum += (x + y) / 2;
      n++;
    }
  };
  if (only) for (const i of only) add(i * 4);
  else for (let p = 0; p < a.data.length; p += 4) add(p);
  return n ? { raw: d / (n * 255), brightness: sum / (n * 255) } : { raw: 0, brightness: 0 };
}

/** The relief law's reading: the frames' mean absolute RGB difference over their mean RGB brightness (no unit; 0 when both are black), over `only` when given. */
export function reliefChange(a: Rgba, b: Rgba, only?: Int32Array): number {
  const { raw, brightness } = reliefSums(a, b, only);
  return brightness > 0 ? raw / brightness : 0;
}

/**
 * The frame pixels whose ray meets the sheet (each pixel's centre, view.ts `frameToPage`, then `onSheet`), rows top
 * down: what relief reads under a perspective camera (`CAMERA_MAPS.relief`). Ortho: every pixel.
 */
export function sheetPixels(v: LawView): Int32Array {
  const out: number[] = [];
  for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) if (onSheet(frameToPage(v, [(x + 0.5) / v.w, (y + 0.5) / v.h]))) out.push(y * v.w + x);
  return Int32Array.from(out);
}

export async function relief(c: Ctx): Promise<LawResult> {
  const key = firstOf(c, KEY_KINDS);
  const i = key >= 0 ? key : firstOf(c, ["lamp"]);
  if (i < 0) return { status: "partial", line: "relief PARTIAL (no key, sun or lamp light to move)", measured: {} };
  const sheet = await c.h.hook<{ height: number[] }>("__paint.sheet()");
  const range = Math.max(...sheet.height) - Math.min(...sheet.height);
  // A swatch is judged by the slope light sees, not by how high its sheet stands (laws/surface-slope.ts). A swatch of a
  // picture material reads its picture's slope, as any page of one does.
  const surface = isSwatchScale(c.target.bar) ? await readSurfaceSlope(c) : undefined;
  if (surface === null) return { status: "partial", line: "relief PARTIAL (the surface's normal picture cannot be exported here, so its slope is not read)", measured: {} };
  if (surface !== undefined) {
    const floor = c.th("relight.minSwatchSlope");
    const plain = await plainOf(c.h);
    if (plain) return plainRelief(plain, surface, floor);
    if (surface <= floor) {
      const macro = await fineReliefOnly(c, floor, c.th("relight.minRelief"));
      if (macro) return macro;
    }
  }
  // A flat sheet with an ocean field: the sea's own relief is its waves' slope (laws/sea-slope.ts), read at the page's time.
  const seaSlope = surface === undefined && range <= c.th("relight.minRelief") ? await readSeaSlope(c) : undefined;
  const seaSpeed = seaSlope === undefined ? undefined : (await readOcean(c))?.wind.speed;
  // A flat sheet under a picture material: the material's own slope (laws/picture-slope.ts).
  const pictureSlope = surface === undefined && range <= c.th("relight.minRelief") && seaSlope === undefined ? await readPictureSlope(c) : undefined;
  await c.h.hook(`__paint.moveLight(${i}, 0)`);
  const a = await shot(c);
  await c.h.hook(`__paint.moveLight(${i}, 1)`);
  const b = await shot(c);
  // Under a perspective camera only the pixels whose ray meets the sheet are read (CAMERA_MAPS.relief): a sky pixel has
  // no relief, yet the sun's disc and glow move in it, so the whole frame would pass a sheet whose shading is frozen
  // (test/faults/sun-sheet-fixed). Under the ortho camera and a host camera the whole frame is read, as before.
  const cam = await lawCamera(c);
  const persp = cam.kind === "perspective" ? cam : null;
  const only = persp ? sheetPixels({ camera: persp, w: a.w, h: a.h }) : undefined;
  if (persp && only!.length < MIN_SET_PX)
    return { status: "partial", line: `relief PARTIAL (${cameraWhy(persp)}; only ${only!.length} px of the frame see the sheet, under ${MIN_SET_PX})`, measured: {} };
  const diff = reliefChange(a, b, only);
  const { raw, brightness } = reliefSums(a, b, only);
  const lim = { diff: c.th("relight.reliefDiff"), raw: c.th("relight.reliefRawFloor"), range: c.th("relight.minRelief"), ...(seaSpeed === undefined ? {} : { seaSlope: seaSlopeFloor(c.th("relight.minSeaSlope"), seaSpeed) }), ...(pictureSlope === undefined ? {} : { pictureSlope: c.th("relight.minPictureSlope") }), ...(surface === undefined ? {} : { slope: c.th("relight.minSwatchSlope") }) };
  const r = reliefVerdict({ diff, raw, brightness, range, seaSlope, pictureSlope, slope: surface }, lim, `${c.lights[i]!.id} ${i}`);
  if (!only) return r;
  // The line says what was read: `relief pass (...)` becomes `relief pass (...; read on the N px ...)`.
  return { ...r, line: `${r.line.slice(0, -1)}; read on the ${only.length} px of ${a.w * a.h} whose ray meets the sheet, under a perspective camera)`, measured: { ...r.measured, "relief.sheetPx": only.length } };
}

/**
 * The relief law on a plain-paint swatch (`materials.matte({ plain })`): the one declared way out of it. The paint's true-size
 * structure is under what the picture can hold, so its slope is not judged; the law skips with the page's reason. A page that
 * claims it and has a slope over the floor fails: its relief is real, and the claim would only dodge the law.
 */
export function plainRelief(reasons: readonly string[], slope: number, floor: number): LawResult {
  const measured = { "relief.plain": 1, "relief.slope": slope };
  if (slope > floor) return { status: "fail", line: `relief FAIL (the page claims plain but has structure: the surface's rms slope ${round(slope, 5)}, over ${floor}; claimed: ${reasons.join(" / ")})`, measured };
  return { status: "skip", line: `relief skip (plain paint: ${reasons.join(" / ")}; the surface's rms slope ${round(slope, 5)}, at or under ${floor})`, measured };
}

/**
 * A swatch that reads flat at detail 0 because all its relief is fine structure, which the dial takes away by design (writing
 * paper is its fibre and nothing else): the law skips there, and the page is held to it at its own detail. Told from the page
 * itself, not from a claim: at its own detail its slope is over the floor and its sheet has no macro relief (height range at or
 * under `minRelief`). Null for any other page: a plaster whose lumps vanish at detail 0 stays a failure.
 */
async function fineReliefOnly(c: Ctx, floor: number, minRelief: number): Promise<LawResult | null> {
  const declared = c.target.bar?.detail ?? 0;
  if (declared <= 0 || (await c.h.hook<number>("__paint.detail()")) !== 0) return null;
  await c.h.hook(`__paint.setDetail(${declared})`);
  const sheet = await c.h.hook<{ height: number[] }>("__paint.sheet()");
  const range = Math.max(...sheet.height) - Math.min(...sheet.height);
  const slope = await readSurfaceSlope(c);
  await c.h.hook("__paint.setDetail(0)");
  if (typeof slope !== "number" || slope <= floor || range > minRelief) return null;
  return {
    status: "skip",
    line: `relief skip (all the surface's relief is fine structure, which detail 0 takes away: at its own detail ${declared} its rms slope is ${round(slope, 5)}, over ${floor}, on a sheet height range of ${round(range, 5)}, at or under ${minRelief})`,
    measured: { "relief.fineOnly": 1, "relief.ownSlope": slope },
  };
}

/**
 * `seaSlope`: the sea's rms slope (laws/sea-slope.ts), read only where the sheet is flat. `undefined` for no ocean field
 * (or a sheet with relief), `null` for an ocean the probe cannot read: both leave the flat-sheet rule as it was.
 */
export type ReliefReading = { diff: number; raw: number; brightness: number; range: number; seaSlope?: number | null | undefined; pictureSlope?: number | null | undefined; slope?: number | undefined };

/** The relief law's verdict from its reading: height range over `range`, relative change over `diff`, raw change over `raw`. */
export function reliefVerdict(r: ReliefReading, lim: { diff: number; raw: number; range: number; seaSlope?: number; pictureSlope?: number; slope?: number }, mover = "the light"): LawResult {
  const measured: Record<string, number> = { "relief.diff": r.diff, "relief.rawDiff": r.raw, "relief.brightness": r.brightness, "relief.heightRange": r.range };
  // A swatch: the slope of its own normal (laws/surface-slope.ts), whatever its height range.
  const own = r.slope !== undefined && lim.slope !== undefined ? { slope: r.slope, floor: lim.slope } : null;
  if (own) measured["relief.slope"] = own.slope;
  // A flat sheet under an ocean whose waves have slope has relief, the sea's (Phase 4 Task 4b, laws/sea-slope.ts).
  const sea = r.range <= lim.range && typeof r.seaSlope === "number" && lim.seaSlope !== undefined;
  if (sea) measured["relief.seaSlope"] = r.seaSlope as number;
  // A flat sheet under a picture material has relief where its normal picture does (laws/picture-slope.ts).
  const pic = !sea && r.range <= lim.range && typeof r.pictureSlope === "number" && lim.pictureSlope !== undefined;
  if (pic) measured["relief.pictureSlope"] = r.pictureSlope as number;
  const facts = `moving ${mover} changes the frame by ${round(r.diff)} of its brightness (raw change ${round(r.raw, 5)}), ${own ? `the surface's rms slope ${round(own.slope, 5)}, over ${own.floor}` : sea ? `sheet height range ${round(r.range, 5)} but the sea's rms slope ${round(r.seaSlope as number, 5)}` : pic ? `sheet height range ${round(r.range, 5)} but the picture's rms slope ${round(r.pictureSlope as number, 5)}` : `sheet height range ${round(r.range, 5)}`}`;
  const problems: string[] = [];
  if (own) {
    if (own.slope <= own.floor) problems.push(`the surface is flat: rms slope ${round(own.slope, 5)}, at or under ${own.floor}`);
  } else if (sea) {
    if ((r.seaSlope as number) <= (lim.seaSlope as number)) problems.push(`the sea is flat: rms slope ${round(r.seaSlope as number, 5)}, at or under ${round(lim.seaSlope as number, 5)}`);
  } else if (pic) {
    if ((r.pictureSlope as number) <= (lim.pictureSlope as number)) problems.push(`the picture's normal is flat: rms slope ${round(r.pictureSlope as number, 5)}, at or under ${lim.pictureSlope}`);
  } else if (r.range <= lim.range) problems.push(`the sheet is flat: height range ${round(r.range, 5)}, at or under the floor ${lim.range}${r.seaSlope === null ? " (an ocean field the probe cannot read: no float render targets)" : r.pictureSlope === null ? " (a picture material the export cannot read: no float render targets, or a field that does not repeat without exportRepeat: false)" : ""}`);
  if (r.diff <= lim.diff) problems.push(`moving the light changes the frame by ${round(r.diff)}, at or under ${lim.diff} (mean RGB change ${round(r.raw)} over mean RGB brightness ${round(r.brightness)})`);
  if (r.raw <= lim.raw) problems.push(`raw change ${round(r.raw, 5)}, at or under the floor ${lim.raw}: the frames are so dark (mean RGB brightness ${round(r.brightness)}) that the relative change of ${round(r.diff)} is not shading`);
  return problems.length ? { status: "fail", line: `relief FAIL (${problems.join("; ")})`, measured } : onlyMeasured("relief", { status: "pass", line: `relief pass (${facts})`, measured }, r);
}
