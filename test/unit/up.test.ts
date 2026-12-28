// PaintOptions.up (Phase 4 Task 5): the sky's direction in the sheet's frame, resolved by `worldUp`. That it changes
// no pixel is the frame baseline's job (test/pages/frame-baseline.test.ts).
import { describe, expect, it } from "vitest";
import { worldUp } from "../../src/engine/options.ts";
import { shadeSource } from "../../src/engine/shade.ts";
import { matte } from "../../src/engine/materials/matte.ts";

describe("PaintOptions.up", () => {
  it("defaults to +z and is scaled to unit length", () => {
    expect(worldUp(undefined)).toEqual([0, 0, 1]);
    expect(worldUp([0, 3, 0])).toEqual([0, 1, 0]);
    const [x, y, z] = worldUp([1, 2, 2]);
    expect([x, y, z].map((v) => Math.round(v * 1e12) / 1e12)).toEqual([1 / 3, 2 / 3, 2 / 3].map((v) => Math.round(v * 1e12) / 1e12));
  });

  it("throws a RangeError on the zero vector and on anything that is not three finite numbers", () => {
    expect(() => worldUp([0, 0, 0])).toThrow(RangeError);
    expect(() => worldUp([0, 0, 0])).toThrow(/zero vector/);
    for (const bad of [[0, 1], [0, 0, 1, 0], [0, Number.NaN, 1], [0, Number.POSITIVE_INFINITY, 1], "0,0,1"]) expect(() => worldUp(bad as never)).toThrow(RangeError);
  });

  it("the shade pass declares uUp, marked as not a colour, and MatOut's f0 and mirror start at 0 in matBase", () => {
    const src = shadeSource([matte()], []);
    expect(src).toMatch(/uniform vec3 uUp; \/\/ not-colour: the sky's direction/);
    expect(src).toMatch(/struct MatOut \{[^}]*float f0; float mirror; \};/);
    expect(src).toMatch(/m\.f0 = 0\.0;\s*m\.mirror = 0\.0;\s*return m;/);
  });
});
