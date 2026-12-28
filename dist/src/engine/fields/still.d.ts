import type { FieldRuntime } from "../types.ts";
/**
 * `rt` with a `still`. It speaks for `rt`'s own draws only: a wrapper that spreads the runtime and draws with its own
 * (`{ ...rt, draw }`) says no by it, and is drawn on every frame.
 */
export declare function withStill(rt: FieldRuntime, still: (t: number) => boolean): FieldRuntime;
/**
 * What a page's function gives at `t`, called once a frame. `still` calls it (`ask`), as the engine asks that before every
 * draw, and each pass of the draw that follows takes the answer (`got`). In a wrapper that draws by itself nobody asks,
 * and each pass calls it.
 */
export declare function oncePerFrame<T>(of: (t: number) => T): {
    ask(t: number): T;
    got(t: number): T;
};
