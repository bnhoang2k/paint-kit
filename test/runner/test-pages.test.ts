// The stepped page runner (scripts/test-pages.mjs), driven for real on a small fake repo whose tests only sleep:
// no browser, so it runs at any time. Scaled down: a 3 s cap and a 2.5 s group budget stand for 145 s and 100 s.
// It takes about 45 s, so the unit suite (vitest.config.ts) leaves it out.
// Run alone: pnpm test:runner
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { HANG_S } from "../pages/limits.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const made: string[] = [];
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

const LOCK = `import { mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll } from "vitest";
// Each command leaves a lock while it runs, so a test can see a command beside it.
const DIR = path.join(import.meta.dirname, "../../locks");
mkdirSync(DIR, { recursive: true });
const mine = path.join(DIR, String(process.pid));
writeFileSync(mine, "");
afterAll(() => rmSync(mine, { force: true }));
export const others = () => readdirSync(DIR).filter((f) => f !== String(process.pid)).length;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
`;

/** A fake repo: the real runner script, a page config, node_modules linked, and the given test files, committed. */
function repo(tests: Record<string, string>) {
  const dir = mkdtempSync(path.join(tmpdir(), "pk-runner-"));
  made.push(dir);
  mkdirSync(path.join(dir, "scripts"));
  cpSync(path.join(ROOT, "scripts/test-pages.mjs"), path.join(dir, "scripts/test-pages.mjs"));
  symlinkSync(path.join(ROOT, "node_modules"), path.join(dir, "node_modules"));
  writeFileSync(path.join(dir, "package.json"), `{ "type": "module", "private": true }\n`);
  writeFileSync(path.join(dir, ".gitignore"), "node_modules\nlocks\nstate\n");
  writeFileSync(path.join(dir, "vitest.pages.config.ts"), `import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["test/pages/**/*.test.ts", "bars/*/gate.test.ts"], environment: "node", testTimeout: 20000 } });
`);
  mkdirSync(path.join(dir, "bars"));
  mkdirSync(path.join(dir, "test/pages"), { recursive: true });
  for (const f of ["limits.ts", "seeds.ts", "time-report.ts"]) cpSync(path.join(ROOT, "test/pages", f), path.join(dir, "test/pages", f));
  writeFileSync(path.join(dir, "test/pages/lock.ts"), LOCK);
  for (const [f, src] of Object.entries(tests)) writeFileSync(path.join(dir, "test/pages", f), src);
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  git("init", "-q");
  git("add", "-A");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "fixture");
  return {
    dir,
    commit(msg: string) { writeFileSync(path.join(dir, "test/pages/stamp.txt"), msg); git("add", "-A"); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", msg); },
    run(flags: string[], env: Record<string, string> = {}, scaled = ["--cap", "3", "--group", "2.5"]) {
      const r = spawnSync("node", ["scripts/test-pages.mjs", ...flags, "--state", "state/runner.json", ...scaled], { cwd: dir, encoding: "utf8", env: { ...process.env, HEAVY_CORES: "", VITEST_MAX_WORKERS: "", ...env }, timeout: 60_000 });
      return { code: r.status, out: r.stdout + r.stderr };
    },
    state() { return JSON.parse(readFileSync(path.join(dir, "state/runner.json"), "utf8")).units as Record<string, { status: string; solo?: boolean; group?: number; names?: string[] }>; },
    setState(f: (u: Record<string, { names?: string[] }>) => void) {
      const p = path.join(dir, "state/runner.json");
      const s = JSON.parse(readFileSync(p, "utf8"));
      f(s.units);
      writeFileSync(p, JSON.stringify(s));
    },
  };
}

const QUICK = `import { it } from "vitest";
import "./lock.ts";
it("quick", () => {});
`;
// Four 0.9 s rows: 3.6 s whole, over the 3 s cap; two rows fill a 2.5 s group.
const LONG = `import { describe, expect, it } from "vitest";
import { sleep } from "./lock.ts";
describe("long", () => {
  it.each([1, 2, 3, 4])("row %i", async (i) => { await sleep(900); expect(process.env.RUNNER_FIXTURE_FAIL ?? "").not.toBe(\`row \${i}\`); });
});
`;

describe("test-pages runner", () => {
  const r = repo({ "quick.test.ts": QUICK, "long.test.ts": LONG });
  const LONG_ROWS = [1, 2, 3, 4].map((i) => `test/pages/long.test.ts :: long > row ${i}`);

  it("splits a file that hits the cap and runs each of its tests", () => {
    const a = r.run([]);
    expect(a.out).toMatch(/^timeout\s.*  test\/pages\/long\.test\.ts$/m);
    expect(a.out).toMatch(/summary: 5 passed \/ 0 failed \/ 0 timed out/);
    expect(a.code).toBe(0);
    for (const k of LONG_ROWS) expect(r.state()[k]?.status).toBe("passed");
  }, 60_000);

  it("after HEAD moves, splits the same file at once and packs its tests by their recorded time", () => {
    r.commit("move HEAD");
    const b = r.run([]);
    expect(b.out).toContain("saved results discarded");
    expect(b.out).not.toMatch(/^timeout\s.*  test\/pages\/long\.test\.ts$/m);
    expect(b.out).toMatch(/summary: 5 passed \/ 0 failed/);
    for (const k of LONG_ROWS) expect(r.state()[k]).toMatchObject({ status: "passed", group: 2 });
  }, 60_000);

  it("a planted failing test fails alone; the test grouped with it still passes", () => {
    const c = r.run(["--fresh", "--only", "long"], { RUNNER_FIXTURE_FAIL: "row 3" });
    expect(c.code).toBe(1);
    const s = r.state();
    expect(s[LONG_ROWS[2]!]).toMatchObject({ status: "failed", group: 2 });
    expect(s[LONG_ROWS[3]!]).toMatchObject({ status: "passed", group: 2 });
    expect(c.out).toMatch(/summary: 3 passed \/ 1 failed/);
  }, 60_000);

  it("a listed name that matches no test fails instead of passing quietly", () => {
    r.setState((u) => { u["test/pages/long.test.ts"]!.names!.push("long > ghost"); });
    const d = r.run(["--only", "long"]);
    expect(d.code).toBe(1);
    expect(r.state()["test/pages/long.test.ts :: long > ghost"]?.status).toBe("failed");
    expect(d.out).toContain("no test ran");
  }, 60_000);
});

describe("test-pages runner with --jobs", () => {
  // Fails while another command runs beside it: the pool must re-run it alone, and only that result counts.
  const BESIDE = `import { expect, it } from "vitest";
import { others, sleep } from "./lock.ts";
it("alone", async () => { await sleep(1200); expect(others()).toBe(0); });
`;
  const HOLD = `import { it } from "vitest";
import { sleep } from "./lock.ts";
it("hold", async () => { await sleep(2200); });
`;
  // A 10 s cap here: a command killed at the cap never removes its lock, which would fail the solo re-run.
  const r = repo({ "beside.test.ts": BESIDE, "hold.test.ts": HOLD });

  it("runs two commands at once and re-runs a failure from beside others alone", () => {
    const a = r.run(["--jobs", "2", "--cap", "10"]);
    expect(a.out).toMatch(/^failed .*\(beside others\)  test\/pages\/beside\.test\.ts$/m);
    expect(a.out).toMatch(/solo pass: 1 step/);
    expect(a.out).toMatch(/summary: 2 passed \/ 0 failed/);
    expect(a.code).toBe(0);
    expect(r.state()["test/pages/beside.test.ts"]).toMatchObject({ status: "passed", solo: true });
  }, 60_000);

  it("keeps to the cores a job queue gives", () => {
    // A 10 s group: a file that is split is listed first, and a list run, whose tests are all skipped, leaves its lock.
    const one = r.run(["--jobs", "2", "--cap", "10", "--group", "10", "--fresh"], { HEAVY_CORES: "1" });
    expect(one.out).toContain("--jobs 2: 1 at once");
    expect(one.out).toMatch(/summary: 2 passed \/ 0 failed/);
    expect(one.out).not.toContain("(beside others)");
  }, 60_000);

  it("a failure that also fails alone stays failed", () => {
    r.commit("move HEAD");
    writeFileSync(path.join(r.dir, "test/pages/beside.test.ts"), BESIDE.replace("toBe(0)", "toBe(-1)"));
    const b = r.run(["--jobs", "2", "--cap", "10"]);
    expect(b.code).toBe(1);
    expect(r.state()["test/pages/beside.test.ts"]).toMatchObject({ status: "failed", solo: true });
  }, 60_000);
});

describe("test-pages runner and the time limits", () => {
  // The limits of this repo, scaled down to one second a test and judged on any machine.
  const r = repo({ "quick.test.ts": QUICK, "slow.test.ts": `import { it } from "vitest";\nimport { sleep } from "./lock.ts";\nit("slow", async () => { await sleep(Number(process.env.SLOW_MS ?? 1300)); });\n` });
  const limits = path.join(r.dir, "test/pages/limits.ts");
  const scaled = readFileSync(limits, "utf8").replace("TEST_MAX_S = 120", "TEST_MAX_S = 1").replace("judged: cores < 8", "judged: true");

  it("a test over its limit fails the run by name, though it passes", () => {
    expect(scaled).toContain("TEST_MAX_S = 1;");
    expect(scaled).toContain("judged: true");
    writeFileSync(limits, scaled);
    const a = r.run([]);
    expect(a.out).toMatch(/time limits broken: 1\n\s+1 s  test\/pages\/slow\.test\.ts > slow: over its 1 s/);
    expect(a.out).toMatch(/summary: 2 passed \/ 0 failed/);
    expect(a.code).toBe(1);
    // The slow reading is not kept as a pass: the next run times that test again, and only that one.
    const again = r.run([], { SLOW_MS: "50" });
    expect(again.out).toMatch(/^skip .*quick\.test\.ts/m);
    expect(again.out).toMatch(/^passed .*slow\.test\.ts/m);
    expect(again.out).toContain("time limits: none broken");
    expect(again.code).toBe(0);
    // At every seed the same lines are printed and nothing fails: the limits are for a run at the first seed.
    const all = r.run([], { PK_SEEDS: "all" });
    expect(all.out).toMatch(/time limits broken \(not a failure/);
    expect(all.code).toBe(0);
  }, 60_000);
});

describe("test-pages runner and one test slower than the cap", () => {
  const r = repo({ "sea.test.ts": `import { it } from "vitest";\nimport { sleep } from "./lock.ts";\nit("sea", async () => { await sleep(3500); });\n` });

  it("gives a command of one test its own, longer cap, since it cannot be split", () => {
    const a = r.run(["--one-cap", "15"]);
    expect(a.out).toMatch(/^timeout .*sea\.test\.ts$/m);
    expect(a.out).toMatch(/^passed .*sea\.test\.ts :: sea$/m);
    expect(a.code).toBe(0);
    // Held to the file's cap, it is stopped.
    expect(r.run(["--fresh"]).out).toMatch(/^timeout .*sea\.test\.ts :: sea$/m);
    // Unscaled, it is the time vitest gives a hanging test, and a little to start and stop.
    expect(r.run([], {}, ["--only", "none"]).out).toContain(`time: a command is stopped after 145 s, a command of one test after ${HANG_S + 25} s`);
  }, 60_000);
});

describe("test-pages runner and the seeds of a run", () => {
  const r = repo({ "quick.test.ts": QUICK });

  it("a run at every seed does not take the results of a run at the first seed", () => {
    expect(r.run([]).out).toMatch(/seeds: the first of each page[^]*summary: 1 passed/);
    expect(r.run([]).out).toMatch(/^skip .*quick\.test\.ts/m);
    const all = r.run([], { PK_SEEDS: "all" });
    expect(all.out).toContain("saved results discarded");
    expect(all.out).not.toMatch(/^skip /m);
    expect(all.out).toMatch(/seeds: every one[^]*summary: 1 passed/);
  }, 60_000);
});
