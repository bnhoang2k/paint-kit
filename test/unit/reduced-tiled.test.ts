// The reduced model reads the same tiling terms the exported pictures carry, so the export round trip compares like with like:
// a page with `exportRepeat` draws the reduced variant as "reduced-tiled" (glslTiled); without it, "reduced" keeps the live text.
import { describe, expect, it } from "vitest";
import { key } from "../../src/engine/lights/basic.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { paper } from "../../src/engine/materials/paper.ts";
import { displayVariant, shadeSource } from "../../src/engine/shade.ts";

const LIVE = /_strands\(vec2 q\) \{\n  float side/; // the live fibre function
const TILED = /_strands\(vec2 q\) \{\n  vec2 w/; // the tiled one
const lights = [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 })];
const src = (m: ReturnType<typeof paper>[], variant: "reduced" | "reduced-tiled" | "export-tiled") =>
  shadeSource(m, lights, { variant });

describe("the reduced variant under exportRepeat", () => {
  it("paper's reduced-tiled source holds the tiled fibre and pulp terms and the shift, with the reduced reset", () => {
    const s = src([paper()], "reduced-tiled");
    expect(s).toMatch(TILED);
    expect(s).toContain("pkTileNoise(w * 288.0");
    expect(s).toContain("uniform vec2 uExportShift;");
    expect(s).toContain("#define PK_REDUCED");
    expect(s).not.toMatch(LIVE);
  });
  it("the plain reduced source keeps the live fibre and has no shift", () => {
    const s = src([paper()], "reduced");
    expect(s).toMatch(LIVE);
    expect(s).not.toMatch(TILED);
    expect(s).toContain("#define PK_REDUCED");
    expect(s).not.toContain("uExportShift");
  });
  it("matte follows the same switch", () => {
    const t = src([matte()] as never, "reduced-tiled");
    const p = src([matte()] as never, "reduced");
    expect(t).toContain("pkTileNoise((s.rest + 0.5 + uExportShift)");
    expect(p).toContain("snoise(s.rest * 24.0");
    expect(p).not.toContain("uExportShift");
  });
  it("paper's live text is the tiled text with only the fibre function swapped", () => {
    const m = paper();
    expect(m.glslTiled).not.toBe(m.glsl);
    expect(m.glsl).toMatch(LIVE);
    expect(m.glslTiled).not.toMatch(LIVE);
    expect(m.glslTiled).toMatch(TILED);
  });
});

describe("displayVariant: the switch paint.ts draws with", () => {
  it("reduced model on: tiled with exportRepeat, plain without", () => {
    expect(displayVariant({ reducedModel: true, exportRepeat: true })).toBe("reduced-tiled");
    expect(displayVariant({ reducedModel: true, exportRepeat: false })).toBe("reduced");
    expect(displayVariant({ reducedModel: true })).toBe("reduced");
    expect(displayVariant({ reducedModel: true, exportRepeat: true, albedoView: true })).toBe("reduced-tiled");
  });
  it("reduced model off: the albedo view or the display's own source", () => {
    expect(displayVariant({ reducedModel: false, exportRepeat: true, albedoView: true })).toBe("albedo");
    expect(displayVariant({ reducedModel: false, exportRepeat: true })).toBeUndefined();
    expect(displayVariant({ reducedModel: false })).toBeUndefined();
  });
});
