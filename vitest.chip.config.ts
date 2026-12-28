import { defineConfig } from "vitest/config";
import { CHIP_TESTS, SWIFTSHADER_ONLY } from "./test/chip/list.ts";
import { pageWorkers } from "./test/pages/limits.ts";

// The list holds full names as the JSON report writes them, joined by a space. Vitest matches the pattern against the
// same names joined by " > ", and a name does not say which of its spaces is a join, so each space matches both.
const pattern = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll(" ", "(?: > | )");

// The graphics chip run (`pnpm test:chip`): the pixel test, and the page tests test/chip/list.ts names. Never a pass;
// scripts/chip-run.mjs reads the result and words it. The page suite (vitest.pages.config.ts) does not see this file.
export default defineConfig({
  test: {
    // The files of the tests left to SwiftShader are read too, so the report holds their names; the pattern runs none of them.
    include: ["test/chip/*.chip.ts", ...new Set([...Object.keys(CHIP_TESTS), ...SWIFTSHADER_ONLY.map((l) => l.file)])],
    testNamePattern: new RegExp(`^(?:chip: .*|${Object.values(CHIP_TESTS).flat().map(pattern).join("|")})$`),
    setupFiles: ["test/chip/setup.ts"],
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 120_000,
    maxWorkers: pageWorkers(2),
  },
});
