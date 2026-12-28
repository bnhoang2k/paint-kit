// What text-contrast scores for one box of HTML text: the part of it that lies over the paint, and its colour as the
// browser lays it there. test/pages/paper.test.ts covers the check end to end.
import { describe, expect, it } from "vitest";
import { cssAlpha, onCanvas, overLum } from "../../src/checks/text-contrast.ts";

describe("translucent text", () => {
  it("reads the alpha of a computed colour in both forms", () => {
    expect(cssAlpha("rgb(20, 20, 20)")).toBe(1);
    expect(cssAlpha("rgba(20, 20, 20, 0.15)")).toBe(0.15);
    expect(cssAlpha("oklch(0.2 0.02 40 / 0.15)")).toBe(0.15);
    expect(cssAlpha("oklch(0.2 0.02 40 / 40%)")).toBe(0.4);
    expect(cssAlpha("rgba(0, 0, 0, 0)")).toBe(0);
  });

  it("lets the paint through: black at 15% over white is a light grey, not black", () => {
    const white = { w: 1, h: 1, data: new Uint8ClampedArray([255, 255, 255, 255]) };
    expect(overLum([0, 0, 0], 1, white, 0)).toBe(0);
    expect(overLum([0, 0, 0], 0, white, 0)).toBeCloseTo(1, 6);
    // The browser's grey: 255 x 0.85 = 216.75, whose linear value is 0.6921.
    expect(overLum([0, 0, 0], 0.15, white, 0)).toBeCloseTo(0.6921, 3);
  });
});

describe("text off the canvas", () => {
  const canvas = { cx: 100, cy: 50, cw: 400, ch: 300 };
  const win = { w: 960, h: 600 };
  it("keeps a box on the canvas as it is, and cuts one that hangs over its edge", () => {
    expect(onCanvas({ x: 120.3, y: 60.1, w: 80.7, h: 20 }, canvas, win)).toEqual({ x: 120.3, y: 60.1, w: 80.7, h: 20 });
    expect(onCanvas({ x: 450, y: 340, w: 100, h: 40 }, canvas, win)).toEqual({ x: 450, y: 340, w: 50, h: 10 });
  });
  it("is null for a box beside the canvas, under it or past the window", () => {
    expect(onCanvas({ x: 10, y: 60, w: 80, h: 20 }, canvas, win)).toBeNull();
    expect(onCanvas({ x: 120, y: 400, w: 80, h: 20 }, canvas, win)).toBeNull();
    expect(onCanvas({ x: 0, y: 700, w: 80, h: 20 }, { cx: 0, cy: 0, cw: 960, ch: 2000 }, win)).toBeNull();
  });
});
