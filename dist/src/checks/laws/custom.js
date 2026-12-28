import { PARTS_OLD, PARTS_READ } from "../parts.js";
import { firstOf, json, KEY_KINDS, restore, shot } from "./ctx.js";
import { specularCentroid } from "./highlight-verdict.js";
import { readSheet, slotOf, texelOf, uninked } from "./surface.js";
import { cameraWhy, lawCamera } from "./view.js";
/**
 * The custom materials' verdict (header, "Custom materials"): (a) a custom material with no laws fails; (b) one whose
 * lobe could not be read is partial. Its laws are what it declares, plus highlight for a lobe. Null when the page has
 * no custom material. `old` is a page whose engine has no `__paint.parts()`.
 */
export function customVerdict(found) {
    if (found === "old")
        return { laws: [], implied: new Map(), result: { status: "partial", line: `custom materials PARTIAL (${PARTS_OLD})`, measured: {} } };
    if (!found.length)
        return null;
    const problems = [];
    const unread = [];
    const notes = [];
    const implied = new Map();
    const laws = [];
    for (const m of found) {
        const name = `${m.id} (slot ${m.slot})`;
        const own = [...m.laws];
        if (!m.laws.length)
            problems.push(`${name} declares no laws: a material the page writes must name the laws it obeys (AGENTS.md, section 1)`);
        if (m.lobe === true) {
            if (!own.includes("highlight")) {
                own.push("highlight");
                implied.set(m.slot, ["highlight"]);
                notes.push(`${name} has a specular lobe (the key's specular term lights its slot) and does not declare highlight, so the highlight law applies to it`);
            }
            else
                notes.push(`${name} has a specular lobe and declares highlight`);
        }
        else if (m.lobe === false)
            notes.push(`${name} has no specular lobe`);
        else
            unread.push(`the specular lobe of ${name} cannot be read: ${m.lobe.notRead}`);
        laws.push(...own);
    }
    const measured = { "custom.materials": found.length, "custom.implied": implied.size };
    const facts = [...notes, ...unread].join("; ");
    const tested = `; relight tests ${[...new Set(laws)].join(", ") || "no law"} on them`;
    const result = problems.length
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
export async function customMaterials(c) {
    const declared = await c.h.hook("__paint.materials()");
    const parts = await c.h.hook(PARTS_READ);
    if (parts === null)
        return { mats: declared, laws: [], result: customVerdict("old").result };
    const slots = parts.materials.flatMap((m, k) => (m.from === null ? [k] : []));
    if (!slots.length)
        return null;
    const key = firstOf(c, KEY_KINDS);
    const i = key >= 0 ? key : firstOf(c, ["lamp"]);
    let lobeOf = () => ({ notRead: "the page has no key, sun or lamp light whose specular term can be switched off" });
    // The lobe test maps each frame pixel to the sheet texel under it, the ortho way (Task 23): under a camera it is not read.
    const cam = i >= 0 ? await lawCamera(c) : null;
    if (cam && cam.kind !== "ortho")
        lobeOf = () => ({ notRead: cameraWhy(cam) });
    else if (i >= 0) {
        const grid = await readSheet(c.h);
        const on = await shot(c);
        const specular = c.lights[i].props.specular ?? 1;
        await c.h.hook(`__paint.setLight(${i}, { specular: 0 })`);
        const off = await shot(c);
        await c.h.hook(`__paint.setLight(${i}, { specular: ${json(specular)} })`);
        await restore(c);
        // Printed ink is print, not the material: light ink over the bare sheet would read as gloss the material does not have.
        const of = (p, k) => ((t) => slotOf(grid, t) === k && uninked(grid, t))(texelOf(grid, p, on.w, on.h));
        lobeOf = (k) => {
            let any = false;
            for (let p = 0; p < on.w * on.h && !any; p++)
                any = of(p, k);
            if (!any)
                return { notRead: "its slot has no pixels without ink on the frame" };
            return specularCentroid(on, off, (p) => of(p, k)) !== null;
        };
    }
    const found = slots.map((k) => ({ slot: k, id: parts.materials[k].id, laws: [...parts.materials[k].laws], lobe: lobeOf(k) }));
    const v = customVerdict(found);
    const mats = declared.map((m, k) => (v.implied.has(k) ? { ...m, laws: [...m.laws, ...v.implied.get(k)] } : m));
    return { mats, laws: v.laws, result: v.result };
}
