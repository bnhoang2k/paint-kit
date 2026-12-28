/** The distinct colour-led reasons when every slot in `mats` is colour-led (at least one slot), else null. Pure, for unit tests. */
export function colourLedReasons(mats) {
    if (mats.length === 0)
        return null;
    if (!mats.every((m) => typeof m.colourLed === "string" && m.colourLed.trim().length > 0))
        return null;
    return [...new Set(mats.map((m) => m.colourLed.trim()))];
}
/** The page's colour-led reasons (`colourLedReasons` over `__paint.materials()`), or null for a page that is not colour-led. */
export async function colourLedOf(h) {
    return colourLedReasons(await h.hook("__paint.materials()"));
}
/** The distinct plain-paint reasons when every slot in `mats` is plain (at least one slot), else null. Pure, for unit tests. */
export function plainReasons(mats) {
    if (mats.length === 0)
        return null;
    if (!mats.every((m) => typeof m.plain === "string" && m.plain.trim().length > 0))
        return null;
    return [...new Set(mats.map((m) => m.plain.trim()))];
}
/** The page's plain-paint reasons (`plainReasons` over `__paint.materials()`), or null for a page that is not plain. */
export async function plainOf(h) {
    // A stub hook (a planted-fault page with no `materials`) is not a plain page.
    if ((await h.hook("typeof __paint.materials")) !== "function")
        return null;
    return plainReasons(await h.hook("__paint.materials()"));
}
