// The export pass's plain-data side (src/engine/export.ts): the channel encodings, the named errors and the checks that run
// before anything is drawn.
import { describe, expect, it } from "vitest";
import { linearToSrgb } from "../../src/engine/colour.ts";
import { EXPORT_NOT_TILED, EXPORT_UNSUPPORTED, checkExport, encodeNormal } from "../../src/engine/export.ts";

describe("export plain data", () => {
  it("encodes a normal as n * 0.5 + 0.5, +Y up", () => {
    expect([0, 0, 1].map(encodeNormal)).toEqual([0.5, 0.5, 1]);
    expect([0, 1, 0].map(encodeNormal)).toEqual([0.5, 1, 0.5]);
  });

  it("encodes linear to sRGB at the curve's knee", () => {
    expect(Math.abs(linearToSrgb(0.0031308) - 0.04045)).toBeLessThan(1e-4);
    expect(linearToSrgb(0)).toBe(0);
    expect(Math.abs(linearToSrgb(1) - 1)).toBeLessThan(1e-9);
  });

  it("names its argument in each error", () => {
    expect(EXPORT_UNSUPPORTED(1, "foil")).toContain("slot 1");
    expect(EXPORT_UNSUPPORTED(1, "foil")).toContain("foil");
    expect(EXPORT_UNSUPPORTED(1, "foil")).toContain("three.js's standard material cannot show it");
    expect(EXPORT_NOT_TILED("shape")).toContain("fields.shape");
  });

  it("stops a foil, film, glass or water slot and an untiled field, and lets a tiled matte through", () => {
    const tiled = [{ kind: "shape", tiles: true }];
    for (const id of ["foil", "film", "glass", "water"]) expect(() => checkExport(64, [{ id: "matte" }, { id }], tiled, true)).toThrow(EXPORT_UNSUPPORTED(1, id));
    expect(() => checkExport(64, [{ id: "matte" }], [{ kind: "shape" }], true)).toThrow(EXPORT_NOT_TILED("shape"));
    expect(() => checkExport(64, [{ id: "matte" }], [{ kind: "shape" }], false)).not.toThrow();
    expect(() => checkExport(64, [{ id: "matte" }, { id: "paper" }], tiled, true)).not.toThrow();
    expect(() => checkExport(0, [{ id: "matte" }], tiled, true)).toThrow(RangeError);
  });
});
