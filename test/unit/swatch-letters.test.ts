// The two letter swatches: a US letter sheet that does not tile, its fibre in mm, and only the written face ships a PNG colour picture.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { colorFileOf, exportDims, sidecarOf } from "../../src/checks/export-write.ts";
import { loadSwatch } from "../../src/swatch.ts";

const written = loadSwatch("swatches/letter_written");
const blank = loadSwatch("swatches/letter_blank");

describe("letter swatches", () => {
  it.each([
    ["letter_written", written],
    ["letter_blank", blank],
  ])("%s is a US letter sheet (215.9 mm wide, 8.5 x 11) that does not tile", (_, s) => {
    expect(s.view).toEqual({ width: 1024, height: 1325 });
    expect(s.tile?.metres).toBe(0.2159);
    expect(s.tile?.repeat).toBe(false);
    expect(s.seeds).toEqual([1, 2, 3]);
  });

  it("only the written face declares a PNG colour picture, with its reason", () => {
    expect(colorFileOf(written)).toEqual({ ext: "png", type: "image/png" });
    expect(written.export?.colorFormatReason).toMatch(/hairline handwriting/);
    expect(sidecarOf(written, 1, 1024, "test").color).toBe("png");
    expect(colorFileOf(blank)).toEqual({ ext: "jpg", type: "image/jpeg" });
    expect(sidecarOf(blank, 1, 1024, "test")).not.toHaveProperty("color");
  });

  it("a 1024 px export keeps the sheet's 8.5 x 11 aspect", () => {
    expect(exportDims(1024, written.view!)).toMatchObject({ width: 1024, height: 1325 });
    expect(exportDims(1024, blank.view!)).toMatchObject({ width: 1024, height: 1325 });
  });

  it.each(["letter_written", "letter_blank"])("%s sets no dark-scheme tokens: the paper stays light", (name) => {
    const html = readFileSync(`swatches/${name}/index.html`, "utf8");
    expect(html).not.toMatch(/prefers-color-scheme:\s*dark/);
  });

  it.each(["letter_written", "letter_blank"])("%s draws paper's fibre in mm (passes metres)", (name) => {
    const html = readFileSync(`swatches/${name}/index.html`, "utf8");
    expect(html).toMatch(/metres:\s*TILE\.metres/);
  });
});
