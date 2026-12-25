import { rmsTilt } from "./picture-slope.js";
export const SURFACE_SLOPE = { size: 640 };
/** The surface's rms slope; null when the page cannot export it (no float render targets); undefined for a picture material, which has a reading of its own. */
export async function readSurfaceSlope(c) {
    if ((await c.h.hook("__paint.materials()")).some((m) => m.id === "picture"))
        return undefined;
    try {
        return rmsTilt(await c.h.hookPacked(`Array.from(__paint.exportMaps(${SURFACE_SLOPE.size}).normal)`));
    }
    catch {
        return null;
    }
}
