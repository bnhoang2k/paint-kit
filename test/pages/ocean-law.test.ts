// The ocean law on the analytic sea (Phase 4 Task 5) and the relief law on a sea (Task 4b). Each row is one page in one
// scheme at one seed (a row reads about 3 s, well under the page suite's 120 s):
//   1. the analytic sea (test/pages/ocean-analytic.html): honest rows at detail 0, 0.5 and 1 pass (seeds 22, 30 and 171 hold
//      cut waves; seed 22's 0.61 m and seed 171's 0.64 m are the waves the probe reads worst at detail 0, so their rows are
//      there); each planted fault fails: slow (a) in every band and each wave alone, slow-long (a) in band 0, flat (c)'s
//      spectrum, against (c)'s wind clause (relight.oceanAgainstShare) and each wave alone (relight.oceanWaveAgainst);
//   2. bar 15 passes relief, and a sea with no waves or a sun that does not light the sheet fails it.
// The FFT ocean page and its rows (Task 38) were removed on 2026-12-03 with the FFT grid: no bar ran it.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/ocean-law.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../src/checks/target.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";
import { checkScheme } from "../../src/checks/relight.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import type { Law } from "../../src/engine/types.ts";
import { partText } from "../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const PAGE = "test/pages/ocean-analytic.html";

async function lawOn(law: Law, rel: string, seed: number, scheme: "light" | "dark", detail?: number, query = "") {
  const t = Date.now();
  const page = resolveTarget(path.join(ROOT, rel), {}, server.url);
  const part = await checkScheme({ ...page, url: page.url + query }, { seed, ...(detail === undefined ? {} : { detail }) }, scheme, [law]);
  console.log(`${rel}${query} ${law} seed ${seed} ${scheme}${detail === undefined ? "" : ` detail ${detail}`} (${Date.now() - t} ms): ${part.line}`);
  return part;
}

// The analytic sea (Phase 4 Task 5): the law reads fields.ocean through __paint.waterProbe, on
// test/pages/ocean-analytic.html (Task 4's page, which Task 6 reads too). Each row reads about 3 s. Readings and limits:
// src/checks/thresholds.json (relight.oceanDispersionAnalytic0 to 3, one per band, and relight.oceanSpectrumAnalytic). The
// detail 0 rows are the state the gate's `detail` check reads the page in (src/checks/detail.ts), where the first version read
// the honest sea at 0.73 to 0.86 rad in band 3 and failed; seed 6 at detail 0.5 read 1.40 there.
describe("the ocean law on the analytic sea", () => {
  const rows = [
    ...[1, 2, 3].flatMap((seed) => (["light", "dark"] as const).map((scheme) => ({ seed, scheme, detail: 0.5 }))),
    ...[1, 2, 5, 6].map((seed) => ({ seed, scheme: "light" as const, detail: 0 })),
    { seed: 6, scheme: "light" as const, detail: 0.5 },
    { seed: 22, scheme: "light" as const, detail: 0.5 },
    { seed: 22, scheme: "light" as const, detail: 0 },
    { seed: 171, scheme: "light" as const, detail: 0 },
    { seed: 30, scheme: "light" as const, detail: 0.5 },
    { seed: 6, scheme: "light" as const, detail: 1 },
  ];
  it.each(rows)("the analytic sea passes the ocean law: seed $seed $scheme detail $detail", async ({ seed, scheme, detail }) => {
    const part = await lawOn("ocean", PAGE, seed, scheme, detail);
    expect(part.status, part.line).toBe("pass");
    expect(part.line).toMatch(/\(d\) printed, not judged: the analytic waves have no patch/);
    expect(part.measured["ocean.dispersion"]).toBeGreaterThan(0);
  });

  // The law's limits were set at 10 m/s and hold as they are. 81 readings at 1, 2, 3, 5, 7, 10, 12, 13 and 14 m/s (seeds 1 to 3, detail 0,
  // 0.5 and 1) and 84 at 1, 1.5, 12 and 14 (seeds 4 to 12, and 22, 30 and 171, detail 0 and 1) all pass. The nearest to their limits, in
  // the 81: band 3's phase 0.30 of 0.407 at 14 m/s, a wave's own share against its heading 0.064 of 0.118 at 12, the spectrum's
  // |ln| 0.54 of 1.43 at 14.
  it.each([[1, 1, 0.5], [1, 2, 0], [3, 1, 0], [3, 2, 0.5], [14, 1, 0.5], [14, 2, 0], [14, 2, 1]] as const)("the sea of another wind passes the ocean law: %s m/s, seed %s, detail %s", async (wind, seed, detail) => {
    const part = await lawOn("ocean", PAGE, seed, "light", detail, `?wind=${wind}`);
    expect(part.status, part.line).toBe("pass");
  });
  it("ocean-wind-ignored (the page declares 3 m/s and draws the 10 m/s sea) fails (c)'s spectrum: seeds 1 to 3, detail 0.5", async () => {
    for (const seed of [1, 2, 3]) {
      const part = await lawOn("ocean", "test/faults/ocean-wind-ignored", seed, "light", 0.5);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "c", "fail")).toMatch(/^the band energies leave the spectrum/);
    }
  });

  it("ocean-analytic-slow (every phase at 0.5 omega) fails (a) in every band, and not the spectrum: seeds 1 to 3, detail 0 and 0.5", async () => {
    for (const detail of [0, 0.5])
      for (const seed of [1, 2, 3]) {
        const part = await lawOn("ocean", "test/faults/ocean-analytic-slow", seed, "light", detail);
        expect(part.status, part.line).toBe("fail");
        expect(partText(part, "a", "fail")).toMatch(/^the waves do not travel at the deep-water speed: band 0 reads [\d.]+ rad, not under 0.0145; band 1 reads [\d.]+ rad, not under 0.0527; band 2 reads .*; band 3 reads/);
        // (c)'s wind clause also fails: waves that run at the wrong speed split as part backward, the sea as a whole and each wave
        // alone. Its spectrum part does not.
        expect(part.line).toMatch(/a wave travels against its heading or stands: its own share against, read alone at detail 1, is not under 0.118/);
        expect(part.line).not.toMatch(/leave the spectrum/);
      }
  });

  it("ocean-analytic-slow-long (only the waves over 8.97 m at 0.5 omega) fails (a) in band 0 alone: seeds 1 to 3, detail 0.5", async () => {
    for (const seed of [1, 2, 3]) {
      const part = await lawOn("ocean", "test/faults/ocean-analytic-slow-long", seed, "light", 0.5);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "a", "fail")).toMatch(/^the waves do not travel at the deep-water speed: band 0 reads [\d.]+ rad, not under 0.0145 \(/);
      expect(part.line).not.toMatch(/band [123] reads/);
    }
  });

  it("ocean-analytic-flat (every amplitude equal) fails (c): seeds 1 to 3, detail 0.5 (it also fails (a): the equal amplitudes bury the long waves)", async () => {
    for (const seed of [1, 2, 3]) {
      const part = await lawOn("ocean", "test/faults/ocean-analytic-flat", seed, "light", 0.5);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "c", "fail")).toMatch(/^the band energies leave the spectrum/);
    }
  });

  it("ocean-analytic-against (every wave reversed) fails the wind clause of (c), the sea as a whole and each wave alone: seeds 1 to 3 at detail 0.5, and seed 22 at detail 0 (its cut 0.61 m wave named)", async () => {
    for (const [seed, detail] of [[1, 0.5], [2, 0.5], [3, 0.5], [22, 0]] as const) {
      const part = await lawOn("ocean", "test/faults/ocean-analytic-against", seed, "light", detail);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "c", "fail")).toMatch(/^the energy travelling against/);
      expect(part.line).toMatch(/a wave travels against its heading or stands: its own share against, read alone at detail 1, is not under 0.118/);
      if (seed === 22) expect(part.line).toMatch(/0\.610 m (0\.9|1\.0)\d*[,;]/);
    }
  });
});

// The relief law reads a sea's waves, not its flat sheet (Phase 4 Task 4b): bar 15 passes, a sea with no waves fails
// as "the sea is flat" (rms slope 0 against relight.minSeaSlope), and a sea whose sun does not light the sheet fails the
// frame rule. Bar 15 (the analytic sea) is read by the gate: node dist/src/cli/paint-kit.js gate bars/15-golden-sea --checks relight --laws relief.
describe("the relief law on a sea", () => {
  // Bar 15 (the analytic sea): the page's own detail, and detail 0 where the sea reads lowest (seed 3: 0.15526 at t 2).
  it.each([[undefined, 1], [0, 1], [0, 3]] as const)("bar 15 (the analytic sea) passes relief: detail %s seed %s light", async (detail, seed) => {
    const part = await lawOn("relief", "bars/15-golden-sea", seed, "light", detail);
    expect(part.status, part.line).toBe("pass");
    expect(part.line).toMatch(/sheet height range 0\.0+ but the sea's rms slope 0\.1\d+/);
  });
  // A calm sea is flatter than the 10 m/s limit, so the floor goes with the declared wind (laws/sea-slope.ts seaSlopeFloor).
  it.each([[1, 0], [1, 0.5], [3, 0], [14, 0]] as const)("the sea of another wind passes relief: %s m/s, detail %s", async (wind, detail) => {
    const part = await lawOn("relief", PAGE, 1, "light", detail, `?wind=${wind}`);
    expect(part.status, part.line).toBe("pass");
  });
  it.each([1, 3])("a sea with no waves still fails relief in a light wind: %s m/s", async (wind) => {
    const part = await lawOn("relief", PAGE, 1, "light", 0, `?wind=${wind}&fault=sea-flat`);
    expect(part.status, part.line).toBe("fail");
    expect(part.line).toMatch(/the sea is flat: rms slope 0\.0+, at or under 0\.0(0548|2363)/);
  });
  it.each([
    ["test/faults/sea-flat", /the sea is flat: rms slope 0\.0+, at or under 0\.064/],
    ["test/faults/sea-sun-sheet-fixed", /moving the light changes the frame by 0\.0+, at or under 0\.013/],
  ])("%s fails relief: seed 1 light", async (rel, line) => {
    const part = await lawOn("relief", rel, 1, "light");
    expect(part.status, part.line).toBe("fail");
    expect(part.line).toMatch(line);
  });
});
