// Colour-led materials (Phase 5 Task 7 fix round 4, the owner's decision of 2026-12-04): the matte option, the page rule and the relief law's skip.
import { describe, expect, it } from "vitest";
import { colourLedReasons } from "../../src/checks/colour-led.ts";
import { NO_SCALE_REASON, closeMmPerPx, closeViewOf, readHooks } from "../../src/checks/detail.ts";
import { plainRelief, reliefVerdict } from "../../src/checks/laws/relief.ts";
import type { Target } from "../../src/checks/types.ts";
import { materialReport } from "../../src/engine/hook.ts";
import { key } from "../../src/engine/lights/basic.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { paper } from "../../src/engine/materials/paper.ts";
import { shadeSource } from "../../src/engine/shade.ts";

describe("materials.matte({ colourLed })", () => {
  it("declares the relief law by default and no colour-led reason", () => {
    const m = matte({ tone: 0 });
    expect(m.laws).toEqual(["relief"]);
    expect(m.colourLed).toBeUndefined();
    expect(materialReport(m).colourLed).toBeUndefined();
  });
  it("is held to the relief law when colour-led, and carries the reason to __paint.materials()", () => {
    const m = matte({ tone: 0, colourLed: " a sanded board " });
    expect(m.laws).toEqual(["relief"]);
    expect(m.colourLed).toBe("a sanded board");
    expect(materialReport(m).colourLed).toBe("a sanded board");
    // `with` keeps the claim, as the hook's setMaterial rebuilds it.
    expect(m.with!({ tone: 0.5 }).colourLed).toBe("a sanded board");
  });
  it.each([[""], ["   "], [42], [true]])("throws on a claim with no reason (%j): no silent opt-out", (why) => {
    expect(() => matte({ colourLed: why as unknown as string })).toThrow(/colourLed takes the reason/);
  });
});

describe("colourLedReasons: a page is colour-led only when every slot is", () => {
  it("is null for no slots, a slot with no claim, or a blank claim", () => {
    expect(colourLedReasons([])).toBeNull();
    expect(colourLedReasons([{ colourLed: "a" }, {}])).toBeNull();
    expect(colourLedReasons([{ colourLed: " " }])).toBeNull();
  });
  it("gives the distinct reasons when every slot is colour-led", () => {
    expect(colourLedReasons([{ colourLed: "a" }, { colourLed: "a" }, { colourLed: "b" }])).toEqual(["a", "b"]);
  });
});

describe("plainRelief: the relief law on a plain-paint swatch, its one declared way out", () => {
  it("skips under the slope floor, naming the reason and the slope", () => {
    const r = plainRelief(["one coat of eggshell"], 0.0056, 0.011);
    expect(r.status).toBe("skip");
    expect(r.line).toMatch(/plain paint: one coat of eggshell; the surface's rms slope 0\.0056/);
  });
  it("fails a claim on a surface whose slope is over the floor", () => {
    const r = plainRelief(["oak"], 0.0232, 0.011);
    expect(r.status).toBe("fail");
    expect(r.line).toMatch(/claims plain but has structure/);
  });
});

describe("reliefVerdict on a swatch: the slope is judged and the height range is not", () => {
  const lim = { diff: 0.003, raw: 0.001, range: 0.003, slope: 0.011 };
  const board = { diff: 0.0047, raw: 0.0021, brightness: 0.4, range: 0.0003, slope: 0.0227 };
  it("passes a board that stands under the height floor", () => {
    expect(reliefVerdict(board, lim).status).toBe("pass");
  });
  it("fails a sheet with height and no slope, and one whose frame does not change", () => {
    expect(reliefVerdict({ ...board, range: 0.05, slope: 0.011 }, lim).line).toMatch(/the surface is flat: rms slope 0\.011/);
    expect(reliefVerdict({ ...board, diff: 0.003 }, lim).status).toBe("fail");
  });
});

describe("closeViewOf: the detail check's view at the scale of a swatch's own dial structure", () => {
  const swatch = (metres: number, detailScaleMm?: number, width = 640, height = 640) =>
    ({ url: "x", control: false, bar: { view: { width, height } }, swatch: { tile: { metres, repeat: true, ...(detailScaleMm === undefined ? {} : { detailScaleMm }) } } }) as unknown as Target;
  const mm = (metres: number, scaleMm: number) => closeMmPerPx(metres, scaleMm, 640, 4, 8192);
  it("is null with no physical size, and with no declared structure size", () => {
    expect(closeViewOf({ url: "x", control: false, bar: null } as Target, 4, 8192)).toBeNull();
    expect(closeViewOf(swatch(0.6), 4, 8192)).toBeNull();
  });
  it("the 4 px rule: one period spans 4 px (trim 1.04 mm on 0.5 m -> 0.26 mm per px, 1923 px; centre 640 x 640)", () => {
    expect(mm(0.5, 1.04)).toBeCloseTo(0.26, 10);
    expect(closeViewOf(swatch(0.5, 1.04), 4, 8192)).toEqual({ mmPerPx: 0.26, width: 1923, height: 1923, clip: { x: 642, y: 642, width: 640, height: 640 } });
  });
  it("plaster: a 1 mm period on a 1.5 m tile reads at 0.25 mm per px, 6000 px", () => {
    expect(closeViewOf(swatch(1.5, 1), 4, 8192)!.width).toBe(6000);
  });
  it("the floor at the default view: never coarser than it (a 10.4 mm period on a 0.5 m tile reads at the standard view)", () => {
    expect(mm(0.5, 10.4)).toBeCloseTo(500 / 640, 10);
    expect(closeViewOf(swatch(0.5, 10.4), 4, 8192)).toBeNull();
  });
  it("the 8192 px cap: wood's 0.29 mm on 0.6 m would need 8276 px, so it reads at 600 / 8192 mm per px", () => {
    expect(mm(0.6, 0.29)).toBeCloseTo(600 / 8192, 10);
    expect(closeViewOf(swatch(0.6, 0.29), 4, 8192)!.width).toBe(8192);
  });
  it("scales the long side with the short one and keeps the page's own view size as the crop", () => {
    const c = closeViewOf(swatch(0.5, 1.04, 960, 600), 4, 8192)!;
    expect(c.height).toBe(Math.round(500 / 0.26));
    expect(c.width).toBe(Math.round(960 * (c.height / 600)));
    expect(c.clip).toEqual({ x: Math.round((c.width - 960) / 2), y: Math.round((c.height - 600) / 2), width: 960, height: 600 });
  });
});

describe("detail's albedo read (Task 9 fix round 1)", () => {
  const swatch = (detailScaleMm: number) =>
    ({ url: "x", control: false, bar: { view: { width: 640, height: 640 } }, swatch: { tile: { metres: 0.5, repeat: true, detailScaleMm } } }) as unknown as Target;
  it("a colour-led page turns the albedo view on, and a page that is not colour-led does not", () => {
    expect(readHooks(["a sanded top"])).toEqual(["__paint.setAlbedoView(true)"]);
    expect(readHooks(null)).toEqual([]);
  });
  it("a colour-led page read at the STANDARD view (its scale is coarser than the default view, so there is no close view) still turns the albedo view on", () => {
    expect(closeViewOf(swatch(10.4), 4, 8192)).toBeNull();
    expect(readHooks(["flat coat"])).toContain("__paint.setAlbedoView(true)");
  });
  it("names the reason a colour-led swatch with no declared scale fails", () => {
    expect(NO_SCALE_REASON).toBe("colour-led swatch declares no detail scale");
  });
});

// Kit-fix unit (Phase 5): matte's colour variation tiles under the tiled export only; the live source is as it was.
describe("matte's colour variation under the tiled export", () => {
  const lights = [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 })];
  const m = [matte()];
  it("has its own tiled text: pkTileNoise with 24 whole cells, no snoise", () => {
    expect(m[0]!.glsl).toContain("snoise(s.rest * 24.0");
    expect(m[0]!.glslTiled).toContain("pkTileNoise(");
    expect(m[0]!.glslTiled).toContain("vec2(24.0)");
    expect(m[0]!.glslTiled).not.toContain("snoise(");
  });
  it("shows only in the export-tiled source; the display and plain export sources keep snoise", () => {
    const tiled = shadeSource(m, lights, { variant: "export-tiled" });
    const plain = shadeSource(m, lights, { variant: "export" });
    const display = shadeSource(m, lights);
    expect(tiled).toContain("pkTileNoise((s.rest + 0.5 + uExportShift)");
    expect(tiled).toContain("uniform vec2 uExportShift;");
    for (const s of [plain, display]) {
      expect(s).toContain("snoise(s.rest * 24.0");
      expect(s).not.toContain("uExportShift");
    }
  });
});

describe("materials.paper({ colourLed })", () => {
  it("unset, and set, the paper declares the relief law; set, it reports the reason", () => {
    expect(paper().laws).toEqual(["relief"]);
    expect(paper().colourLed).toBeUndefined();
    const m = paper({ colourLed: " a flat sheet of writing paper " });
    expect(m.laws).toEqual(["relief"]);
    expect(m.colourLed).toBe("a flat sheet of writing paper");
    expect(materialReport(m).colourLed).toBe("a flat sheet of writing paper");
    expect(m.with!({ fibre: 0.5 }).colourLed).toBe("a flat sheet of writing paper");
  });
  it("its flag reaches colourLedReasons, the page rule colourLedOf reads, and a matte beside it breaks the rule", () => {
    expect(colourLedReasons([materialReport(paper({ colourLed: "a flat sheet" }))])).toEqual(["a flat sheet"]);
    expect(colourLedReasons([materialReport(paper({ colourLed: "a flat sheet" })), materialReport(matte())])).toBeNull();
  });
  it("a blank or non-string reason throws", () => {
    for (const why of ["", "   ", 3, null]) expect(() => paper({ colourLed: why as unknown as string })).toThrow(/colourLed takes the reason/);
  });
  it("its GLSL does not depend on colourLed", () => {
    expect(paper({ colourLed: "a flat sheet" }).glsl).toBe(paper().glsl);
    expect(paper({ colourLed: "a flat sheet" }).glslTiled).toBe(paper().glslTiled);
  });
});
