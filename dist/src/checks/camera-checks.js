// The camera-check readings (Phase 4 Task 23, round 3 and fix round 1): beside each law's own verdict under a
// perspective camera, a reading of the law's mapping itself, which a law that ignores the camera misreads by far more
// than an honest one. test/pages/camera/camera-laws.test.ts judges them against bands in src/checks/thresholds.json,
// and scripts/measure.mjs (kind `camera`) reads them on the camera pages, seeds 1 to 3, for those bands.
// - falloff: the exponent under the page's camera against the same call drawn flat (its ortho twin, `camera=ortho`);
// - tint: the inside region's chroma gain against the ortho twin's, as |ln| of their ratio;
// - shadow, the side: at each test position, the law's `shadow.side.k` against the side the shadow oracle's own sheet
//   points predict through camera.ts `sheetToPixel` here, not through the law (its centroids, as the law measures: the
//   shadow's centroid and the raised region's at its mean height, and a STEP away from the key across the plane);
// - shadow, the share: at each test position, the law's predicted share over the share its mask reads, under the
//   camera against the ortho twin's, as |ln| of their ratio (a predicted share left in sheet texels misreads it by the
//   camera's foreshortening).
// Each page is a camera page that takes `camera=ortho` (test/pages/camera-*), read at the relight check's conditions.
import { sheetToPixel } from "../engine/camera.js";
import { pageToSheet } from "../engine/lights/lamp.js";
import { SHADOW_MARCH } from "../engine/shade.js";
import { hideText, open } from "./frames.js";
import { RELIGHT_T } from "./laws/ctx.js";
import { STEP } from "./laws/view.js";
import { checkScheme, shadowOracle } from "./relight.js";
/** The page's ortho twin: the same call drawn through the ortho camera (`camera=ortho`). */
export const orthoTwin = (t) => ({ ...t, url: `${t.url}${t.url.includes("?") ? "&" : "?"}camera=ortho` });
/** One law's verdict on a target in one scheme, as the relight check reads it with only that law. */
const lawOn = (t, opts, scheme, law) => checkScheme(t, opts, scheme, [law]);
/** falloff's exponent under the camera and on the ortho twin, and their gap. */
export async function falloffTwin(t, opts, scheme) {
    const cam = await lawOn(t, opts, scheme, "falloff");
    const flat = await lawOn(orthoTwin(t), opts, scheme, "falloff");
    const a = cam.measured["falloff.exponent"];
    const b = flat.measured["falloff.exponent"];
    return { camera: a, ortho: b, gap: Math.abs(a - b), lines: [cam.line, flat.line] };
}
/** tint's inside chroma gain under the camera and on the ortho twin, and |ln| of their ratio. */
export async function tintTwin(t, opts, scheme) {
    const cam = await lawOn(t, opts, scheme, "tint");
    const flat = await lawOn(orthoTwin(t), opts, scheme, "tint");
    const a = cam.measured["tint.chromaGain"];
    const b = flat.measured["tint.chromaGain"];
    return { camera: a, ortho: b, gap: Math.abs(Math.log(a / b)), lines: [cam.line, flat.line] };
}
/**
 * The side the oracle predicts at one test position, px: its shadow centroid's step from its raised centroid (at the
 * raised region's mean height) along the screen direction a STEP away from the key across the plane makes there, all
 * through `sheetToPixel`. Null when a point is behind the eye.
 */
export function predictedSide(cam, view, geo, dir) {
    if (!geo.raised || !geo.centroid)
        return null;
    const a = view.w / view.h;
    const s = pageToSheet([geo.raised[0], geo.raised[1], geo.raisedZ], a);
    const r = sheetToPixel(cam, s, view);
    const c = sheetToPixel(cam, pageToSheet([geo.centroid[0], geo.centroid[1], 0], a), view);
    const q = sheetToPixel(cam, [s[0] - STEP * dir[0], s[1] - STEP * dir[1], s[2]], view);
    if (!r || !c || !q)
        return null;
    const al = Math.hypot(q[0] - r[0], q[1] - r[1]);
    return ((c[0] - r[0]) * (q[0] - r[0]) + (c[1] - r[1]) * (q[1] - r[1])) / al;
}
/** The shadow oracle's sheet points at both test positions (the law's `moveLight` steps), each key's dir, the page's camera and frame size. */
async function shadowGeometry(t, opts, scheme) {
    const h = await open(t, opts, { t: RELIGHT_T, dark: scheme === "dark", hold: true });
    try {
        await hideText(h);
        const camera = await h.hook("__paint.camera()");
        const view = await h.hook("({ w: Math.round(innerWidth * devicePixelRatio), h: Math.round(innerHeight * devicePixelRatio) })");
        const lights = await h.hook("__paint.lights()");
        const i = lights.findIndex((l) => l.props["shadow"]);
        const ground = lights[i].props["shadow"].ground === true;
        const at = [];
        for (const step of [0, 1]) {
            await h.hook(`__paint.moveLight(${i}, ${step})`);
            const dir = (await h.hook("__paint.lights()"))[i].props.dir;
            const grid = await h.hookPacked("(() => { const s = __paint.stats(); return { ...__paint.sheetRegion(0, 0, innerWidth, innerHeight), w: s.sheetW, h: s.sheetH }; })()");
            at.push({ geo: shadowOracle(grid, { dir, ground }, SHADOW_MARCH), dir });
        }
        return { camera, view, at };
    }
    finally {
        await h.close();
    }
}
/** The shadow checks on a camera page with a key: per test position, the side's error and the share's twin gap. */
export async function shadowChecks(t, opts, scheme) {
    const cam = await lawOn(t, opts, scheme, "shadow");
    const flat = await lawOn(orthoTwin(t), opts, scheme, "shadow");
    const g = await shadowGeometry(t, opts, scheme);
    const m = cam.measured;
    const f = flat.measured;
    const positions = g.at.map(({ geo, dir }, k) => {
        const predicted = predictedSide(g.camera, g.view, geo, dir);
        const side = m[`shadow.side.${k}`];
        const ratio = (x) => x[`shadow.predicted.${k}`] / x[`shadow.share.${k}`];
        return {
            side,
            predicted,
            sideError: side === undefined || predicted === null ? Infinity : Math.abs(side - predicted),
            shareGap: Math.abs(Math.log(ratio(m) / ratio(f))),
            share: [m[`shadow.predicted.${k}`], m[`shadow.share.${k}`], f[`shadow.predicted.${k}`], f[`shadow.share.${k}`]],
            dir,
        };
    });
    return { positions, lines: [cam.line, flat.line] };
}
/**
 * The camera checks of a camera page, by the law its bar.json declares first, as measured keys (scripts/measure.mjs
 * kind `camera`): camera.falloffGap, camera.tintGap, or camera.shadowSide.k and camera.shadowShareGap.k.
 */
export async function cameraCheckReading(t, opts, scheme) {
    const law = t.bar?.laws?.[0];
    if (law === "falloff") {
        const r = await falloffTwin(t, opts, scheme);
        return { status: "measured", line: r.lines.join(" | "), measured: { "camera.falloffGap": r.gap, "camera.falloffExponent": r.camera, "camera.falloffExponentOrtho": r.ortho } };
    }
    if (law === "tint") {
        const r = await tintTwin(t, opts, scheme);
        return { status: "measured", line: r.lines.join(" | "), measured: { "camera.tintGap": r.gap, "camera.tintChroma": r.camera, "camera.tintChromaOrtho": r.ortho } };
    }
    if (law === "shadow") {
        const r = await shadowChecks(t, opts, scheme);
        const measured = {};
        r.positions.forEach((p, k) => {
            measured[`camera.shadowSide.${k}`] = p.sideError;
            measured[`camera.shadowShareGap.${k}`] = p.shareGap;
        });
        return { status: "measured", line: r.lines.join(" | "), measured };
    }
    return { status: "partial", line: `the page's first law (${law ?? "none"}) has no camera check`, measured: {} };
}
