// The ocean law's pure parts (Phase 4 Tasks 5 and 38): the verdict on made readings, and the analytic sea's projection on
// the twin (src/checks/laws/ocean.ts). The FFT grid's spectral and tiling readings went with it on 2026-12-03.
import { describe, expect, it } from "vitest";
import { ALONE_DETAIL, analyticReading, COHERE_MAX, SEA_ALONE_BANDS, seaCoherence, seaCut, oceanVerdict, SEA_BANDS, SEA_GRID, seaBand, seaGrid, seaPredicted, seaSplitWindows, waveFitter, type OceanReading, type SeaAlone } from "../../src/checks/laws/ocean.ts";
import { analyticGust, analyticSample, analyticWaves, type Wave } from "../../src/engine/ocean/analytic.ts";
import { omega } from "../../src/engine/ocean/spectrum.ts";
import { partText, partsAt } from "../verdict.ts";

const band = (phaseErr: number, share: number, predicted: number) => ({ lo: 0.1, hi: 0.2, waves: 10, phaseErr, share, predicted });
const honest: Exclude<OceanReading, { notRead: string }> = {
  size: 45,
  bands: [band(1e-4, 0.2, 0.22), band(1e-4, 0.5, 0.45), band(1e-4, 0.2, 0.2), band(1e-4, 0.1, 0.13)],
  seek: 0,
  along: 0.3,
  against: 1e-6,
};
// The shipped limits (thresholds.json).
const lim = { dispersion: [0.0145, 0.0527, 0.187, 0.407], spectrum: 1.43, against: 5.6e-4, alone: 0.118 };

describe("oceanVerdict", () => {
  it("passes an honest reading and says (d) has no patch", () => {
    const v = oceanVerdict(honest, lim);
    expect(v.status).toBe("pass");
    expect(v.line).toContain("(d) printed, not judged: the analytic waves have no patch");
  });
  it("fails (a) on a band whose phase leaves omega t", () => {
    const v = oceanVerdict({ ...honest, bands: [band(1.6, 0.2, 0.22), ...honest.bands.slice(1)] }, lim);
    expect(v.status).toBe("fail");
    expect(partsAt(v, "fail", "a")).toEqual(["a"]);
  });
  it("fails (b) when a seek does not replay the frame", () => {
    const v = oceanVerdict({ ...honest, seek: 0.003 }, lim);
    expect(v.status).toBe("fail");
    expect(partsAt(v, "fail", "b")).toEqual(["b"]);
  });
  it("fails (c) on a flat spectrum, and on energy against the wind", () => {
    const flat = oceanVerdict({ ...honest, bands: [band(1e-4, 0.25, 0.01), band(1e-4, 0.25, 0.6), band(1e-4, 0.25, 0.29), band(1e-4, 0.25, 0.1)] }, lim);
    expect(flat.status).toBe("fail");
    expect(partText(flat, "c", "fail")).toContain("the band energies leave the spectrum");
    const wind = oceanVerdict({ ...honest, along: 0.1, against: 0.1 }, lim);
    expect(partText(wind, "c", "fail")).toContain("the energy travelling against its wave's heading");
  });
  it("is partial when not read", () => {
    expect(oceanVerdict({ notRead: "no ocean" }, lim).status).toBe("partial");
  });
});

// The analytic sea's reading (Phase 4 Task 5): the projection fitted on made grids, no browser.
// Each row reads the twin sea several times (about 0.3 s a read); 30 s keeps a row from timing out when the whole unit suite runs in parallel.
describe("the analytic sea's projection", { timeout: 30_000 }, () => {
  const wind = { speed: 10, heading: -Math.PI / 2 + 0.35 };
  const DT = 0.5;
  const ones = () => 1;

  it("recovers each wave's phase advance on a synthetic two-wave grid, within 0.01 rad", () => {
    const g = seaGrid(SEA_GRID.n, SEA_GRID.side, ones);
    const mk = (lambda: number, heading: number): Pick<Wave, "lambda" | "dir"> => ({ lambda, dir: [Math.cos(heading), Math.sin(heading)] });
    const waves = [mk(40, 0.2), mk(0.8, -0.6)];
    const height = (t: number) =>
      Float64Array.from(g.pts, (p) => waves.reduce((sum, w, j) => sum + [0.3, 0.004][j]! * Math.sin(((2 * Math.PI) / w.lambda) * (w.dir[0] * p[0] + w.dir[1] * p[1]) - omega([(2 * Math.PI) / w.lambda, 0]) * t + [1.1, 2.3][j]!), 0));
    const fit = waveFitter(g, waves);
    const f0 = fit(height(2)), f1 = fit(height(2 + DT));
    waves.forEach((w, j) => {
      const adv = Math.atan2(f1[j]!.im * f0[j]!.re - f1[j]!.re * f0[j]!.im, f1[j]!.re * f0[j]!.re + f1[j]!.im * f0[j]!.im);
      const want = -omega([(2 * Math.PI) / w.lambda, 0]) * DT;
      const err = Math.abs(adv - want - 2 * Math.PI * Math.round((adv - want) / (2 * Math.PI)));
      expect(err).toBeLessThan(0.01);
      // A wave over 4 m is read as the raised sine (its first coefficient is 1.015): a plain sine of 0.3 reads 1.5% under.
      expect(Math.abs(f0[j]!.amp / [0.3, 0.004][j]! - 1)).toBeLessThan(0.02);
    });
  });

  // The twin's sea, with every wave drawn (a footprint far under the finest), at the page's detail: what the probe returns.
  // `noise` is uniform white noise on the height only: the real probe reads about 5 to 200 times worse (a structured, additive
  // error of the GPU's sin and cos, 1e-3 m in height and 4e-2 in slope at the grid's corners), so these rows prove the fit's algebra,
  // not the limits' headroom: the page rows are the evidence for the limits.
  type Fault = { flat?: boolean; slow?: boolean; slowLong?: boolean; against?: boolean; frozen?: number[]; reversed?: number[] };
  // `withAlone` false skips the second read at ALONE_DETAIL (rows that judge (a) and (c)'s spectrum only; each read costs about 0.3 s).
  // The grid, the fit's matrices and the cut depend on the seed (and the detail) alone, and cost more than all the rest of a read.
  const seas = new Map<number, { waves: ReturnType<typeof analyticWaves>; g: ReturnType<typeof seaGrid>; fit: ReturnType<typeof waveFitter>; cuts: Map<number, ReturnType<typeof seaCut>> }>();
  const seaOf = (seed: number) => {
    let s = seas.get(seed);
    if (!s) {
      const waves = analyticWaves(seed, wind);
      const g = seaGrid(SEA_GRID.n, SEA_GRID.side, (p) => analyticGust(seed, wind, p));
      seas.set(seed, (s = { waves, g, fit: waveFitter(g, waves, true), cuts: new Map() }));
    }
    return s;
  };
  const read = (seed: number, noise: number, fault: Fault = {}, detail = 0.5, withAlone = true) => {
    const { waves, g, fit, cuts } = seaOf(seed);
    const cut = cuts.get(detail) ?? seaCut(g, waves, detail, wind.speed);
    cuts.set(detail, cut);
    let q = 11;
    const rand = () => ((q = (q * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
    // The faults as the shade plants them: flat, steepness times k (every amplitude equal); slow, half the deep-water rate (slowLong:
    // only the waves over 8.97 m); against, every heading reversed.
    const drawn = waves.map((w, j) => ({
      ...w,
      steep: fault.flat ? w.steep * ((2 * Math.PI) / w.lambda) : w.steep,
      omega: fault.frozen?.includes(j) ? 0 : fault.slow || (fault.slowLong && w.lambda > 8.97) ? 0.5 * w.omega : w.omega,
      dir: (fault.against || fault.reversed?.includes(j) ? [-w.dir[0], -w.dir[1]] : w.dir) as [number, number],
    }));
    const h = (s: { h: number }[]) => Float64Array.from(s, (o) => o.h + noise * rand());
    const sl = (s: { slope: [number, number] }[]) => ({ x: Float64Array.from(s, (o) => o.slope[0]), y: Float64Array.from(s, (o) => o.slope[1]) });
    const at = (d: number) => {
      const sea = (t: number) => g.pts.map((p) => analyticSample(drawn, seed, wind, p, t, d));
      const s0 = sea(2), s1 = sea(2 + DT);
      return analyticReading(fit(h(s0), sl(s0)), fit(h(s1), sl(s1)), waves, wind, d, cut);
    };
    // As readAnalytic: (a) and (c) at the page's detail, each wave of bands 0 to 2 alone at ALONE_DETAIL.
    const r = at(detail);
    if (!withAlone) return { ...r, alone: [] as SeaAlone[] };
    const own = at(ALONE_DETAIL).perWave;
    const alone = own.filter((w) => w.band < SEA_ALONE_BANDS).map((w) => ({ lambda: w.lambda, band: w.band, cut: w.cut, against: w.against }));
    let i = 0;
    waves.forEach((_, j) => {
      if (cut[j]) r.cut[i++]!.against = own[j]!.band < SEA_ALONE_BANDS ? own[j]!.against : NaN;
    });
    return { ...r, alone };
  };
  const worst = (r: ReturnType<typeof read>) => ({
    disp: Math.max(...r.bands.map((b) => b.phaseErr)),
    spec: Math.max(...r.bands.map((b) => Math.abs(Math.log(b.share / b.predicted)))),
  });

  it("reads an honest sea at every seed and detail to a tiny phase error, noise-free and under 8e-5 m of white height noise", () => {
    for (const seed of [1, 6])
      for (const noise of [0, 8e-5])
        for (const detail of [0, 1]) {
          const w = worst(read(seed, noise, {}, detail, false));
          expect(w.disp).toBeLessThan(0.01);
          expect(w.spec).toBeLessThan(0.2);
        }
  });

  it("fails a sea whose phases run at half the rate in (a), and a sea of equal amplitudes in (c)", () => {
    for (const seed of [1, 2, 3]) {
      expect(worst(read(seed, 0, { slow: true }, 0.5, false)).disp).toBeGreaterThan(1);
      expect(worst(read(seed, 0, { flat: true }, 0.5, false)).spec).toBeGreaterThan(5);
    }
  });

  it("fails band 0 alone when only the waves over 8.97 m run at half the rate", () => {
    const r = read(2, 0, { slowLong: true }, 0.5, false);
    expect(r.bands[0]!.phaseErr).toBeGreaterThan(0.3);
    for (const b of r.bands.slice(1)) expect(b.phaseErr).toBeLessThan(0.01);
  });

  it("splits the two travel directions: a sea of reversed waves has its energy against, an honest sea with", () => {
    for (const seed of [1, 2, 3]) {
      const honest = read(seed, 0, {}, 0.5, false);
      expect(honest.along).toBeGreaterThan(1e3 * honest.against);
      const back = read(seed, 0, { against: true }, 0.5, false);
      expect(back.against).toBeGreaterThan(1e3 * back.along);
    }
  });

  // The verdict a made reading gets at the shipped limits (thresholds.json), twin rows: no GPU, no browser.
  const verdict = (r: ReturnType<typeof read>) => oceanVerdict({ size: 45, ...r, seek: 0 }, lim);

  it("an honest sea passes the verdict at the shipped limits; the 48.96 m wave frozen (seed 1) fails it, and the two longest reversed (seed 30) fail it", () => {
    for (const seed of [1, 30]) expect(verdict(read(seed, 0)).status).toBe("pass");
    const longest = (seed: number, n: number) => analyticWaves(seed, wind).map((w, j) => [w.lambda, j] as const).sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1]);
    const w48 = longest(1, 2)[1]!;
    expect(analyticWaves(1, wind)[w48]!.lambda).toBeCloseTo(48.96, 1);
    const frozen = verdict(read(1, 0, { frozen: [w48] }));
    expect(frozen.status).toBe("fail");
    expect(partsAt(frozen, "fail", "a")).toEqual(["a"]);
    const reversed = verdict(read(30, 0, { reversed: longest(30, 2) }));
    expect(reversed.status).toBe("fail");
    expect(partsAt(reversed, "fail", "a")).toEqual(["a"]);
    expect(partText(reversed, "c", "fail")).toMatch(/^the energy travelling against/);
    expect(verdict(read(30, 0, { reversed: longest(30, 1) })).status).toBe("fail");
  });

  const waveAt = (seed: number, lam: number) => analyticWaves(seed, wind).findIndex((w) => Math.abs(w.lambda - lam) < 0.02);

  it("leaves out the weaker wave of each pair whose columns agree in the fit's own rows (height and slope), keeps the stronger, and names them", () => {
    // Seed 30's 55.4 m and 51.0 m waves agree over COHERE_MAX; the 55.4 m wave is the stronger (the law's own steepness / k), so only 51.0 m is cut. Seed 1 has none.
    const g = seaGrid(SEA_GRID.n, SEA_GRID.side, (p) => analyticGust(30, wind, p));
    const waves = analyticWaves(30, wind);
    expect(Math.max(...seaCoherence(g, waves))).toBeGreaterThan(COHERE_MAX);
    const cut = seaCut(g, waves, 0.5, wind.speed);
    const cutLam = waves.filter((_, j) => cut[j]).map((w) => w.lambda);
    expect(cutLam.length).toBe(1);
    expect(cutLam[0]).toBeCloseTo(51.0, 0);
    const r = read(30, 0);
    expect(r.cut.length).toBe(r.unresolved);
    expect(r.cut.every((x) => x.share > 0 && x.share < 1)).toBe(true);
    // The cut wave is not judged by (a): freezing it leaves band 0 where it was. The kept 55.4 m wave is judged: freezing it fails (a).
    expect(read(30, 0, { frozen: [waveAt(30, 51.02)] }).bands[0]!.phaseErr).toBeLessThan(0.01);
    const kept = verdict(read(30, 0, { frozen: [waveAt(30, 55.42)] }));
    expect(kept.status).toBe("fail");
    expect(partsAt(kept, "fail", "a")).toEqual(["a"]);
    expect(verdict(r).line).toMatch(/left out of \(a\), the grid cannot tell them from another wave: 51\.\d+ m \(band 0, \d+(\.\d+)?% of its weight\)/);
    const g1 = seaGrid(SEA_GRID.n, SEA_GRID.side, (p) => analyticGust(1, wind, p));
    expect(seaCut(g1, analyticWaves(1, wind), 0.5, wind.speed).filter(Boolean).length).toBe(0);
  });

  it("seed 71's 57.16 m wave (|sin(omega 0.5)| 0.496, so the wind clause cannot split it) is judged by (a): frozen and reversed both FAIL", () => {
    const j = waveAt(71, 57.16);
    expect(j).toBeGreaterThanOrEqual(0);
    expect(verdict(read(71, 0)).status).toBe("pass");
    expect(partsAt(verdict(read(71, 0, { frozen: [j] })), "fail", "a")).toEqual(["a"]);
    expect(partsAt(verdict(read(71, 0, { reversed: [j] })), "fail", "a")).toEqual(["a"]);
  });

  // Fix round 4 (the review's finding: the whole-sea clause could not see a cut fine wave): each wave of bands 0 to 2 is judged
  // alone, by its own share against its heading read at detail 1, whatever its size and the page's detail.
  it("each cut wave is judged alone: seed 22's 0.61 m reversed or frozen FAILS at detail 0 and 0.5 (it passed the whole-sea clause), and seed 29's 2.62 m too", () => {
    const j22 = waveAt(22, 0.61);
    for (const detail of [0, 0.5]) {
      expect(verdict(read(22, 0, {}, detail)).status).toBe("pass");
      for (const fault of [{ reversed: [j22] }, { frozen: [j22] }]) {
        const v = verdict(read(22, 0, fault, detail));
        expect(v.status, v.line).toBe("fail");
        expect(partText(v, "c", "fail")).toMatch(/^.*a wave travels against its heading or stands: .*\(0\.610 m (0\.[45]|1\.0)\d*;/);
      }
    }
    const j29 = waveAt(29, 2.62);
    expect(verdict(read(29, 0, { frozen: [j29] })).line).toMatch(/a wave travels against its heading or stands/);
    expect(verdict(read(29, 0, { reversed: [j29] })).line).toMatch(/a wave travels against its heading or stands/);
  });

  it("a kept fine wave that (a) and the whole-sea clause miss is judged alone too: seed 1's 0.297 m frozen FAILS at detail 0.5", () => {
    const j = analyticWaves(1, wind).findIndex((w) => Math.abs(w.lambda - 0.297) < 0.005);
    expect(seaBand(analyticWaves(1, wind)[j]!.lambda, wind.speed)).toBe(2);
    const v = verdict(read(1, 0, { frozen: [j] }));
    expect(v.status, v.line).toBe("fail");
    expect(partsAt(v, "fail", "a")).toEqual([]);
    expect(v.line).toMatch(/a wave travels against its heading or stands: .*\(0\.297 m 0\.5\d*;/);
  });

  it("names the windows where no wave can be split, and the cut waves in them (seeds 1 to 200) are judged by nothing: a named limit", () => {
    // |sin(omega 0.5)| under 0.5: over 56.2 m, 1.15 to 2.25 m, 0.333 to 0.465 m, 0.156 to 0.194 m, and shorter.
    const win = seaSplitWindows();
    expect(win[0]![0]).toBeCloseTo(56.2, 1);
    expect(win[0]![1]).toBe(Infinity);
    expect(win.slice(1, 4).map(([lo, hi]) => [+lo.toFixed(3), +hi.toFixed(3)])).toEqual([[1.147, 2.248], [0.333, 0.465], [0.156, 0.194]]);
    const inWindow = (lam: number) => win.some(([lo, hi]) => lam > lo && lam < hi);
    // The twin scan (fix round 3's review, seeds 1 to 200, detail 0.5): six cut waves lie in a window; each one's share of its
    // band's weight. Seed 146's 0.185 m is also in band 3, which is never judged alone.
    const blind: [number, number, number, number][] = [[23, 1.408, 1, 0.0058], [55, 1.781, 1, 0.0095], [62, 1.996, 1, 0.0118], [91, 1.821, 1, 0.0097], [172, 0.439, 2, 0.0184], [146, 0.185, 3, 0.2131]];
    for (const [seed, lam, band, share] of blind) {
      const r = read(seed, 0);
      const c = r.cut.find((x) => Math.abs(x.lambda - lam) < 0.002)!;
      expect(c, `seed ${seed}`).toBeDefined();
      expect(inWindow(c.lambda)).toBe(true);
      expect(c.band).toBe(band);
      expect(c.share).toBeCloseTo(share, 3);
      expect(Number.isNaN(c.against)).toBe(true);
      expect(verdict(r).line).toMatch(/judged by nothing \(left out of \(a\), and not split/);
    }
    // Reversed or frozen, seed 23's 1.41 m and seed 146's 0.185 m still pass: no reading at the two times can judge them.
    for (const [seed, lam] of [[23, 1.41], [146, 0.185]] as const) {
      const j = waveAt(seed, lam);
      expect(verdict(read(seed, 0, { reversed: [j] })).status).toBe("pass");
      expect(verdict(read(seed, 0, { frozen: [j] })).status).toBe("pass");
    }
  });

  it("a band with every wave cut reads nothing and fails; a band judged under half its weight reads PARTIAL", () => {
    const base = read(2, 0);
    const none = { ...base, bands: base.bands.map((b, i) => (i === 2 ? { ...b, phaseErr: NaN } : b)) };
    expect(verdict(none).status).toBe("fail");
    expect(verdict(none).line).toContain("band 2 reads nothing");
    const thin = { ...base, judged: [0.4, 1, 1, 1] };
    expect(verdict(thin).status).toBe("partial");
    expect(verdict(thin).line).toContain("NOT READ: band 0 judged under 50% of its weight");
  });

  it("puts 16 waves in each of four bands, and the predicted shares add to 1", () => {
    const waves = analyticWaves(1, wind);
    for (let b = 0; b < SEA_BANDS; b++) expect(waves.filter((w) => seaBand(w.lambda, wind.speed) === b).length).toBe(16);
    const p = seaPredicted(0.5, wind.speed);
    expect(p.length).toBe(SEA_BANDS);
    expect(p[0]! / p.reduce((t, x) => t + x, 0)).toBeGreaterThan(0.9);
  });
});

describe("oceanVerdict's bands", () => {
  it("judges each band by its own limit: band 0 over its small limit fails where a single limit for the worst band would pass it", () => {
    const quiet = { ...honest, bands: [band(0.33, 0.9, 0.9), band(1e-3, 0.05, 0.05), band(1e-3, 0.03, 0.03), band(1e-3, 0.02, 0.02)] };
    const v = oceanVerdict(quiet, lim);
    expect(v.status).toBe("fail");
    expect(partText(v, "a", "fail")).toContain("the waves do not travel at the deep-water speed: band 0 reads");
    expect(oceanVerdict({ ...quiet, bands: quiet.bands.map((b, i) => ({ ...b, phaseErr: [1e-3, 1e-2, 0.1, 0.3][i]! })) }, lim).status).toBe("pass");
  });
  it("says how many waves the grid could not tell apart", () => {
    expect(oceanVerdict({ ...honest, unresolved: 2 }, lim).line).toContain("2 waves the grid cannot tell from another are not judged");
  });
});
