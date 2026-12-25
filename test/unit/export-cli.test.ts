// `paint-kit export`'s plain-data side: the sidecar and the --size / --seed parsers.
import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { colorFileOf, colorQualityOf, exportDims, seedOf, sidecarOf, sizeOf } from "../../src/checks/export-write.ts";
import { EXPORT_NOT_SQUARE, checkExport } from "../../src/engine/export.ts";
import { UsageError } from "../../src/checks/gate.ts";
import { COLOR_PNG_NO_REASON, COLOR_PNG_REPEATS, COLOR_QUALITY_NO_REASON, COLOR_QUALITY_PNG, COLOR_QUALITY_RANGE, loadSwatch } from "../../src/swatch.ts";

const swatch = loadSwatch("swatches/00-plain");

describe("export sidecar", () => {
  it("sidecar names no path", () => {
    const s = sidecarOf(swatch, 1, 256, "0.1.2");
    const strings = Object.values(s).filter((v): v is string => typeof v === "string");
    expect(strings.length).toBeGreaterThan(0);
    for (const v of strings) expect(v).not.toMatch(/[/\\]/);
    expect(Object.keys(s).sort()).toEqual(["aspect", "kit", "metres", "name", "repeat", "seed", "size"]);
    expect(s.aspect).toBe(1);
  });

  it("sidecar carries metres", () => {
    expect(sidecarOf(swatch, 1, 256, "0.1.2").metres).toBe(swatch.tile.metres);
  });
});

describe("export size follows the view's aspect", () => {
  const letter = { width: 500, height: 647 };
  it("a square view gives a square set", () => {
    expect(exportDims(256, { width: 640, height: 640 })).toEqual({ width: 256, height: 256, aspect: 1 });
  });
  it("a tall view gives tall pictures: --size is the short side, the long side is round(size x aspect)", () => {
    expect(exportDims(1024, letter)).toMatchObject({ width: 1024, height: 1325 }); // 1024 x 647 / 500 = 1325.0
    expect(exportDims(500, letter)).toMatchObject({ width: 500, height: 647 });
    expect(exportDims(256, { width: 400, height: 300 })).toMatchObject({ width: 341, height: 256 }); // a wide view is wide
  });
  it("the sidecar carries aspect, long side over short, and keeps metres as the short side", () => {
    const s = sidecarOf({ ...swatch, tile: { ...swatch.tile, repeat: false, metres: 0.2159 }, view: letter }, 1, 500, "0.1.2");
    expect(s.aspect).toBeCloseTo(1.294, 6);
    expect(s.metres).toBe(0.2159);
    expect(s.size).toBe(500);
  });
  it("the engine refuses a picture that repeats and is not square, and a long side past 8192", () => {
    expect(() => checkExport(64, [], [], true, 96)).toThrow(EXPORT_NOT_SQUARE(64, 96));
    expect(() => checkExport(64, [], [], false, 96)).not.toThrow();
    expect(() => checkExport(4096, [], [], false, 8193)).toThrow(/long side/);
    expect(() => checkExport(5000, [], [], false, 5000)).toThrow(/^paint-kit: exportMaps takes a whole size/);
  });
  it("swatch.json refuses a non-square view with repeat true, naming the field", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "pk-swatch-"));
    try {
      const raw = JSON.parse(readFileSync("swatches/00-plain/swatch.json", "utf8")) as Record<string, unknown>;
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, "swatch.json"), JSON.stringify({ ...raw, view: letter }));
      expect(() => loadSwatch(dir)).toThrow(/tile\.repeat must be false for a swatch whose view is not square \(500 x 647\)/);
      writeFileSync(path.join(dir, "swatch.json"), JSON.stringify({ ...raw, view: letter, tile: { ...(raw.tile as object), repeat: false } }));
      expect(loadSwatch(dir).view).toEqual(letter);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("a PNG colour picture (swatch.json export.colorFormat)", () => {
  const letter = { width: 500, height: 647 };
  const REASON = "a sheet with hairline handwriting; JPEG blurs strokes at 1-2 px";
  /** loadSwatch on 00-plain's swatch.json with `patch` laid over, in a scratch folder. */
  const load = (patch: Record<string, unknown>) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "pk-swatch-"));
    try {
      const raw = JSON.parse(readFileSync("swatches/00-plain/swatch.json", "utf8")) as Record<string, unknown>;
      writeFileSync(path.join(dir, "swatch.json"), JSON.stringify({ ...raw, ...patch }));
      return loadSwatch(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const sheet = { view: letter, tile: { metres: 0.2159, repeat: false } };

  it("is read for a sheet that does not tile, with a reason, and the export writes _color.png and says so in the sidecar", () => {
    const s = load({ ...sheet, export: { colorFormat: "png", colorFormatReason: REASON } });
    expect(s.export).toEqual({ colorFormat: "png", colorFormatReason: REASON });
    expect(colorFileOf(s)).toEqual({ ext: "png", type: "image/png" });
    const side = sidecarOf(s, 1, 500, "0.1.2");
    expect(side.color).toBe("png");
    expect(Object.keys(side).sort()).toEqual(["aspect", "color", "kit", "metres", "name", "repeat", "seed", "size"]);
  });

  it("is refused on a swatch whose tile repeats (planted fault: a repeating swatch declaring PNG)", () => {
    expect(() => load({ export: { colorFormat: "png", colorFormatReason: REASON } })).toThrow(COLOR_PNG_REPEATS);
  });

  it("is refused with a blank or missing reason, and a format other than jpeg or png is refused", () => {
    expect(() => load({ ...sheet, export: { colorFormat: "png", colorFormatReason: "  " } })).toThrow(COLOR_PNG_NO_REASON);
    expect(() => load({ ...sheet, export: { colorFormat: "png" } })).toThrow(COLOR_PNG_NO_REASON);
    expect(() => load({ ...sheet, export: { colorFormat: "webp", colorFormatReason: REASON } })).toThrow(/export\.colorFormat must be "jpeg" or "png"/);
  });

  it("unset, the colour picture is JPEG and the sidecar is as it was", () => {
    expect(colorFileOf(swatch)).toEqual({ ext: "jpg", type: "image/jpeg" });
    expect(sidecarOf(swatch, 1, 256, "0.1.2")).not.toHaveProperty("color");
  });
});

describe("a higher JPEG quality for one swatch (swatch.json export.colorQuality)", () => {
  const REASON = "a plaid whose yarn colours change every few pixels; the export check measured 0.92 off the live swatch";
  const load = (patch: Record<string, unknown>) => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "pk-swatch-"));
    try {
      const raw = JSON.parse(readFileSync("swatches/00-plain/swatch.json", "utf8")) as Record<string, unknown>;
      writeFileSync(path.join(dir, "swatch.json"), JSON.stringify({ ...raw, ...patch }));
      return loadSwatch(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it("is read on a repeating tile with a reason; the picture stays a JPEG, at that quality, and the sidecar is as it was", () => {
    const s = load({ export: { colorQuality: 1, colorQualityReason: REASON } });
    expect(s.export).toEqual({ colorQuality: 1, colorQualityReason: REASON });
    expect(colorFileOf(s)).toEqual({ ext: "jpg", type: "image/jpeg" });
    expect(colorQualityOf(s)).toBe(1);
    expect(sidecarOf(s, 1, 256, "0.1.2")).not.toHaveProperty("color");
  });

  it("unset, the quality is the kit's 0.92", () => {
    expect(colorQualityOf(swatch)).toBe(0.92);
  });

  it("is refused at or under 0.92, over 1.0 or not a number (planted faults: a swatch lowering or overshooting the quality)", () => {
    for (const q of [0.92, 0.5, 1.01, "0.97", null]) expect(() => load({ export: { colorQuality: q, colorQualityReason: REASON } })).toThrow(COLOR_QUALITY_RANGE);
  });

  it("is refused with a blank or missing reason (planted fault: a silent quality raise)", () => {
    expect(() => load({ export: { colorQuality: 0.97 } })).toThrow(COLOR_QUALITY_NO_REASON);
    expect(() => load({ export: { colorQuality: 0.97, colorQualityReason: " " } })).toThrow(COLOR_QUALITY_NO_REASON);
  });

  it("is refused on a PNG colour picture, and an empty export block is refused", () => {
    const sheet = { view: { width: 500, height: 647 }, tile: { metres: 0.2159, repeat: false } };
    expect(() => load({ ...sheet, export: { colorFormat: "png", colorFormatReason: REASON, colorQuality: 1, colorQualityReason: REASON } })).toThrow(COLOR_QUALITY_PNG);
    expect(() => load({ export: {} })).toThrow(/swatch\.json: export must be/);
  });

  it("the kept wool plaid declares it with a reason, and its planted copy without it loads at the default", () => {
    const wool = loadSwatch("swatches/wool_plaid");
    expect(colorQualityOf(wool)).toBe(1);
    expect(wool.export?.colorQualityReason).toMatch(/0\.92/);
    expect(colorQualityOf(loadSwatch("test/faults/export-wool_plaid-jpeg-default"))).toBe(0.92);
  });
});

describe("export arguments", () => {
  it("export rejects a size out of range", () => {
    for (const bad of ["0", "9000", "abc", "63.5", ""]) {
      expect(() => sizeOf(bad)).toThrow(UsageError);
      expect(() => sizeOf(bad)).toThrow(/64 to 4096/);
    }
    expect(sizeOf("64")).toBe(64);
    expect(sizeOf("4096")).toBe(4096);
  });

  it("export rejects a seed that is not whole", () => {
    expect(() => seedOf("x")).toThrow(UsageError);
    expect(seedOf("3")).toBe(3);
  });
});
