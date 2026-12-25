// fields.water's rain and materials.water's soft: the options' limits, and that a page which sets neither compiles none of
// them. The rings' own shape is read on the GPU by test/pages/water-rain.test.ts.
import { describe, expect, it } from "vitest";
import { water as waterField } from "../../src/engine/fields/water.ts";
import { materialReport } from "../../src/engine/hook.ts";
import { lights } from "../../src/engine/index.ts";
import { WATER_SOFT_VAR, water } from "../../src/engine/materials/water.ts";
import { fieldChunks, shadeSource } from "../../src/engine/shade.ts";

const POOL = { waves: 6, speed: 1, depth: 0.6 };
const STUDIO = lights.studio({ level: 1, walls: 0.5, distance: 2, panels: [{ dir: [0, 0, 1], size: [20, 8], kelvin: 2500, level: 3 }] });
const src = (field: Parameters<typeof waterField>[0], material: Parameters<typeof water>[0], camera: "ortho" | "perspective" = "perspective", light = STUDIO) =>
  shadeSource([water(material)], [light], { chunks: fieldChunks([waterField(field)]), camera });

describe("fields.water rain", () => {
  it("takes an amount in (0, 1] and a size above 0, and names what it refuses", () => {
    expect(() => waterField({ ...POOL, rain: { amount: 1 } })).not.toThrow();
    expect(() => waterField({ ...POOL, rain: null })).not.toThrow();
    for (const amount of [0, -0.1, 1.1, NaN]) expect(() => waterField({ ...POOL, rain: { amount } })).toThrow(/rain\.amount is a chance in \(0, 1\]/);
    for (const size of [0, -1, NaN]) expect(() => waterField({ ...POOL, rain: { amount: 0.5, size } })).toThrow(/rain\.size is a reach in short-side units, above 0/);
  });
  it("compiles the rings only where it is set, under either camera", () => {
    for (const camera of ["ortho", "perspective"] as const) {
      expect(src(POOL, { body: 0.9 }, camera)).not.toMatch(/waterRain|uWaterRain|WATER_RAIN/);
      expect(src({ ...POOL, rain: { amount: 0.5 } }, { body: 0.9 }, camera)).toContain("waterRain(w, q, t, uSeed, uWaterRain.x, uWaterRain.y);");
    }
  });
  it("hands its amount and size to the shade pass, and keeps them through with()", () => {
    expect(waterField({ ...POOL, rain: { amount: 0.5 } }).shade!.uniforms).toMatchObject({ uWaterRain: [0.5, 0.16] });
    expect(waterField({ ...POOL, rain: { amount: 0.5, size: 0.3 } }).with!({ waves: 9 }).shade!.uniforms).toMatchObject({ uWaterWaves: 9, uWaterRain: [0.5, 0.3] });
  });
});

describe("materials.water soft", () => {
  it("takes an amount 0..1, on a floor and on a body", () => {
    for (const base of [{ body: 0.9 }, { under: {} as HTMLCanvasElement }]) {
      expect(water({ ...base, soft: 0.5 }).uniforms).toMatchObject({ soft: 0.5 * WATER_SOFT_VAR });
      expect(water({ ...base, soft: 0.5 }).soft).toBe(true);
      expect(water(base).soft).toBeUndefined();
      expect(water({ ...base, soft: 0 }).glsl).toBe(water(base).glsl);
      for (const soft of [-0.1, 1.1, NaN]) expect(() => water({ ...base, soft })).toThrow(/soft is an amount 0\.\.1/);
    }
  });
  it("blurs a surround by the water's own spread, and only where it is set", () => {
    expect(src(POOL, { body: 0.9 })).not.toMatch(/#define PK_BLUR_VAR|m\.blur = 1\.0;\n {2}pkBlurVar/);
    const s = src(POOL, { body: 0.9, soft: 0.2 });
    expect(s).toContain("#define PK_BLUR_VAR");
    // The variance is declared before the light and the material that read it.
    expect(s.indexOf("vec2 pkBlurVar = vec2(0.0);")).toBeLessThan(s.indexOf("pkBlurVar = w.spread;"));
    expect(s.indexOf("vec2 pkBlurVar = vec2(0.0);")).toBeLessThan(s.indexOf("sig = sqrt(pkBlurVar);"));
  });
  it("is reported to the checks, so the mirror law leaves it out", () => {
    expect(materialReport(water({ body: 0.9, soft: 0.2 })).soft).toBe(true);
    expect(materialReport(water({ body: 0.9 })).soft).toBeUndefined();
  });
  it("defines no blur on a page with no surround", () => {
    expect(src(POOL, { body: 0.9, soft: 0.2 }, "ortho", lights.key({ dir: [0, 0, 1], level: 1 }) as typeof STUDIO)).not.toContain("#define PK_BLUR_VAR");
  });
});
