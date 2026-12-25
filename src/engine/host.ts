// Host mode (Phase 4 Task 17): `paint(host, opts)` with a host that owns the context, the target and the clock. This
// file holds what host mode decides without a context: telling a host from a canvas, the host's mount (its size) and
// the host's clock. The host draw itself (`hostDraw`) runs on the core's state, so it stays in paint.ts.
import { STEP } from "./loop.ts";
import type { Mount } from "./mount.ts";
import { listenPointer, listenTilt, viewportToCanvas } from "./pointer.ts";
import { hostSurface } from "./surface.ts";
import type { PaintHost } from "./types.ts";

/** True for a host object (it carries a context and a rect), false for a canvas. */
export function isHost(target: HTMLCanvasElement | PaintHost): target is PaintHost {
  return typeof target === "object" && target !== null && "gl" in target && "rect" in target;
}

/** What one host draw runs, in fixed STEP ticks: after a reset to the seed when `replay`, every tick from `from + 1` to `to`. */
export type HostStep = { replay: boolean; from: number; to: number };

/**
 * The host's clock. `last` is the tick the painter last drew (0 for a fresh painter: the seed's state); `t` is the
 * host's time in seconds. The draw lands on tick round(t / STEP), as the live loop's tick clock rounds. Forward
 * (`to` > `last`): every tick from `last + 1` to `to`, with no catch-up cap, because a capped field would not match a
 * replay. Backward (`to` < `last`): replay from the seed, tick 0. The same tick: no tick. The engine pointer and the
 * tilt follow the same plan.
 */
export function hostClock(last: number, t: number): HostStep {
  if (!Number.isFinite(t) || t < 0) throw new RangeError(`paint-kit: draw(t) needs a finite time in seconds at or above 0, got ${t}`);
  if (!Number.isInteger(last) || last < 0) throw new RangeError(`paint-kit: the last drawn tick must be a whole number at or above 0, got ${last}`);
  const to = Math.round(t / STEP);
  return to < last ? { replay: true, from: 0, to } : { replay: false, from: last, to };
}

/**
 * The host mount: `host.rect` and `host.dpr`, read on every measure (each draw), uncapped (the rect is already in
 * buffer px). The sheet is the rect times `sheetScale`. Nothing to size or watch. The surface is the host's
 * (surface.ts `hostSurface`): the engine pointer and the tilt listen on `host.pointerElement`, and a path in viewport
 * fractions maps through the surface's box. With no surface a path is taken as fractions of the rect.
 */
export function hostMount(host: PaintHost): Mount {
  const surface = hostSurface(host);
  return {
    surface,
    measure(sheetScale) {
      const { x, y, w, h } = host.rect;
      const dpr = host.dpr;
      if (![x, y, w, h, dpr].every(Number.isFinite) || w < 1 || h < 1 || !(dpr > 0))
        throw new RangeError(`paint-kit: a host needs a rect of finite numbers with w and h at or above 1, and a dpr above 0; got ${JSON.stringify({ rect: host.rect, dpr })}`);
      const bw = Math.round(w);
      const bh = Math.round(h);
      return { raw: dpr, dpr, cssW: bw / dpr, cssH: bh / dpr, w: bw, h: bh, sw: Math.max(1, Math.round(bw * sheetScale)), sh: Math.max(1, Math.round(bh * sheetScale)), x: Math.round(x), y: Math.round(y) };
    },
    applySize() {},
    watch: () => () => {},
    listen(pointer, tilt) {
      if (!surface) return () => {};
      const unlistenPointer = listenPointer(surface, pointer);
      const unlistenTilt = listenTilt(surface, tilt);
      return () => {
        unlistenPointer();
        unlistenTilt();
      };
    },
    toCanvas: (path) => (surface ? viewportToCanvas(path, surface) : path.map((s) => ({ ...s }))),
  };
}
