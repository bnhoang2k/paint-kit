// Plain paint (Phase 5 Task 8, the owner's decision of 2026-12-04): the matte option, the page rule, the export slope reading, and the brushed field's tiling asserts.
import { describe, expect, it } from "vitest";
import { plainReasons } from "../../src/checks/colour-led.ts";
import { plainSlopeRelief } from "../../src/checks/export.ts";
import { materialReport } from "../../src/engine/hook.ts";
import { BRUSHED_LOOK, brushed, brushedGlsl } from "../../src/engine/fields/brushed.ts";
import { matte } from "../../src/engine/materials/matte.ts";

describe("materials.matte({ plain })", () => {
  it("implies colour-led with the same trimmed reason, declares the relief law it may skip, and reports both", () => {
    const m = matte({ plain: " one coat of eggshell " });
    expect(m.plain).toBe("one coat of eggshell");
    expect(m.colourLed).toBe("one coat of eggshell");
    expect(m.laws).toEqual(["relief"]);
    expect(materialReport(m)).toMatchObject({ colourLed: "one coat of eggshell", plain: "one coat of eggshell" });
  });
  it("leaves a plain matte unset by default, and a colour-led one not plain", () => {
    expect(matte({}).plain).toBeUndefined();
    expect(matte({ colourLed: "oak" }).plain).toBeUndefined();
  });
  it("throws on a blank or non-string reason, and on plain with colourLed", () => {
    expect(() => matte({ plain: "  " })).toThrow(/plain takes the reason/);
    expect(() => matte({ plain: 3 as unknown as string })).toThrow(/plain takes the reason/);
    expect(() => matte({ plain: "x", colourLed: "y" })).toThrow(/set one of them/);
  });
});

describe("plainReasons", () => {
  it("is the distinct reasons when every slot is plain, else null", () => {
    expect(plainReasons([{ plain: "a" }, { plain: "a" }, { plain: "b" }])).toEqual(["a", "b"]);
    expect(plainReasons([{ plain: "a" }, {}])).toBeNull();
    expect(plainReasons([{ plain: " " }])).toBeNull();
    expect(plainReasons([])).toBeNull();
  });
});

describe("plainSlopeRelief", () => {
  const read = (slope?: number) => ({ status: "pass", line: "law", measured: slope === undefined ? {} : { "relief.pictureSlope": slope } });
  it("passes (skips) under the floor, with the reason on the line", () => {
    const r = plainSlopeRelief(read(0.003), 0.01, ["flat paint"]);
    expect(r.status).toBe("pass");
    expect(r.line).toMatch(/relief skip \(the picture-slope floor 0\.01 is skipped: plain paint \(flat paint\)/);
  });
  it("fails a reading that reaches the floor, as a claim with structure", () => {
    const r = plainSlopeRelief(read(0.0185), 0.01, ["flat paint"]);
    expect(r.status).toBe("fail");
    expect(r.line).toMatch(/claims plain but has structure/);
  });
  it("fails a reading exactly at the floor (reaches it)", () => {
    expect(plainSlopeRelief(read(0.01), 0.01, ["flat paint"]).status).toBe("fail");
  });
  it("is partial when the slope was not read", () => {
    expect(plainSlopeRelief(read(), 0.01, ["flat paint"]).status).toBe("partial");
  });
});

describe("fields.brushed tiling asserts", () => {
  it("builds with whole strokes and angle 0 or 90, and sets tiles", () => {
    expect(() => brushedGlsl({ strokes: 250, angle: 0 })).not.toThrow();
    expect(() => brushedGlsl({ strokes: 250, angle: 90 })).not.toThrow();
    expect(brushed({ strokes: 250, angle: 0 }).props).toEqual({ strokes: 250, angle: 0 });
  });
  it("throws on a fractional or zero stroke count", () => {
    expect(() => brushedGlsl({ strokes: 250.5, angle: 0 })).toThrow(/strokes must be a whole number/);
    expect(() => brushedGlsl({ strokes: 0, angle: 0 })).toThrow(/at least 1/);
  });
  it("throws on an angle that does not tile", () => {
    expect(() => brushedGlsl({ strokes: 250, angle: 45 as unknown as 0 })).toThrow(/angle must be 0 or 90/);
  });
  it("throws when the ridge wander could fold a ridge back", () => {
    expect(() => brushedGlsl({ strokes: 10, angle: 0 })).toThrow(/ridge wander/);
  });
  it("writes every look number into the GLSL and no bare int literal for a float", () => {
    const g = brushedGlsl({ strokes: 250, angle: 0 });
    expect(g).toContain(String(BRUSHED_LOOK.ridgeHeight));
    expect(g).toMatch(/vec2 wc = vec2\(12\.0, 6\.0\);/);
  });
});
