// fields.weave: whole even counts so the field tiles, its look numbers are checked when a field is built.
import { describe, expect, it } from "vitest";
import { WEAVE_LOOK, WEAVE_YARNS, weave, weaveGlsl, yarnLook } from "../../src/engine/fields/weave.ts";

describe("fields.weave tiling asserts", () => {
  it("builds with a whole even count and sets tiles", () => {
    const f = weave({ threads: 64 });
    expect(f.tiles).toBe(true);
    expect(f.props).toEqual({ threads: 64 });
  });
  it("throws a named error for a count that is not whole, odd or under 2", () => {
    expect(() => weaveGlsl({ threads: 64.5 })).toThrow(/weave: threads must be a whole number so the field tiles/);
    expect(() => weaveGlsl({ threads: 63 })).toThrow(/weave: threads must be even/);
    expect(() => weave({ threads: 0 })).toThrow(/threads must be at least 2/);
  });
  it("every lattice count in the look is whole, and the under share is ordered", () => {
    expect(Number.isInteger(WEAVE_LOOK.slubCells)).toBe(true);
    expect(Number.isInteger(WEAVE_LOOK.striations)).toBe(true);
    expect(Number.isInteger(WEAVE_LOOK.striationTilt)).toBe(true);
    expect(WEAVE_LOOK.underShare).toBeGreaterThanOrEqual(0);
    expect(WEAVE_LOOK.underShare).toBeLessThanOrEqual(1);
  });
  it("writes the look into the GLSL with decimal points, wrapping thread ids by the count", () => {
    const g = weaveGlsl({ threads: 64 });
    expect(g).toContain("0.0055");
    expect(g).toContain("floor(mod(ia + 0.5, n))");
    expect(g).not.toMatch(/e-\d/);
  });
  it("with() rebuilds under the same checks", () => {
    expect(() => weave({ threads: 64 }).with!({ threads: 63 })).toThrow(/even/);
  });
});

// Yarn-dyed cloth (a colour sett on warp and weft) and the named yarns (fine, linen, wool).
const PLAID: [number, number][] = [[3, 10], [0, 2], [2, 10], [3, 2], [1, 10], [0, 6], [3, 2], [0, 6]];

describe("fields.weave colour setts", () => {
  it("writes the slot only for a yarn-dyed cloth", () => {
    expect(weave({ threads: 64 }).writes).not.toContain("slot");
    expect(weave({ threads: 48, warp: PLAID }).writes).toContain("slot");
  });
  it("refuses a sett whose repeat does not divide threads, naming the tile edge", () => {
    expect(() => weaveGlsl({ threads: 50, warp: PLAID })).toThrow(/warp sett repeats every 48 threads, which does not divide threads \(50\)/);
    expect(() => weaveGlsl({ threads: 48, warp: PLAID, weft: [[0, 5]] })).toThrow(/weft sett repeats every 5 threads/);
    // A repeat that divides threads a whole number of times closes on the edge.
    expect(() => weaveGlsl({ threads: 96, warp: PLAID })).not.toThrow();
  });
  it("refuses a slot outside 0..3, a count under 1, an empty sett and a weft with no warp", () => {
    expect(() => weaveGlsl({ threads: 48, warp: [[4, 48]] })).toThrow(/slot must be a whole number 0..3/);
    expect(() => weaveGlsl({ threads: 48, warp: [[0, 0], [1, 48]] })).toThrow(/threads must be a whole number of at least 1/);
    expect(() => weaveGlsl({ threads: 48, warp: [] })).toThrow(/at least one/);
    expect(() => weaveGlsl({ threads: 48, weft: PLAID })).toThrow(/weft needs warp/);
  });
  it("writes each run's edge into the slot lookup, wrapped by the repeat", () => {
    const g = weaveGlsl({ threads: 48, warp: PLAID, weft: [[1, 24], [2, 24]] });
    expect(g).toContain("float k = mod(id, 48.0);");
    expect(g).toContain("if (k < 10.0) return 3.0;");
    expect(g).toContain("if (k < 42.0) return 3.0;");
    expect(g).toMatch(/float weaveWeftSlot\(float id\) \{\n  float k = mod\(id, 48.0\);[^\n]*\n  if \(k < 24.0\) return 1.0;\n  return 2.0;/);
  });
  it("with() rebuilds under the sett checks", () => {
    expect(() => weave({ threads: 48, warp: PLAID }).with!({ threads: 50 })).toThrow(/does not divide/);
  });
});

describe("fields.weave yarns", () => {
  it("the fine yarn writes no yarn-option code (swatches/cloth unchanged)", () => {
    const g = weaveGlsl({ threads: 64 });
    expect(g).toBe(weaveGlsl({ threads: 64, yarn: "fine" }));
    expect(g).not.toMatch(/plyRidge|pkTileNoise\(uv|pow\(/);
  });
  it("turns a pitch-unit yarn into whole lattice counts per tile", () => {
    for (const [name, y] of Object.entries(WEAVE_YARNS)) {
      for (const n of [2, 48, 56, 64, 200]) {
        const L = yarnLook(y, n);
        for (const k of ["slubCells", "striations", "striationTilt", "plyCycles", "turnCycles", "fuzzCells", "heatherCells"] as const)
          expect(Number.isInteger(L[k]), `${name} ${k} at ${n}`).toBe(true);
        expect(L.threadHeight).toBeCloseTo(y.height / n, 12);
      }
    }
    // 48 / 2.86 = 16.8 turns, rounded to 17; two plies give 34 grooves, a whole multiple of the plies so one ply's colour closes on the edge.
    expect(yarnLook(WEAVE_YARNS.wool, 48).turnCycles).toBe(17);
    expect(yarnLook(WEAVE_YARNS.wool, 48).plyCycles).toBe(34);
  });
  it("writes the wool's ply grooves and fuzz and the linen's shaped slubs", () => {
    const wool = weaveGlsl({ threads: 48, yarn: "wool" });
    expect(wool).toContain("plyRidge");
    expect(wool).toContain("pkTileNoise(uv * 384.0, vec2(384.0)");
    const linen = weaveGlsl({ threads: 56, yarn: "linen" });
    expect(linen).toContain("slub = pow(max(slub, 0.0), 2.5);");
    expect(linen).not.toContain("plyRidge");
    expect(wool).not.toMatch(/e-\d/);
    expect(linen).not.toMatch(/e-\d/);
  });
  it("throws a named error for an unknown yarn", () => {
    expect(() => weaveGlsl({ threads: 48, yarn: "silk" as never })).toThrow(/yarn must be one of fine, linen, wool/);
  });
});

describe("fields.weave yarn look (round 2: float shape, colour in the yarn, ragged colour edges)", () => {
  it("each named yarn narrows from its middle to its dive and stays in its own pitch", () => {
    for (const y of Object.values(WEAVE_YARNS)) {
      expect(y.widthEnd).toBeLessThan(y.widthMid);
      expect(y.widthMid).toBeLessThanOrEqual(1);
      expect(y.liftPower).toBeGreaterThan(0);
      expect(y.liftPower).toBeLessThanOrEqual(1);
    }
  });
  it("writes the width that swells with the lift, the heather, the twist's colour and the jittered colour read", () => {
    const g = weaveGlsl({ threads: 48, yarn: "wool", warp: PLAID });
    expect(g).toContain("float width = min(1.0, (0.55 + ");
    expect(g).toContain("pow(abs(2.0 * f) / width, 3.0)");
    expect(g).toContain("float hatch = 0.5 + 0.5 * cos(6.2831853 * turn);");
    expect(g).toMatch(/float wander = pkTileNoise\(vec2\(b \* 16\.0,/); // 48 / 3 pitches
    expect(g).toMatch(/vec2 cu = uv \+ 0\.00177083333333333\d+ \* jit;/); // half of 0.17 pitch at 48 threads
    expect(g).toContain("weaveWarpSlot(floor(mod(floor(cu.x * n) + 0.5, n)))");
    expect(g).not.toMatch(/e-\d/);
  });
  it("an undyed named yarn still writes no slot channel", () => {
    expect(weave({ threads: 56, yarn: "linen" }).writes).toEqual(["height", "coverage", "ink"]);
  });
});
