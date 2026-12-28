// Depth absorption in the pool (Phase 4 Task 10, engine side): pure water's coefficients from their source, the
// Beer-Lambert oracle, the shade pass's PK_ABSORB switch (only with absorb, and the two fault switches inside it),
// the RangeError when absorb has no metres, and the plain-data report of `__paint.fields()`.
import { describe, expect, it } from "vitest";
import { GLSL_ABSORB, WATER_ABSORB, WATER_ABSORB_MEAN, absorbCoefficients, absorbGoal, absorbTarget, absorbTransmit } from "../../src/engine/glsl/absorb.ts";
import type { Ramp, Vec3 } from "../../src/engine/palette.ts";
import { water as waterField, type WaterOptions } from "../../src/engine/fields/water.ts";
import { shape } from "../../src/engine/fields/shape.ts";
import { fieldReport, installHook, SHEET_GRID, type EngineHandle } from "../../src/engine/hook.ts";
import { assertAbsorbMetres, water } from "../../src/engine/materials/water.ts";
import { TEST_FAULTS } from "../../src/engine/faults.ts";
import { absorbLines, absorbVerdict, type AbsorbLine, type AbsorbReading } from "../../src/checks/laws/absorb.ts";
import { fieldChunks, shadeSource } from "../../src/engine/shade.ts";
import type { Field } from "../../src/engine/types.ts";
import { partText, partsAt } from "../verdict.ts";

const under = {} as HTMLCanvasElement;
const POOL: WaterOptions = { waves: 6, speed: 1, depth: 0.6 };
const src = (mat: ReturnType<typeof water>, f: Field = waterField({ ...POOL, metres: 2 })) => shadeSource([mat], [], { chunks: fieldChunks([f]) });
/** A picture as ImageData holds it: `red(x, yTop)` and `green(x, yTop)` 0..255, rows top down. */
const picture = (w: number, h: number, red: (x: number, y: number) => number, green: (x: number, y: number) => number = () => 0) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      data[(y * w + x) * 4] = red(x, y);
      data[(y * w + x) * 4 + 1] = green(x, y);
      data[(y * w + x) * 4 + 3] = 255;
    }
  return { width: w, height: h, data } as unknown as TexImageSource;
};

describe("WATER_ABSORB, from Pope and Fry 1997", () => {
  // The table rows (1/cm) read from https://omlc.org/spectra/water/data/pope97.txt, the rows nearest each sRGB
  // primary's dominant wavelength (611.3, 549.1 and 464.3 nm against D65).
  const ROWS = { 612.5: 0.002665, 550: 0.000565, 465: 0.0001011 };
  it("is the table's 612.5, 550 and 465 nm rows in 1/cm, times 100 for per metre", () => {
    expect(WATER_ABSORB[0]).toBeCloseTo(ROWS[612.5] * 100, 10);
    expect(WATER_ABSORB[1]).toBeCloseTo(ROWS[550] * 100, 10);
    expect(WATER_ABSORB[2]).toBeCloseTo(ROWS[465] * 100, 10);
  });
  it("takes red first, then green, then blue", () => {
    expect(WATER_ABSORB[0]).toBeGreaterThan(WATER_ABSORB[1]);
    expect(WATER_ABSORB[1]).toBeGreaterThan(WATER_ABSORB[2]);
  });
  it("keeps exp(-k x metres) per channel: all at 0 m, ln falling by k per metre", () => {
    expect(absorbTransmit(0)).toEqual([1, 1, 1]);
    const a = absorbTransmit(1.5);
    const b = absorbTransmit(4);
    for (let c = 0; c < 3; c++) expect((Math.log(a[c]!) - Math.log(b[c]!)) / 2.5).toBeCloseTo(WATER_ABSORB[c]!, 12);
  });
  it("puts the same coefficients in the GLSL", () => {
    expect(GLSL_ABSORB).toContain(`vec3(${WATER_ABSORB.map((v) => v.toFixed(5)).join(", ")})`);
  });
});

describe("the pull moves the absorption's colour, not the result", () => {
  // A warm target (little blue) and a cool one (little red), linear.
  const WARM: Vec3 = [0.8, 0.5, 0.2];
  const COOL: Vec3 = [0.1, 0.4, 0.7];
  it("absorbTarget: -ln of the target, scaled to pure water's mean, so its hue is the target's", () => {
    const t = absorbTarget(WARM);
    expect((t[0] + t[1] + t[2]) / 3).toBeCloseTo(WATER_ABSORB_MEAN, 12);
    const l = WARM.map((v) => -Math.log(v));
    for (let c = 0; c < 3; c++) expect(t[c]! / t[0]).toBeCloseTo(l[c]! / l[0]!, 12);
    // Exactly the target's colour at the path where the mean -ln matches.
    const path = (l[0]! + l[1]! + l[2]!) / 3 / WATER_ABSORB_MEAN;
    t.forEach((k, c) => expect(Math.exp(-k * path)).toBeCloseTo(WARM[c]!, 12));
  });
  it("absorbTarget guards a channel at 0 and a target pale in every channel", () => {
    expect(absorbTarget([0, 0.5, 1]).every(Number.isFinite)).toBe(true);
    expect(absorbTarget([1, 1, 1])).toEqual(WATER_ABSORB);
  });
  it("at no depth the floor shows its own colour, for any pull and target", () => {
    for (const pull of [0, 0.3, 1]) for (const goal of [WARM, COOL, null]) expect(absorbTransmit(0, pull, goal)).toEqual([1, 1, 1]);
  });
  it("the declared pull acts at every depth: ln of the kept light is -mix(k, kTarget, pull) x path", () => {
    const k = absorbCoefficients(0.5, WARM);
    const t = absorbTarget(WARM);
    k.forEach((v, c) => expect(v).toBeCloseTo(WATER_ABSORB[c]! + 0.5 * (t[c]! - WATER_ABSORB[c]!), 12));
    for (const m of [0.5, 2, 6]) absorbTransmit(m, 0.5, WARM).forEach((v, c) => expect(Math.log(v)).toBeCloseTo(-k[c]! * m, 12));
    // A full pull to a warm target takes blue first; pull 0 is pure water.
    const full = absorbCoefficients(1, WARM);
    expect(full[2]).toBeGreaterThan(full[0]);
    expect(absorbCoefficients(0, WARM)).toEqual(WATER_ABSORB);
  });
  it("absorbGoal: the ground, or the stop nearest pure water's own colour", () => {
    const ramp = { ground: [0.9, 0.85, 0.7], ink: [0.02, 0.02, 0.03], stops: [[0.9, 0.85, 0.7], [0.8, 0.2, 0.1], [0.05, 0.4, 0.8], [0.3, 0.3, 0.3], [0.02, 0.02, 0.03]] } as unknown as Ramp;
    expect(absorbGoal(ramp, "ground")).toEqual([0.9, 0.85, 0.7]);
    expect(absorbGoal(ramp, "nearest")).toEqual([0.05, 0.4, 0.8]);
  });
  it("the GLSL mixes the coefficients, then exponentiates, and the grey fault takes their mean after the pull", () => {
    expect(GLSL_ABSORB).toContain("k = mix(k, pkAbsorbTarget(goal), a);");
    expect(GLSL_ABSORB).toContain("return exp(-k * max(metresOfPath, 0.0));");
    expect(GLSL_ABSORB.indexOf("#ifdef PK_FAULT_ABSORB_GREY")).toBeGreaterThan(GLSL_ABSORB.indexOf("k = mix(k, pkAbsorbTarget(goal), a);"));
    expect(GLSL_ABSORB).toContain("return m > 0.000100 ? l * (km / m) : PK_WATER_ABSORB;");
  });
});

describe("the shade pass's PK_ABSORB switch", () => {
  it("compiles none of the absorption without absorb, so the standalone path is unchanged", () => {
    for (const m of [water({ under }), water({ under, absorb: null })]) {
      const s = src(m);
      expect(s).not.toMatch(/#define PK_ABSORB\b/);
      expect(s).not.toMatch(/pkAbsorb\(|PK_WATER_ABSORB|u_water_0_pull/);
      expect(m.absorb).toBeUndefined();
      expect(m.uniforms).toEqual({});
    }
  });
  it("defines PK_ABSORB, puts pkAbsorb after the OKLab chunk with no spectrum, and scales the floor and the layer", () => {
    const m = water({ under, absorb: { pull: 0.4, pullTarget: "ground" } });
    expect(m.absorb).toBe(true);
    expect(m.uniforms).toEqual({ pull: 0.4, target: 1 });
    const s = src(m);
    expect(s).toMatch(/#define PK_ABSORB\b/);
    // pkAbsorb reads the OKLab chunk (the nearest stop) and needs no spectrum.
    expect(s.indexOf("vec3 pkAbsorb(")).toBeGreaterThan(s.indexOf("vec3 _toOklab("));
    expect(s).not.toContain("pk_bandPull(");
    // The path function lives in the field's chunk, before the material that calls it.
    expect(s.indexOf("float waterPathMetres(")).toBeLessThan(s.indexOf("MatOut mat_water_0("));
    expect(s).toContain("pkAbsorb(waterPathMetres(s.q, seen, waterBed(seen)), u_water_0_pull, int(u_water_0_target))");
    expect(s).toContain("pkAbsorb(waterPathMetres(s.q, ly, waterLayerDepth()), u_water_0_pull, int(u_water_0_target))");
  });
  it("carries absorb through the material's with, and metres through the field's", () => {
    expect(water({ under }).with!({ absorb: { pull: 0, pullTarget: "nearest" } }).absorb).toBe(true);
    expect(waterField(POOL).with!({ metres: 3 }).props!["metres"]).toBe(3);
  });
  it("has the two fault switches, each inside the absorption", () => {
    expect(TEST_FAULTS).toContain("absorb-flat-tint");
    expect(TEST_FAULTS).toContain("absorb-grey");
    const s = src(water({ under, absorb: { pull: 0, pullTarget: "nearest" } }));
    expect(s).toMatch(/#ifdef PK_FAULT_ABSORB_FLAT_TINT\n[^#]*return 2\.0 \* uWaterFloor \* uWaterMetres;/);
    expect(s).toMatch(/#ifdef PK_FAULT_ABSORB_GREY\n[^#]*k = vec3\(dot\(k, vec3\(1\.0 \/ 3\.0\)\)\);/);
  });
  it("rejects a pull out of 0..1 and an unknown target", () => {
    expect(() => water({ under, absorb: { pull: 1.2, pullTarget: "ground" } })).toThrow(RangeError);
    expect(() => water({ under, absorb: { pull: 0.2, pullTarget: "far" as never } })).toThrow(RangeError);
  });
});

describe("absorb needs the field's metres", () => {
  const absorbing = water({ under, absorb: { pull: 0, pullTarget: "nearest" } });
  it("throws a RangeError when a material absorbs and the water field has no metres", () => {
    expect(() => assertAbsorbMetres([absorbing], [waterField(POOL)])).toThrow(RangeError);
    expect(() => assertAbsorbMetres([absorbing], [waterField(POOL)])).toThrow(/metres/);
  });
  it("passes with metres, and without absorb needs none", () => {
    expect(() => assertAbsorbMetres([absorbing], [waterField({ ...POOL, metres: 2 })])).not.toThrow();
    expect(() => assertAbsorbMetres([water({ under })], [waterField(POOL)])).not.toThrow();
  });
  it("rejects metres that are not above 0", () => {
    for (const metres of [0, -1, Number.NaN]) expect(() => waterField({ ...POOL, metres })).toThrow(RangeError);
  });
});

describe("__paint.fields()", () => {
  const SHEET = { w: 960, h: 600 };
  const side = Math.min(SHEET.w, SHEET.h);
  /** The short-side point the sheet() grid samples at column i, row j (j from the bottom). */
  const q = (i: number, j: number) => {
    const tx = Math.floor(((i + 0.5) / SHEET_GRID) * SHEET.w);
    const ty = Math.floor(((j + 0.5) / SHEET_GRID) * SHEET.h);
    return [(tx + 0.5 - SHEET.w / 2) / side, (ty + 0.5 - SHEET.h / 2) / side] as const;
  };
  const withHook = <T>(fields: Field[], t: number, read: (h: ReturnType<typeof installHook>) => T): T => {
    const g = globalThis as { window?: unknown };
    const had = "window" in g;
    const before = g.window;
    g.window = {};
    try {
      return read(installHook({ fieldReports: (n: number) => fields.map((f) => fieldReport(f, t, n, SHEET)) } as unknown as EngineHandle));
    } finally {
      if (had) g.window = before;
      else delete g.window;
    }
  };

  it("reports a water field's geometry as plain data, and every other field's kind", () => {
    const other = shape({ writes: ["height"], uniforms: {}, glsl: "vec4 field(vec2 uv, vec2 q) { return vec4(0.0); }" });
    const r = withHook([waterField({ ...POOL, floor: 0.8, ior: 1.34, metres: 2.5 }), other], 0, (h) => h.fields());
    expect(r[1]).toEqual({ kind: "shape" });
    const w = r[0] as { kind: string; floor: number; ior: number; metres: number | null; depths: number[] };
    expect({ ...w, depths: undefined }).toEqual({ kind: "water", floor: 0.8, ior: 1.34, metres: 2.5, depths: undefined });
    expect(w.depths).toHaveLength(SHEET_GRID * SHEET_GRID);
    expect(w.depths.every((d) => d === 0.8)).toBe(true);
    // Plain data: it survives a structured clone as it is (page.evaluate's copy).
    expect(structuredClone(r)).toEqual(r);
    expect(withHook([waterField(POOL)], 0, (h) => (h.fields()[0] as { metres: unknown }).metres)).toBeNull();
  });

  it("reads a per-frame floor at the paint's time", () => {
    const f = waterField({ ...POOL, floor: (t) => 1 - 0.1 * t, metres: 2 });
    expect((withHook([f], 3, (h) => h.fields())[0] as { floor: number }).floor).toBeCloseTo(0.7, 12);
  });

  it("gives the floor less the rise map's height at the sheet() grid points, rows from the bottom up", () => {
    // A rise map that slopes from 0 at the picture's top row to 255 at its bottom row: the floor is shallow at the
    // bottom of the canvas (y down in the picture is y down on the page) and deep at its top.
    const W = 96;
    const H = 60;
    const map = picture(W, H, (_, y) => Math.round((y / (H - 1)) * 255));
    const f = waterField({ ...POOL, floor: 1, metres: 2, rise: { map, height: 0.6 } });
    const d = (withHook([f], 0, (h) => h.fields())[0] as { depths: number[] }).depths;
    const at = (i: number, j: number) => d[j * SHEET_GRID + i]!;
    // Deeper toward the top (j up), the same across a row.
    expect(at(10, SHEET_GRID - 1)).toBeGreaterThan(at(10, 0));
    expect(at(3, 20)).toBeCloseTo(at(60, 20), 12);
    // The value at a point: the picture read bilinearly at that point's uv (v up, rows top down).
    const [, qy] = q(5, 40);
    const v = qy / (SHEET.h / side) + 0.5;
    const yTop = (1 - v) * H - 0.5;
    const y0 = Math.floor(yTop);
    const red = ((1 - (yTop - y0)) * Math.round((y0 / (H - 1)) * 255) + (yTop - y0) * Math.round(((y0 + 1) / (H - 1)) * 255)) / 255;
    expect(at(5, 40)).toBeCloseTo(1 - 0.6 * red, 6);
  });

  it("gives the lifted layer's depth where it covers and lies above the floor", () => {
    // A layer covering the left half of the canvas (green 255), lying 0.35 above a floor at 1.
    const picture2 = picture(96, 60, () => 0, (x) => (x < 48 ? 255 : 0));
    const f = waterField({ ...POOL, floor: 1, metres: 2, layer: { picture: picture2, rise: 0.35 } });
    const d = (withHook([f], 0, (h) => h.fields())[0] as { depths: number[] }).depths;
    expect(d[30 * SHEET_GRID + 5]).toBeCloseTo(0.65, 12);
    expect(d[30 * SHEET_GRID + 58]).toBe(1);
  });
});

// The absorb law's pure parts (Part B): the verdict (`absorbVerdict`) on readings for each outcome, and the line fit
// (`absorbLines`). The limits are the thresholds' values (src/checks/thresholds.json).
describe("absorbVerdict", () => {
  const LIM = { fit: 0.525, order: 0.46, shallow: 0.065 };
  const line = (b: number, a = 0, rms = 0.001, spread = 0.2): AbsorbLine => ({ a, b, rms, spread });
  /** A pure-water reading at 3 m per short side: slopes -2 x 3 x k, lines through 0 at no depth. */
  const reading = (lines: [AbsorbLine, AbsorbLine, AbsorbLine] = [line(-1.599), line(-0.339), line(-0.0607)]): AbsorbReading => ({
    material: 0,
    field: 0,
    metres: 3,
    px: 4096,
    depthSpread: 0.26,
    depthMin: 0.1,
    depthMax: 1,
    lines,
    floor: [0.4, 0.54, 0.6],
  });

  it("passes when every channel falls along a line, red fastest, through the floor's own colour at no depth", () => {
    const r = absorbVerdict(reading(), LIM);
    expect(r.status, r.line).toBe("pass");
    expect(r.line).toMatch(/^absorb pass \(\(a\) .*under 0\.525; .*the steeper of green and blue is 0\.212 of red's, under 0\.46 .*; \(b\) at no depth the lines keep 1(\.0+)?, 1(\.0+)?, 1(\.0+)? .*under 0\.065\)$/);
    expect(r.measured).toMatchObject({ "absorb.fit": 0.005, "absorb.slopeR": -1.599, "absorb.px": 4096 });
    expect(r.measured["absorb.order"]).toBeCloseTo(0.339 / 1.599, 12);
    expect(r.measured["absorb.shallow"]).toBe(0);
  });

  it("fails (a) on the fit when ln does not fall along a line (one tint at every depth)", () => {
    const flat = (b: number) => line(b, 0, 0.0004, 0.0004);
    const r = absorbVerdict(reading([flat(-0.00005), flat(-0.00004), flat(0.00001)]), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "a", "fail")).toMatch(/^the channels do not fall with depth along a line: .*red 1(\.0+)?, green 1(\.0+)?, blue 1(\.0+)? of its spread, not under 0\.525/);
    expect(partsAt(r, "fail", "b")).toEqual([]);
  });

  it("reads a channel that does not vary at all as a fit of 1: no fall to fit", () => {
    const r = absorbVerdict(reading([line(0, 0, 0, 0), line(-0.339), line(-0.0607)]), LIM);
    expect(r.measured["absorb.fitR"]).toBe(1);
    expect(partText(r, "a", "fail")).toMatch(/^the channels do not fall with depth along a line/);
    expect(r.line).toMatch(/red does not fall fastest: .*: red does not fall/);
  });

  it("fails (a) on the order alone when every channel falls alike (equal loss per channel)", () => {
    const r = absorbVerdict(reading([line(-0.6663), line(-0.6661), line(-0.6662)]), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "a", "fail")).toMatch(/^red does not fall fastest: .*the steeper of green and blue is 1\.000 of red's, not under 0\.46/);
    expect(r.line, "the lines still fit").not.toMatch(/along a line/);
    expect(partsAt(r, "fail", "b")).toEqual([]);
  });

  it("fails (a) when red does not fall, with no order read", () => {
    const r = absorbVerdict(reading([line(0.01), line(-0.339), line(-0.0607)]), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "a", "fail")).toMatch(/^red does not fall with depth: .*, and red does not fall fastest: .*: red does not fall \(/);
    expect(r.measured["absorb.order"]).toBeUndefined();
  });

  it("fails (a) when a channel rises cleanly with depth, naming it, though red falls fastest and the lines fit", () => {
    const r = absorbVerdict(reading([line(-1.599), line(-0.339), line(0.06)]), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "a", "fail")).toMatch(/^blue does not fall with depth: red falls 1\.599\d*, green 0\.339\d* and blue -0\.06\d* /);
    expect(r.line, "it fits a line").not.toMatch(/along a line/);
    expect(r.line, "red still falls fastest").not.toMatch(/fall fastest/);
  });

  it("fails (a) on a channel with a slope of exactly 0, and names every channel that does not fall", () => {
    const r = absorbVerdict(reading([line(-1.599), line(0), line(0.01)]), LIM);
    expect(partText(r, "a", "fail")).toMatch(/^green and blue do not fall with depth: /);
  });

  it("fails (b) alone when the lines give a tint at no depth", () => {
    const r = absorbVerdict(reading([line(-1.599, -1.6), line(-0.339, -0.34), line(-0.0607, -0.06)]), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "b", "fail")).toMatch(/^the floor does not show its own colour at no depth: at no depth the lines keep 0\.2019, 0\.7118, 0\.9418 /);
    expect(partsAt(r, "fail", "a")).toEqual([]);
  });

  it("is partial, with the reason, when the page has no depth spread to read", () => {
    const r = absorbVerdict({ notRead: "the floor is flat, so there is no depth spread to read" }, LIM);
    expect(r).toEqual({ status: "partial", line: "absorb PARTIAL (the floor is flat, so there is no depth spread to read)", measured: {} });
  });
});

describe("absorbLines", () => {
  it("fits each channel's line, its residual rms and ln's spread", () => {
    const xs = [0.1, 0.4, 0.7, 1.0];
    const exact = xs.map((x) => 0.2 - 1.5 * x);
    const flat = xs.map(() => -0.5);
    const [a, , c] = absorbLines(xs, [exact, exact, flat]);
    expect(a.a).toBeCloseTo(0.2, 12);
    expect(a.b).toBeCloseTo(-1.5, 12);
    expect(a.rms).toBeCloseTo(0, 12);
    // The depths' spread is sqrt(0.1125) short sides, so ln's is 1.5 times it.
    expect(a.spread).toBeCloseTo(1.5 * Math.sqrt(0.1125), 12);
    expect(c.a).toBeCloseTo(-0.5, 12);
    expect(c.b).toBe(0);
    expect(c.rms).toBeCloseTo(0, 12);
    expect(c.spread).toBeCloseTo(0, 12);
    const bent = absorbLines(xs, [xs.map((x) => x * x), flat, flat])[0];
    expect(bent.rms, "a curve leaves a residual").toBeGreaterThan(0.01);
  });
});
