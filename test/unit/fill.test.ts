// The sky as a fill (Phase 4 Task 6): the sky's gathered light (`skyGather`, the TypeScript twin of the GLSL
// `pkSurroundFill`) against a numeric integral over the sky, the one-surround rule (`assertOneSurround`), the shade
// pass's PK_SURROUND switch, and the fill law's pure verdict (`fillVerdict`) on readings for each outcome.
import { describe, expect, it } from "vitest";
import { fillVerdict, skyThrough, tokenAt, type FillReading } from "../../src/checks/laws/fill.ts";
import { LIN8 } from "../../src/checks/laws/ctx.ts";
import { linearToOklab } from "../../src/engine/palette.ts";
import { accentStops, buildRamp, oklchToLinear } from "../../src/engine/palette.ts";
import { key } from "../../src/engine/lights/basic.ts";
import { sky, skyGather, skyRadiance } from "../../src/engine/lights/sky.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { assertOneSurround, shadeSource } from "../../src/engine/shade.ts";
import type { Vec3 } from "../../src/engine/palette.ts";
import { partText, partsAt } from "../verdict.ts";

/**
 * The sky's light on a face whose normal is `c` (cosine) off up, by brute force: (1/pi) times the integral over the
 * whole sphere of the radiance toward each direction times the cosine to the normal (0 behind the face), on a fine
 * grid in polar angle and azimuth about up. The closed form must match it.
 */
function gatherNumeric(zenith: Vec3, horizon: Vec3, c: number, steps = 720): Vec3 {
  const s = Math.sqrt(Math.max(0, 1 - c * c));
  const n: Vec3 = [s, 0, c]; // up is +z here; the normal leans toward +x
  const out: Vec3 = [0, 0, 0];
  const dt = Math.PI / steps;
  const dp = (2 * Math.PI) / (2 * steps);
  for (let i = 0; i < steps; i++) {
    const th = (i + 0.5) * dt;
    for (let j = 0; j < 2 * steps; j++) {
      const ph = (j + 0.5) * dp;
      const w: Vec3 = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
      const cosN = w[0] * n[0] + w[1] * n[1] + w[2] * n[2];
      if (cosN <= 0) continue;
      const L = skyRadiance(zenith, horizon, w[2]);
      const k = (cosN * Math.sin(th) * dt * dp) / Math.PI;
      for (let ch = 0; ch < 3; ch++) out[ch] = out[ch]! + L[ch]! * k;
    }
  }
  return out;
}

describe("the sky's gathered light", () => {
  const Z: Vec3 = [0.1, 0.2, 0.6];
  const H: Vec3 = [0.7, 0.75, 0.8];
  it("matches the numeric integral over the sky at every tilt from up to down", () => {
    for (const deg of [0, 20, 45, 70, 90, 110, 135, 160, 180]) {
      const c = Math.cos((deg * Math.PI) / 180);
      const want = gatherNumeric(Z, H, c);
      const got = skyGather(Z, H, c);
      for (let ch = 0; ch < 3; ch++) expect(Math.abs(got[ch]! - want[ch]!), `${deg} deg, channel ${ch}: ${got[ch]} vs ${want[ch]}`).toBeLessThan(2e-4);
    }
  });

  it("a face along up gathers the horizon plus two thirds of the step to the zenith; a face turned down gathers none", () => {
    const up = skyGather(Z, H, 1);
    for (let ch = 0; ch < 3; ch++) expect(up[ch]).toBeCloseTo(H[ch]! + ((Z[ch]! - H[ch]!) * 2) / 3, 12);
    expect(skyGather(Z, H, -1).every((v) => Math.abs(v) < 1e-12)).toBe(true);
    // An even sky (zenith = horizon) gives the view factor of the sky, (1 + cos) / 2, as a tilted plane under it sees.
    const even = skyGather(H, H, 0);
    for (let ch = 0; ch < 3; ch++) expect(even[ch]).toBeCloseTo(H[ch]! / 2, 12);
  });

  it("the radiance is the gradient by the cosine to up, and nothing below the horizon", () => {
    skyRadiance(Z, H, 1).forEach((v, ch) => expect(v).toBeCloseTo(Z[ch]!, 12));
    expect(skyRadiance(Z, H, 0)).toEqual([0, 0, 0]);
    expect(skyRadiance(Z, H, -0.5)).toEqual([0, 0, 0]);
    const mid = skyRadiance(Z, H, 0.5);
    for (let ch = 0; ch < 3; ch++) expect(mid[ch]).toBeCloseTo((Z[ch]! + H[ch]!) / 2, 12);
  });
});

describe("lights.sky", () => {
  it("is a surround with no laws, whose props keep fill and mirror, clamped 0..1 and 1 by default", () => {
    const s = sky({ level: 0.5, zenith: 1, horizon: 0.5 });
    expect(s.id).toBe("sky");
    expect(s.surround).toBe(true);
    expect(s.laws).toEqual([]);
    expect(s.uniforms["fill"]).toBe(1);
    expect(s.uniforms["mirror"]).toBe(1);
    const off = s.with!({ fill: 0, mirror: 2 });
    expect(off.uniforms["fill"]).toBe(0);
    expect(off.uniforms["mirror"]).toBe(1);
    expect(off.props).toMatchObject({ level: 0.5, zenith: 1, horizon: 0.5, fill: 0, mirror: 2 });
  });

  it("throws on a ramp position or level that is not a number", () => {
    expect(() => sky({ level: Number.NaN, zenith: 1, horizon: 0 })).toThrow(RangeError);
    expect(() => sky({ level: 1, zenith: Number.NaN, horizon: 0 })).toThrow(RangeError);
    expect(() => sky({ level: -1, zenith: 1, horizon: 0 })).toThrow(RangeError);
  });

  it("two surrounds throw, naming both; one does not", () => {
    expect(() => assertOneSurround([sky({ level: 1, zenith: 1, horizon: 0 })])).not.toThrow();
    expect(() => assertOneSurround([key({ dir: [0, 0, 1], level: 1 }), sky({ level: 1, zenith: 1, horizon: 0 }), sky({ level: 1, zenith: 0, horizon: 1 })])).toThrow(
      /at most one surround.*light 1 \(sky\) and light 2 \(sky\)/,
    );
    expect(() => shadeSource([matte()], [sky({ level: 1, zenith: 1, horizon: 0 }), sky({ level: 1, zenith: 0, horizon: 1 })])).toThrow(/at most one surround/);
  });

  it("the shade pass compiles the surround only on a page with one, before the materials", () => {
    const none = shadeSource([matte()], [key({ dir: [0, 0, 1], level: 1 })]);
    expect(none).not.toMatch(/#define PK_SURROUND/);
    expect(none).not.toMatch(/pkSurround/);
    const src = shadeSource([matte()], [key({ dir: [0, 0, 1], level: 1 }), sky({ level: 1, zenith: 1, horizon: 0 })]);
    expect(src).toMatch(/#define PK_SURROUND\n/);
    expect(src.indexOf("vec3 pkSurround(vec3 dir)")).toBeGreaterThan(0);
    expect(src.indexOf("vec3 pkSurround(vec3 dir)")).toBeLessThan(src.indexOf("MatOut mat_matte_0("));
  });
});

const BASE = {
  key: 0,
  sky: 1,
  slot: 0,
  shadowPx: 4000,
  slotPx: 400000,
  highPx: 40000,
  ref: [-0.03, -0.09] as [number, number],
  low: [-0.005, -0.02] as [number, number] | null,
  high: [0.0, 0.03] as [number, number],
  bLow: -0.01,
  bHigh: 0.025,
  gone: { low: [0.0, 0.03] as [number, number] | null, high: [0.0, 0.03] as [number, number] },
  fillLow: [-0.02, -0.08] as [number, number] | null,
  swap: { fill: [0.0, -0.03] as [number, number] | null, ref: [-0.01, -0.03] as [number, number] },
};
const LIM = { shift: 0.01, gone: 0.004, move: 0.02 };
const reading = (p: Partial<typeof BASE> = {}): FillReading => ({ ...BASE, ...p }) as FillReading;

describe("fillVerdict", () => {
  it("passes when the low-share colour sits nearer the sky, the shift goes with the fill, and the token swap moves it", () => {
    const r = fillVerdict(reading(), LIM);
    expect(r.status, r.line).toBe("pass");
    expect(r.line).toMatch(/^fill pass \(\(a\) /);
    expect(r.line).toMatch(/OKLab b drops by 0\.0350/);
    expect(r.measured["fill.shift"]).toBeGreaterThan(LIM.shift);
    expect(r.measured["fill.gone"]).toBeLessThan(LIM.gone);
    expect(r.measured["fill.move"]).toBeGreaterThan(LIM.move);
    expect(r.measured["fill.bDrop"]).toBeCloseTo(0.035, 12);
  });

  it("fails (a) when the low-share colour is no nearer the sky than the high-share colour", () => {
    const r = fillVerdict(reading({ low: [0.0, 0.03] }), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "a", "fail")).toMatch(/^the key's shadow does not move toward/);
    expect(partsAt(r, "fail", "b")).toEqual([]);
  });

  it("fails (a) when the key's shadow is black with the sky on", () => {
    const r = fillVerdict(reading({ low: null }), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "a", "fail")).toMatch(/^the key's shadow is black with the sky on/);
    expect(r.measured["fill.shift"]).toBe(0);
  });

  it("(c) judges its move against its own limit, not (b)'s", () => {
    // BASE's move is about 0.054: over 0.02, under 0.06.
    expect(partText(fillVerdict(reading(), { ...LIM, move: 0.06 }), "c", "fail")).toMatch(/^.*not over 0\.06/);
    expect(fillVerdict(reading(), { ...LIM, gone: 0.06, move: 0.02 }).line).toMatch(/\(c\) the sky's colour as the shadow shows it/);
  });

  it("fails (b) when the shift stays with the sky's fill off", () => {
    const r = fillVerdict(reading({ gone: { low: [-0.005, -0.02], high: [0.0, 0.03] } }), LIM);
    expect(r.status).toBe("fail");
    expect(partsAt(r, "fail", "b")).toEqual(["b"]);
    expect(partsAt(r, "fail", "a")).toEqual([]);
  });

  it("fails (c) when the token swap leaves the sky's light on the low tenth where it was", () => {
    const r = fillVerdict(reading({ swap: { fill: [-0.02, -0.08], ref: [-0.01, -0.03] } }), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "c", "fail")).toMatch(/^the shadow's colour does not follow/);
  });

  it("fails (c) when the sky's fill adds no light to the low tenth", () => {
    const r = fillVerdict(reading({ fillLow: null }), LIM);
    expect(r.status).toBe("fail");
    expect(partText(r, "c", "fail")).toMatch(/^the sky's fill adds no light/);
  });

  it("(b) passes when the low tenth gets no light at all with the fill off", () => {
    const r = fillVerdict(reading({ gone: { low: null, high: [0.0, 0.03] } }), LIM);
    expect(r.status, r.line).toBe("pass");
    expect(r.line).toMatch(/no light/);
  });

  it("(c) is partial when the swap cannot change the sky's colour", () => {
    const r = fillVerdict(reading({ swap: { notRead: "the sky's zenith and horizon sit on one token" } as never }), LIM);
    expect(r.status).toBe("partial");
    expect(partText(r, "c", "partial")).toMatch(/^the sky's zenith and horizon sit on one token/);
  });

  it("is partial when no pixel is in the key's shadow", () => {
    const r = fillVerdict({ notRead: "no pixel is in the key's shadow" }, LIM);
    expect(r.status).toBe("partial");
    expect(r.line).toBe("fill PARTIAL (no pixel is in the key's shadow)");
  });
});

describe("tokenAt", () => {
  const ground = oklchToLinear(0.93, 0.02, 85);
  const ink = oklchToLinear(0.3, 0.05, 260);
  const pale = oklchToLinear(0.85, 0.05, 230);
  const deep = oklchToLinear(0.5, 0.1, 250);
  it("names the ground at 0, the ink at 1, and the one accent at 0.5; nothing between stops", () => {
    const cols = [ground, ink, pale];
    expect(tokenAt(cols, 0)).toBe(0);
    expect(tokenAt(cols, 1)).toBe(1);
    expect(tokenAt(cols, 0.5)).toBe(2);
    expect(tokenAt(cols, 0.25)).toBeNull();
    expect(tokenAt(cols, 0.6)).toBeNull();
  });

  it("follows the ramp's own order for two accents, whatever order the page lists them in", () => {
    // From the pale ground toward the dark ink, the paler accent sits at stop 1 (0.25) and the deeper at stop 3 (0.75).
    for (const [cols, paleAt] of [[[ground, ink, pale, deep], 2], [[ground, ink, deep, pale], 3]] as const) {
      const ramp = buildRamp(cols[0], cols[1], cols.slice(2));
      expect(tokenAt([...cols], 0.25)).toBe(paleAt);
      expect(tokenAt([...cols], 0.75)).toBe(5 - paleAt);
      expect(ramp.stops[1]).toEqual(cols[tokenAt([...cols], 0.25)!]);
      expect(ramp.stops[3]).toEqual(cols[tokenAt([...cols], 0.75)!]);
    }
    expect(accentStops(ground, ink, [deep, pale])).toEqual([3, 1]);
  });
});

// Task 14a: (c) reads the sky's colour with the slot's own colour divided out (fill.ts `skyThrough`), so a token swap
// that moves the paper's own tone (a sky on the ink and the ground) still reads the sky's move.
describe("skyThrough: the sky's colour with the albedo divided out", () => {
  /** The nearest 8-bit code to a linear value. */
  const code = (v: number) => LIN8.reduce((best, l, i) => (Math.abs(l - v) < Math.abs(LIN8[best]! - v) ? i : best), 0);
  /** A 64-pixel frame whose every pixel is the linear colour c. */
  const frame = (c: Vec3) => {
    const data = new Uint8ClampedArray(64 * 4);
    for (let p = 0; p < 64; p++) {
      for (let k = 0; k < 3; k++) data[p * 4 + k] = code(c[k]!);
      data[p * 4 + 3] = 255;
    }
    return { w: 8, h: 8, data };
  };
  const chroma = (c: Vec3) => {
    const [L, a, b] = linearToOklab(c);
    return [a / L, b / L];
  };
  const set = Int32Array.from({ length: 64 }, (_, i) => i);
  const black = frame([0, 0, 0]);
  const skyC: Vec3 = [0.3, 0.36, 0.5];
  const keyC: Vec3 = [0.6, 0.5, 0.34];
  const times = (a: Vec3, b: Vec3) => a.map((v, k) => v * b[k]!) as Vec3;

  it("reads the sky's own colour on a pale and on a dark albedo alike, where the raw sky light does not", () => {
    const want = chroma(skyC);
    const raw: number[][] = [];
    for (const albedo of [[0.8, 0.74, 0.6], [0.04, 0.05, 0.09]] as Vec3[]) {
      const got = skyThrough(frame(times(albedo, skyC)), black, frame(times(albedo, keyC)), black, set, keyC)!;
      // Within 0.01: on the dark albedo the sky's light is about 0.012 linear (code 28), where one 8-bit step is ~7%.
      expect(Math.hypot(got[0] - want[0]!, got[1] - want[1]!), `albedo ${albedo}`).toBeLessThan(0.01);
      raw.push(chroma(times(albedo, skyC)));
    }
    // Without the division the two albedos read far apart: the swap's change of tone would swamp the sky's.
    expect(Math.hypot(raw[0]![0]! - raw[1]![0]!, raw[0]![1]! - raw[1]![1]!)).toBeGreaterThan(0.05);
  });

  it("is null when the sky adds no light, and leaves out pixels over the finish's shoulder", () => {
    const albedo: Vec3 = [0.5, 0.5, 0.5];
    expect(skyThrough(black, black, frame(times(albedo, keyC)), black, set, keyC)).toBeNull();
    expect(skyThrough(frame(times(albedo, skyC)), black, frame([0.9, 0.9, 0.9]), black, set, keyC)).toBeNull();
  });
});
