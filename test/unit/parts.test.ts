import { describe, expect, it } from "vitest";
import { PARTS_OLD, customParts, partsLine, partsVerdict } from "../../src/checks/parts.ts";
import { madeBy, sameMaker } from "../../src/engine/kit.ts";
import { fields, lights, materials } from "../../src/engine/index.ts";

// The blind golden-sea page's parts: one shape field, its own material, the kit's key and ambient.
const sea = {
  fields: [{ id: "shape", from: "fields.shape" }],
  materials: [{ id: "sea", from: null, laws: [] }],
  lights: [
    { id: "key", from: "lights.key" },
    { id: "ambient", from: "lights.ambient" },
  ],
};

describe("parts: what came from the kit and what the page wrote", () => {
  it("names the kit's parts and each custom one with where it sits", () => {
    expect(partsLine(sea)).toBe("parts: from the kit fields.shape, lights.key, lights.ambient; custom material sea (slot 0, declares no laws)");
    expect(customParts({ fields: [{ id: "shape", from: null }], materials: [], lights: [{ id: "sun", from: null }] })).toEqual(["field 0 (kind shape)", "light sun (index 0)"]);
  });
  it("counts a repeated kit part and says none when nothing is custom", () => {
    const p = { fields: [], materials: [0, 1, 2].map(() => ({ id: "paper", from: "materials.paper", laws: ["relief" as const] })), lights: [] };
    expect(partsLine(p)).toBe("parts: from the kit materials.paper x 3; custom none");
  });
  it("says to refresh an engine copy that cannot report its parts", () => {
    expect(partsLine(null)).toMatch(/not read: .*run paint-kit init again/);
  });
  it("the engine marks what its public factories make, and nothing else", () => {
    expect(madeBy(materials.paper())).toBe("materials.paper");
    expect(madeBy(lights.throughWater(lights.key({ dir: [0, 0, 1], level: 1 })))).toBe("lights.throughWater");
    expect(madeBy(fields.sheet({ warp: 0 }))).toBe("fields.sheet");
    // A spread copy is a new object the page built: custom.
    expect(madeBy({ ...materials.paper() })).toBeNull();
    const k = lights.key({ dir: [0, 0, 1], level: 1 });
    expect(madeBy(sameMaker(k, { ...k }))).toBe("lights.key");
  });
});

// Task 40 (spec 39): a bar with `kitOnly: true` fails its gate when any part is custom. The verdict is pure, so it is
// pinned here on fake parts; test/pages/kit-only/kit-only.test.ts runs it on pages.
describe("partsVerdict: a kit-only bar holds only kit parts", () => {
  const kit = {
    fields: [{ id: "sheet", from: "fields.sheet" }],
    materials: [{ id: "paper", from: "materials.paper", laws: ["relief" as const] }],
    lights: [
      { id: "key", from: "lights.key" },
      { id: "ambient", from: "lights.ambient" },
    ],
  };

  it("is partial, not a pass, when the page reports no part at all", () => {
    const r = partsVerdict({ fields: [], materials: [], lights: [] });
    expect(r.status).toBe("partial");
    expect(r.line).toMatch(/reports no part/);
  });
  it("passes when every part is from the kit, and names them", () => {
    const r = partsVerdict(kit);
    expect(r.status).toBe("pass");
    expect(r.line).toBe("parts: every part is from the kit: fields.sheet, materials.paper, lights.key, lights.ambient");
    expect(r.measured).toEqual({ kit: 4, custom: 0 });
  });

  it("fails on one custom material and names it", () => {
    const r = partsVerdict({ ...kit, materials: [{ id: "ownpaper", from: null, laws: ["relief" as const] }] });
    expect(r.status).toBe("fail");
    expect(r.line).toBe("parts: the bar sets kitOnly, but 1 part is custom: material ownpaper (slot 0, declares relief)");
    expect(r.measured).toEqual({ kit: 3, custom: 1 });
  });

  it("fails on one custom light (a spread kit key) and names it", () => {
    const r = partsVerdict({ ...kit, lights: [{ id: "key", from: null }, kit.lights[1]!] });
    expect(r.status).toBe("fail");
    expect(r.line).toContain("light key (index 0)");
    expect(r.line).toMatch(/^parts: the bar sets kitOnly, but 1 part is custom: /);
  });

  it("names every custom part when there are several", () => {
    const r = partsVerdict({ fields: [{ id: "shape", from: null }], materials: [{ id: "sea", from: null, laws: [] }], lights: kit.lights });
    expect(r.status).toBe("fail");
    expect(r.line).toBe("parts: the bar sets kitOnly, but 2 parts are custom: field 0 (kind shape), material sea (slot 0, declares no laws)");
  });

  it("is partial, never a pass, when the engine cannot report its parts", () => {
    const r = partsVerdict(null);
    expect(r.status).toBe("partial");
    expect(r.line).toBe(`parts: not read: ${PARTS_OLD}`);
  });

  it("is partial, never a pass, when the page has no window.__paint hook", () => {
    expect(partsVerdict("no hook")).toEqual({ name: "parts", status: "partial", line: "parts: not read: the page has no window.__paint hook", measured: {} });
  });
});
