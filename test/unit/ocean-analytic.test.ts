// The analytic sea's wave list (src/engine/ocean/analytic.ts): its shape, its seed, and the twin's simplex noise.
import { describe, expect, it } from "vitest";
import { ANALYTIC, analyticGust, analyticSample, analyticWaves, seaHash, seaState, snoise } from "../../src/engine/ocean/analytic.ts";
import { slopeVariance, WIND_SPEED } from "../../src/engine/ocean/spectrum.ts";
import { SEA_LAW, seaWind } from "../../src/checks/laws/ocean.ts";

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

describe("the wind", () => {
  const winds = Array.from({ length: 27 }, (_, i) => WIND_SPEED.least + 0.5 * i);
  const sea = (speed: number, seed = 1) => analyticWaves(seed, { ...WIND, speed });
  const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
  /** The mean over the seeds of a reading of the sea. */
  const mean = (speed: number, of: (w: ReturnType<typeof sea>) => number) => seeds.reduce((t, s) => t + of(sea(speed, s)), 0) / seeds.length;
  const slopes = (w: ReturnType<typeof sea>) => w.reduce((t, x) => t + x.steep ** 2 / 2, 0);
  const height = (w: ReturnType<typeof sea>) => 4 * Math.sqrt(w.reduce((t, x) => t + ((x.steep * x.lambda) / (2 * Math.PI)) ** 2 / 2, 0));

  it("covers its range, 1 to 14 m/s, and at 10 m/s changes nothing", () => {
    expect(winds.at(-1)).toBe(WIND_SPEED.most);
    const at10 = seaState(10);
    expect([at10.first, at10.coarse, at10.fine].every((v, i) => Object.is(v, [0, 1, 1][i]))).toBe(true);
  });
  it("keeps every wave's length, heading and phase, and takes the long ones away or adds longer ones", () => {
    const at10 = sea(10);
    for (const speed of winds) {
      const { first } = seaState(speed);
      const w = sea(speed);
      expect(w).toHaveLength(ANALYTIC.count - first);
      const same = ({ steep: _, ...rest }: (typeof w)[number]) => rest;
      expect(w.slice(Math.max(-first, 0)).map(same)).toEqual(at10.slice(Math.max(first, 0)).map(same));
      // The longest is 60 m x (U / 10)^2: the list starts at the nearest step (half a step each way), and its first wave lies a quarter to three quarters of a step in.
      const off = Math.log(w[0]!.lambda / (60 * (speed / 10) ** 2)) / (Math.log(ANALYTIC.longest / ANALYTIC.shortest) / ANALYTIC.count);
      expect(off).toBeGreaterThanOrEqual(-1.25);
      expect(off).toBeLessThanOrEqual(0.25);
    }
  });
  it("raises the slopes along Cox and Munk's line, and the waves higher with every step of the wind", () => {
    const share = mean(10, slopes) / slopeVariance(10);
    let last = 0;
    for (const speed of winds) {
      // By the gap rule: the seeds' own scatter reads 0.31% at worst, one wave missing moves the whole by 1.0% or more: sqrt(0.0031 x 0.0100) = 0.0056.
      expect(Math.abs(mean(speed, slopes) / slopeVariance(speed) / share - 1)).toBeLessThan(0.0056);
      const h = mean(speed, height);
      expect(h).toBeGreaterThan(last);
      last = h;
    }
  });
  it("is the sea the ocean law states in its own words", () => {
    for (const speed of winds) {
      const law = seaWind(speed), s = seaState(speed);
      expect(law.steep / SEA_LAW.steep).toBeCloseTo(s.coarse, 12);
      expect(law.steepFine / SEA_LAW.steepFine).toBeCloseTo(s.fine, 12);
      expect(Math.log(law.longest / 60) / Math.log(60 / 0.03)).toBeCloseTo(-s.first / 64, 12);
    }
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
