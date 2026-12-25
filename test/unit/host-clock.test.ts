// hostClock (Phase 4 Task 17, spec behaviour 9): the host-mode painter's clock. The host calls draw(t) with its own
// time; paint-kit works in fixed STEP ticks. A forward draw runs every tick from the last drawn tick + 1 up to
// round(t / STEP), with no catch-up cap (a capped field would not match a replay). A backward draw replays from the
// seed (tick 0). The same t runs nothing.
import { describe, expect, it } from "vitest";
import { hostClock, isHost } from "../../src/engine/host.ts";
import { MAX_CATCHUP, STEP, tickClock } from "../../src/engine/loop.ts";

/** The ticks a plan runs, in order. */
const ticks = (p: { from: number; to: number }) => Array.from({ length: Math.max(0, p.to - p.from) }, (_, k) => p.from + 1 + k);

describe("hostClock", () => {
  it("forward: every tick from the last drawn tick + 1 to round(t / STEP), with no cap", () => {
    expect(hostClock(60, 2)).toEqual({ replay: false, from: 60, to: 120 });
    expect(ticks(hostClock(60, 2))).toEqual(Array.from({ length: 60 }, (_, k) => 61 + k));
    // A long jump runs every tick: far more than the live loop's catch-up cap.
    const long = hostClock(0, 100);
    expect(long).toEqual({ replay: false, from: 0, to: 6000 });
    expect(long.to - long.from).toBeGreaterThan(MAX_CATCHUP);
    // One tick forward.
    expect(hostClock(120, 2 + STEP)).toEqual({ replay: false, from: 120, to: 121 });
  });

  it("forward rounds t to a tick as the live loop's tick clock does", () => {
    for (const t of [STEP / 2, STEP * 0.49, 0.3, 1, 2.5, 3, 17.123]) {
      const live = tickClock(Infinity);
      live.advance(t, STEP);
      expect(hostClock(0, t).to).toBe(live.ticks);
    }
  });

  it("backward: replays from the seed (tick 0)", () => {
    expect(hostClock(180, 2)).toEqual({ replay: true, from: 0, to: 120 });
    expect(ticks(hostClock(180, 2))).toEqual(Array.from({ length: 120 }, (_, k) => 1 + k));
    expect(hostClock(121, 2)).toEqual({ replay: true, from: 0, to: 120 });
  });

  it("the same t runs no tick", () => {
    expect(hostClock(120, 2)).toEqual({ replay: false, from: 120, to: 120 });
    expect(ticks(hostClock(120, 2))).toEqual([]);
    // A t inside the same tick is the same tick.
    expect(hostClock(120, 2 + STEP * 0.4)).toEqual({ replay: false, from: 120, to: 120 });
  });

  it("t of 0: no tick from the seed; from later, a replay to the seed", () => {
    expect(hostClock(0, 0)).toEqual({ replay: false, from: 0, to: 0 });
    expect(hostClock(90, 0)).toEqual({ replay: true, from: 0, to: 0 });
    expect(ticks(hostClock(90, 0))).toEqual([]);
  });

  it("refuses a t that is not a finite number at or above 0, and a last tick that is not a whole number at or above 0", () => {
    for (const t of [-STEP, Number.NaN, Number.POSITIVE_INFINITY]) expect(() => hostClock(0, t)).toThrow(/draw\(t\)/);
    for (const last of [-1, 0.5, Number.NaN]) expect(() => hostClock(last, 1)).toThrow(/last drawn tick/);
  });
});

describe("isHost", () => {
  it("tells a host (a plain object with a context and a rect) from a canvas", () => {
    const host = { gl: {} as WebGL2RenderingContext, framebuffer: null, rect: { x: 0, y: 0, w: 4, h: 4 }, dpr: 1, float: true };
    expect(isHost(host)).toBe(true);
    const canvas = { getContext: () => null, width: 4, height: 4 } as unknown as HTMLCanvasElement;
    expect(isHost(canvas)).toBe(false);
  });
});
