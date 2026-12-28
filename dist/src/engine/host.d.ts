import type { Mount } from "./mount.ts";
import type { PaintHost } from "./types.ts";
/** True for a host object (it carries a context and a rect), false for a canvas. */
export declare function isHost(target: HTMLCanvasElement | PaintHost): target is PaintHost;
/** What one host draw runs, in fixed STEP ticks: after a reset to the seed when `replay`, every tick from `from + 1` to `to`. */
export type HostStep = {
    replay: boolean;
    from: number;
    to: number;
};
/**
 * The host's clock. `last` is the tick the painter last drew (0 for a fresh painter: the seed's state); `t` is the
 * host's time in seconds. The draw lands on tick round(t / STEP), as the live loop's tick clock rounds. Forward
 * (`to` > `last`): every tick from `last + 1` to `to`, with no catch-up cap, because a capped field would not match a
 * replay. Backward (`to` < `last`): replay from the seed, tick 0. The same tick: no tick. The engine pointer and the
 * tilt follow the same plan.
 */
export declare function hostClock(last: number, t: number): HostStep;
/**
 * The host mount: `host.rect` and `host.dpr`, read on every measure (each draw), uncapped (the rect is already in
 * buffer px). The sheet is the rect times `sheetScale`. Nothing to size or watch. The surface is the host's
 * (surface.ts `hostSurface`): the engine pointer and the tilt listen on `host.pointerElement`, and a path in viewport
 * fractions maps through the surface's box. With no surface a path is taken as fractions of the rect.
 */
export declare function hostMount(host: PaintHost): Mount;
