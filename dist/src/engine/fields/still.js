/**
 * `rt` with a `still`. It speaks for `rt`'s own draws only: a wrapper that spreads the runtime and draws with its own
 * (`{ ...rt, draw }`) says no by it, and is drawn on every frame.
 */
export function withStill(rt, still) {
    return {
        ...rt,
        still(t) {
            return this?.draw === rt.draw && this.drawRest === rt.drawRest && still(t);
        },
    };
}
/**
 * What a page's function gives at `t`, called once a frame. `still` calls it (`ask`), as the engine asks that before every
 * draw, and each pass of the draw that follows takes the answer (`got`). In a wrapper that draws by itself nobody asks,
 * and each pass calls it.
 */
export function oncePerFrame(of) {
    let asked;
    return {
        ask: (t) => (asked = { t, v: of(t) }).v,
        got: (t) => (asked?.t === t ? asked.v : of(t)),
    };
}
