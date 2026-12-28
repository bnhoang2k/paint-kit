// The probe pass's plain side (Phase 4 Task 0): the packing of inputs and the unpacking of results (src/engine/probe.ts), the
// probe sources `shadeSource` makes (PK_PROBE_SKY, PK_PROBE_WATER) and that an ordinary paint's source holds none of it.
import { describe, expect, it } from "vitest";
import { ocean } from "../../src/engine/fields/ocean.ts";
import { ambient } from "../../src/engine/lights/basic.ts";
import { sky } from "../../src/engine/lights/sky.ts";
import { water } from "../../src/engine/materials/water.ts";
import { PROBE_MAX, packSurround, packWater, surroundProbe, unpackSurround, unpackWater, waterProbe, type ProbeRun } from "../../src/engine/probe.ts";
import { fieldChunks, shadeSource } from "../../src/engine/shade.ts";
import { TEST_FAULTS } from "../../src/engine/faults.ts";

describe("probe packing", () => {
  it("surround inputs go in as two rows, directions then normals, one column each", () => {
    const { input, n } = packSurround([[1, 2, 3], [4, 5, 6]], [[7, 8, 9], [10, 11, 12]]);
    expect(n).toBe(2);
    expect(Array.from(input)).toEqual([1, 2, 3, 0, 4, 5, 6, 0, 7, 8, 9, 0, 10, 11, 12, 0]);
  });

  it("surround results come out as radiance (row 0) and fill (row 1)", () => {
    const out = Float32Array.from([1, 2, 3, 1, 4, 5, 6, 1, 7, 8, 9, 1, 10, 11, 12, 1]);
    expect(unpackSurround(out, 2)).toEqual({ radiance: [[1, 2, 3], [4, 5, 6]], fill: [[7, 8, 9], [10, 11, 12]] });
  });

  it("water points go in one per column and results come out as height, slope, spread, rest point and footprint", () => {
    const { input, n } = packWater([[0.5, -0.25], [1, 2]]);
    expect(n).toBe(2);
    expect(Array.from(input)).toEqual([0.5, -0.25, 0, 0, 1, 2, 0, 0]);
    // Row 0: (height, slope x, slope y, foot) per point; row 1: (spread x, spread y, rest x, rest y).
    const out = Float32Array.from([3, 4, 5, 9, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    expect(unpackWater(out, 2)).toEqual([
      { h: 3, slope: [4, 5], foot: 9, spread: [11, 12], rest: [13, 14] },
      { h: 6, slope: [7, 8], foot: 10, spread: [15, 16], rest: [17, 18] },
    ]);
  });

  it("refuses unequal lists, no inputs, too many, and numbers that are not finite", () => {
    expect(() => packSurround([[0, 0, 1]], [])).toThrow(/as many normals as directions/);
    expect(() => packSurround([], [])).toThrow(RangeError);
    expect(() => packWater(Array.from({ length: PROBE_MAX + 1 }, () => [0, 0] as [number, number]))).toThrow(RangeError);
    expect(() => packWater([[0, NaN]])).toThrow(/two finite numbers/);
    expect(() => packSurround([[0, 0, Infinity]], [[0, 0, 1]])).toThrow(/three finite numbers/);
  });

  it("the runners hand the pass its kind, rows and uniforms", () => {
    const seen: unknown[] = [];
    const run: ProbeRun = (kind, _input, n, rows, uniforms) => {
      seen.push([kind, n, rows, uniforms]);
      return new Float32Array(n * rows * 4);
    };
    surroundProbe(run, [[0, 0, 1]], [[0, 0, 1]]);
    waterProbe(run, [[0, 0]], 2, [0.1, 0, 0, 0.2], (_t, f) => f());
    expect(seen).toEqual([["sky", 1, 2, {}], ["water", 1, 2, { t: 2, foot: [0.1, 0, 0, 0.2] }]]);
    expect(() => waterProbe(run, [[0, 0]], 2, [1, 2, 3], (_t, f) => f())).toThrow(/four finite numbers/);
    expect(() => waterProbe(run, [[0, 0]], Infinity, [1, 0, 0, 1], (_t, f) => f())).toThrow(/time must be a finite/);
  });
});

describe("the probe's shade source", () => {
  const sea = fieldChunks([ocean({ wind: { speed: 10, heading: Math.PI / 2 }, metres: 100 })]);
  const sources = (probe?: "sky" | "water") =>
    shadeSource([water({ body: 0.5 })], [ambient(0.15), sky({ level: 0.95, zenith: 1, horizon: 0.5 })], { chunks: sea, probe });

  it("a sky probe swaps main() for the sky probe and keeps the engine's own pkSurround and pkSurroundFill", () => {
    const s = sources("sky");
    expect(s).toContain("#define PK_PROBE_SKY");
    expect(s).toContain("pkSurroundFill(v)");
    expect(s).toMatch(/vec3 pkSurround\(vec3 dir\)/);
    expect(s).toMatch(/vec3 pkSurroundFill\(vec3 n\)/);
    expect(s).not.toContain("DISPLAY_GROUND");
    expect(s.match(/void main\(\)/g)).toHaveLength(1);
  });

  it("a water probe calls pkWaterAt, which the ocean's chunk defines through pkWater", () => {
    const s = sources("water");
    expect(s).toContain("#define PK_PROBE_WATER");
    expect(s).toContain("pkWaterAt(q, uProbeT, uProbeF)");
    // The sea's `pkWater` calls the matrix form the probe calls, so the two read one surface.
    expect(s).toContain("WaterSample pkWaterAt(vec2 q, float t, mat2 F) {");
    expect(s).toContain("return pkWaterAt(q, t, pkFootprint());");
    expect(s.match(/void main\(\)/g)).toHaveLength(1);
  });

  it("an ordinary paint's source holds neither probe", () => {
    const s = sources();
    expect(s).not.toContain("PK_PROBE");
    expect(s).not.toContain("uProbeIn");
  });

  it("the probe takes the same defines as the shade pass, so a planted fault reaches it", () => {
    const fault = (probe?: "sky" | "water") =>
      shadeSource([water({ body: 0.5 })], [sky({ level: 0.95, zenith: 1, horizon: 0.5 })], { chunks: sea, defines: "#define PK_FAULT_SKY_FILL_HALVED\n", probe });
    expect(fault("sky")).toContain("#define PK_FAULT_SKY_FILL_HALVED");
    expect(TEST_FAULTS).toContain("sky-fill-halved");
  });
});
