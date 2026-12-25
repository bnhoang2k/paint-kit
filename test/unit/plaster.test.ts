// fields.plaster: whole counts so the field tiles, its look numbers are checked when a field is built.
import { describe, expect, it } from "vitest";
import { PLASTER_LOOK, plaster, plasterGlsl } from "../../src/engine/fields/plaster.ts";

describe("fields.plaster tiling asserts", () => {
  it("builds with whole counts and sets tiles", () => {
    const f = plaster({ lumps: 4, trowel: 36 });
    expect(f.tiles).toBe(true);
    expect(f.props).toEqual({ lumps: 4, trowel: 36 });
  });
  it("throws a named error for a count that is not whole", () => {
    expect(() => plasterGlsl({ lumps: 4.5, trowel: 36 })).toThrow(/plaster: lumps must be a whole number so the field tiles/);
    expect(() => plasterGlsl({ lumps: 4, trowel: 36.25 })).toThrow(/plaster: trowel must be a whole number so the field tiles/);
    expect(() => plaster({ lumps: 4, trowel: 35.9 })).toThrow(/trowel must be a whole number/);
  });
  it("throws for a count under 1", () => {
    expect(() => plasterGlsl({ lumps: 0, trowel: 36 })).toThrow(/lumps must be at least 1/);
    expect(() => plasterGlsl({ lumps: 4, trowel: 0 })).toThrow(/trowel must be at least 1/);
  });
  it("every lattice count in the look is whole, and the patch edge is ordered", () => {
    for (const n of [PLASTER_LOOK.lumpOctaves, PLASTER_LOOK.patchOctaves, PLASTER_LOOK.patchCells, PLASTER_LOOK.grainCells, ...PLASTER_LOOK.mottleCells]) expect(Number.isInteger(n)).toBe(true);
    expect(PLASTER_LOOK.patchLo).toBeLessThan(PLASTER_LOOK.patchHi);
  });
  it("writes the look into the GLSL with decimal points, wrapping the stroke cells by the lattice count", () => {
    const g = plasterGlsl({ lumps: 4, trowel: 36 });
    expect(g).toContain("0.0033");
    expect(g).toContain("floor(mod(cell + 0.5, sc))");
    expect(g).not.toMatch(/e-\d/);
  });
  it("with() rebuilds under the same checks", () => {
    expect(() => plaster({ lumps: 4, trowel: 36 }).with!({ trowel: 1.5 })).toThrow(/whole number/);
  });
});
