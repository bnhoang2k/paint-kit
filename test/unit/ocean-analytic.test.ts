// The analytic sea's wave list (src/engine/ocean/analytic.ts): its shape, its seed, and the twin's simplex noise.
import { describe, expect, it } from "vitest";
import { ANALYTIC, analyticGust, analyticSample, analyticWaves, seaHash, snoise } from "../../src/engine/ocean/analytic.ts";

const WIND = { speed: 10, heading: -Math.PI / 2 + 0.35 };

describe("analyticWaves", () => {
  const waves = analyticWaves(1, WIND);
  it("has 64 waves, the lengths falling from under 60 m to over 3 cm", () => {
    expect(waves).toHaveLength(ANALYTIC.count);
    expect(waves.every((w, i) => i === 0 || w.lambda < waves[i - 1]!.lambda)).toBe(true);
    expect(waves[0]!.lambda).toBeLessThan(60);
    expect(waves[63]!.lambda).toBeGreaterThan(0.03);
  });
  it("gives each wave its steepness: 0.035 over 1 m, 0.042 under", () => {
    for (const w of waves) expect(w.steep).toBe(w.lambda > 1 ? 0.035 : 0.042);
    expect(waves.some((w) => w.steep === 0.035)).toBe(true);
    expect(waves.some((w) => w.steep === 0.042)).toBe(true);
  });
  it("gives unit headings and deep-water frequencies", () => {
    for (const w of waves) {
      expect(Math.hypot(...w.dir)).toBeCloseTo(1, 12);
      expect(w.omega).toBeCloseTo(Math.sqrt(9.81 * ((2 * Math.PI) / w.lambda)), 12);
    }
  });
  it("is the same list for the same seed and a different one for seed 2", () => {
    expect(analyticWaves(1, WIND)).toEqual(waves);
    const other = analyticWaves(2, WIND);
    expect(other).not.toEqual(waves);
    expect(other.filter((w, i) => w.phase !== waves[i]!.phase).length).toBeGreaterThan(60);
  });
  it("keeps the headings within the spread about the wind", () => {
    waves.forEach((w, i) => {
      const u = (i + 0.25 + 0.5) / 64; // the widest the jitter allows is under 1 / 64 of u; the spread is at most mix(0.45, 1.6, u + 1/128)
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(w.dir[1], w.dir[0]) - WIND.heading), Math.cos(Math.atan2(w.dir[1], w.dir[0]) - WIND.heading)));
      expect(off).toBeLessThanOrEqual(0.45 + (1.6 - 0.45) * (u + 1 / 128) + 1e-9);
    });
  });
});

describe("the twin's noise and gust", () => {
  it("snoise stays within about -1..1 and is smooth", () => {
    let worst = 0;
    for (let i = 0; i < 400; i++) worst = Math.max(worst, Math.abs(snoise(i * 0.37, i * 0.11 - 3)));
    expect(worst).toBeLessThan(1.05);
    expect(Math.abs(snoise(1.5, 2.5) - snoise(1.5001, 2.5))).toBeLessThan(1e-3);
  });
  it("the gust is clamped to 0.55..1.4 and varies across the sea", () => {
    const gusts = Array.from({ length: 200 }, (_, i) => analyticGust(1, WIND, [i * 9.7, i * 3.1]));
    expect(Math.min(...gusts)).toBeGreaterThanOrEqual(0.55);
    expect(Math.max(...gusts)).toBeLessThanOrEqual(1.4);
    expect(Math.max(...gusts) - Math.min(...gusts)).toBeGreaterThan(0.2);
  });
  it("the hash is a float32 value in 0..1", () => {
    for (const p of [0, 1.71, 3.13, 600.37]) {
      const h = seaHash(p);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
      expect(Math.fround(h)).toBe(h);
    }
  });
});

describe("analyticSample", () => {
  const waves = analyticWaves(1, WIND);
  it("moves with time and draws the fine waves at the detail dial's share", () => {
    const a = analyticSample(waves, 1, WIND, [3, 4], 0, 1);
    const b = analyticSample(waves, 1, WIND, [3, 4], 1.5, 1);
    expect(a.h).not.toBe(b.h);
    const lo = analyticSample(waves, 1, WIND, [3, 4], 0, 0);
    expect(lo.slope).not.toEqual(a.slope);
  });
});
