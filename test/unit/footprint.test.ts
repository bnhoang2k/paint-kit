// Detail sized to the screen (Phase 4 Task 28 part A, spec Behaviors 30 and 31): glsl/footprint.ts `pkDrawn` and its use
// in the water (glsl/water.ts, fields/water.ts, materials/water.ts). A CPU twin of each GLSL formula, read against the
// GLSL text it twins, and rows on shadeSource's output:
//   - pkDrawn: 1 at 8 pixels per period or more, 0 at 2.5 or fewer, the smooth step's closed form between, its slope 0 at
//     both edges; quality raises the lower edge to 5 at quality 0 and never moves the upper one;
//   - pkDrawnOn: the period along the feature's own heading, so under a grazing footprint a wave whose crests run toward
//     the eye is drawn where one heading away from the eye is not;
//   - the slope spread: a sine's slope variance over a period is 0.5 S^2 (numerically), split by heading over the axes,
//     and drawn^2 + (1 - drawn^2) keeps the wave's whole variance; the material's widened lobe keeps its integral;
//   - the source: the footprint compiles only under the perspective camera; under the ortho camera the water's source
//     holds none of it (horizon or not); each fault's line compiles only under its define;
//   - driver's ruling 1: fields.water({ horizon: true }) defines PK_FIELD_UNBOUNDED under the perspective camera, and the
//     coverage rule it compiles is main()'s one rule for every slot (page-wide).
// Part B: paper's strands and pulp and denim's dye streaks and mottle.
// Part C: the footprint law's pure parts (src/checks/laws/footprint.ts): the half-pixel turn moves the frame's centre by
// half a pixel each way; the far third leaves the horizon's, the sheet's and a slot's edge FOOT_ERODE px clear; the sun
// path's width at half height on a known profile; the verdict's (a) and (b) on readings at, under and over literal
// limits (the thresholds are not set yet); and the fault footprint-unfiltered's read compiles only under its define.
//   - pkDrawnRound: a feature with no heading is read along the footprint's longest stretch (the largest singular value,
//     in closed form, against a sweep of headings);
//   - under the perspective camera each term is weighted by its own drawn share (its period and heading in the text);
//     under the ortho camera none of it compiles, and the preprocessed text hashes to BASE f332d6c's (driver's ruling 2).
import { describe, expect, it } from "vitest";
import { water } from "../../src/engine/fields/water.ts";
import { DRAWN, GLSL_FOOTPRINT } from "../../src/engine/glsl/footprint.ts";
import { twill } from "../../src/engine/fields/twill.ts";
import { GLSL_WATER } from "../../src/engine/glsl/water.ts";
import { ambient, key } from "../../src/engine/lights/basic.ts";
import { sky } from "../../src/engine/lights/sky.ts";
import { denim } from "../../src/engine/materials/denim.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { paper } from "../../src/engine/materials/paper.ts";
import { water as waterMaterial } from "../../src/engine/materials/water.ts";
import { TEST_FAULTS } from "../../src/engine/faults.ts";
import { fieldChunks, shadeSource } from "../../src/engine/shade.ts";
import { preprocess } from "./glsl-preprocess.ts";
import { sheetToPixel } from "../../src/engine/camera.ts";
import { boxDownRgb, columnProfile, farRows, farThird, footShifted, footprintInstants, footprintLimits, footprintVerdict, halfWidth, inFrame, meanAbsRgb, shimmerExcess, shimmerReading, type FootprintReading } from "../../src/checks/laws/footprint.ts";
import { partText } from "../verdict.ts";

type V2 = [number, number];

/** glsl/footprint.ts pkDrawn, at host quality `quality` (standalone: 1, the lower edge 2.5). */
function drawn(period: number, foot: V2, along: V2, quality = 1): number {
  const span = Math.hypot(foot[0] * along[0], foot[1] * along[1]);
  if (span <= 0) return 1;
  const lo = DRAWN.loLeast + (DRAWN.lo - DRAWN.loLeast) * quality;
  const u = Math.min(1, Math.max(0, (period / span - lo) / (DRAWN.hi - lo)));
  return u * u * (3 - 2 * u);
}
/** glsl/footprint.ts pkDrawnOn: the footprint as two step vectors on the plane, `dir` a unit heading on the plane. */
function drawnOn(period: number, fx: V2, fy: V2, dir: V2, quality = 1): number {
  const len: V2 = [Math.hypot(...fx), Math.hypot(...fy)];
  const along: V2 = [(dir[0] * fx[0] + dir[1] * fx[1]) / Math.max(len[0], 1e-20), (dir[0] * fy[0] + dir[1] * fy[1]) / Math.max(len[1], 1e-20)];
  return drawn(period, len, along, quality);
}
/** glsl/footprint.ts pkDrawnRound: a round feature, read at the footprint matrix's largest singular value. */
function drawnRound(period: number, fx: V2, fy: V2, quality = 1): number {
  const a = fx[0] ** 2 + fx[1] ** 2 + fy[0] ** 2 + fy[1] ** 2;
  const d = fx[0] * fy[1] - fx[1] * fy[0];
  return drawn(period, [Math.sqrt(0.5 * (a + Math.sqrt(Math.max(a * a - 4 * d * d, 0)))), 0], [1, 0], quality);
}
/** materials/water.ts SPREAD_GLSL: the round lobe's rough and spec scale under a slope spread `v` (x and y). */
function spread(rough: number, v: V2): { rough: number; spec: number } {
  if (v[0] + v[1] <= 0) return { rough, spec: 1 };
  const e = 8 + 120 * (1 - rough);
  const e2 = Math.max(2 / (2 / (e + 2) + v[0] + v[1]) - 2, 8);
  return { rough: 1 - (e2 - 8) / 120, spec: (e2 + 2) / (e + 2) };
}

const m = [waterMaterial({ under: {} as HTMLCanvasElement }), matte({ tone: 0 })];
const l = [key({ dir: [-0.35, 0.45, 0.82], level: 0.85 }), ambient(0.3)];
const pool = water({ waves: 6, speed: 1, depth: 0.6 });
const sea = water({ waves: 6, speed: 1, depth: 0.6, horizon: true });
const src = (chunks: string[], camera: "ortho" | "perspective", defines = "", quality = false) =>
  shadeSource(m, l, { chunks, defines, quality, camera });
/** The body of GLSL function `name` in preprocessed text `s` (from its signature to the next line that is "}"). */
const body = (s: string, signature: string) => {
  const i = s.indexOf(signature);
  expect(i).toBeGreaterThanOrEqual(0);
  return s.slice(i, s.indexOf("\n}", i) + 2);
};

describe("pkDrawn: detail sized to the screen", () => {
  it("is 1 at 8 pixels per period or more and 0 at 2.5 or fewer (the blind page's wave filter), and the GLSL holds those edges", () => {
    expect(DRAWN).toEqual({ hi: 8, lo: 2.5, loLeast: 5 });
    expect(GLSL_FOOTPRINT).toContain("const float PK_DRAWN_HI = 8.0;");
    expect(GLSL_FOOTPRINT).toContain("const float PK_DRAWN_LO = 2.5;");
    expect(GLSL_FOOTPRINT).toContain("const float PK_DRAWN_LO_LEAST = 5.0;");
    for (const p of [8, 9, 40, 1e6]) expect(drawn(p, [1, 1], [1, 0])).toBe(1);
    for (const p of [2.5, 2, 0.1]) expect(drawn(p, [1, 1], [1, 0])).toBe(0);
  });

  it("between the edges is the smooth step u^2 (3 - 2u), rising, with its slope 0 at both edges", () => {
    expect(GLSL_FOOTPRINT).toContain("float u = clamp((period / span - lo) / (PK_DRAWN_HI - lo), 0.0, 1.0);\n  return u * u * (3.0 - 2.0 * u);");
    expect(drawn((2.5 + 8) / 2, [1, 1], [1, 0])).toBeCloseTo(0.5, 12);
    let last = 0;
    for (let p = 2.5; p <= 8; p += 0.05) {
      const d = drawn(p, [1, 1], [1, 0]);
      expect(d).toBeGreaterThanOrEqual(last);
      last = d;
    }
    const h = 1e-6;
    expect((drawn(2.5 + h, [1, 1], [1, 0]) - drawn(2.5, [1, 1], [1, 0])) / h).toBeLessThan(1e-4);
    expect((drawn(8, [1, 1], [1, 0]) - drawn(8 - h, [1, 1], [1, 0])) / h).toBeLessThan(1e-4);
  });

  it("with no footprint along the heading (a ray that misses, or a zero step) the feature is drawn", () => {
    expect(GLSL_FOOTPRINT).toContain("if (span <= 0.0) return 1.0;");
    expect(drawn(0.001, [0, 0], [1, 0])).toBe(1);
    expect(drawn(0.001, [1, 1], [0, 0])).toBe(1);
  });

  it("host quality raises the lower edge (5 at quality 0, 2.5 at 1) and never the upper one; standalone it is 2.5", () => {
    expect(GLSL_FOOTPRINT).toContain("#ifdef PK_QUALITY\n  float lo = mix(PK_DRAWN_LO_LEAST, PK_DRAWN_LO, uQuality);\n#else\n  float lo = PK_DRAWN_LO;\n#endif");
    expect(drawn(5, [1, 1], [1, 0], 0)).toBe(0);
    expect(drawn(5, [1, 1], [1, 0], 1)).toBeGreaterThan(0.4);
    expect(drawn(3.75, [1, 1], [1, 0], 0.5)).toBe(0);
    for (const q of [0, 0.3, 0.7, 1]) expect(drawn(8, [1, 1], [1, 0], q)).toBe(1);
    for (let p = 2.5; p <= 8; p += 0.25) expect(drawn(p, [1, 1], [1, 0], 0)).toBeLessThanOrEqual(drawn(p, [1, 1], [1, 0], 1));
  });

  it("pkDrawnOn reads the period along the feature's own heading: under a grazing footprint, crests that run toward the eye are drawn", () => {
    // A grazing pixel: one step along the screen's x covers 0.01 across the view (plane x), one step along y 0.2 along
    // it (plane y), the far water's stretched footprint. A wave of wavelength 0.12.
    const fx: V2 = [0.01, 0];
    const fy: V2 = [0, 0.2];
    const across = drawnOn(0.12, fx, fy, [1, 0]); // heading along x: crests run along y, toward the eye
    const away = drawnOn(0.12, fx, fy, [0, 1]); // heading along y: crests across the view
    expect(across).toBe(1); // 12 pixels per period along screen x
    expect(away).toBe(0); // 0.6 pixels per period along screen y
    // A heading between: the screen period is period / |(dir.fx, dir.fy)| (the phase's step per pixel along x and y).
    const d: V2 = [Math.SQRT1_2, Math.SQRT1_2];
    expect(drawnOn(0.12, fx, fy, d)).toBe(drawn(0.12 / Math.hypot(0.01 * d[0], 0.2 * d[1]), [1, 1], [1, 0]));
    // The footprint turned 30 degrees on the plane with the wave: the same answer (it reads the vectors, not the axes).
    const r = (v: V2, a: number): V2 => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
    const a = Math.PI / 6;
    expect(drawnOn(0.12, r(fx, a), r(fy, a), r(d, a))).toBeCloseTo(drawnOn(0.12, fx, fy, d), 12);
    expect(GLSL_FOOTPRINT).toContain("vec2 along = vec2(dot(dir, foot[0]), dot(dir, foot[1])) / max(len, vec2(1e-20));");
  });
});

describe("the water's slope spread", () => {
  it("a sine of steepness S has slope variance 0.5 S^2 over a period, split over x and y by its heading", () => {
    const S = 0.06;
    const dir: V2 = [Math.cos(0.7), Math.sin(0.7)];
    const n = 4096;
    let vx = 0;
    let vy = 0;
    for (let i = 0; i < n; i++) {
      const c = Math.cos((2 * Math.PI * (i + 0.5)) / n);
      vx += (S * c * dir[0]) ** 2 / n;
      vy += (S * c * dir[1]) ** 2 / n;
    }
    expect(vx).toBeCloseTo(0.5 * S * S * dir[0] ** 2, 12);
    expect(vy).toBeCloseTo(0.5 * S * S * dir[1] ** 2, 12);
    expect(vx + vy).toBeCloseTo(0.5 * S * S, 12);
    expect(GLSL_WATER).toContain("  w.v += (1.0 - drawn * drawn) * 0.5 * steep * steep * dir * dir;");
  });

  it("the drawn share (drawn^2 of it, in the slope) and the spread (1 - drawn^2) hold the wave's whole variance at every distance", () => {
    for (const d of [0, 0.25, 0.5, 0.9, 1]) {
      const S = 0.05;
      const inSlope = 0.5 * (d * S) ** 2;
      const inSpread = (1 - d * d) * 0.5 * S * S;
      expect(inSlope + inSpread).toBeCloseTo(0.5 * S * S, 15);
    }
    // Each wave, swell and ripple, is drawn at drawn x its steepness, and skipped when not drawn at all.
    expect(GLSL_WATER.split("waterUndrawn(w, dir, steep, drawn);").length).toBe(3);
    expect(GLSL_WATER.split("if (drawn > 0.0) waterWave(w, q, t, dir, k, rate / sqrt(m), drawn * steep / k,").length).toBe(3);
  });

  it("the spread widens the water's lobe and keeps its integral; with no spread the lobe is unchanged", () => {
    expect(spread(0.12, [0, 0])).toEqual({ rough: 0.12, spec: 1 });
    const e = 8 + 120 * 0.88;
    let last = { rough: 0.12, spec: 1 };
    for (const v of [1e-4, 1e-3, 0.005, 0.013]) {
      const s = spread(0.12, [v / 2, v / 2]);
      expect(s.rough).toBeGreaterThan(last.rough);
      expect(s.spec).toBeLessThan(last.spec);
      // The lobe's integral, about 2 pi / (e + 2) times its peak: the same before and after.
      const e2 = 8 + 120 * (1 - s.rough);
      expect(s.spec / (e2 + 2)).toBeCloseTo(1 / (e + 2), 12);
      last = s;
    }
    // Never past the widest lobe (rough 1, exponent 8).
    expect(spread(0.12, [1, 1]).rough).toBe(1);
  });
});

describe("the footprint in the shade source", () => {
  it("compiles only under the perspective camera: once, after GLSL_QUALITY, and the material reads the water at the footprint", () => {
    const persp = src(fieldChunks([pool]), "perspective");
    expect(persp.split("float pkDrawn(float period, vec2 foot, vec2 along) {").length).toBe(2);
    expect(persp.indexOf("float pkDrawn(")).toBeGreaterThan(persp.indexOf("int pkQualityCount("));
    expect(persp.indexOf("float pkDrawn(")).toBeLessThan(persp.indexOf("Water waterSurface("));
    const kept = preprocess(persp);
    // Phase 4 Task 37: the material reads the sample at the pixel's footprint; the pool's provider reads the formula there.
    expect(kept).toContain("WaterSample w = pkWater(s.q, uTime, s.foot);");
    expect(kept).toContain("  Water w = waterAt(q, t, pkFootprint());\n  return WaterSample(w.h, w.g, w.v);");
    expect(kept).toContain("struct Water { float h; vec2 g; vec3 hess; vec2 v; };");
    expect(kept).toContain("    float e2 = max(2.0 / (2.0 / (e + 2.0) + w.spread.x + w.spread.y) - 2.0, 8.0);");
  });

  it("under the ortho camera the water's source holds none of it, with horizon or without", () => {
    for (const f of [pool, sea]) {
      const s = src(fieldChunks([f]), "ortho");
      expect(s).not.toContain("float pkDrawn(");
      const kept = preprocess(s);
      for (const t of ["pkDrawn", "pkFootprint", "waterUndrawn", "w.v", "vec2 v;", "PK_FIELD_UNBOUNDED", "mat2 foot"]) expect(kept).not.toContain(t);
      expect(kept).toContain("WaterSample w = pkWater(s.q, uTime, vec2(0.0));");
      expect(kept).toContain("  Water w = waterAt(q, t);\n  return WaterSample(w.h, w.g, vec2(0.0));");
    }
    // horizon changes nothing under the ortho camera: the same text once the preprocessor has run.
    expect(preprocess(src(fieldChunks([sea]), "ortho"))).toBe(preprocess(src(fieldChunks([pool]), "ortho")));
  });

  it("each fault's line compiles only under its define", () => {
    const chunks = fieldChunks([pool]);
    const plain = preprocess(src(chunks, "perspective"));
    const none = preprocess(src(chunks, "perspective", "#define PK_FAULT_FOOTPRINT_NONE\n"));
    const dropped = preprocess(src(chunks, "perspective", "#define PK_FAULT_FOOTPRINT_DROPPED\n"));
    expect(body(plain, "float pkDrawn(")).toContain("float span = length(foot * along);");
    expect(body(none, "float pkDrawn(")).toBe("float pkDrawn(float period, vec2 foot, vec2 along) {\n  return 1.0;\n}");
    expect(body(plain, "void waterUndrawn(")).toContain("w.v +=");
    expect(body(dropped, "void waterUndrawn(")).toBe("void waterUndrawn(inout Water w, vec2 dir, float steep, float drawn) {\n}");
    expect(TEST_FAULTS).toContain("footprint-none");
    expect(TEST_FAULTS).toContain("footprint-dropped");
  });

  it("driver's ruling 1: fields.water({ horizon: true }) defines PK_FIELD_UNBOUNDED, and the rule it compiles is main()'s one coverage rule for every slot", () => {
    const UNBOUNDED_LINE = "  if (s.sky > 0.5) s.coverage = 0.0;";
    const BOUNDED_LINE = "  if (s.sky > 0.5 || any(lessThan(sheetUv, vec2(0.0))) || any(greaterThan(sheetUv, vec2(1.0)))) s.coverage = 0.0;";
    const seaSrc = preprocess(src(fieldChunks([sea]), "perspective"));
    const poolSrc = preprocess(src(fieldChunks([pool]), "perspective"));
    expect(seaSrc).toContain(UNBOUNDED_LINE);
    expect(seaSrc).not.toContain(BOUNDED_LINE);
    expect(poolSrc).toContain(BOUNDED_LINE);
    expect(poolSrc).not.toContain(UNBOUNDED_LINE);
    // Page-wide: the rule sits in main() before the material's dispatch, one line, and names no slot; the matte on slot 1
    // reads to the horizon as the water on slot 0 does.
    const main = seaSrc.slice(seaSrc.indexOf("void main() {"));
    expect(main.split(UNBOUNDED_LINE).length).toBe(2);
    expect(main.indexOf(UNBOUNDED_LINE)).toBeLessThan(main.indexOf("if (slot == 1) m = mat_"));
    const line = main.slice(main.indexOf(UNBOUNDED_LINE), main.indexOf(UNBOUNDED_LINE) + UNBOUNDED_LINE.length);
    expect(line).not.toMatch(/slot/);
    expect(sea.shade!.glsl.startsWith("\n#ifdef PK_CAMERA\n#define PK_FIELD_UNBOUNDED\n#endif\n")).toBe(true);
    expect(pool.shade!.glsl).not.toContain("PK_FIELD_UNBOUNDED");
  });
});

describe("part B: paper's and denim's fine terms", () => {
  it("pkDrawnRound reads a feature with no heading at the heading the footprint stretches most (a sweep of headings agrees)", () => {
    // Skewed footprints, a grazing one among them; a period that lands in the fade for each.
    const cases: [V2, V2][] = [[[0.01, 0], [0, 0.03]], [[0.012, 0.004], [-0.006, 0.02]], [[0.02, 0.001], [0.015, 0.005]]];
    for (const [fx, fy] of cases) {
      let worst = 1;
      for (let i = 0; i < 7200; i++) {
        const t = (i / 7200) * Math.PI;
        worst = Math.min(worst, drawnOn(0.15, fx, fy, [Math.cos(t), Math.sin(t)]));
      }
      expect(drawnRound(0.15, fx, fy)).toBeGreaterThan(0);
      expect(drawnRound(0.15, fx, fy)).toBeLessThan(1);
      expect(drawnRound(0.15, fx, fy)).toBeCloseTo(worst, 5);
    }
    expect(drawnRound(0.15, [0, 0], [0, 0])).toBe(1); // a ray that misses: no footprint
    expect(GLSL_FOOTPRINT).toContain("  float span = sqrt(0.5 * (a + sqrt(max(a * a - 4.0 * d * d, 0.0))));");
    expect(GLSL_FOOTPRINT).toContain("  return pkDrawn(period, vec2(span, 0.0), vec2(1.0, 0.0));");
  });

  const mats = [paper({ tone: 0.5 }), denim({}), paper({ transmit: 0.7, scorch: true })];
  const cloth = fieldChunks([twill({ wales: 48, angle: 63, scale: 0.5 })]);
  const lights = [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 }), ambient(0.2)];
  const cloths = (camera: "ortho" | "perspective", quality = false) => shadeSource(mats, lights, { chunks: cloth, quality, camera });

  it("under the perspective camera each term is weighted by its own drawn share, read at its own period and heading", () => {
    const kept = preprocess(cloths("perspective"));
    // Paper: each strand layer across (0.21 per px) and along (0.035 per px), the pulp round (0.45 per px).
    expect(kept.split("    w[i] = min(pkDrawnOn(1.0 / (0.21 * side), foot, vec2(sin(a), cos(a))), pkDrawnOn(1.0 / (0.035 * side), foot, vec2(cos(a), -sin(a))));").length).toBe(3);
    expect(kept.split("  w.w = pkDrawnRound(1.0 / (0.45 * side), foot);").length).toBe(3);
    expect(kept.split("    h += w[i] * snoise(p * vec2(0.035, 0.21) + float(i) * 17.3 + uSeed * 0.13);").length).toBe(3);
    expect(kept.split("  return h / 3.0 * 0.85 + w.w * snoise(q * side * 0.45 + 41.0) * 0.15;").length).toBe(3);
    // The point's read and both neighbours' take the drawn weights (two papers), and the unweighted reads are gone.
    expect(kept.match(/vec2 g = vec2\(\w+_strandsDrawn\(s\.rest \+ e\.xy, drawn\), \w+_strandsDrawn\(s\.rest \+ e\.yx, drawn\)\) - f0;/g)?.length).toBe(2);
    expect(kept.match(/float f0 = \w+_strandsDrawn\(s\.rest, drawn\);/g)?.length).toBe(2);
    expect(kept).not.toMatch(/_strands\(s\.rest\)/);
    // Denim: the abrash and the fine streak across the warp and along it, the mottle round (period 0.4).
    expect(kept).toContain("  float abrash = min(pkDrawnOn(1.0 / (0.06 * side), foot, wa), pkDrawnOn(1.0 / (0.004 * side), foot, wd)) * snoise(tq * vec2(0.004, 0.06) + uSeed * 0.31);");
    expect(kept).toContain("  float streak = min(pkDrawnOn(1.0 / (0.3 * side), foot, wa), pkDrawnOn(1.0 / (0.03 * side), foot, wd)) * snoise(tq * vec2(0.03, 0.3) + uSeed);");
    expect(kept).toContain("  float mottle = pkDrawnRound(0.4, foot) * snoise(s.rest * 2.5 + uSeed * 0.7);");
    // Under the fault footprint-none every one of them is drawn (pkDrawn returns 1).
    expect(body(preprocess("#define PK_FAULT_FOOTPRINT_NONE\n" + cloths("perspective")), "float pkDrawn(")).toContain("return 1.0;");
  });

  it("driver's ruling 2: under the ortho camera none of it compiles", () => {
    for (const quality of [false, true]) {
      const kept = preprocess(cloths("ortho", quality));
      for (const t of ["pkDrawn", "pkFootprint", "_strandsDrawn", "_drawn(", "vec4 drawn", "mat2 foot"]) expect(kept).not.toContain(t);
    }
  });
});

describe("part C: the footprint law's pure parts", () => {
  const CAM = { kind: "perspective" as const, eye: [0, -0.72596, 0.13211] as [number, number, number], target: [0, 0, 0] as [number, number, number], up: [0, 0, 1] as [number, number, number], fovY: 40 };
  const V = { w: 960, h: 600 };

  it("footShifted turns the camera so the frame's centre moves half a pixel right, then half a pixel down", () => {
    const at = sheetToPixel(CAM, [0, 0, 0], V)!;
    const x = sheetToPixel(footShifted(CAM, 0.5, 0, V.h), [0, 0, 0], V)!;
    const y = sheetToPixel(footShifted(CAM, 0, 0.5, V.h), [0, 0, 0], V)!;
    expect(x[0] - at[0]).toBeCloseTo(0.5, 3);
    expect(x[1] - at[1]).toBeCloseTo(0, 3);
    expect(y[0] - at[0]).toBeCloseTo(0, 3);
    expect(y[1] - at[1]).toBeCloseTo(0.5, 3);
  });

  it("farThird reads FOOT_ERODE px clear of the horizon, bare ground and a slot's edge, in the third of rows nearest the horizon", () => {
    // A 960 x 600 sheet, slot 0 left of the middle column, slot 1 right of it; covered only on the sheet.
    const grid = { slot: Array.from({ length: 960 * 600 }, (_, t) => ((t % 960) < 480 ? 0 : 1)), w: 960, h: 600 };
    const v = { camera: CAM, ...V };
    // Coverage from the camera's own maths: the sheet's rows start at 240 (test/pages/sky/notes.md).
    const covered = (p: number) => Math.floor(p / 960) >= 240;
    const f = farThird(v, grid, covered)!;
    expect(f.top).toBe(242);
    expect(f.bottom).toBe(597);
    expect(f.cut).toBeCloseTo(242 + 356 / 3, 9);
    for (const p of f.px) {
      expect(Math.floor(p / 960)).toBeLessThan(f.cut);
      expect(Math.abs((p % 960) - 479.5)).toBeGreaterThan(2);
    }
    // The rows read for it hold every one of its pixels, from its first row to its last.
    const rows = [...f.px].map((p) => Math.floor(p / 960));
    expect(farRows(f)).toEqual({ top: Math.min(...rows), end: Math.max(...rows) + 1 });
  });

  it("inFrame puts a band's values where a whole frame has them, 0 elsewhere", () => {
    const w = 3, h = 4, n = 2;
    const whole = Float32Array.from({ length: w * h * n }, (_, i) => i + 1);
    const rows = { top: 1, end: 3 };
    const band = whole.slice(rows.top * w * n, rows.end * w * n);
    expect(inFrame(band, w, h, rows, n)).toEqual(whole.map((v, i) => { const y = Math.floor(i / (w * n)); return y >= rows.top && y < rows.end ? v : 0; }));
  });

  it("halfWidth: a triangle's width at half height, and a run clipped at a gap", () => {
    const tri = Float64Array.from({ length: 21 }, (_, i) => 10 - Math.abs(i - 10));
    const h = halfWidth(tri)!;
    expect(h.width).toBeCloseTo(10, 9);
    expect(h.clipped).toBe(false);
    expect(halfWidth([1, 1, 1])).toBeNull();
    const cut = halfWidth([NaN, 5, 5, 0])!;
    expect(cut.clipped).toBe(true);
    expect(columnProfile([1, 2, 3, 4], 2, Int32Array.from([0, 2, 3]))).toEqual(Float64Array.from([2, 4]));
    const a = { w: 1, h: 1, data: new Uint8ClampedArray([10, 20, 30, 255]) };
    const b = { w: 1, h: 1, data: new Uint8ClampedArray([13, 20, 24, 255]) };
    expect(meanAbsRgb(a, b, Int32Array.from([0]))).toBe(3);
  });

  it("footprintVerdict: (a) and (b) against literal limits; a fail outranks a partial", () => {
    const hw = (width: number) => ({ width, left: 0, right: width, peakAt: 0, peak: 1, base: 0, clipped: false });
    // The page's change sideways is sx, down sx / 2; the reference's is 0.25 both ways (driver's ruling 2).
    const read = (sx: number, page: number, wp: number | null | "none"): FootprintReading => ({
      px: 1000, rows: { top: 150, cut: 300, bottom: 597 }, shimmer: { x: sx, y: sx / 2, refX: 0.25, refY: 0.25 }, mean: { page, ref: 1, instants: footprintInstants(2), pageEach: [page], refEach: [1] },
      width: wp === "none" ? null : wp === null ? { notRead: "no rise" } : { page: hw(wp), ref: hw(30) }, ref: { scale: 4, ms: 2000 },
    });
    const lim = { shimmer: 1, mean: 0.05 };
    expect(footprintVerdict(read(0.5, 1.01, 31), lim).status).toBe("pass");
    // (a) reads the page's change over the reference's: 1.24 - 0.25 = 0.99 is under 1, 1.25 - 0.25 = 1 is not.
    expect(footprintVerdict(read(1.24, 1.01, 31), lim).status).toBe("pass");
    const a = footprintVerdict(read(1.25, 1.01, 31), lim);
    expect(a.status).toBe("fail");
    expect(partText(a, "a", "fail")).toMatch(/^the far part shimmers/);
    expect(a.line).toMatch(/the 4x reference by 0\.2500 and 0\.2500, so 1\.0000 and 0\.3750 over the reference/);
    expect(a.measured["footprint.shimmer"]).toBe(1);
    // The larger of the two shifts: down over the reference by 1.1 while sideways is under.
    const down: FootprintReading = { ...(read(0.5, 1.01, 31) as Extract<FootprintReading, { px: number }>), shimmer: { x: 0.5, y: 2.1, refX: 0.25, refY: 1 } };
    expect(footprintVerdict(down, lim).status).toBe("fail");
    expect(footprintVerdict(down, lim).measured["footprint.shimmer"]).toBeCloseTo(1.1, 12);
    // The page moving less than its reference reads under 0, and passes.
    const calm: FootprintReading = { ...(read(0.5, 1.01, 31) as Extract<FootprintReading, { px: number }>), shimmer: { x: 0.1, y: 0.2, refX: 0.25, refY: 0.25 } };
    expect(footprintVerdict(calm, lim).measured["footprint.shimmer"]).toBeCloseTo(-0.05, 12);
    expect(footprintVerdict(calm, lim).status).toBe("pass");
    // (b): the mean at 1.05 is off by 0.05, not under 0.05.
    expect(footprintVerdict(read(0.5, 1.0499, 31), lim).status).toBe("pass");
    const m = footprintVerdict(read(0.5, 1.05, 31), lim);
    expect(partText(m, "b", "fail")).toMatch(/^the far mean departs from the reference/);
    expect(footprintVerdict(read(2, 1.01, null), lim).status).toBe("fail");
    expect(footprintVerdict({ notRead: "ortho" }, lim).status).toBe("partial");
    expect(footprintVerdict({ broken: "boom" }, lim).status).toBe("fail");
    expect(footprintVerdict(read(0.5, 1.01, 31), lim).measured["footprint.shimmer"]).toBe(0.25);
    // How far the instants' means lie apart, over their mean: 0 when the time stood still.
    const moving = { ...(read(0.5, 1.01, 31) as Extract<FootprintReading, { px: number }>), mean: { page: 1.01, ref: 1, instants: footprintInstants(2), pageEach: [0.99, 1.01, 1], refEach: [1, 1, 1] } };
    expect(footprintVerdict(moving, lim).measured["footprint.pageSpread"]).toBeCloseTo(0.02, 12);
    expect(footprintVerdict(moving, lim).measured["footprint.refSpread"]).toBe(0);
    // The count is of the instants read, not of the 16 planned: a loop that stops early says so.
    expect(footprintVerdict(moving, lim).measured["footprint.instants"]).toBe(3);
    expect(footprintVerdict({ ...moving, mean: { ...moving.mean, refEach: [1, 1] } }, lim).line).toMatch(/over 2 instants/);
  });

  it("(b) is read over 16 distinct instants that start at the law's own time (the guard against one instant)", () => {
    for (const t0 of [2, 0, 7.5]) {
      const ts = footprintInstants(t0);
      expect(ts).toHaveLength(16);
      expect(new Set(ts).size).toBe(16);
      expect(ts[0]).toBe(t0);
      for (const t of ts) expect(t >= t0 && t < t0 + 30).toBe(true);
    }
    // golden-ratio spacing: the smallest gap between sorted instants is not tiny (no two lock together)
    const sorted = footprintInstants(0).sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((t, i) => t - sorted[i]!);
    expect(Math.min(...gaps)).toBeGreaterThan(0.5);
  });

  it("the owner's decision: the sun path's width is reported and never changes the verdict; no width limit is read", () => {
    const hw = (width: number) => ({ width, left: 0, right: width, peakAt: 0, peak: 1, base: 0, clipped: false });
    const read = (mean: number, width: FootprintReading extends infer R ? (R extends { width: infer W } ? W : never) : never): FootprintReading => ({
      px: 1000, rows: { top: 150, cut: 300, bottom: 597 }, shimmer: { x: 0.5, y: 0.25, refX: 0.25, refY: 0.25 }, mean: { page: mean, ref: 1, instants: footprintInstants(2), pageEach: [mean], refEach: [1] }, width, ref: { scale: 4, ms: 2000 },
    });
    const asked: string[] = [];
    const th = (n: string) => (asked.push(n), n === "relight.footprintShimmer" ? 1 : 0.05);
    const lim = footprintLimits(th);
    expect(asked).toEqual(["relight.footprintShimmer", "relight.footprintMean"]);
    // Every width (none declared, not read, equal, 10x off, 0.01x) gives the same status for the same mean.
    const widths = [null, { notRead: "no rise" }, { page: hw(30), ref: hw(30) }, { page: hw(300), ref: hw(30) }, { page: hw(0.3), ref: hw(30) }] as const;
    for (const mean of [1.0499, 1.05]) {
      const st = widths.map((w) => footprintVerdict(read(mean, w as never), lim).status);
      expect(new Set(st)).toEqual(new Set([mean < 1.05 ? "pass" : "fail"]));
    }
    const far = footprintVerdict(read(1.01, { page: hw(300), ref: hw(30) }), lim);
    expect(far.line).toMatch(/the sun's path is 300\.00 px wide at half height against the reference's 30\.00 px, off by 9\.0000 \(reported, not judged\)\)$/);
    expect(far.line).not.toMatch(/FAIL/);
    expect(far.measured["footprint.width"]).toBe(9);
    // With no sun path declared the line holds no width at all.
    expect(footprintVerdict(read(1.01, null), lim).line).not.toMatch(/sun's path/);
  });

  it("boxDownRgb averages the reference's display frame k x k onto the page's pixels, and shimmerExcess takes the reference's change off", () => {
    // A 4 x 2 frame down by 2: two pixels, each the mean of its 2 x 2 block.
    const f = { w: 4, h: 2, data: new Uint8ClampedArray([0, 0, 0, 255, 4, 8, 12, 255, 100, 0, 0, 255, 100, 0, 0, 255, 8, 0, 0, 255, 0, 0, 4, 255, 100, 0, 0, 255, 100, 40, 0, 255]) };
    const d = boxDownRgb(f, 2);
    expect([d.w, d.h]).toEqual([2, 1]);
    expect(Array.from(d.data)).toEqual([3, 2, 4, 255, 100, 10, 0, 255]);
    expect(shimmerExcess({ x: 3, y: 5, refX: 1, refY: 4.5 })).toEqual({ x: 2, y: 0.5 });
    expect(shimmerReading({ x: 3, y: 5, refX: 1, refY: 4.5 })).toBe(2);
  });

  it("the fault footprint-unfiltered reads the sheet at level 0 only under its define", () => {
    const chunks = fieldChunks([pool]);
    const plain = preprocess(src(chunks, "perspective"));
    const un = preprocess(src(chunks, "perspective", "#define PK_FAULT_FOOTPRINT_UNFILTERED\n"));
    expect(plain).toContain("vec4 pkSheetRead(sampler2D t, vec2 uv) { return textureGrad(t, uv, pkSheetGx, pkSheetGy); }");
    expect(un).toContain("vec4 pkSheetRead(sampler2D t, vec2 uv) { return textureLod(t, uv, 0.0); }");
    expect(un).not.toContain("textureGrad(t, uv, pkSheetGx, pkSheetGy)");
    expect(TEST_FAULTS).toContain("footprint-unfiltered");
  });
});

// Part C continuation, the driver's ruling 1: under the perspective camera the water's slope spread also blurs the sky's
// reflection and averages its Fresnel (lights/sky.ts pkSurroundSpread: 16 equal-weight taps of the slope along the
// view, a unit Gaussian's stratum midpoints scaled to variance 1; the blind water page's taps along the view, with more
// nodes, its why in sky.ts). Under the ortho camera none of it compiles: the water under the sky hashes to eaf0d5c's
// preprocessed text (taken by the continuation's pin script at eaf0d5c; horizon changes nothing under ortho).
describe("part C ruling 1: the spread blurs the sky's reflection", () => {
  const skyLit = [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 }), sky({ level: 0.6, zenith: 1, horizon: 0.3 })];
  const skySrc = (f: ReturnType<typeof water>, camera: "ortho" | "perspective", quality = false, defines = "") =>
    shadeSource([waterMaterial({ under: {} as HTMLCanvasElement }), matte({ tone: 0 })], skyLit, { chunks: fieldChunks([f]), defines, quality, camera });
  /** The standard normal CDF (Abramowitz and Stegun 7.1.26's erf, error under 1.5e-7). */
  const phi = (x: number) => {
    const z = Math.abs(x) / Math.SQRT2;
    const t = 1 / (1 + 0.3275911 * z);
    const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
    return 0.5 * (1 + Math.sign(x) * erf);
  };

  it("the taps are a unit Gaussian's 16 stratum midpoints, scaled to variance 1: mean 0, variance 1, and the GLSL holds them", () => {
    const fn = preprocess(skySrc(sea, "perspective"));
    const m = fn.match(/const float PK_SPREAD_TAPS\[16\] = float\[16\]\(([^)]*)\);/);
    expect(m).not.toBeNull();
    const taps = m![1]!.split(",").map(Number);
    expect(taps.length).toBe(16);
    expect(taps.reduce((a, b) => a + b, 0) / 16).toBeCloseTo(0, 6);
    expect(taps.reduce((a, b) => a + b * b, 0) / 16).toBeCloseTo(1, 4);
    // Unscaled (divided by the scale 1.0405 back), each is the midpoint of its stratum: Phi(node) = (j + 0.5) / 16.
    const k = Math.sqrt(taps.reduce((a, b) => a + b * b, 0) / 16 / 0.92368);
    for (let j = 0; j < 16; j++) expect(phi(taps[j]! / k)).toBeCloseTo((j + 0.5) / 16, 4);
    const body2 = body(fn, "vec3 pkSurroundSpread(");
    // Each tap tilts the normal, and reads its own mirror ray and its own Schlick reflectance, at equal weight.
    expect(body2).toContain("vec3 nj = normalize(vec3(b + PK_SPREAD_TAPS[j] * sz * vd, 1.0));");
    // Each tap reads the surround from the pixel's sheet point (Phase 4 Task 31: lights/surround.ts pkSurroundAt; the
    // sky's is pkSurround, no parallax).
    expect(body2).toContain("sum += pkSchlick(m.f0, dot(nj, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, nj));");
    expect(body2).toContain("return sum / 16.0;");
    // With no spread it is the single ray the ortho camera reads.
    expect(body2).toContain("if (v.x + v.y <= 0.0) return pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));");
  });

  it("under the perspective camera the water hands its spread on and the sky reads it; under footprint-dropped the spread is 0", () => {
    const kept = preprocess(skySrc(sea, "perspective"));
    expect(kept.split("vec2 pkSlopeSpread = vec2(0.0);").length).toBe(2);
    expect(kept).toMatch(/r\.spec = u_\w+_mirror \* m\.mirror \* pkSurroundSpread\(s, m\);/);
    const mat = kept.slice(kept.indexOf("MatOut mat_"));
    expect(mat).toContain("  pkSlopeSpread = w.spread;");
    const dropped = preprocess(skySrc(sea, "perspective", false, "#define PK_FAULT_FOOTPRINT_DROPPED\n"));
    expect(body(dropped, "void waterUndrawn(")).not.toContain("w.v +=");
  });

  it("under the ortho camera none of it compiles", () => {
    for (const f of [pool, sea])
      for (const quality of [false, true]) {
        // A sky over a material that prints ink (matte here) compiles the roughness blur (lights/surround.ts).
        const raw = skySrc(f, "ortho", quality);
        expect(raw).toContain("#define PK_SURROUND_BLUR\n");
        const kept = preprocess(raw);
        for (const t of ["pkSlopeSpread", "pkSurroundSpread", "PK_SPREAD_TAPS"]) expect(kept).not.toContain(t);
      }
  });
});
