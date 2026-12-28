import { hasHook, open } from "./frames.js";
/** The hook call that reads the report; null from an engine copy older than `__paint.parts()`. */
export const PARTS_READ = "typeof __paint.parts === 'function' ? __paint.parts() : null";
/** Said when the page's engine has no `__paint.parts()`: an engine copy from before it, which init refreshes. */
export const PARTS_OLD = "the page's engine has no __paint.parts(), so it is older than this kit: run paint-kit init again to refresh the copy";
/** Kit factory names in first-seen order, a repeated one as "name x n". */
function kitNames(names) {
    const counts = new Map();
    for (const n of names)
        counts.set(n, (counts.get(n) ?? 0) + 1);
    return [...counts].map(([n, k]) => (k > 1 ? `${n} x ${k}` : n));
}
const lawsText = (laws) => (laws.length ? `declares ${laws.join(", ")}` : "declares no laws");
/** The custom parts, each named with where it sits: "material sea (slot 0, declares no laws)". */
export function customParts(p) {
    return [
        ...p.fields.flatMap((f, i) => (f.from === null ? [`field ${i} (kind ${f.id})`] : [])),
        ...p.materials.flatMap((m, k) => (m.from === null ? [`material ${m.id} (slot ${k}, ${lawsText(m.laws)})`] : [])),
        ...p.lights.flatMap((l, i) => (l.from === null ? [`light ${l.id} (index ${i})`] : [])),
    ];
}
/** The kit factories that made the page's parts, in first-seen order, a repeated one as "name x n". */
function kitParts(p) {
    return kitNames([...p.fields, ...p.materials, ...p.lights].flatMap((x) => (x.from === null ? [] : [x.from])));
}
/** The gate's parts line (no status word): the kit's parts, then the custom ones. */
export function partsLine(p) {
    if (p === null)
        return `parts: not read: ${PARTS_OLD}`;
    const kit = kitParts(p);
    const custom = customParts(p);
    return `parts: from the kit ${kit.length ? kit.join(", ") : "nothing"}; custom ${custom.length ? custom.join(", ") : "none"}`;
}
const NO_HOOK = "the page has no window.__paint hook";
/** What `readParts` returns for a page with no `window.__paint`. */
const NO_HOOK_READ = "no hook";
/** Opens the page once (light scheme, the given seed) and reads its parts: `"no hook"` when it has no `__paint`. */
async function readParts(target, opts) {
    const h = await open(target, opts, { t: 1 });
    try {
        if (!(await hasHook(h)))
            return NO_HOOK_READ;
        return await h.hook(PARTS_READ);
    }
    finally {
        await h.close();
    }
}
/** Opens the page once (light scheme, the given seed) and returns its parts line, which says so when it cannot read it. */
export async function pagePartsLine(target, opts) {
    const p = await readParts(target, opts);
    return p === NO_HOOK_READ ? `parts: not read: ${NO_HOOK}` : partsLine(p);
}
/**
 * The `parts` verdict on a kit-only bar's report: pass when every part came from the kit (the line names them, as
 * `partsLine` does), fail when any is custom (the line names each, with `customParts`' text), partial with `PARTS_OLD`
 * when the engine cannot report its parts or reports none, and partial with the no-hook reason when the page has no `__paint`
 * (`"no hook"`, what `readParts` returns). `measured`: how many parts are from the kit and how many are custom.
 */
export function partsVerdict(p) {
    if (p === NO_HOOK_READ)
        return { name: "parts", status: "partial", line: `parts: not read: ${NO_HOOK}`, measured: {} };
    if (p === null)
        return { name: "parts", status: "partial", line: `parts: not read: ${PARTS_OLD}`, measured: {} };
    const kit = kitParts(p);
    const custom = customParts(p);
    const measured = { kit: [...p.fields, ...p.materials, ...p.lights].length - custom.length, custom: custom.length };
    if (custom.length > 0) {
        const count = custom.length === 1 ? "1 part is" : `${custom.length} parts are`;
        return { name: "parts", status: "fail", line: `parts: the bar sets kitOnly, but ${count} custom: ${custom.join(", ")}`, measured };
    }
    if (!kit.length)
        return { name: "parts", status: "partial", line: "parts: the page reports no part at all, so none can be from the kit", measured };
    return { name: "parts", status: "pass", line: `parts: every part is from the kit: ${kit.join(", ")}`, measured };
}
/** Whether `parts` runs: only on a bar whose bar.json sets `kitOnly: true`. Every other page skips with the reason. */
export const applies = async (target) => (target.bar?.kitOnly === true ? true : { skip: "the bar does not set kitOnly" });
/** The `parts` check: reads the page's parts once at the run's seed (see the header: not per view, not per scheme). */
export async function check(target, opts) {
    return partsVerdict(await readParts(target, opts));
}
