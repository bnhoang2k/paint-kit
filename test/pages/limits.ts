// How many page tests run at once, and how long one may take. Set here and nowhere else: vitest.pages.config.ts and
// scripts/test-pages.mjs read it, and a test sets no limit of its own (test/unit/page-timeouts.test.ts).
//
// The pages draw on the processor (SwiftShader), so a test's time is the machine's speed. A test that hangs is stopped
// after HANG_S on every machine. A slow one fails by the limits below, on the machine they were read on.
import { availableParallelism } from "node:os";

/** A test is stopped after this. The slowest honest ones, relight and detail on the golden sea, take about 5 minutes, and detail at its seed 3 about 10. */
export const HANG_S = 900;

/**
 * `cores` the machine has. `env` may give this run fewer: the owner's job queue on the Mac sets HEAVY_CORES, the cores of one
 * job, and VITEST_MAX_WORKERS. A worker keeps about one and a half cores busy, so a job of 6 cores gets 4 workers.
 */
export function limitsFor(cores: number, env: { HEAVY_CORES?: string; VITEST_MAX_WORKERS?: string } = {}): { workers: number; judged: boolean } {
  const given = (v: string | undefined) => (/^[1-9]\d*$/.test(v ?? "") ? Number(v) : Infinity);
  return {
    // Each worker drives a Chromium that draws on every core. With one per core they starve each other: two whole runs on a
    // 12-core Mac gave 16 and then 31 failures, every one a time-out, while the same pages passed when run alone.
    workers: Math.max(1, Math.min(4, cores - 1, Math.ceil((given(env.HEAVY_CORES) * 2) / 3), given(env.VITEST_MAX_WORKERS))),
    // The speed limits hold on a small cloud machine, where the run that counts before a merge is done. The machine's own
    // cores say so: a small share of a big Mac is not one.
    judged: cores < 8,
  };
}

export const LIMITS = limitsFor(availableParallelism(), process.env);

/**
 * The workers of a vitest config whose tests open pages: `most`, or fewer when LIMITS says so. Vitest takes
 * VITEST_MAX_WORKERS over the config's number, and the job queue sets it for any test, so this number goes back there.
 */
export function pageWorkers(most = LIMITS.workers): number {
  const n = Math.min(most, LIMITS.workers);
  if (process.env.VITEST_MAX_WORKERS) process.env.VITEST_MAX_WORKERS = String(n);
  return n;
}

// How long a page test and a test file should take in a whole run on a small cloud machine, the run that counts before a
// merge (the owner's plan of 2026-12-26). `test/pages/time-report.ts` reads them at the end of every run there and fails
// one that is over, by name: a change that makes a page twice as slow must not pass in silence. Seconds, beside two
// other tests. On another machine the same report is printed and never fails.
/** The aim for one test. One over it is listed, so it is seen; it does not fail. */
export const TEST_AIM_S = 60;
/** One test fails over this. */
export const TEST_MAX_S = 120;
/** All of one file's tests together fail over this: a bar's over 4 minutes, the price of a new bar, any other over 5. Over it, cut something or write a line below. */
export const fileMax = (file: string): number => (file.startsWith("bars/") ? 240 : 300);

/**
 * The tests and files that may take longer, each with its own limit and the reason. A test is named "<file> > <its name>".
 * A limit is about 1.4 times what the whole run of 2026-12-27 read, so another machine's noise fits and a doubling does not.
 */
export const SLOW: Record<string, { seconds: number; why: string }> = {
  "bars/05-pool-light/gate.test.ts > 05-pool-light gate: flash pass at seed 1": { seconds: 330, why: "flash steps the page's whole motion at 60 frames a second: 722 frames of water" },
  "bars/05-pool-light/gate.test.ts": { seconds: 450, why: "its flash test is most of it" },
  "bars/12-burn-card/gate.test.ts > 12-burn-card > 12-burn-card flash pass at seed 1": { seconds: 210, why: "flash steps the whole burn at 60 frames a second" },
  "bars/12-burn-card/gate.test.ts": { seconds: 420, why: "its flash test is most of it" },
  "bars/10-foil-card/gate.test.ts > 10-foil-card > 10-foil-card the other checks pass at seed 1": { seconds: 150, why: "six checks of the foil in one test, flash among them" },
  "bars/10-foil-card/gate.test.ts": { seconds: 340, why: "a test of its own for relight in each scheme and for detail, and the tilt's own tests" },
  "bars/15-golden-sea/gate.test.ts > 15-golden-sea > flash passes at seed 1": { seconds: 260, why: "flash steps the sea's whole motion at 60 frames a second" },
  ...Object.fromEntries(
    ["relight", "detail"].flatMap((check) =>
      ["light", "dark"].map((scheme) => [
        `bars/15-golden-sea/gate.test.ts > 15-golden-sea > ${check}, ${scheme}, passes at seed 1`,
        { seconds: 430, why: "the footprint law reads a 4x picture of a sea to the horizon at 16 moments, then the page's other laws" },
      ]),
    ),
  ),
  "bars/15-golden-sea/gate.test.ts": { seconds: 2000, why: "relight and detail on the sea in each scheme, each with the footprint law" },
  "test/pages/cloth.test.ts > cloth page > static sheen fails highlight (other checks)": { seconds: 150, why: "every check but relight and detail on one fault, which must fail in the highlight law alone" },
  ...Object.fromEntries(
    (["light", "dark"] as const).flatMap((scheme) => [
      [`test/pages/footprint/footprint.test.ts > the footprint law > cloth page passes, no width read: seed 1 ${scheme}`, { seconds: 280, why: "a 4x picture of the page, drawn again at 16 moments with its cloth and paper fields" }],
      [`test/pages/footprint/footprint.test.ts > the footprint law > fault footprint-unfiltered (no mips) fails (a): seed 1 ${scheme}`, { seconds: 280, why: "the cloth page again, with the fault on" }],
    ]),
  ),
  "test/pages/footprint/footprint.test.ts": { seconds: 1700, why: "ten tests, each with a 4x picture of the page at 16 moments" },
  "test/pages/glass.test.ts": { seconds: 1300, why: "35 tests of light through glass, most of them planted faults read by each check they could slip past" },
  "test/pages/faults.test.ts": { seconds: 1260, why: "one test for each planted fault of every check" },
  "test/pages/swatches.test.ts": { seconds: 1000, why: "four tests for each of the shipped swatches" },
  "test/pages/grown.test.ts": { seconds: 900, why: "the grown field replays 300 steps each time a page opens" },
  "test/pages/cloth.test.ts": { seconds: 900, why: "the cloth page and its planted faults, each read by every check in three parts" },
  "test/pages/checks-basic.test.ts": { seconds: 840, why: "the planted faults of the basic checks, and the honest page for each" },
  "test/pages/paper.test.ts": { seconds: 840, why: "the paper page and its planted faults of text on paper, each a whole text-contrast check" },
  "test/pages/relight.test.ts": { seconds: 600, why: "a planted fault for each relight law that has no file of its own" },
  "test/pages/carry.test.ts": { seconds: 540, why: "it reads the light a surface carries at every move, one by one, to compare" },
  "test/pages/compile-matrix.test.ts": { seconds: 380, why: "it builds the shader of each surround with both cameras" },
  "test/pages/water.test.ts": { seconds: 340, why: "the water page through every check, and its planted faults" },
  "test/pages/ocean-law.test.ts": { seconds: 340, why: "many honest seas and each planted fault, read over time" },
  "test/pages/sun/sun.test.ts": { seconds: 340, why: "25 tests of the sun's light and disc, light and dark" },
};
