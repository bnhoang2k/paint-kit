import { joinSchemes, worst } from "./combine.js";
import { hasHook, hideText, open } from "./frames.js";
import { absorb } from "./laws/absorb.js";
import { bounce } from "./laws/bounce.js";
import { burn } from "./laws/burn.js";
import { caustic } from "./laws/caustic.js";
import { conserve } from "./laws/conserve.js";
import { airRule, allOf, eachLight, KEY_KINDS, RELIGHT_T, restore, tintLights } from "./laws/ctx.js";
import { customMaterials } from "./laws/custom.js";
import { falloff } from "./laws/falloff.js";
import { fill } from "./laws/fill.js";
import { footprint as footprintLaw } from "./laws/footprint.js";
import { gobo } from "./laws/gobo.js";
import { halo } from "./laws/halo.js";
import { haze } from "./laws/haze.js";
import { headroom } from "./laws/headroom.js";
import { highlight } from "./laws/highlight.js";
import { iridescence } from "./laws/iridescence.js";
import { mirror } from "./laws/mirror.js";
import { ocean } from "./laws/ocean.js";
import { reflect } from "./laws/reflect.js";
import { relief } from "./laws/relief.js";
import { shadow } from "./laws/shadow.js";
import { highlightFromSky, sky } from "./laws/sky.js";
import { tint } from "./laws/tint.js";
import { transmit } from "./laws/transmit.js";
import { cameraVerdict, lawCamera, needsVerdict } from "./laws/view.js";
import { threshold } from "./threshold.js";
import { SCHEMES } from "./types.js";
const NAME = "relight";
/**
 * Every law's reading by name, before its camera rule and the air rule. Exported for the direct path's test of the air
 * rule (a law read through ctx.ts `lawSchemeReading`, Task 29 ruling 0); the gate reads `LAWS`.
 */
export const READS = { relief, falloff, highlight, tint, caustic, transmit, shadow, iridescence, burn, fill, bounce, gobo, absorb, mirror, headroom, sky, haze, halo, footprint: footprintLaw, reflect, ocean, conserve };
/** The keys that declare a highlight: one with `specular: 0` (a soft fill) gives none, so it is read only when there is no other. */
function glossKeys(c) {
    const keys = allOf(c, KEY_KINDS);
    const gloss = keys.filter((i) => c.lights[i].props["specular"] !== 0);
    return gloss.length ? gloss : keys;
}
/**
 * The laws that read one light at a time, with the lights each must hold for (`eachLight`). Transmit and halo take every
 * light themselves; fill, bounce, gobo and shadow read what one light does to another's, so they name their own.
 */
const TURNS = {
    falloff: (c) => allOf(c, ["lamp"]),
    highlight: glossKeys,
    iridescence: glossKeys,
    caustic: (c) => allOf(c, ["throughWater"]),
    tint: tintLights,
};
export const CAMERA_MAPS = {
    relief: { sheet: "the frame pixels whose ray meets the sheet (relief has nothing to light in the sky, where the sun's disc and glow move)" },
    headroom: null,
    falloff: "mapped",
    tint: "mapped",
    shadow: "mapped",
    mirror: "mapped",
    highlight: { maps: "each frame pixel to the sheet texel under it (the material slot, coverage and ink the highlight is read on)", deferTo: "sky" },
    caustic: { maps: "each frame pixel to the sheet texel under it (the slot and coverage of the water the caustic is read on)" },
    transmit: { maps: "each frame pixel to the sheet texel under it (the glass and paper slots) and each light's place on the page" },
    iridescence: { maps: "each frame pixel to the sheet texel under it (the grooves, the film and the slots the shift is read on)" },
    burn: { maps: "each frame pixel to the sheet texel under it (the burned share and the front the scorch and ember are read by)" },
    fill: { maps: "each frame pixel to the sheet texel under it (the height whose normal the fill is read against)" },
    bounce: { maps: "each frame pixel to the sheet texel under it (the height whose normal the bounce is read against)" },
    gobo: { maps: "each frame pixel to the sheet texel under it (the slot and coverage the pattern's slide is read on)" },
    absorb: { maps: "each depth grid point to the frame pixel at its centre (the depth the absorption is fitted on)" },
    sky: { needs: "rays that miss the sheet's plane (the visible sky above the horizon)" },
    haze: { needs: "rays whose distance to the plane differs from pixel to pixel (the haze fades by distance, and under the ortho camera every pixel is the same distance away, so no haze is drawn)" },
    // Task 27 ruling 5: the profile is fitted to the ortho ray's closed form; a camera ray's h, b and t differ per pixel.
    halo: { maps: "each frame pixel to its point on the sheet and its ray to the bulb (the profile is fitted to the ortho ray's closed form, t infinite; a camera's ray has its own h, b and t at each pixel)" },
    // Task 28 part C: under the ortho camera every pixel's footprint is one texel, so nothing is filtered (spec Behavior 30).
    footprint: { needs: "pixels whose footprint on the plane differs and grows with distance (under the ortho camera every pixel covers one texel, so nothing is filtered)" },
    // Task 32 part B: mirrorShift predicts the move with the ortho eye at +z, and the read set is each pixel's texel.
    reflect: { maps: "each frame pixel to the sheet texel under it (the glossy slots, coverage, ink and grooves) and the panel's image to the ortho eye's mirror ray (mirrorShift)" },
    // Task 38: (a) and (c) read the sea through the probe in sheet units, (b) compares whole frames; a host camera reads partial.
    ocean: "mapped",
    // Phase 4 Task 3: the law reads the engine's sky through the probe pass, not a frame, so no camera changes what it reads.
    conserve: null,
};
/** Every law's function by name, each under its camera rule (`CAMERA_MAPS`). Exported for a test that runs one law on a page it opens itself (the host page's copies, test/pages/host/quality.test.ts). */
export const LAWS = Object.fromEntries(Object.keys(READS).map((law) => {
    const maps = CAMERA_MAPS[law];
    // The air rule (ctx.ts `airRule`): the halo off for every law but the halo law, the same helper the direct path takes.
    const read = (c) => eachLight(c, TURNS[law]?.(c) ?? [], async (c) => {
        await airRule(law, c);
        return READS[law](c);
    });
    if (maps === null || maps === "mapped" || "sheet" in maps)
        return [law, read];
    if ("needs" in maps)
        return [law, async (c) => needsVerdict(law, maps.needs, await lawCamera(c)) ?? read(c)];
    return [
        law,
        async (c) => {
            const cam = await lawCamera(c);
            if (maps.deferTo === "sky" && cam.kind === "perspective") {
                const judged = highlightFromSky(c.done?.sky);
                if (judged)
                    return judged;
            }
            return cameraVerdict(law, maps.maps, cam) ?? read(c);
        },
    ];
}));
const NO_HOOK = "the page has no window.__paint hook, so its lights cannot be moved";
/**
 * relight in one colour scheme: every declared law on the page opened in `scheme`. `noHook` when it has no hook.
 * `only` reads just those laws instead (a page test of one law; the gate passes `--laws` as it).
 * `page` is a page the caller already opened as this would open it (the same view, seed, t, detail and scheme) and left
 * in its opened state; it is read in place and left open for the caller to close. The detail check passes the page it
 * read its shares on, set back to detail 0 with its finish and ink put back (src/checks/detail.ts).
 */
export async function checkScheme(target, opts, scheme, only, page) {
    const h = page ?? (await open(target, opts, { t: RELIGHT_T, dark: scheme === "dark", hold: true }));
    try {
        if (!(await hasHook(h)))
            return { scheme, status: "partial", line: NO_HOOK, measured: {}, noHook: true };
        await hideText(h);
        const lights = await h.hook("__paint.lights()");
        const ctx = { h, target, lights, th: (n) => threshold(n, target.bar) };
        // A run of some laws alone (`only`: a page test, or the gate with `--laws`, whose line says it is a part) reads no custom material.
        const custom = only ? null : await customMaterials(ctx);
        if (custom)
            ctx.mats = custom.mats;
        // bar.json's laws first, then every law a part declares, then a custom material's implied ones.
        // A view declares its own laws (bar.json `views`); the default view's are the bar's.
        const declared = only ?? [...(target.view?.laws ?? target.bar?.laws ?? []), ...(await h.hook("__paint.laws()"))];
        const laws = [...new Set([...declared, ...(custom?.laws ?? [])])];
        const results = custom?.result ? [custom.result] : [];
        // A law that takes another's part (`CAMERA_MAPS.highlight`'s `deferTo`) runs after it; the lines keep the declared order.
        ctx.done = {};
        const after = (law) => {
            const rule = CAMERA_MAPS[law];
            return rule !== null && typeof rule === "object" && "deferTo" in rule && rule.deferTo && laws.includes(rule.deferTo) ? rule.deferTo : null;
        };
        const order = [...laws.filter((l) => !after(l)), ...laws.filter((l) => after(l))];
        for (const law of order) {
            ctx.done[law] = await LAWS[law](ctx);
            await restore(ctx);
        }
        for (const law of laws)
            results.push(ctx.done[law]);
        if (!laws.length)
            return { scheme, status: custom?.result?.status === "fail" ? "fail" : "partial", line: [custom?.result?.line, "the page declares no laws"].filter(Boolean).join("; "), measured: custom?.result?.measured ?? {} };
        const status = worst(results.map((r) => r.status));
        const measured = Object.assign({}, ...results.map((r) => r.measured));
        const outcome = (law, r) => ({ law, status: r.status, line: r.line, parts: (r.parts ?? []).map(({ strip: _strip, ...p }) => p), scheme });
        const outcomes = [...(custom?.result ? [outcome("custom", custom.result)] : []), ...laws.map((law) => outcome(law, ctx.done[law]))];
        return { scheme, status, line: results.map((r) => r.line).join("; "), measured, laws: outcomes };
    }
    finally {
        if (!page)
            await h.close();
    }
}
export const makeCheck = (run) => async (target, opts) => {
    const parts = [];
    // `opts.schemes` and `opts.laws` narrow the run (the gate names that in its subset text).
    for (const scheme of SCHEMES.filter((x) => opts.schemes === undefined || opts.schemes.includes(x))) {
        const part = await run(target, opts, scheme, opts.laws);
        // No hook is a fact about the page, not a scheme: say it once.
        if (part.noHook)
            return { name: NAME, status: "partial", line: `${NAME}: ${NO_HOOK}`, measured: {} };
        parts.push(part);
    }
    return joinSchemes(NAME, parts);
};
export const check = makeCheck(checkScheme);
