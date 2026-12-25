#!/usr/bin/env node
// A short look at the pages on this machine's graphics chip: `pnpm test:chip`. Never a pass (test/chip/list.ts says why).
// It builds first, since the pages load dist/.
//   Exit 1: a test failed, the build or vitest itself failed, a chosen test did not run, or a name on the list is no test.
//   Exit 2: nothing found. As `paint-kit gate --gl metal`: 0 would read as a pass, and only SwiftShader's run gives one.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CHIP_TESTS, SWIFTSHADER_ONLY } from "../test/chip/list.ts";
import { chipVerdict } from "../test/chip/verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const run = (cmd, args, env = {}) => new Promise((done, fail) => {
  const child = spawn(cmd, args, { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, ...env } });
  child.on("error", fail);
  child.on("close", (code) => done(code ?? 1));
});
if ((await run("pnpm", ["build"])) !== 0) {
  console.log("chip run: did not run (the build failed)");
  process.exit(1);
}
const dir = mkdtempSync(path.join(tmpdir(), "pk-chip-"));
const out = path.join(dir, "result.json");
const start = Date.now();
const exit = await run(process.execPath, [path.join(ROOT, "node_modules/vitest/vitest.mjs"), "run", "-c", "vitest.chip.config.ts", "--reporter=json", `--outputFile=${out}`], { PK_GL: "metal" });
let report = null;
try {
  report = JSON.parse(readFileSync(out, "utf8"));
} catch {
  // No report: chipVerdict says so.
}
rmSync(dir, { recursive: true, force: true });
const v = chipVerdict(report, exit, ROOT, CHIP_TESTS, SWIFTSHADER_ONLY);
for (const line of v.lines) console.log(line);
console.log(`${Math.round((Date.now() - start) / 1000)} s`);
process.exit(v.code);
