// The stepped page runner (scripts/test-pages.mjs), driven for real on a small fake repo whose tests only sleep:
// no browser, so it runs at any time. Scaled down: a 3 s cap and a 2.5 s group budget stand for 145 s and 100 s.
// It takes about 45 s, so the unit suite (vitest.config.ts) leaves it out.
// Run alone: pnpm test:runner
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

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
  writeFileSync(path.join(dir, "test/pages/lock.ts"), LOCK);
  for (const [f, src] of Object.entries(tests)) writeFileSync(path.join(dir, "test/pages", f), src);
  const git = (...a: string[]) => execFileSync("git", a, { cwd: dir, stdio: "ignore" });
  git("init", "-q");
  git("add", "-A");
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "fixture");
  return {
    dir,
    commit(msg: string) { writeFileSync(path.join(dir, "test/pages/stamp.txt"), msg); git("add", "-A"); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", msg); },
    run(flags: string[], env: Record<string, string> = {}) {
      const r = spawnSync("node", ["scripts/test-pages.mjs", ...flags, "--state", "state/runner.json", "--cap", "3", "--group", "2.5"], { cwd: dir, encoding: "utf8", env: { ...process.env, ...env }, timeout: 60_000 });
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

  it("a failure that also fails alone stays failed", () => {
    r.commit("move HEAD");
    writeFileSync(path.join(r.dir, "test/pages/beside.test.ts"), BESIDE.replace("toBe(0)", "toBe(-1)"));
    const b = r.run(["--jobs", "2", "--cap", "10"]);
    expect(b.code).toBe(1);
    expect(r.state()["test/pages/beside.test.ts"]).toMatchObject({ status: "failed", solo: true });
  }, 60_000);
});
