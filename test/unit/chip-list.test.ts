// The graphics chip run (test/chip): its lists, and the rule that it is never a pass.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHIP_PAGES, CHIP_TESTS, SWIFTSHADER_ONLY } from "../chip/list.ts";
import { chipVerdict, type Report } from "../chip/verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");

describe("the chip run's lists", () => {
  it("every material is on a page the pixel test draws, by the page's own source", () => {
    // tone.ts holds the tone option the materials share; it is no material.
    const materials = readdirSync(path.join(ROOT, "src/engine/materials")).map((f) => path.basename(f, ".ts")).filter((m) => m !== "tone");
    expect(materials.length).toBeGreaterThan(5);
    const shown = CHIP_PAGES.flatMap(({ page, shows }) => {
      const src = readFileSync(path.join(ROOT, page), "utf8");
      return shows.filter((m) => src.includes(`materials.${m}(`));
    });
    expect(materials.filter((m) => !shown.includes(m))).toEqual([]);
  });

  it("a page drawn at several seeds takes its seed from the address, and one that does not is drawn once", () => {
    for (const { page, seeds } of CHIP_PAGES) {
      const src = readFileSync(path.join(ROOT, page), "utf8");
      expect(/get\("seed"\)|num\("seed"/.test(src), page).toBe(seeds.length > 1);
    }
  });

  it("the public copy gets the run's config", () => {
    // Where there is no publish.json, this is the public copy: read its own files.
    const list = path.join(ROOT, "publish.json");
    const goes: string[] = existsSync(list) ? JSON.parse(readFileSync(list, "utf8")).allow : readdirSync(ROOT);
    expect(goes).toContain("vitest.chip.config.ts");
  });

  it("every name on it is a page test, and no test is on both lists", () => {
    const left = SWIFTSHADER_ONLY.flatMap(({ file, tests }) => tests.map((t) => `${file} :: ${t}`));
    const chosen = Object.entries(CHIP_TESTS).flatMap(([file, tests]) => tests.map((t) => `${file} :: ${t}`));
    expect(left.length).toBe(26);
    expect(chosen.filter((c) => left.includes(c))).toEqual([]);
    // vitest names the tests of those files itself: it loads them and runs none. A renamed test is found here, not on the
    // next chip run, which needs a Mac. Not `--staticParse`: that leaves the seeds of an `it.each` out of the names.
    const files = new Set([...Object.keys(CHIP_TESTS), ...SWIFTSHADER_ONLY.map((l) => l.file)]);
    const args = ["list", ...files, "-c", "vitest.pages.config.ts", "--staticParse=false", "--json"];
    const listed = spawnSync(process.execPath, [path.join(ROOT, "node_modules/vitest/vitest.mjs"), ...args], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
    expect(listed.status, listed.stderr).toBe(0);
    const names = new Set((JSON.parse(listed.stdout) as { name: string; file: string }[]).map((t) => `${path.relative(ROOT, t.file)} :: ${t.name.replaceAll(" > ", " ")}`));
    expect([...chosen, ...left].filter((n) => !names.has(n))).toEqual([]);
    for (const l of SWIFTSHADER_ONLY) expect(l.why.length).toBeGreaterThan(20);
  }, 60_000);
});

describe("the chip run's verdict", () => {
  const chosen = { "a.test.ts": ["one"] };
  const left = [{ file: "a.test.ts", tests: ["kept"] }];
  const kept = { fullName: "kept", status: "skipped" };
  const report = (one: string, extra: Report["testResults"][0]["assertionResults"] = [kept]): Report => ({
    testResults: [
      { name: "/r/a.test.ts", assertionResults: [{ fullName: "one", status: one, failureMessages: one === "failed" ? ["Error: 37\n    at x"] : [] }, ...extra] },
      { name: "/r/test/chip/pixels.chip.ts", assertionResults: [{ fullName: "chip: p", status: "passed" }] },
    ],
  });
  const run = (r: Report | null, exit = 0) => chipVerdict(r, exit, "/r", chosen, left);

  it("nothing found is exit 2 and says it is not a pass", () => {
    const v = run(report("passed"));
    expect(v.code).toBe(2);
    expect(v.lines.join("\n")).toMatch(/nothing found in 2 tests.*not a pass/);
    expect(v.lines.join("\n")).not.toMatch(/passed/);
  });
  it("a failure, a chosen test that did not run, a kept test that ran, a file that did not load and no report are exit 1", () => {
    expect(run(report("failed"))).toMatchObject({ code: 1, lines: [expect.stringContaining("Error: 37"), expect.anything()] });
    expect(run(report("skipped"))).toMatchObject({ code: 1, lines: [expect.stringContaining("DID NOT RUN a.test.ts :: one"), expect.anything()] });
    expect(run(report("passed", [{ fullName: "kept", status: "passed" }]))).toMatchObject({ code: 1, lines: [expect.stringContaining("MUST NOT RUN HERE"), expect.anything()] });
    const broken = report("passed");
    broken.testResults.push({ name: "/r/b.test.ts", status: "failed", message: "no such module", assertionResults: [] });
    expect(run(broken)).toMatchObject({ code: 1, lines: [expect.stringContaining("no such module"), expect.anything()] });
    expect(run(null).code).toBe(1);
  });
  it("vitest failing with no failed test, a pixel test left out and a kept name that is no test are exit 1", () => {
    expect(run(report("passed"), 1)).toMatchObject({ code: 1, lines: [expect.stringContaining("vitest exited 1"), expect.anything()] });
    const only = report("passed");
    only.testResults[1]!.assertionResults.push({ fullName: "chip: q", status: "skipped" });
    expect(run(only)).toMatchObject({ code: 1, lines: [expect.stringContaining("DID NOT RUN test/chip/pixels.chip.ts :: chip: q"), expect.anything()] });
    expect(run(report("passed", []))).toMatchObject({ code: 1, lines: [expect.stringContaining("NO SUCH TEST a.test.ts :: kept"), expect.anything()] });
  });
});
