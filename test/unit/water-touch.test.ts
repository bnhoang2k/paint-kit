// fields.water's touch: which touches are drawn, that a page without it compiles none of it, and canvasToSheet, the canvas
// point's place on the water. The rings themselves are read on the GPU by test/pages/water-rain.test.ts.
import { describe, expect, it } from "vitest";
import { canvasToSheet, sheetToPixel, cameraMatrices } from "../../src/engine/camera.ts";
import { touchUniforms, water, type WaterTouch } from "../../src/engine/fields/water.ts";
import { WATER_RING_LIFE } from "../../src/engine/glsl/water.ts";
import { materials } from "../../src/engine/index.ts";
import { fieldChunks, shadeSource } from "../../src/engine/shade.ts";
import type { Camera } from "../../src/engine/types.ts";

const POOL = { waves: 6, speed: 1, depth: 0.6 };
const src = (o: Partial<Parameters<typeof water>[0]>, camera: "ortho" | "perspective" = "perspective") => shadeSource([materials.water({ body: 0.9 })], [], { chunks: fieldChunks([water({ ...POOL, ...o })]), camera });
const rows = (list: WaterTouch[], t: number) => {
  const u = touchUniforms(list, t);
  const v = u["uWaterTouch"] as number[];
  expect(v).toHaveLength(40);
  return Array.from({ length: u["uWaterTouches"] as number }, (_, i) => v.slice(i * 5, i * 5 + 5));
};

describe("fields.water touch", () => {
  it("draws the touches alive now, newest first, with their defaults", () => {
    const got = rows([{ at: [9, 9], start: 0 }, { at: [0.1, 0.2], start: 2 }, { at: [0.3, 0.4], start: 2.5, strength: 0.5, size: 0.1 }, { at: [9, 9], start: 4 }], 2.55);
    expect(got.map((r) => [r[0], r[1], r[3], r[4]])).toEqual([[0.3, 0.4, 0.5, 0.1], [0.1, 0.2, 1, 0.24]]);
    expect(got[1]![2]).toBeCloseTo(0.55 / WATER_RING_LIFE, 9);
  });
  it("keeps the newest 8, whatever the list's order", () => {
    const list = Array.from({ length: 12 }, (_, i): WaterTouch => ({ at: [i, 0], start: i * 0.05 })).reverse();
    expect(rows(list, 0.6).map((r) => r[0])).toEqual([11, 10, 9, 8, 7, 6, 5, 4]);
  });
  it("skips a touch with a bad number, and never lets strength past 1", () => {
    const bad: WaterTouch[] = [{ at: [NaN, 0], start: 1 }, { at: [0, 0], start: NaN }, { at: [0, 0], start: 1, size: 0 }, { at: [0, 0], start: 1, strength: -1 }];
    expect(rows(bad, 1.2)).toEqual([]);
    expect(rows([{ at: [0, 0], start: 1, strength: 5 }], 1.2)[0]![3]).toBe(1);
  });
  it("skips a touch with no place (a press on the sky), an empty entry and no list, and still draws the rest", () => {
    const good: WaterTouch = { at: [0.25, 0], start: 1 };
    expect(rows([{ at: null, start: 1 }, good], 1.2).map((r) => r[0])).toEqual([0.25]);
    // Plain JS pages have no types to stop these.
    expect(rows([null, {}, good] as unknown as WaterTouch[], 1.2).map((r) => r[0])).toEqual([0.25]);
    expect(touchUniforms((() => null) as unknown as () => WaterTouch[], 1)["uWaterTouches"]).toBe(0);
  });
  it("reads a list the page pushes to, or a function of t, at each draw", () => {
    const list: WaterTouch[] = [];
    const f = water({ ...POOL, touch: list });
    expect(f.shade!.frame!(1)["uWaterTouches"]).toBe(0);
    list.push({ at: [0, 0], start: 1 });
    expect(f.shade!.frame!(1.1)["uWaterTouches"]).toBe(1);
    expect(water({ ...POOL, touch: (t) => [{ at: [t, 0], start: t }] }).shade!.frame!(3)["uWaterTouch"]).toMatchObject([3, 0]  .concat(Array(38).fill(expect.any(Number))));
  });
  it("compiles only where it is set, and the ring's shape once beside rain", () => {
    for (const camera of ["ortho", "perspective"] as const) {
      expect(src({}, camera)).not.toMatch(/waterDrop|waterTouch|uWaterTouch/);
      expect(src({ touch: null, rain: { amount: 0.5 } }, camera)).not.toMatch(/waterTouch|uWaterTouch/);
      for (const rain of [null, { amount: 0.5 }]) {
        const s = src({ touch: [], rain }, camera);
        expect(s).toContain("waterTouch(w, q");
        expect(s.split("void waterDrop(")).toHaveLength(2);
      }
    }
    expect(() => water({ ...POOL, touch: 3 as never })).toThrow(/touch is a list of/);
  });
});

describe("canvasToSheet", () => {
  const camera: Camera = { kind: "perspective", eye: [0, -0.75, 0.95], target: [0, 0.02, 0], up: [0, 0, 1], fovY: 44 };
  const size = { w: 720, h: 450 };
  it("is the inverse of sheetToPixel, under either camera", () => {
    for (const c of [camera, { kind: "ortho" } as const])
      for (const q of [[0, 0], [0.3, 0.2], [-0.4, -0.1]] as const) {
        const back = canvasToSheet(c, sheetToPixel(c, [q[0], q[1], 0], size)!, size)!;
        expect(back[0]).toBeCloseTo(q[0], 9);
        expect(back[1]).toBeCloseTo(q[1], 9);
      }
  });
  it("takes a host's camera, moved by its model, and null for the ortho view", () => {
    const at = sheetToPixel(camera, [0.3, 0.2, 0], size)!;
    const moved = { ...cameraMatrices(camera, size.w / size.h), model: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0.1, 0, 0, 1] };
    expect(canvasToSheet(moved, at, size)![0]).toBeCloseTo(0.2, 6);
    expect(canvasToSheet(null, [720, 0], size)).toEqual([0.8, 0.5]);
  });
  it("is null above the horizon", () => {
    expect(canvasToSheet({ ...camera, eye: [0, -3, 0.3], target: [0, 0, 0.3] }, [360, 10], size)).toBeNull();
  });
});
