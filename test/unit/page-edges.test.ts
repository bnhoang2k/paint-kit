// fields.pageEdges: a whole leaf count so the field tiles, the look numbers are written into the GLSL, the seed and the leaf wrap reach the shader.
import { describe, expect, it } from "vitest";
import { PAGE_EDGES_LOOK, pageEdges, pageEdgesGlsl } from "../../src/engine/fields/page-edges.ts";

describe("fields.pageEdges tiling asserts", () => {
  it("builds with a whole count and sets tiles", () => {
    const f = pageEdges({ leaves: 160 });
    expect(f.tiles).toBe(true);
    expect(f.props).toEqual({ leaves: 160 });
  });
  it("throws a named error for a count that is not whole or under 2", () => {
    expect(() => pageEdgesGlsl({ leaves: 160.5 })).toThrow(/pageEdges: leaves must be a whole number so the field tiles/);
    expect(() => pageEdges({ leaves: 1 })).toThrow(/leaves must be at least 2/);
  });
  it("every lattice count is whole", () => {
    expect(Number.isInteger(PAGE_EDGES_LOOK.alongCells)).toBe(true);
    expect(Number.isInteger(PAGE_EDGES_LOOK.fibreCells)).toBe(true);
  });
  it("tiles at its period: leaf ids wrap by the count and every noise is a tiling noise", () => {
    const g = pageEdgesGlsl({ leaves: 160 });
    expect(g).toContain("floor(mod(floor(y * n) + 0.5, n))");
    expect(g).toContain("pkTileNoise(");
    expect(g).not.toMatch(/\bsnoise\(/);
    expect(g).not.toMatch(/e-\d/);
  });
  it("the seed drives every random number", () => {
    const g = pageEdgesGlsl({ leaves: 160 });
    expect(g).toContain("uSeed * 1.37");
    expect(g).toContain("seed * 157.0");
  });
  it("the leaf count reaches the shader and with() rebuilds under the same checks", () => {
    expect(pageEdges({ leaves: 160 }).with!({ leaves: 80 }).props).toEqual({ leaves: 80 });
    expect(() => pageEdges({ leaves: 160 }).with!({ leaves: 79.5 })).toThrow(/whole number/);
  });
});
