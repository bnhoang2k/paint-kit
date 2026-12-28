/** The export size the slope is read at: 32 x 32 texels, a read of the whole tile (the pictures are 64 x 64 or larger; builder: a coarse grid is enough for an rms). */
export const PICTURE_RELIEF = { size: 32 };
/** The rms slope of an RGBA normal picture (xyz in -1..1, rows of 4). NaN for none. */
export function rmsTilt(normal) {
    const n = Math.floor(normal.length / 4);
    if (!n)
        return NaN;
    let sum = 0;
    for (let i = 0; i < n; i++) {
        const [x, y, z] = [normal[i * 4], normal[i * 4 + 1], Math.max(normal[i * 4 + 2], 1e-3)];
        sum += (x * x + y * y) / (z * z);
    }
    return Math.sqrt(sum / n);
}
/**
 * The page's picture relief: the rms slope, `null` when the page has a picture material the export cannot read (no float
 * render targets, or a field that does not repeat without `exportRepeat: false`), `undefined` when it has none.
 */
export async function readPictureSlope(c) {
    const mats = await c.h.hook("__paint.materials()");
    if (!mats.some((m) => m.id === "picture"))
        return undefined;
    try {
        const normal = await c.h.hookPacked(`Array.from(__paint.exportMaps(${PICTURE_RELIEF.size}).normal)`);
        return rmsTilt(normal);
    }
    catch {
        return null;
    }
}
