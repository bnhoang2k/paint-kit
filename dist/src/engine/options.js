// What paint() is asked for: every option resolved and checked, the page's address and the test seam read once.
import { checkCamera, checkCameraUse } from "./camera.js";
import { askedFault, testFault } from "./faults.js";
import { DEFAULT_GRAIN } from "./finish.js";
import { checkAir } from "./glsl/air.js";
import { checkScatterAir } from "./lights/lamp.js";
import { checkStudioUp } from "./lights/studio.js";
import { assertAbsorbMetres, assertGlintOcean } from "./materials/water.js";
import { checkNumbers } from "./numbers.js";
import { checkTilt } from "./pointer.js";
import { assertOneShadow, assertOneSurround } from "./shade.js";
export const clamp01 = (v) => Math.min(1, Math.max(0, v));
/**
 * A host draw's quality (`HostDraw.quality`): unset is 1; a number is clamped to 0..1 (so -1 draws as 0 and 2 as 1);
 * NaN, or anything not a number, throws, since no quality could be meant by it.
 */
export const qualityOf = (q) => {
    if (q === undefined)
        return 1;
    if (typeof q !== "number" || Number.isNaN(q))
        throw new RangeError(`paint-kit: draw's quality is a number from 0 to 1, got ${String(q)}`);
    return clamp01(q);
};
const urlNumber = (q, k) => {
    const v = q.get(k);
    const n = v === null || v.trim() === "" ? NaN : Number(v);
    return Number.isFinite(n) ? n : undefined;
};
/** The screen's per-slot weights for the shade pass: 1 for each listed slot, 0 for the rest; every slot when unset. */
export const slotWeights = (slots) => [0, 1, 2, 3].map((i) => (slots === undefined || slots.includes(i) ? 1 : 0));
/** Throws on options no frame could draw, before anything starts. `given`: the ones this call names; the rest were checked when they were set. */
function check(o, given) {
    const n = o.materials?.length ?? 0;
    if (n < 1 || n > 4)
        throw new RangeError(`paint-kit: paint takes 1 to 4 materials, got ${n}`);
    // A page in a frame with no size yet (a hidden one) divides by 0 to place its parts. Nothing shows there, and it places
    // them again when the frame gets its size, so its numbers are checked then.
    if (typeof innerWidth !== "number" || (innerWidth > 0 && innerHeight > 0)) {
        for (const m of given.materials ?? [])
            checkNumbers("material", m);
        for (const l of given.lights ?? [])
            checkNumbers("light", l);
        for (const f of given.fields ?? [])
            checkNumbers("field", { id: f.kind, ...(f.props ? { props: f.props } : {}) });
    }
    assertOneShadow(o.lights ?? []);
    assertOneSurround(o.lights ?? []);
    assertAbsorbMetres(o.materials ?? [], o.fields ?? []);
    assertGlintOcean(o.materials ?? [], o.fields ?? []);
    if (o.metres !== undefined && !(typeof o.metres === "number" && Number.isFinite(o.metres) && o.metres > 0))
        throw new RangeError(`paint-kit: metres must be a number over 0 (the sheet's short side in metres), got ${o.metres}`);
    const ht = o.finish?.halftone;
    if (ht) {
        for (const k of ["cell", "angle", "ground"])
            if (!Number.isFinite(ht[k]))
                throw new RangeError(`paint-kit: finish.halftone.${k} must be a number, got ${ht[k]}`);
        if (ht.slots !== undefined) {
            if (!Array.isArray(ht.slots) || ht.slots.length === 0)
                throw new RangeError("paint-kit: finish.halftone.slots must list at least one slot, or be left out for every slot");
            for (const s of ht.slots)
                if (!Number.isInteger(s) || s < 0 || s >= n)
                    throw new RangeError(`paint-kit: finish.halftone.slots: ${s} is not a material slot (0 to ${n - 1})`);
        }
    }
}
/**
 * `PaintOptions.up` resolved: unset is +z (the sheet lying flat under the sky); any other vector is scaled to unit
 * length. Throws a RangeError on a vector that is not three finite numbers, or on the zero vector, which has no direction.
 */
export function worldUp(up) {
    if (up === undefined)
        return [0, 0, 1];
    if (!(Array.isArray(up) && up.length === 3 && up.every((v) => typeof v === "number" && Number.isFinite(v))))
        throw new RangeError(`paint-kit: up must be [x, y, z], three finite numbers, got ${JSON.stringify(up)}`);
    const len = Math.hypot(up[0], up[1], up[2]);
    if (len === 0)
        throw new RangeError("paint-kit: up must not be the zero vector [0, 0, 0]: it has no direction");
    return [up[0] / len, up[1] / len, up[2] / len];
}
/** `ease`: the pointer ease in force (paint's `pointer.ease`, fixed at start), which a tilt driven by the pointer needs. `given`: as `check`. */
export function resolve(o, url, ease, given = o) {
    check(o, given);
    const r = {
        seed: (url && urlNumber(url, "seed")) ?? o.seed,
        detail: clamp01((url && urlNumber(url, "detail")) ?? o.detail ?? 0.5),
        palette: o.palette,
        fields: o.fields,
        materials: o.materials,
        lights: o.lights,
        grain: o.finish?.grain ?? DEFAULT_GRAIN,
        halftone: o.finish?.halftone ?? null,
        sheetScale: o.sheetScale ?? 1,
        tilt: checkTilt(o.tilt, ease),
        up: worldUp(o.up),
        camera: checkCamera(o.camera),
        air: checkAir(o.air),
        exportRepeat: o.exportRepeat ?? true,
        metres: o.metres,
    };
    // What a perspective camera cannot draw (camera.ts): at paint, and at every set, setCamera and setLight that resolves.
    checkCameraUse(r.camera, r.fields, r.lights, r.tilt);
    // A lamp's halo reads the air (lights/lamp.ts): a scatter on a paint with no air is refused, not drawn as nothing.
    checkScatterAir(r.air, r.lights);
    // A studio's panels sit above the horizon about up (lights/studio.ts): checked here, where up is known.
    checkStudioUp(r.lights, r.up);
    return r;
}
export function settings(url) {
    return {
        startT: urlNumber(url, "t") ?? null,
        noFloat: url.get("nofloat") === "1",
        fault: testFault(askedFault()),
    };
}
