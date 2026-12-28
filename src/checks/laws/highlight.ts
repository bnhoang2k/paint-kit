// The highlight law: the gloss moves with the key. The verdict is in highlight-verdict.ts, which the sky law uses too.
//
// - highlight: every other light is switched off, then the key light is moved between its test positions. Two
//   conditions, both required, each read along the light's screen motion:
//   (a) the specular shift. At each position the highlight alone is read as the frame with the key's specular term
//   on minus the frame with it off (`setLight(i, { specular: 0 })`): the centroid of that difference (linear
//   luminance, positive part, weighted) must move by at least `relight.highlightShift` px. Diffuse shading is in
//   both frames and cancels, so a domed shape lit without gloss gives no difference (cloth-gloss-off), and a lobe
//   that ignores the light's motion gives no shift (cloth-spec-frozen). Each material that declares the law
//   (`__paint.materials()`, by slot) must also show a specular term in its own slot at both positions, or the law
//   fails for it: otherwise one real gloss on the page (cloth.html's denim) would carry a material whose highlight
//   is painted on (the zipper of cloth-sheen-static). A declaring material with no pixels on the frame cannot be
//   read, so the law is partial for it, not failed. The shift is read on the whole frame, not per material: on a
//   random drape no fold is nearer the light than another, so a cloth's own highlight has no direction to move in
//   (cloth.html's denim alone: -3.2 to 10.2 px over seeds 1 to 3), while a convex carrier's does (its zipper alone:
//   19.8 to 21.1 px).
//   (b) the brightest-1% shift, per material slot (Phase 2 Task 3). For each material that declares the law, its own
//   specular centroid (as in (a), on its slot) and the centroid of the brightest 1% of its slot's fully covered pixels
//   in the key-only frame (specular on) are read at both positions. (b) is judged in the declaring slot whose own
//   specular highlight moves farthest along the light: its brightest 1% must move by at least `relight.brightShift`
//   px. There the gloss has the clearest direction, so a brightest part that stays put is painted on. Fully covered
//   means sheet coverage at least `relight.fullCoverage` (frame pixels map to sheet texels as the slots do): the bare
//   ground (coverage 0) is drawn unlit and cannot carry a highlight, an edge pixel mixes the ground in, and a ground
//   brighter than the lit surface would tie at the top and stand still (bar 06, test/pages/islands.html). With no
//   declaring slot that reads both centroids at both positions, (b) cannot be read and the law is partial.
//   Why per slot: a highlight painted into the colour is the same in both frames of (a) and cancels there, so real
//   gloss elsewhere carries a static painted streak past (a) (cloth-painted-streak). On the whole frame the brightest
//   1% mixes the static streak with the moving real gloss and diffuse shading, which dilute its shift by seed
//   (3.7 / 6.5 / 7.6 px light, seeds 1 / 2 / 3), so the old whole-frame (b) caught it at seed 1 only. In its own slot
//   the streak leads: -9.7 to 6.9 px over seeds 1 to 3, light and dark, against cloth.html's sheen 13.4 to 24.3. Why
//   not every declaring slot: a random drape's brightest 1% jumps between its folds (cloth.html's denim -22.9 to
//   32.4 px; bar 02's tape -49.2 to 192.6), whatever its gloss does. The whole frame's shift is still measured
//   (`highlight.brightShift.frame`), for the record. A streak painted on a slot that is not the most directional
//   gloss on the page passes (b). (b) alone passed cloth.html with all gloss off, as it tracked the domed band's
//   diffuse shading, so neither condition replaces the other.
//   Printed ink is left out of (a) and (b) (the owner's ruling, 2026-11-25): a pixel whose sheet texel has any ink, as
//   falloff leaves out inked points. Ink is print, not gloss: bar 10's light ink on foil in the dark scheme was the
//   brightest 1% of its slot and stood still (-0.5 px), so (b) read the card's text as a painted-on highlight. Ink that
//   moves with the key cannot carry a frozen gloss past (b) either (test/faults/relight-ink-follows-key).
//   Gratings (the owner's ruling, 2026-11-25: make the law right for every material that declares it). The law is
//   about a highlight placed by the mirror direction: a lobe around h = normalize(l + v), so where the relief turns
//   the normal toward h, and that place moves toward the light as h does. A reflection grating places its shine by
//   the grating equation instead, d (sin theta_i + sin theta_m) = m lambda (Palmer and Loewen, Diffraction Grating
//   Handbook, 6th ed., 2005, eq. 2-1; Stam, "Diffraction Shaders", SIGGRAPH 1999): with the eye fixed, a point shows
//   wavelength d |X.(l + v)| / m, set by the groove direction X there and not by its place, so on a flat card the
//   shine sits where the groove pattern meets that condition, and a key move shifts it along the pattern, toward the
//   light or away (bar 10 seed 2: -7.3 px). So on a material with `grating` that declares iridescence, every pixel
//   with grooves (sheet direction length above 0) is left out here, as ink is, and the iridescence law reads it (its
//   (a) still fails a shine frozen when the key moves: test/faults/relight-10-foil-frozen). Grooveless foil is gloss
//   and stays in. When every declaring material is grooved on all its pixels the law reads skip, not partial.
//   Known gap: the law needs relief to place a highlight; a flat gloss under a distant key and the fixed eye lights
//   evenly and fails (a), as a physical mirror would. No bar has one.
//   The 1% share is the spec's own measure for the highlight law ("the centroid of the brightest 1% of the surface's
//   pixels"), not derived from any page; here it is 1% of one slot's fully covered pixels.
import { luminance } from "../image.ts";
import { type Ctx, firstOf, json, KEY_KINDS, type LawResult, type LightInfo, materialsOf, shot } from "./ctx.ts";
import { brightCentroid, type HighlightReading, highlightVerdict, specularCentroid } from "./highlight-verdict.ts";
import { readSheet, texelOf } from "./surface.ts";

export async function highlight(c: Ctx): Promise<LawResult> {
  const i = firstOf(c, KEY_KINDS);
  if (i < 0) return { status: "partial", line: "highlight PARTIAL (no key or sun light to move)", measured: {} };
  // Only the key lights the frame while the highlight is measured; restore() puts the others back.
  for (const j of c.lights.keys()) if (j !== i) await c.h.hook(`__paint.setLight(${j}, { level: 0 })`);
  const declared = (c.lights[i]!.props.specular as number | undefined) ?? 1;
  // The materials that declare the law, by slot, and the sheet's slot, coverage and ink under each frame pixel, at the
  // sheet's resolution, rows top down. Slots do not move with the light, but a page may redraw its ink when a light
  // moves, so a page with ink is read again at the second position and ink is left out where it is drawn there.
  const mats = await materialsOf(c);
  const glossy = [...mats.entries()].filter(([, m]) => m.laws.includes("highlight"));
  type Grid = { slot: number[]; coverage: number[]; ink: number[]; dir?: [number, number][]; w: number; h: number };
  // A grating's shine is placed by its grooves, not by the mirror direction (header, highlight, "Gratings"): on a
  // grating material that declares iridescence, a pixel with grooves (direction length above 0) is the iridescence
  // law's to read and is left out here, as ink is. A grating that does not declare iridescence is read here as gloss.
  const groovedSlots = new Set(mats.flatMap((m, k) => (m.grating && m.laws.includes("iridescence") ? [k] : [])));
  const readGrid = () => readSheet(c.h);
  const full = c.th("relight.fullCoverage");
  /**
   * One position's masks. Printed ink is print, not gloss: a pixel whose texel has any ink is left out of (a) and
   * (b), as falloff leaves out inked points; its slot reads -1, so no material's reading and no frame-wide reading
   * sees it. (b) reads only fully covered pixels, as the bare ground (coverage 0) is drawn unlit and cannot carry a
   * highlight, and an edge pixel mixes the ground into the surface's colour.
   */
  const masks = (grid: Grid, fw: number, fh: number) => {
    const texel = (p: number) => texelOf(grid, p, fw, fh);
    const slot = new Int32Array(fw * fh);
    const covered = new Uint8Array(fw * fh);
    const inked = new Uint8Array(fw * fh);
    for (let p = 0; p < slot.length; p++) {
      const k = texel(p);
      const d = grid.dir?.[k];
      const grooved = groovedSlots.has(grid.slot[k]!) && d !== undefined && Math.hypot(d[0], d[1]) > 0;
      if (grooved) grooves.add(grid.slot[k]!);
      inked[p] = grid.ink[k]! > 0 || grooved ? 1 : 0;
      slot[p] = inked[p] ? -1 : grid.slot[k]!;
      covered[p] = !inked[p] && grid.coverage[k]! >= full ? 1 : 0;
    }
    return { slot, covered, inked };
  };
  let read = 0;
  let grid: Grid | undefined;
  /** Grating slots that had grooved pixels on the frame (left out). */
  const grooves = new Set<number>();
  const name = ([k, m]: [number, { id: string }]) => `${m.id} (slot ${k})`;
  let onFrame: Set<number> | undefined;
  const at = async (step: 0 | 1) => {
    await c.h.hook(`__paint.moveLight(${i}, ${step})`);
    const on = await shot(c);
    await c.h.hook(`__paint.setLight(${i}, { specular: 0 })`);
    const off = await shot(c);
    // restore() resets the declared props, which may not name `specular`, so it is put back here.
    await c.h.hook(`__paint.setLight(${i}, { specular: ${json(declared)} })`);
    const dir = (await c.h.hook<LightInfo[]>("__paint.lights()"))[i]!.props.dir as number[];
    // The sheet is read at the first position, and again at the second only on a page with ink there (a full-size
    // read is slow, and slots and coverage do not move with the light). Known gap: ink that appears only after the
    // key moves is not left out.
    if (!grid || grid.ink.some((v) => v > 0)) grid = await readGrid();
    const { slot, covered: cov, inked } = masks(grid, on.w, on.h);
    if (!onFrame) {
      onFrame = new Set<number>();
      if (glossy.length) for (let p = 0; p < on.w * on.h; p++) onFrame.add(slot[p]!);
      read = cov.reduce((n, v) => n + v, 0);
    }
    const shown = glossy.filter(([k]) => onFrame!.has(k));
    // A material on the frame shows no highlight when its slot has no specular difference.
    const dull = shown.filter(([k]) => !specularCentroid(on, off, (p) => slot[p] === k)).map(name);
    const lum = luminance(on);
    const slots = shown.map(([k, m]) => ({
      name: name([k, m]),
      slot: k,
      px: slot.reduce((n, v, p) => n + (v === k ? cov[p]! : 0), 0),
      specular: specularCentroid(on, off, (p) => slot[p] === k),
      bright: brightCentroid(lum, on.w, on.h, 0.01, (p) => cov[p] === 1 && slot[p] === k),
    }));
    return { specular: specularCentroid(on, off, (p) => inked[p] === 0), bright: brightCentroid(lum, on.w, on.h, 0.01, (p) => cov[p] === 1), dir, dull, slots };
  };
  const p0 = await at(0);
  const p1 = await at(1);
  // Every declaring material is a grating whose grooves cover all of it on the frame: nothing here is gloss placed by
  // the mirror direction, so the law does not apply; the iridescence law reads the grooves' shine.
  const placedByGrooves = glossy.filter(([k]) => grooves.has(k) && !onFrame!.has(k));
  if (glossy.length && placedByGrooves.length === glossy.length)
    return { status: "skip", line: `highlight skip (${placedByGrooves.map(name).join(", ")} shows a grating's shine on every pixel, which its grooves place, not the mirror direction; the iridescence law reads it)`, measured: { "highlight.grooved": placedByGrooves.length } };
  const offFrame = glossy.filter(([k]) => !onFrame!.has(k) && !grooves.has(k)).map(name);
  const slots = p0.slots.map((a, j) => ({ name: a.name, slot: a.slot, px: Math.min(a.px, p1.slots[j]!.px), specular: [a.specular, p1.slots[j]!.specular] as HighlightReading["bright"], bright: [a.bright, p1.slots[j]!.bright] as HighlightReading["bright"] }));
  return highlightVerdict(
    { specular: [p0.specular, p1.specular], bright: [p0.bright, p1.bright], read, dir: [p0.dir, p1.dir], dull: [...new Set([...p0.dull, ...p1.dull])], offFrame, slots },
    c.th("relight.highlightShift"),
    c.th("relight.brightShift"),
  );
}
