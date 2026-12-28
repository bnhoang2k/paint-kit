// `materials.sheen`'s highlight keeps one width scale at every `anisotropy`. The shade pass has two lobes, picked by
// MatOut's `aniso`: at exactly 0 the wide round one of paper and ink, whose width reads `rough` on another scale. Sheen
// handed it 0 at `anisotropy: 0`, so a satin's highlight jumped to 2.9 times its width at 0.01, and roughness 0 stopped
// at a width of 0.088, far from polished. The widths are read through `blurFrame`, the TS twin of the shader's lobe;
// test/pages/tilt.test.ts holds the drawn picture.
import { describe, expect, it } from "vitest";
import { blurFrame } from "../../src/engine/lights/surround.ts";
import { sheen } from "../../src/engine/materials/sheen.ts";

/** The highlight's two slope widths, along the grain and across it, from the values sheen hands its shader. */
const widths = (roughness: number, anisotropy?: number): [number, number] => {
  const u = sheen({ roughness, ...(anisotropy === undefined ? {} : { anisotropy }) }).uniforms as { rough: number; aniso: number };
  return blurFrame([0, 0, 1], { rough: u.rough, aniso: u.aniso, grain: [1, 0, 0] }).sig;
};
const ROUGHNESS = [0.03, 0.1, 0.3, 0.5, 0.7, 1];

describe("sheen's highlight width", () => {
  it("does not jump where the streak starts: anisotropy 0 against 0.01, at every roughness", () => {
    for (const r of ROUGHNESS) {
      const [along, across] = widths(r, 0);
      const [along1, across1] = widths(r, 0.01);
      // The streak itself asks for 1% along the grain and 0.9% across it.
      expect(Math.abs(along1 / along - 1)).toBeLessThan(0.011);
      expect(Math.abs(across1 / across - 1)).toBeLessThan(0.011);
    }
  });
  it("is round at anisotropy 0 and with none given, and as wide as the roughness says", () => {
    for (const r of ROUGHNESS)
      for (const a of [0, undefined]) {
        const [along, across] = widths(r, a);
        expect(Math.abs(along / across - 1)).toBeLessThan(0.001);
        expect(along).toBeCloseTo(r / Math.SQRT2, 3);
      }
  });
  it("can be polished: roughness 0 is the narrowest highlight, not a wide one", () => {
    expect(widths(0)[0]).toBeCloseTo(0.03 / Math.SQRT2, 3);
  });
});
