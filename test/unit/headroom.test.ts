// The headroom law's pure parts (src/checks/laws/headroom.ts): the verdict on readings, and the three readings' maths
// on small made-up frames (a ceiling, a shoulder, an encode, and the true finish).
import { describe, expect, it } from "vitest";
import { linearToSrgb } from "../../src/engine/colour.ts";
import { brightestPatch, finish8, finishDiff, headroomLight, headroomVerdict, halfStep, linearReadError, litFloor, litFloors, litSteps, readHeadroom, PATCH, ratioOf, shoulder, type HeadroomReading } from "../../src/checks/laws/headroom.ts";
import type { PageHandle, Rgba } from "../../src/checks/harness.ts";
import type { Ctx } from "../../src/checks/laws/ctx.ts";
import { threshold } from "../../src/checks/threshold.ts";
import { LINEAR_NEEDS_FLOAT, LINEAR_TARGET_INCOMPLETE } from "../../src/engine/hook.ts";
import { partText, partsAt } from "../verdict.ts";

// The law's own bounds (src/checks/thresholds.json); (a)'s row uses a round limit of its own.
const WHITE_BOUND = threshold("relight.headroomAboveWhite", null);
const FINISH_BOUND = threshold("relight.headroomFinish", null);
const LIM = { ratio: 0.5, white: WHITE_BOUND, finish: FINISH_BOUND };
const OK: Exclude<HeadroomReading, { notRead: string }> = {
  light: 0,
  id: "key",
  level: 4,
  declares: false,
  px: 576000,
  ratio: 0,
  ratioLeast: 1.999,
  ratioMost: 2.001,
  ratioSums: 2,
  bright: 2.5,
  finish: 1,
  finishAt: 2,
  screened: false,
};

describe("headroomVerdict", () => {
  it("passes a light that doubles, reads above white and finishes to the display", () => {
    const v = headroomVerdict(OK, LIM);
    expect(v.status).toBe("pass");
    expect(v.line).toMatch(/^headroom pass \(\(a\) .*\(b\) .*\(c\) /);
    expect(v.line).toContain("listed in bar.json");
    expect(v.measured["headroom.ratio"]).toBe(0);
  });
  it("fails (a) alone when the doubling falls short by the limit or more", () => {
    const v = headroomVerdict({ ...OK, ratio: 0.5 }, LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "a", "fail")).toContain("the light has a ceiling");
    expect(partsAt(v, "fail", "b")).toEqual([]);
    expect(partsAt(v, "fail", "c")).toEqual([]);
  });
  it("fails (b) alone when a light above white reads at or under one half-float step past 1.0", () => {
    expect(WHITE_BOUND).toBe(1 + 2 ** -10);
    for (const bright of [1, WHITE_BOUND]) {
      const v = headroomVerdict({ ...OK, bright }, LIM);
      expect(v.status).toBe("fail");
      expect(partText(v, "b", "fail")).toContain("light above white does not stay above it");
      expect(partsAt(v, "fail", "a")).toEqual([]);
    }
    expect(headroomVerdict({ ...OK, bright: WHITE_BOUND + 2 ** -10 }, LIM).status).toBe("pass");
  });
  it("does not judge (b) for a light at level 1 or under, and says so", () => {
    for (const level of [1, 0.85]) {
      const v = headroomVerdict({ ...OK, level, bright: 0.4 }, LIM);
      expect(v.status, v.line).toBe("pass");
      expect(v.line).toContain(`(b) not judged: level ${level} is not above white (1)`);
      expect(partsAt(v, "fail", "b")).toEqual([]);
    }
    expect(partsAt(headroomVerdict({ ...OK, level: 1.01, bright: 0.4 }, LIM), "fail", "b")).toEqual(["b"]);
  });
  it("fails (c) alone over the bound, and passes at it", () => {
    expect(headroomVerdict({ ...OK, finish: FINISH_BOUND }, LIM).status).toBe("pass");
    const v = headroomVerdict({ ...OK, finish: FINISH_BOUND + 0.01 }, LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "c", "fail")).toContain("the display is not the linear output's finish");
    expect(partsAt(v, "fail", "a")).toEqual([]);
  });
  it("is partial, with the reason, when the reading could not be made", () => {
    const v = headroomVerdict({ notRead: "the linear read throws: paint-kit: the linear read needs float render targets" }, LIM);
    expect(v.status).toBe("partial");
    expect(v.line).toBe("headroom PARTIAL (the linear read throws: paint-kit: the linear read needs float render targets)");
    expect(v.measured).toEqual({});
  });
  it("fails, with the message, when the linear read broke for another reason", () => {
    const v = headroomVerdict({ broken: `${LINEAR_TARGET_INCOMPLETE} (status 0x8cd6)` }, LIM);
    expect(v.status).toBe("fail");
    expect(v.line).toBe(`headroom FAIL (the linear read throws: ${LINEAR_TARGET_INCOMPLETE} (status 0x8cd6))`);
  });
  it("says when the light declares the law itself", () => {
    expect(headroomVerdict({ ...OK, declares: true, id: "sun" }, LIM).line).not.toContain("listed in bar.json");
  });
});

describe("headroomLight", () => {
  const l = (id: string, laws: string[] = [], level = 1) => ({ id, laws: laws as never[], props: { level } });
  it("takes a light that declares headroom first, then a key, then a lamp, skipping lights at level 0", () => {
    expect(headroomLight({ lights: [l("lamp"), l("key"), l("sun", ["headroom"])] })).toBe(2);
    expect(headroomLight({ lights: [l("lamp"), l("key")] })).toBe(1);
    expect(headroomLight({ lights: [l("key", [], 0), l("lamp")] })).toBe(1);
    expect(headroomLight({ lights: [l("ambient")] })).toBe(-1);
  });
});

// (a)'s own threshold: the lit floor reads it (k = 3 / ratio).
const RATIO = threshold("relight.headroomRatio", null);
/** Each pixel's lit floor for grey frames of luminance values (r = g = b = Y), as `litFloors` reads real frames. */
const floorsOf = (...ys: number[][]) => litFloors(ys.map((y) => ({ w: y.length, h: 1, data: Float32Array.from(y.flatMap((v) => [v, v, v, 1])) })), RATIO);

/** The binary16 step at v from the format itself: v's binary16 bits plus one, decoded, less v (v is first stored as binary16). */
const F16 = (globalThis as unknown as { Float16Array: new (n: number) => { [i: number]: number; buffer: ArrayBuffer } }).Float16Array;
function stepFromBits(v: number): number {
  const f = new F16(2);
  f[0] = v;
  const u = new Uint16Array(f.buffer);
  u[1] = u[0]! + 1;
  return f[1]! - f[0]!;
}

describe("halfStep and the lit floor", () => {
  it("is the binary16 step at a value under 1, above 1 and subnormal, as the format's own bits give it", () => {
    const cases: [number, number][] = [
      [0.49, 2 ** -12], // under 1: 2^-2 <= v < 2^-1
      [0.5, 2 ** -11],
      [1, 2 ** -10],
      [3, 2 ** -9], // above 1: 2^1 <= v < 2^2
      [65504, 32], // binary16's largest finite value
      [2 ** -14, 2 ** -24], // the smallest normal: its step equals the subnormals'
      [2 ** -20, 2 ** -24], // subnormal
      [0, 2 ** -24],
    ];
    for (const [v, step] of cases) {
      expect(halfStep(v), `halfStep(${v})`).toBe(step);
      expect(halfStep(-v), `halfStep(-${v})`).toBe(step);
      if (v < 65504) expect(stepFromBits(v), `bits at ${v}`).toBe(step);
    }
    expect(halfStep(Infinity)).toBeNaN();
    expect(halfStep(NaN)).toBeNaN();
  });
  it("takes k = 3 / relight.headroomRatio from the threshold it is handed", () => {
    expect(litSteps(0.087)).toBeCloseTo(34.4828, 4);
    expect(litSteps(RATIO)).toBe(3 / RATIO);
    expect(litSteps(0.06)).toBeCloseTo(50, 12);
  });
  it("is k Rec. 709-weighted binary16 steps of each channel: under 1, above 1, subnormal and mixed", () => {
    const k = litSteps(RATIO);
    expect(litFloor([0.3, 0.3, 0.3], RATIO)).toBeCloseTo(k * 2 ** -12, 15);
    expect(litFloor([3, 3, 3], RATIO)).toBeCloseTo(k * 2 ** -9, 15);
    expect(litFloor([0, 0, 0], RATIO)).toBeCloseTo(k * 2 ** -24, 18);
    expect(litFloor([0.3, 3, 2 ** -20], RATIO)).toBeCloseTo(k * (0.2126 * 2 ** -12 + 0.7152 * 2 ** -9 + 0.0722 * 2 ** -24), 15);
  });
  it("reads each channel's largest |value| over the three frames", () => {
    const f = (v: number[]) => ({ w: 1, h: 1, data: Float32Array.from(v) });
    const got = litFloors([f([0.3, 0.3, 0.3, 1]), f([0.3, 3, -0.6, 1]), f([0.6, 0.3, 0.3, 1])], RATIO)[0]!;
    expect(got).toBeCloseTo(litFloor([0.6, 3, 0.6], RATIO), 15);
  });
  it("keeps the worst rounding of a pixel at its floor 1.5x inside the threshold", () => {
    // Grey pixel: a fixed 0.49 under the light plus a share just over the floor; each read off by half a step, signed
    // the worst way (e0 and e2 up, e1 down), so r - 2 = 2 s / c1'.
    const base = 0.49;
    const s = halfStep(base + 0.2); // the step at the largest frame (2L); the share keeps it in one binade
    const c = litSteps(RATIO) * s * 1.0001 + s; // the share as read, c - s, sits just over k steps
    const y0 = [base + s / 2];
    const y1 = [base + c - s / 2];
    const y2 = [base + 2 * c + s / 2];
    const a = ratioOf(y0, y1, y2, [litFloor([y2[0]!, y2[0]!, y2[0]!], RATIO)]);
    expect(a.px).toBe(1);
    expect(a.ratio).toBeLessThanOrEqual(RATIO / 1.5);
    expect(a.ratio).toBeGreaterThan(RATIO / 1.5 / 1.01);
  });
  it("drops the sun's glow edge: a share of 0.0043 on a total near 0.49, which the old 1/255 counted", () => {
    const y0 = [0.4932];
    const y1 = [0.4932 + 0.00428];
    const y2 = [0.4932 + 2 * 0.00428];
    expect(0.00428).toBeGreaterThan(1 / 255);
    expect(ratioOf(y0, y1, y2, floorsOf(y0, y1, y2)).px).toBe(0);
    expect(ratioOf(y0, y1, y2, [1 / 255]).px).toBe(1);
  });
});

describe("ratioOf", () => {
  const y0 = [0.04, 0.04, 0.04, 0.04];
  const under = floorsOf([0.04], [0.04], [0.04])[0]! / 2;
  const lit = [0.04 + 0.5, 0.04 + 1.2, 0.04 + 2.4, 0.04 + under];
  const y2Of = (y1: number[]) => y1.map((v, p) => 2 * v - y0[p]!);
  it("reads 0 when the contribution doubles exactly, and skips pixels under the floor", () => {
    const y2 = y2Of(lit);
    const r = ratioOf(y0, lit, y2, floorsOf(y0, lit, y2));
    expect(r.px).toBe(3);
    expect(r.ratio).toBe(0);
    expect(r.sums).toBeCloseTo(2, 12);
  });
  it("reads the half-float rounding raw: small, not taken off", () => {
    const y1 = lit.map((v) => v * (1 - 2 ** -11));
    const y2 = y2Of(lit).map((v) => v * (1 + 2 ** -11));
    const r = ratioOf(y0, y1, y2, floorsOf(y0, y1, y2)).ratio;
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThan(0.01);
  });
  it("reads about 1 under a ceiling at 1.0 (doubling adds nothing past it)", () => {
    const clamp = (v: number) => Math.min(v, 1);
    const y1 = lit.map(clamp);
    const y2 = y2Of(lit).map(clamp);
    const r = ratioOf(y0, y1, y2, floorsOf(y0, y1, y2));
    expect(r.ratio).toBeGreaterThan(0.95);
  });
  it("reads the encode's bend: about 2 - 2^(1 / 2.4) on bright pixels", () => {
    const e0 = y0.map(linearToSrgb);
    const e1 = lit.map(linearToSrgb);
    const e2 = y2Of(lit).map(linearToSrgb);
    const r = ratioOf(e0, e1, e2, floorsOf(e0, e1, e2));
    expect(r.ratio).toBeGreaterThan(0.5);
  });
});

describe("brightestPatch", () => {
  it("is the largest whole block's mean", () => {
    const w = PATCH * 2;
    const h = PATCH;
    const y = new Float64Array(w * h).fill(0.5);
    for (let yy = 0; yy < PATCH; yy++) for (let xx = PATCH; xx < w; xx++) y[yy * w + xx] = 3;
    y[0] = 100; // one hot pixel moves its block's mean by 99.5 / 64
    expect(brightestPatch(y, w, h)).toBeCloseTo(3, 12);
  });
});

describe("finishDiff", () => {
  const frame = (vals: number[], a = 1) => ({ w: vals.length, h: 1, data: Float32Array.from(vals.flatMap((v) => [v, v, v, a])) });
  const shotOf = (vals: number[]): Rgba => ({ w: vals.length, h: 1, data: Uint8ClampedArray.from(vals.flatMap((v) => [v, v, v, 255])) }) as Rgba;
  const vals = [0, 0.02, 0.3, 0.79, 0.9, 3, 12];
  it("reads at most the 8-bit rounding when the display is the linear frame's finish", () => {
    const d = finishDiff(frame(vals), shotOf(vals.map((v) => Math.round(finish8(v)))), [0, 0, 0], false);
    expect(d).toBeLessThanOrEqual(0.5);
  });
  it("reads far over the bound when the linear frame holds the encode", () => {
    const d = finishDiff(frame(vals.map(linearToSrgb)), shotOf(vals.map((v) => Math.round(finish8(v)))), [0, 0, 0], false);
    expect(d).toBeGreaterThan(10 * FINISH_BOUND);
  });
  it("lays a transparent pixel over the ground first, and skips it when only covered pixels count", () => {
    const g = 0.4;
    const shot = shotOf([Math.round(finish8(g))]);
    expect(finishDiff(frame([0], 0), shot, [g, g, g], false)).toBeLessThanOrEqual(0.5);
    expect(finishDiff(frame([0], 0), shotOf([0]), [g, g, g], true)).toBe(0);
  });
  it("puts light above the knee through the shoulder", () => {
    expect(shoulder(0.5)).toBe(0.5);
    expect(shoulder(5)).toBeLessThan(1);
    expect(shoulder(5)).toBeGreaterThan(0.99);
  });
});

describe("relight.headroomRatio on raw readings", () => {
  it("fails (a) on a 2^(1/1.2) bend (r about 1.78), which the old 0.499 passed", () => {
    const y0 = [0.04, 0.04, 0.04, 0.04];
    const c1 = [0.5, 1.2, 2.4, 0.9];
    const bend = 2 ** (1 / 1.2);
    const y1 = c1.map((c) => 0.04 + c);
    const y2 = c1.map((c) => 0.04 + c * bend);
    const a = ratioOf(y0, y1, y2, floorsOf(y0, y1, y2));
    expect(a.least).toBeCloseTo(bend, 9);
    expect(a.ratio).toBeCloseTo(2 - bend, 9);
    const v = headroomVerdict({ ...OK, ratio: a.ratio, ratioLeast: a.least, ratioMost: a.most, ratioSums: a.sums }, { ...LIM, ratio: threshold("relight.headroomRatio", null) });
    expect(partText(v, "a", "fail")).toContain("the light has a ceiling");
  });
});

describe("linearReadError", () => {
  it("is partial on the named float-targets error only, as the harness passes it on", () => {
    expect(linearReadError(new Error(`page.evaluate: Error: ${LINEAR_NEEDS_FLOAT}\n    at linear`))).toEqual({ notRead: `the linear read throws: ${LINEAR_NEEDS_FLOAT}` });
  });
  it("breaks the law on any other error, with its first line", () => {
    expect(linearReadError(new Error(`page.evaluate: Error: ${LINEAR_TARGET_INCOMPLETE} (status 0x8cd6)\n    at linear`))).toEqual({ broken: `${LINEAR_TARGET_INCOMPLETE} (status 0x8cd6)` });
    expect(linearReadError(new TypeError("__paint.linear is not a function"))).toEqual({ broken: "__paint.linear is not a function" });
    expect(headroomVerdict(linearReadError(new TypeError("__paint.linear is not a function")), LIM).status).toBe("fail");
  });
});

describe("readHeadroom when the linear read throws", () => {
  /** A page whose hook answers just what the reading asks before its first linear read, and whose linear read throws `err`. */
  const ctxThrowing = (err: Error): Ctx => {
    const hook = async (expr: string) => {
      if (expr === "__paint.tokens()") return null;
      if (expr.includes(".filter((n) =>")) return [];
      if (expr.includes("createElement")) return ["rgb(10, 10, 10)", "rgb(200, 200, 200)", "rgb(220, 220, 200)"];
      if (expr === "__paint.grain()") return 0;
      if (expr.includes("innerWidth")) return [2, 2];
      if (expr.includes("__paint.screen")) return false;
      return undefined;
    };
    const h = { hook, linear: async () => { throw err; }, shot: async () => ({ w: 2, h: 2, data: new Uint8ClampedArray(16) }) } as unknown as PageHandle;
    return { h, target: { bar: null } as never, lights: [{ id: "key", laws: [], props: { level: 4 } }], th: () => 0 };
  };
  it("reads partial on the named float-targets error", async () => {
    expect(await readHeadroom(ctxThrowing(new Error(`page.evaluate: Error: ${LINEAR_NEEDS_FLOAT}`)))).toEqual({ notRead: `the linear read throws: ${LINEAR_NEEDS_FLOAT}` });
  });
  it("breaks the law on an incomplete float target or a hook TypeError", async () => {
    expect(await readHeadroom(ctxThrowing(new Error(`page.evaluate: Error: ${LINEAR_TARGET_INCOMPLETE} (status 0x8cd6)`)))).toEqual({ broken: `${LINEAR_TARGET_INCOMPLETE} (status 0x8cd6)` });
    const v = headroomVerdict(await readHeadroom(ctxThrowing(new TypeError("Cannot read properties of undefined (reading 'data')"))), LIM);
    expect(v.status).toBe("fail");
    expect(v.line).toContain("Cannot read properties of undefined");
  });
});
