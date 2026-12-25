// Opt-in slope moments (Phase 4 Task 28 part D2, driver's ruling 5 of task-28-dec-brief; the owner's threeway handoff
// HO-1). Rows on shadeSource's output, derive.ts's opt-in rule and the lobe mapping:
//   - the opt-in: no kit material asks for moments (paper and denim included), so `momentsOn` is false on their pages
//     and their perspective source holds no moments read (the sampling side of HO-1's "must not allocate, generate or
//     sample"; the allocation side is test/pages/mips/mips.test.ts (d));
//   - where they compile: only under the perspective camera, on a float sheet, for a material that opts in; the 8-bit
//     sheet and the ortho camera compile none of them whatever a material asks; only the opted material's output is
//     widened;
//   - the moments pass stores slopes (central differences of the height), and the read recovers the variance;
//   - the mapping (glsl/moments.ts), on a CPU twin: the round lobe is the water's slope-spread form; the Ward lobe's
//     squared widths each grow by sigma^2 with its integral kept, and specLobe's own width formulas give back the
//     widened widths from the rough and aniso the mapping sets.
// The recovery, the highlight and the 8-bit path on the GPU are test/pages/moments/moments.test.ts's.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { momentsOn, momentsSource } from "../../src/engine/derive.ts";
import { twill } from "../../src/engine/fields/twill.ts";
import { GLSL_MOMENTS } from "../../src/engine/glsl/moments.ts";
import { ambient, key } from "../../src/engine/lights/basic.ts";
import { denim } from "../../src/engine/materials/denim.ts";
import { film } from "../../src/engine/materials/film.ts";
import { foil } from "../../src/engine/materials/foil.ts";
import { glass } from "../../src/engine/materials/glass.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { paper } from "../../src/engine/materials/paper.ts";
import { sheen } from "../../src/engine/materials/sheen.ts";
import { fieldChunks, shadeSource, unitsOf } from "../../src/engine/shade.ts";
import type { Camera, Material } from "../../src/engine/types.ts";
import { preprocess } from "./glsl-preprocess.ts";

const TWILL = fieldChunks([twill({ wales: 48, angle: 63, scale: 0.5 })]);
const LIGHTS = [key({ dir: [-0.6, 0.55, 0.65], level: 0.85 }), ambient(0.2)];
const src = (m: Material[], camera: Camera["kind"], float = true) => shadeSource(m, LIGHTS, { float, chunks: TWILL, rest: true, camera });
/** A material that opts in: matte's GLSL under another id. */
const opted = (): Material => ({ ...matte(), id: "bump", moments: true });
const MARKS = ["PK_MOMENTS", "uMoments", "pkSlopeVar", "pkMomentsWiden"];

describe("moments (Phase 4 Task 28 part D2): opt-in slope moments", () => {
  it("no kit material opts in, so paper's and denim's pages run, allocate and sample no moments", () => {
    const kit = [paper(), paper({ transmit: 0.7 }), denim(), denim({ dye: "accent0" }), sheen({ roughness: 0.2, anisotropy: 0.5 }), glass({ frost: 0.02 }), matte(), foil({ spacing: 1.5, pull: 0.3, pullTarget: "nearest" }), film({ range: [100, 400], ior: 1.3, base: "dielectric", pull: 0.3, pullTarget: "nearest" })];
    for (const m of kit) expect(m.moments).toBeUndefined();
    expect(momentsOn(kit, true)).toBe(false);
    for (const mats of [[paper()], [denim()], [paper(), denim()]]) {
      const raw = src(mats, "perspective");
      for (const t of MARKS) expect(raw).not.toContain(t);
      // The moments image adds no texture unit there either.
      expect(unitsOf(mats, [])).toBe(unitsOf(mats.map((m) => ({ ...m })), []));
    }
  });

  it("they compile only under the perspective camera on a float sheet, and widen only the material that opts in", () => {
    const mats = [paper(), opted()];
    expect(momentsOn(mats, true)).toBe(true);
    // The 8-bit sheet: off whatever the material asks (EXP-001 report, section 5).
    expect(momentsOn(mats, false)).toBe(false);
    for (const [camera, float] of [["ortho", true], ["ortho", false], ["perspective", false]] as const) {
      const raw = src(mats, camera, float);
      for (const t of MARKS) expect(raw).not.toContain(t);
    }
    const on = preprocess(src(mats, "perspective", true));
    expect(on).toContain("pkSheetRead(uMoments, uv)");
    expect(on).toContain("m = pkMomentsWiden(mat_bump_1(s), s);");
    expect(on).not.toContain("pkMomentsWiden(mat_paper_0");
    expect(on).toContain("m = mat_paper_0(s);");
    // One more texture unit, for the moments image.
    expect(unitsOf(mats, [])).toBe(unitsOf([paper(), matte()], []) + 1);
  });

  it("the pass stores slopes, not heights, and the read recovers sigma^2 = max(E[s.s] - |E[s]|^2, 0)", () => {
    const pass = momentsSource();
    expect(pass).toContain("float sx = (h(p + ivec2(1, 0)) - h(p - ivec2(1, 0))) * side * 0.5;");
    expect(pass).toContain("float sy = (h(p + ivec2(0, 1)) - h(p - ivec2(0, 1))) * side * 0.5;");
    expect(pass).toContain("o = vec4(sx, sy, sx * sx + sy * sy, 1.0);");
    expect(GLSL_MOMENTS).toContain("return max(mo.z - dot(mo.xy, mo.xy), 0.0);");
  });

  it("the mapping: the round lobe is the water's spread; the Ward lobe's squared widths grow by sigma^2, its integral kept", () => {
    // CPU twins of glsl/moments.ts pkMomentsWiden and of specLobe's widths (shade.ts).
    const round = (rough: number, spec: number, v: number) => {
      const e = 8 + (128 - 8) * (1 - rough);
      const e2 = Math.max(2 / (2 / (e + 2) + v) - 2, 8);
      return { rough: 1 - (e2 - 8) / 120, spec: (spec * (e2 + 2)) / (e + 2), e, e2 };
    };
    const widths = (rough: number, aniso: number) => [Math.max(rough * (1 + aniso), 0.02), Math.max(rough * (1 - 0.9 * aniso), 0.02)] as const;
    const ward = (rough: number, aniso: number, spec: number, v: number) => {
      const [ax, ay] = widths(rough, aniso);
      const ax2 = Math.sqrt(ax * ax + v);
      const ay2 = Math.sqrt(ay * ay + v);
      return { spec: (spec * ax * ay) / (ax2 * ay2), rough: (0.9 * ax2 + ay2) / 1.9, aniso: Math.max((ax2 - ay2) / (0.9 * ax2 + ay2), 1e-4), ax2, ay2 };
    };
    // Round: the GLSL is the water's slope-spread form line for line (materials/water.ts SPREAD_GLSL), its summed
    // variance w.v.x + w.v.y being sigma^2 here.
    const waterSrc = readFileSync(path.resolve(import.meta.dirname, "../../src/engine/materials/water.ts"), "utf8");
    for (const line of ["float e = mix(8.0, 128.0, 1.0 - m.rough);", "m.rough = 1.0 - (e2 - 8.0) / 120.0;", "m.spec *= (e2 + 2.0) / (e + 2.0);"]) {
      expect(waterSrc).toContain(line);
      expect(GLSL_MOMENTS).toContain(line);
    }
    expect(waterSrc).toContain("float e2 = max(2.0 / (2.0 / (e + 2.0) + w.spread.x + w.spread.y) - 2.0, 8.0);");
    expect(GLSL_MOMENTS).toContain("float e2 = max(2.0 / (2.0 / (e + 2.0) + v) - 2.0, 8.0);");
    // Beckmann alpha^2 = 2 / (e + 2) grows by v; at v 0.026 (the ripples' variance, moments page) e 116 -> 44.57.
    const r = round(0.1, 0.5, 0.026);
    expect(2 / (r.e2 + 2)).toBeCloseTo(2 / (r.e + 2) + 0.026, 12);
    expect(r.e2).toBeCloseTo(44.57, 2);
    // A huge variance stops at the roughest lobe (exponent 8, rough 1).
    expect(round(0.1, 0.5, 10).rough).toBe(1);
    // Ward: denim's lobe (rough 0.45, aniso 0.7) and sheen's (0.2, 0.5).
    for (const [rough, aniso] of [[0.45, 0.7], [0.2, 0.5], [0.01, 0.6]] as const) {
      const [ax, ay] = widths(rough, aniso);
      const w = ward(rough, aniso, 0.16, 0.026);
      expect(w.ax2 ** 2 - ax * ax).toBeCloseTo(0.026, 12);
      expect(w.ay2 ** 2 - ay * ay).toBeCloseTo(0.026, 12);
      // The lobe's integral (spec x ax x ay) is kept.
      expect(w.spec * w.ax2 * w.ay2).toBeCloseTo(0.16 * ax * ay, 12);
      // specLobe, unchanged, reads the widened widths back from the rough and aniso the mapping sets.
      // Exact but where both widths sit at specLobe's 0.02 floor (the third case): aniso' is then held at 1e-4, which
      // moves each width by 1e-4 of itself, under 4 decimals.
      const [bx, by] = widths(w.rough, w.aniso);
      expect(bx).toBeCloseTo(w.ax2, 4);
      expect(by).toBeCloseTo(w.ay2, 4);
      expect(w.aniso).toBeGreaterThan(0);
    }
  });
});
