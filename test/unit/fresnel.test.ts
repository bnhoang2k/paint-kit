// The shared Fresnel chunk (Phase 4 Task 5): Schlick's reflectance and the head-on reflectance from an index, in
// TypeScript, and the GLSL the shade pass stitches in (the thin film calls the shared one).
import { describe, expect, it } from "vitest";
import { GLSL_FILM } from "../../src/engine/glsl/film.ts";
import { GLSL_FRESNEL, f0OfIor, schlick } from "../../src/engine/glsl/fresnel.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { film } from "../../src/engine/materials/film.ts";
import { shadeSource } from "../../src/engine/shade.ts";

describe("Fresnel", () => {
  it("f0OfIor(1.33) is water's head-on reflectance, 0.0201", () => {
    expect(Math.abs(f0OfIor(1.33) - 0.0201)).toBeLessThan(0.0005);
    expect(f0OfIor(1)).toBe(0);
  });

  it("schlick is f0 head-on, 1 at grazing, and rises as the cosine falls", () => {
    for (const f0 of [0, 0.02, 0.04, 0.5]) {
      expect(schlick(f0, 1)).toBe(f0);
      expect(schlick(f0, 0)).toBe(1);
      let last = -1;
      for (let c = 1; c >= 0; c -= 0.05) {
        const r = schlick(f0, c);
        expect(r).toBeGreaterThanOrEqual(last);
        last = r;
      }
    }
    // Strictly rising for f0 under 1: one step off head-on already reflects more.
    expect(schlick(0.02, 0.9)).toBeGreaterThan(schlick(0.02, 1));
    expect(schlick(0.02, 0.1)).toBeGreaterThan(schlick(0.02, 0.5));
    // The fifth power: half-way off head-on, (1 - 0.5)^5 = 1/32 of the rest reflects.
    expect(schlick(0, 0.5)).toBe(1 / 32);
    expect(schlick(0.04, 0.5)).toBeCloseTo(0.04 + 0.96 / 32, 15);
    // The cosine is clamped, as the GLSL's is.
    expect(schlick(0.02, 2)).toBe(schlick(0.02, 1));
    expect(schlick(0.02, -1)).toBe(schlick(0.02, 0));
  });

  it("the GLSL defines pkSchlick and pkF0, and the film calls the shared one", () => {
    expect(GLSL_FRESNEL).toMatch(/float pkSchlick\(float f0, float c\)/);
    expect(GLSL_FRESNEL).toMatch(/float pkF0\(float ior\)/);
    expect(GLSL_FILM).not.toMatch(/pk_filmSchlick/);
    expect(GLSL_FILM).toMatch(/pkSchlick\(/);
    // Stitched in once, before the film that calls it, on a page with a film and on one without.
    const withFilm = shadeSource([film({ range: [100, 400], ior: 1.3, base: "dielectric", pull: 0.3, pullTarget: "nearest" })], []);
    expect(withFilm.split("float pkSchlick(").length).toBe(2);
    expect(withFilm.indexOf("float pkSchlick(")).toBeLessThan(withFilm.indexOf("vec3 filmSpec("));
    expect(shadeSource([matte()], [])).toContain("float pkSchlick(");
  });
});
