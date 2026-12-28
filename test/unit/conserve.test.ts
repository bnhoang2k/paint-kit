// The conserve law's verdict on fixed readings (Phase 4 Task 3): a pure function of the rows a reading holds.
// The limits here are test values, not the kit's: the verdict's logic is what is under test.
import { describe, expect, it } from "vitest";
import { AZIMUTHS, FILL_TILTS, SEAM_DEG, U_SET, azimuthFrame, channelRatios, conserveVerdict, directionAt, fresnelAt, readConserve, type ConserveReading } from "../../src/checks/laws/conserve.ts";
import type { Ctx } from "../../src/checks/laws/ctx.ts";
import { partText } from "../verdict.ts";

const LIM = { bound: 0.01, fresnel: 0.05, seam: 0.02 };

/** A reading equal to water's Fresnel at every elevation, an honest seam (1 - F at SEAM_DEG), and a fill under 1. */
function honest(): Exclude<ConserveReading, { notRead: string }> {
  const rows = AZIMUTHS.flatMap((az) => U_SET.map((deg) => ({ az, deg, hi: fresnelAt(deg), lo: fresnelAt(deg) })));
  return {
    furnace: rows,
    directional: rows.map((r) => ({ ...r })),
    fill: AZIMUTHS.flatMap((az) => FILL_TILTS.map((tilt) => ({ az, tilt, hi: 0.9 }))),
    seam: AZIMUTHS.map((az) => ({ az, diff: 1 - fresnelAt(SEAM_DEG) })),
  };
}

describe("conserveVerdict", () => {
  it("passes a reading equal to F(u)", () => {
    const v = conserveVerdict(honest(), LIM);
    expect(v.status, v.line).toBe("pass");
    expect(v.parts?.map((p) => p.status)).toEqual(["pass", "pass", "pass"]);
  });

  it("fails a ratio of 1.08 at 3.6 degrees (the directional bound)", () => {
    const r = honest();
    const i = r.directional.findIndex((x) => x.az === 0 && x.deg === 3.6);
    r.directional[i] = { az: 0, deg: 3.6, hi: 1.08, lo: 1.08 };
    const v = conserveVerdict(r, LIM);
    expect(v.status).toBe("fail");
    expect(v.parts?.map((p) => p.status)).toEqual(["pass", "fail", "pass"]);
    expect(partText(v, "b", "fail")).toMatch(/^.*1\.08\d* of its mirror at 3\.6 degrees below, azimuth 0/);
  });

  it("fails a seam of 1.0 (no sky below the horizon)", () => {
    const r = honest();
    r.seam[2] = { az: 180, diff: 1 };
    const v = conserveVerdict(r, LIM);
    expect(v.parts?.map((p) => p.status)).toEqual(["pass", "pass", "fail"]);
    expect(partText(v, "c", "fail")).toMatch(/^.* at azimuth 180/);
  });

  it("fails a Fresnel ratio of 1 / F(u)", () => {
    const r = honest();
    r.furnace = r.furnace.map((x) => ({ ...x, hi: 1 / fresnelAt(x.deg), lo: 1 / fresnelAt(x.deg) }));
    const v = conserveVerdict(r, LIM);
    expect(v.parts?.[0]?.status).toBe("fail");
  });

  it("fails a ratio of 1 where F(u) is under 1: the bound holds at equality, the Fresnel fit does not", () => {
    const r = honest();
    r.furnace = r.furnace.map((x) => ({ ...x, hi: 1, lo: 1 }));
    const v = conserveVerdict(r, LIM);
    expect(v.parts?.[0]?.status).toBe("fail");
    expect(partText(v, "a", "fail")).toMatch(/^it does not follow Fresnel/);
    expect(v.line).not.toMatch(/gives more light than it mirrors/);
  });

  it("fails a fill over the bound, and reads the channel spread: one channel off F fails the fit", () => {
    const r = honest();
    r.fill[3] = { az: 0, tilt: 30, hi: 1.2 };
    expect(conserveVerdict(r, LIM).parts?.[0]?.status).toBe("fail");
    const s = honest();
    s.directional[0] = { ...s.directional[0]!, lo: s.directional[0]!.lo * 0.8 };
    expect(conserveVerdict(s, LIM).parts?.[1]?.status).toBe("fail");
  });

  it("reads partial with its reason when the page was not read", () => {
    const v = conserveVerdict({ notRead: "no probe" }, LIM);
    expect(v.status).toBe("partial");
    expect(v.line).toContain("no probe");
  });
});

describe("conserveVerdict on readings that are not numbers", () => {
  it("fails one NaN row among honest ones, naming it", () => {
    const r = honest();
    r.directional[7] = { az: 0, deg: 1, hi: Number.NaN, lo: Number.NaN };
    const v = conserveVerdict(r, LIM);
    expect(v.status, v.line).toBe("fail");
    expect(v.parts?.map((p) => p.status)).toEqual(["pass", "fail", "pass"]);
    expect(partText(v, "b", "fail")).toMatch(/^.*not a number.* at 1 degrees below, azimuth 0/);
  });

  it("fails a reading that is all NaN, in every part", () => {
    const r = honest();
    const nan = (x: { az: number; deg: number }) => ({ az: x.az, deg: x.deg, hi: Number.NaN, lo: Number.NaN });
    const v = conserveVerdict({ furnace: r.furnace.map(nan), directional: r.directional.map(nan), fill: r.fill.map((f) => ({ ...f, hi: Number.NaN })), seam: r.seam.map((s) => ({ ...s, diff: Number.NaN })) }, LIM);
    expect(v.status, v.line).toBe("fail");
    expect(v.parts?.map((p) => p.status)).toEqual(["fail", "fail", "fail"]);
  });

  it("fails an Infinity (a nonzero sky against a zero reference)", () => {
    const r = honest();
    r.seam[1] = { az: 90, diff: Infinity };
    expect(conserveVerdict(r, LIM).parts?.[2]?.status).toBe("fail");
  });
});

describe("channelRatios, the per-channel ratio", () => {
  it("judges a zero reference: equal zeros read as the expected value, a nonzero over zero is Infinity", () => {
    expect(channelRatios([0, 0.5, 0.2], [0, 1, 0.4], 0.5)).toEqual({ hi: 0.5, lo: 0.5 });
    expect(channelRatios([0.1, 0.5, 0.2], [0, 1, 0.4], 0.5).hi).toBe(Infinity);
  });
});

describe("the reading's geometry", () => {
  it("builds unit directions below and above at the named elevation about up", () => {
    const up = [0, 0, 1];
    const f = azimuthFrame(up, [0.08704, 0.99483, 0.05234]);
    const w = directionAt(f, up, 90, -10);
    expect(Math.hypot(...w)).toBeCloseTo(1, 14);
    expect(w[2]).toBeCloseTo(-Math.sin((10 * Math.PI) / 180), 14);
    const m = directionAt(f, up, 90, 10);
    expect(m[2]).toBeCloseTo(-w[2], 14);
    expect(m[0]).toBeCloseTo(w[0], 14);
  });

  it("puts azimuth 0 along the sun's horizontal part", () => {
    const f = azimuthFrame([0, 0, 1], [0, 1, 0.3]);
    const w = directionAt(f, [0, 0, 1], 0, 0);
    expect(w[1]).toBeCloseTo(1, 14);
  });

  it("F is 1 at the horizon and 0.02 straight down", () => {
    expect(fresnelAt(0)).toBe(1);
    expect(fresnelAt(90)).toBeCloseTo(0.02, 12);
  });
});

describe("readConserve", () => {
  /** An artist's sky with a second bounce, whose probe answers `radiance` in every direction. */
  const page = (radiance: [number, number, number]): Ctx => {
    const tone = { token: "--sky", strength: 1 };
    const hook = async (expr: string) =>
      expr === "__paint.up()" ? [0, 0, 1] : expr.startsWith("__paint.surroundProbe(") ? { radiance: Array.from({ length: 400 }, () => radiance), fill: Array.from({ length: 400 }, () => radiance) } : undefined;
    const light = { id: "artistSky", surround: true, laws: [], props: { below: "bounce", level: 1, sun: [0.5, 0, 0.8], zenith: tone, haze: tone, warm: tone, sol: tone } };
    return { h: { hook }, lights: [light] } as unknown as Ctx;
  };

  it("does not read a sky that is black everywhere: zero over zero is not Fresnel", async () => {
    const r = await readConserve(page([0, 0, 0]));
    expect("notRead" in r && r.notRead).toMatch(/black in every direction/);
  });

  it("reads a sky with light in one channel", async () => {
    expect("notRead" in (await readConserve(page([0, 0, 0.4])))).toBe(false);
  });
});
