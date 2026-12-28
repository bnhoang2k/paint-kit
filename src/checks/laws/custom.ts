// The materials a page wrote itself: what they must declare, and the laws they then answer to.
//
// Custom materials (`customMaterials`): a material the page wrote itself, not made by `materials.*` (`__paint.parts()`
// reports it with `from` null; src/engine/kit.ts). The laws a page declares in bar.json do not cover it, so a blind
// sea page whose own material painted the sun's glitter on, declaring only relief, passed. Now each custom material:
//   (a) must declare at least one law (`Material.laws`), or relight fails: a material the page writes names the laws
//   it obeys (AGENTS.md, section 1);
//   (b) is probed for a specular lobe at the declared light place: the frame with the first key's (else the first
//   lamp's) specular term on and with it off (`setLight(i, { specular: 0 })`), on the material's own slot. Any
//   positive difference there (`specularCentroid` not null, the test the highlight law uses for a declaring slot's
//   own highlight) is a lobe, and a lobe implies the highlight law: the slot is then read by the highlight law as a
//   declaring one, so a highlight that dims in place instead of moving fails it. With no key or lamp, or no pixel of
//   the slot on the frame, the lobe cannot be read and relight is partial;
//   (c) adds its laws, declared and implied, to the laws relight tests, after bar.json's.
// Kit materials are not probed: their laws are the kit's, and bar.json says which of them the page is held to.
// A page whose engine copy has no `__paint.parts()` (one from before it) cannot tell custom from kit, so relight is
// partial and says to run init again. Planted faults: test/faults/relight-custom-glitter (highlight painted on; it
// declares relief only, and passed before), relight-custom-nolaws. Honest page: test/pages/custom-material.html.
// Known gap: the mark is on the object, so a kit material whose `glsl` the page overwrites in place still reads as
// the kit's; only a new object (written or spread) reads as custom.
import type { PageParts } from "../../engine/hook.ts";
import type { Law } from "../../engine/types.ts";
import { PARTS_OLD, PARTS_READ } from "../parts.ts";
import { type Ctx, firstOf, json, KEY_KINDS, type LawMaterial, type LawResult, restore, shot } from "./ctx.ts";
import { specularCentroid } from "./highlight-verdict.ts";
import { readSheet, slotOf, texelOf, uninked } from "./surface.ts";
import { cameraWhy, lawCamera } from "./view.ts";

/** What `customMaterials` found: the materials as the laws read them, the laws it adds, and its own line (none when no custom material). */
export type CustomReading = { mats: LawMaterial[]; laws: Law[]; result: LawResult | null };

/** One custom material as the probe read it: its slot, id, declared laws, and whether the key's specular term lights it (null: not read, and why). */
export type CustomMaterial = { slot: number; id: string; laws: Law[]; lobe: boolean | { notRead: string } };

/**
 * The custom materials' verdict (header, "Custom materials"): (a) a custom material with no laws fails; (b) one whose
 * lobe could not be read is partial. Its laws are what it declares, plus highlight for a lobe. Null when the page has
 * no custom material. `old` is a page whose engine has no `__paint.parts()`.
 */
export function customVerdict(found: CustomMaterial[] | "old"): { laws: Law[]; implied: Map<number, Law[]>; result: LawResult } | null {
  if (found === "old") return { laws: [], implied: new Map(), result: { status: "partial", line: `custom materials PARTIAL (${PARTS_OLD})`, measured: {} } };
  if (!found.length) return null;
  const problems: string[] = [];
  const unread: string[] = [];
  const notes: string[] = [];
  const implied = new Map<number, Law[]>();
  const laws: Law[] = [];
  for (const m of found) {
    const name = `${m.id} (slot ${m.slot})`;
    const own: Law[] = [...m.laws];
    if (!m.laws.length) problems.push(`${name} declares no laws: a material the page writes must name the laws it obeys (AGENTS.md, section 1)`);
    if (m.lobe === true) {
      if (!own.includes("highlight")) {
        own.push("highlight");
        implied.set(m.slot, ["highlight"]);
        notes.push(`${name} has a specular lobe (the key's specular term lights its slot) and does not declare highlight, so the highlight law applies to it`);
      } else notes.push(`${name} has a specular lobe and declares highlight`);
    } else if (m.lobe === false) notes.push(`${name} has no specular lobe`);
    else unread.push(`the specular lobe of ${name} cannot be read: ${m.lobe.notRead}`);
    laws.push(...own);
  }
  const measured: Record<string, number> = { "custom.materials": found.length, "custom.implied": implied.size };
  const facts = [...notes, ...unread].join("; ");
  const tested = `; relight tests ${[...new Set(laws)].join(", ") || "no law"} on them`;
  const result: LawResult = problems.length
    ? { status: "fail", line: `custom materials FAIL (${[...problems, facts].filter(Boolean).join("; ")}${tested})`, measured }
    : unread.length
      ? { status: "partial", line: `custom materials PARTIAL (${facts}${tested})`, measured }
      : { status: "pass", line: `custom materials read (${facts}${tested})`, measured };
  return { laws: [...new Set(laws)], implied, result };
}

/**
 * Finds the page's custom materials (`__paint.parts()`) and probes each for a specular lobe at the declared light
 * place (header, "Custom materials"). Returns the materials with implied laws added, for every law to read.
 */
export async function customMaterials(c: Ctx): Promise<CustomReading | null> {
  const declared = await c.h.hook<LawMaterial[]>("__paint.materials()");
  const parts = await c.h.hook<PageParts | null>(PARTS_READ);
  if (parts === null) return { mats: declared, laws: [], result: customVerdict("old")!.result };
  const slots = parts.materials.flatMap((m, k) => (m.from === null ? [k] : []));
  if (!slots.length) return null;
  const key = firstOf(c, KEY_KINDS);
  const i = key >= 0 ? key : firstOf(c, ["lamp"]);
  let lobeOf: (k: number) => boolean | { notRead: string } = () => ({ notRead: "the page has no key, sun or lamp light whose specular term can be switched off" });
  // The lobe test maps each frame pixel to the sheet texel under it, the ortho way (Task 23): under a camera it is not read.
  const cam = i >= 0 ? await lawCamera(c) : null;
  if (cam && cam.kind !== "ortho") lobeOf = () => ({ notRead: cameraWhy(cam) });
  else if (i >= 0) {
    const grid = await readSheet(c.h);
    const on = await shot(c);
    const specular = (c.lights[i]!.props.specular as number | undefined) ?? 1;
    await c.h.hook(`__paint.setLight(${i}, { specular: 0 })`);
    const off = await shot(c);
    await c.h.hook(`__paint.setLight(${i}, { specular: ${json(specular)} })`);
    await restore(c);
    // Printed ink is print, not the material: light ink over the bare sheet would read as gloss the material does not have.
    const of = (p: number, k: number) => ((t) => slotOf(grid, t) === k && uninked(grid, t))(texelOf(grid, p, on.w, on.h));
    lobeOf = (k) => {
      let any = false;
      for (let p = 0; p < on.w * on.h && !any; p++) any = of(p, k);
      if (!any) return { notRead: "its slot has no pixels without ink on the frame" };
      return specularCentroid(on, off, (p) => of(p, k)) !== null;
    };
  }
  const found = slots.map((k) => ({ slot: k, id: parts.materials[k]!.id, laws: [...parts.materials[k]!.laws], lobe: lobeOf(k) }));
  const v = customVerdict(found)!;
  const mats = declared.map((m, k) => (v.implied.has(k) ? { ...m, laws: [...m.laws, ...v.implied.get(k)!] } : m));
  return { mats, laws: v.laws, result: v.result };
}
