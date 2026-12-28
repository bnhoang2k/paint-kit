// fields.ocean's options and dispersion (Phase 4 Tasks 4 and 36).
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

  it("takes a wind of 1 to 14 m/s and names the range for any other", () => {
    for (const speed of [1, 7.5, 14]) expect(() => ocean({ wind: { speed, heading: 0 }, metres: 100 })).not.toThrow();
    for (const speed of [0, 0.9, 14.1, -5, NaN, Infinity, "5" as unknown as number]) expect(() => ocean({ wind: { speed, heading: 0 }, metres: 100 })).toThrow("fields.ocean wind is { speed 1 to 14 (m/s), heading (radians) }");
    expect(() => ocean({ wind: { heading: 0 } as never, metres: 100 })).toThrow("speed 1 to 14");
  });

  it("the sea reports its seed and options, no grid", () => {
    const f = ocean({ wind, metres: 100 });
    expect(f.report!(0, 0, { w: 1, h: 1 })).toEqual({ kind: "ocean", seed: 0, ior: 1.33, metres: 100, wind });
  });
});
