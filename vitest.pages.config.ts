import { defineConfig } from "vitest/config";
import { HANG_S, pageWorkers } from "./test/pages/limits.ts";
import LongestFirst from "./test/pages/longest-first.ts";
import TimeReport from "./test/pages/time-report.ts";

export default defineConfig({
  test: {
    include: ["test/pages/**/*.test.ts", "bars/*/gate.test.ts"],
    // Refuses PK_GL=metal: a page test must never draw on the GPU preview (test/pages/setup-gl.ts).
    setupFiles: ["test/pages/setup-gl.ts"],
    environment: "node",
    // Only stops a test that hangs; the time report below fails a slow one (test/pages/limits.ts).
    testTimeout: HANG_S * 1000,
    hookTimeout: HANG_S * 1000,
    maxWorkers: pageWorkers(),
    // The longest file first, so that none runs alone at the end (test/pages/longest-first.ts).
    sequence: { sequencer: LongestFirst },
    // The usual lines, then the slow tests: over its limit on a cloud machine, a test or a file fails the run.
    reporters: ["default", new TimeReport()],
  },
});
