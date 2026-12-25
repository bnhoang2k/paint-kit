// The transmit law's paper branch verdict (src/checks/laws/transmit-paper.ts, `transmitPaperVerdict`) and the slots it
// reads (`paperSlots`), as pure functions: one row per outcome (pass, each failing letter, partial). The pixel readings
// are proven on test/pages/paper-back and its faults (test/pages/paper-back/paper-back.test.ts).
import { describe, expect, it } from "vitest";
import { GROUND_SHARE, paperSlots, readTransmitPaper, transmitPaperVerdict, type PaperTransmitReading } from "../../src/checks/laws/transmit-paper.ts";
import type { Ctx, LightInfo } from "../../src/checks/laws/ctx.ts";
import { partText, partsAt } from "../verdict.ts";

const LIM = { gain: 0.089, tone: 0.001, ink: 0.31, residual: 0.174, ground: 0.033 };
/** An honest reading: test/pages/paper-back's, light, seed 1. */
const HONEST: Exclude<PaperTransmitReading, { notRead: string }> = {
  level: 0.5,
  clear: true,
  barePx: 329301,
  inkPx: 19409,
  groundPx: 216428,
  gain: 0.372,
  gainAb: [0.06125, 0.13412],
  predictAb: [0.06126, 0.13412],
  tone: 0.0000066,
  inkGain: 0.0056,
  inkOffGain: 0.1,
  residual: 0,
  move: 0.011,
  front: 0,
  ground: 0,
  groundMean: 0,
};
const v = (over: Partial<typeof HONEST>) => transmitPaperVerdict({ ...HONEST, ...over }, LIM);

describe("the transmit law's paper branch verdict", () => {
  it("passes an honest reading, each letter named", () => {
    const r = v({});
    expect(r.status, r.line).toBe("pass");
    expect(r.line).toMatch(/^transmit pass \(paper, read at 0\.5000 x every light's level: \(a\) .*; \(b\) .*; \(c\) .*; \(d\) .*\)$/);
    expect(r.measured["transmit.paper.ink"]).toBeCloseTo(0.056, 6);
    expect(r.measured["transmit.paper.tone"]).toBe(0.0000066);
  });

  it("fails (a) when the paper does not brighten with the light behind", () => {
    const r = v({ gain: 0, gainAb: null, tone: { notRead: "the paper gains no light from behind" }, inkGain: 0, inkOffGain: 0 });
    expect(r.status).toBe("fail");
    expect(partText(r, "a", "fail")).toMatch(/^the paper does not brighten with the light behind/);
    expect(partText(r, "b", "partial"), "(b) cannot be read without a gain").toMatch(/^the printed px gain nothing with the ink off/);
  });

  it("fails (a) when the light comes through untoned, and is partial when the tone cannot be read", () => {
    const r = v({ tone: 0.0124 });
    expect(r.status).toBe("fail");
    expect(partText(r, "a", "fail")).toMatch(/^the light behind does not come through in the paper's tone: .* is 0\.0124 from the paper's albedo times the light's/);
    expect(partsAt(r, "fail", "bcd")).toEqual([]);
    const unread = v({ predictAb: null, tone: { notRead: "the palette tokens --ground are unset" } });
    expect(unread.status).toBe("partial");
    expect(partText(unread, "a", "partial")).toMatch(/^.*its tone is not read: the palette tokens --ground are unset/);
  });

  it("fails (b) when printed ink passes the light as bare paper does", () => {
    const r = v({ inkGain: 0.1 });
    expect(r.status).toBe("fail");
    expect(partText(r, "b", "fail")).toMatch(/^printed ink passes the light as bare paper does: .* of what the same px gain with the ink off/);
    expect(partsAt(r, "fail", "acd")).toEqual([]);
  });

  it("fails (c) when the paper differs from opaque paper with the light behind at level 0", () => {
    const r = v({ residual: 0.35 });
    expect(r.status).toBe("fail");
    expect(partText(r, "c", "fail")).toMatch(/^the gain does not follow the light behind's level/);
  });

  it("prints (c2), the move with the front light, without judging it", () => {
    const r = v({ move: 0.9 });
    expect(r.status, r.line).toBe("pass");
    expect(r.line).toMatch(/changes by 0\.90000 of itself when front light 0 moves \(printed, not judged\)/);
    expect(v({ front: -1, move: null }).line).toMatch(/no front light is on, so none moves/);
  });

  it("fails (d) when the light behind lights the bare ground, by the quantile, not the mean", () => {
    const r = v({ ground: 0.067, groundMean: 0.0306 });
    expect(r.status).toBe("fail");
    expect(partText(r, "d", "fail")).toMatch(new RegExp(`^the light behind lights the bare ground: .* 0\\.06700 at their ${GROUND_SHARE} quantile \\(mean 0\\.03060\\)`));
    expect(v({ ground: 0, groundMean: 0.05 }).status, "the mean alone does not decide").toBe("pass");
  });

  it("is partial with too few printed pixels, or with the paper still at the knee", () => {
    const few = v({ inkPx: 10 });
    expect(few.status).toBe("partial");
    expect(partText(few, "b", "partial")).toMatch(/^10 printed px/);
    const knee = v({ clear: false, level: 1 / 256 });
    expect(knee.status).toBe("partial");
    expect(knee.line).toMatch(/^transmit PARTIAL \(paper, the paper reaches the finish's knee/);
  });

  it("a fail outranks a partial", () => {
    expect(v({ inkPx: 10, ground: 0.05 }).status).toBe("fail");
  });

  it("an unread page is partial, and no light behind fails", () => {
    expect(transmitPaperVerdict({ notRead: "12 bare paper px" }, LIM)).toMatchObject({ status: "partial", line: "transmit PARTIAL (paper: 12 bare paper px)" });
    expect(transmitPaperVerdict({ notRead: "no light sits behind the sheet", fail: true }, LIM).status).toBe("fail");
  });
});

describe("paperSlots", () => {
  it("reads paper that passes light, not glass (which declares the law) nor opaque paper", () => {
    expect(
      paperSlots([
        { id: "paper", laws: ["relief"] },
        { id: "paper", laws: ["relief"], transmit: true },
        { id: "glass", laws: ["transmit"], transmit: true },
      ]),
    ).toEqual([1]);
  });
});

// The halo-off rule (ctx.ts `lightBack`): the reading puts every light back between frames, and a front lamp in the air
// (one with a `scatter`) must come back with its halo still off, or (a)'s tone and (b)'s ink ratio carry the light in the air.
describe("readTransmitPaper with a front lamp in the air", () => {
  it("puts each light back with lightBack: every setLight(i, null) on the lamp in the air is followed by scatter null", async () => {
    const calls: string[] = [];
    const W = 40;
    const shot = async () => ({ w: W, h: W, data: new Uint8ClampedArray(W * W * 4) });
    const hook = async (s: string) => {
      calls.push(s);
      if (s === "__paint.grain()") return 0;
      if (s.includes("sheetRegion")) return { slot: [0], coverage: [1], ink: [0], w: 1, h: 1 };
      return null;
    };
    const lights: LightInfo[] = [
      { id: "lamp", laws: ["falloff", "halo"], props: { level: 1, scatter: 0.5 }, inAir: true },
      { id: "key", laws: ["transmit"], props: { level: 1, behind: true } },
    ];
    const c = { h: { hook, hookPacked: hook, shot }, target: {}, lights, th: () => 1, off: ["halo"] } as unknown as Ctx;
    await readTransmitPaper(c, [0]).catch(() => undefined);
    const backs = calls.flatMap((s, n) => (s === "__paint.setLight(0, null)" ? [n] : []));
    // frame() runs at least the dimming's two frames, the two at the declared place and the reference frame.
    expect(backs.length).toBeGreaterThanOrEqual(5);
    for (const n of backs) expect(calls[n + 1]).toBe('__paint.setLight(0, {"scatter":null})');
    // The light behind, not in the air, gets no scatter call.
    expect(calls.some((s) => s.startsWith('__paint.setLight(1, {"scatter'))).toBe(false);
  });
});
