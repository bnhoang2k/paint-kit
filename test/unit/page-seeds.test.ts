// One seed before a merge, every seed before a release (test/pages/seeds.ts). A page test that writes its own list of
// seeds would quietly run three times the work, or skip the others before a release, so each list goes through the picker.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EVERY_SEED, seedsToRun } from "../pages/seeds.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

/** The files that keep a list of seeds of their own, and why. */
const OWN_LIST: Record<string, string> = {
  "test/pages/ocean-law.test.ts": "each seed reads about 3 s, and each was picked for a wave that is hard to read",
  "test/pages/frame-baseline.test.ts": "runs only when frames of another commit are given; it compares pixels, not judgements",
  "test/pages/twill-baseline.test.ts": "the same",
  "test/pages/cloth.test.ts": "a fault that shows at seed 3 only, in a bar whose first seeds hide it",
  "test/pages/flash.test.ts": "the rule that a bar's later seeds are read at half size",
};

/** The lines of code (not comments, not an expected value) that list two seeds or more. */
export const ownLists = (text: string): string[] =>
  text.split("\n").filter((l) => !/^\s*(\/\/|\*)/.test(l) && /(?<!toEqual\()\[\s*\d+(,\s*\d+)+\s*\]/.test(l) && /seed/i.test(l)).map((l) => l.trim());

describe("the seeds a page test runs at", () => {
  it("are the first one before a merge, and every one before a release", () => {
    expect(EVERY_SEED).toBe(process.env.PK_SEEDS === "all");
    expect(seedsToRun([1, 2, 3], false)).toEqual([1]);
    expect(seedsToRun([4, 5, 6], false)).toEqual([4]);
    expect(seedsToRun([1, 2, 3], true)).toEqual([1, 2, 3]);
    expect(JSON.parse(read("package.json")).scripts["test:pages:release"]).toBe("PK_SEEDS=all pnpm test:pages");
  });

  it("follow PK_SEEDS, and a value it does not know stops the run", () => {
    const run = (v: string) => spawnSync(process.execPath, ["-e", `import(${JSON.stringify(path.join(ROOT, "test/pages/seeds.ts"))}).then((m) => console.log(m.seedsToRun().join()), (e) => console.log(e.message))`], { encoding: "utf8", env: { ...process.env, PK_SEEDS: v } }).stdout.trim();
    expect(run("all")).toBe("1,2,3");
    expect(run("first")).toBe("1");
    expect(run("1")).toMatch(/PK_SEEDS is "1"/);
  });

  it("come from the picker in every page test", () => {
    const files = [
      ...(readdirSync(path.join(ROOT, "test/pages"), { recursive: true }) as string[]).filter((f) => f.endsWith(".test.ts")).map((f) => `test/pages/${f}`),
      ...readdirSync(path.join(ROOT, "bars")).map((d) => `bars/${d}/gate.test.ts`),
    ].filter((f) => { try { read(f); return true; } catch { return false; } });
    expect(files.length).toBeGreaterThan(80);
    const bad = files.filter((f) => !Object.hasOwn(OWN_LIST, f)).flatMap((f) => ownLists(read(f)).map((l) => `${f}: ${l}`));
    expect(bad).toEqual([]);
    for (const f of Object.keys(OWN_LIST)) expect(ownLists(read(f)), `${f} still keeps its own list`).not.toEqual([]);
  });

  it("every bar has a page test of its gate, so the page suite leaves none out", () => {
    const bars = readdirSync(path.join(ROOT, "bars")).filter((d) => existsSync(path.join(ROOT, "bars", d, "bar.json")));
    expect(bars.length).toBeGreaterThan(9);
    expect(bars.filter((d) => !existsSync(path.join(ROOT, "bars", d, "gate.test.ts")))).toEqual([]);
  });

  it("the search finds a planted list, and leaves comments and other lists", () => {
    expect(ownLists("for (const seed of [1, 2, 3])\n  it.each([1,2,3])('x at seed %i', () => {});\nconst seeds = [2, 3];")).toHaveLength(3);
    expect(ownLists("// seeds [1, 2, 3]\nconst v = [1, 2, 3];\nfor (const seed of seedsToRun()) {}\nexpect(seedsOf(t)).toEqual([1, 2, 3]);")).toEqual([]);
  });
});
