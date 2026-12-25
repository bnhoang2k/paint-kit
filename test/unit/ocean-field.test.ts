// fields.ocean's options and dispersion (Phase 4 Tasks 4 and 36). The FFT grid, its spectrum and its reference transform
// were removed on 2026-12-03 (no bar ran them); their options and materials.water's foam now throw a named error.
import { describe, expect, it } from "vitest";
import { GRAVITY, omega } from "../../src/engine/ocean/spectrum.ts";
import { ocean } from "../../src/engine/fields/ocean.ts";
import { water as waterField } from "../../src/engine/fields/water.ts";
import { water } from "../../src/engine/materials/water.ts";
import { fieldChunks, shadeSource } from "../../src/engine/shade.ts";

const wind = { speed: 10, heading: 0 };

describe("ocean dispersion", () => {
  it("omega of a 10 m wave is within 1% of 2.48 rad/s", () => {
    const k = (2 * Math.PI) / 10;
    expect(Math.abs(omega([k, 0]) - 2.48) / 2.48).toBeLessThan(0.01);
    expect(GRAVITY).toBe(9.81);
  });
});

describe("fields.ocean's options", () => {
  it("one page has one water: fields.water with fields.ocean throws the named error, not a GLSL error", () => {
    const chunks = fieldChunks([waterField({ waves: 6, speed: 1, depth: 0.6, metres: 2 }), ocean({ wind, metres: 100 })]);
    expect(() => shadeSource([water({ body: 0.5 })], [], { chunks })).toThrow("paint-kit: one page has one water: fields.water or fields.ocean");
  });

  it.each(["waves", "patch", "chop", "cascades", "size"])("the removed FFT option %s throws and names it", (key) => {
    expect(() => ocean({ wind, metres: 100, [key]: 1 } as Parameters<typeof ocean>[0])).toThrow(new RegExp(`fields\\.ocean has no ${key} \\(the FFT grid was removed`));
  });

  it("the sea reports its seed and options, no grid", () => {
    const f = ocean({ wind, metres: 100 });
    expect(f.report!(0, 0, { w: 1, h: 1 })).toEqual({ kind: "ocean", seed: 0, ior: 1.33, metres: 100, wind });
  });

  it("materials.water's removed foam option throws and names it", () => {
    expect(() => water({ body: 0.5, foam: { chop: 1, edge: 0.25, tone: 0 } } as Parameters<typeof water>[0])).toThrow(/materials\.water has no foam option/);
    expect(() => water({ under: {} as HTMLCanvasElement, foam: null } as Parameters<typeof water>[0])).toThrow(/materials\.water has no foam option/);
  });
});
