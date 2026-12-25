import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    // Page tests open a browser; they run under `pnpm test:pages` (vitest.pages.config.ts). The page runner's own
    // test takes about 45 s; it runs under `pnpm test:runner`.
    exclude: [...configDefaults.exclude, "test/pages/**", "test/faults/**", ...(process.env.PK_RUNNER_TEST ? [] : ["test/runner/**"])],
    environment: "node",
    passWithNoTests: true,
  },
});
