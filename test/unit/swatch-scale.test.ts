// Phase 5 Task 9: swatch-scale limits. A target whose config has `tile.metres` reads `<name>Swatch` where the table has it; a bar or a test page
// (no `tile`) reads the plain key exactly as before.
import { describe, expect, it } from "vitest";
import { artThreshold, isSwatchScale, threshold } from "../../src/checks/threshold.ts";
import type { BarConfig } from "../../src/bar.ts";

const swatch = { tile: { metres: 1.5, repeat: true } } as unknown as BarConfig;
const bar = {} as unknown as BarConfig;

describe("swatch-scale threshold selection", () => {
  it("knows a swatch by tile.metres", () => {
    expect(isSwatchScale(swatch)).toBe(true);
    expect(isSwatchScale(bar)).toBe(false);
    expect(isSwatchScale(null)).toBe(false);
  });
  it("a swatch reads the Swatch keys; a bar and a null target read the plain keys", () => {
    expect(threshold("render.blankStd", swatch)).toBe(0.002);
    expect(threshold("relight.reliefDiff", swatch)).toBe(0.003);
    expect(threshold("render.blankStd", bar)).toBe(0.024);
    expect(threshold("relight.reliefDiff", null)).toBe(0.013);
  });
  it("a name with no Swatch key reads the plain key on a swatch (the height-range floor keeps its own)", () => {
    expect(threshold("relight.minRelief", swatch)).toBe(0.003);
  });
  it("a swatch's own thresholds entry wins over the Swatch key", () => {
    const own = { tile: { metres: 1, repeat: true }, thresholds: { "render.blankStd": { value: 0.5, why: "x" } } } as unknown as BarConfig;
    expect(threshold("render.blankStd", own)).toBe(0.5);
  });
  it("artThreshold ignores the swatch scale", () => {
    expect(artThreshold("render.blankStd", swatch)).toBe(0.024);
  });
});
