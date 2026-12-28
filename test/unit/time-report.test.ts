// The page run's time limits (test/pages/time-report.ts, test/pages/limits.ts): a slow test or file is named and fails, one
// with its own written limit is held to that one, and each written limit still names a file that exists.
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SLOW, TEST_AIM_S, TEST_MAX_S, fileMax } from "../pages/limits.ts";
import { readTimes, report } from "../pages/time-report.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const row = (file: string, name: string, seconds: number) => ({ file, name, seconds });

describe("readTimes", () => {
  it("lists a test over the aim, and fails only one over its limit, by name", () => {
    const r = readTimes([row("a.test.ts", "quick", 5), row("a.test.ts", "slow", TEST_AIM_S + 1), row("b.test.ts", "too slow", TEST_MAX_S + 1), row("b.test.ts", "at the limit", TEST_MAX_S - 20)], {});
    expect(r.aim).toEqual(["  121 s  b.test.ts > too slow", "  100 s  b.test.ts > at the limit", "   61 s  a.test.ts > slow"]);
    expect(r.over).toEqual(["  121 s  b.test.ts > too slow: over its 120 s"]);
  });

  it("fails a file whose tests together are over the file limit, though no test is", () => {
    const five = (file: string) => Array.from({ length: 5 }, (_, i) => row(file, `row ${i}`, 50));
    expect(readTimes([...five("many.test.ts"), ...five("bars/x/gate.test.ts")], {}).over).toEqual(["  250 s  bars/x/gate.test.ts: over its 240 s"]);
    const over = readTimes([...five("many.test.ts"), row("many.test.ts", "one more", 51)], {});
    expect(over.over).toEqual(["  301 s  many.test.ts: over its 300 s"]);
    expect(over.keys).toEqual(["many.test.ts"]);
  });

  it("holds a test or a file with its own limit to that one, and no other", () => {
    const slow = { "a.test.ts > flash": { seconds: 200, why: "w" }, "a.test.ts": { seconds: 400, why: "w" } };
    expect(readTimes([row("a.test.ts", "flash", 199), row("a.test.ts", "rest", 110)], slow).over).toEqual([]);
    expect(readTimes([row("a.test.ts", "flash", 201), row("a.test.ts", "rest", 110)], slow).over).toEqual(["  201 s  a.test.ts > flash: over its 200 s"]);
    expect(readTimes([row("a.test.ts", "flash", 199), row("a.test.ts", "x", 110), row("a.test.ts", "y", 110)], slow).over).toEqual(["  419 s  a.test.ts: over its 400 s"]);
    // A name that Object itself has is not a written limit.
    expect(readTimes([row("toString", "x", 110)], slow).over).toEqual([]);
  });
});

describe("report", () => {
  const slow = [row("a.test.ts", "slow", TEST_MAX_S + 1)];

  it("fails the run before a merge on a small cloud machine, by name", () => {
    const r = report(slow, { judged: true, everySeed: false });
    expect(r.failed).toBe(true);
    expect(r.lines).toContain("  121 s  a.test.ts > slow: over its 120 s");
    expect(report([row("a.test.ts", "quick", 1)], { judged: true, everySeed: false })).toMatchObject({ failed: false, lines: expect.arrayContaining(["time limits: none broken"]) });
  });

  it("prints the same and fails nothing at every seed, or on another machine, and says why", () => {
    for (const [run, why] of [[{ judged: true, everySeed: true }, /not a failure: they are for a run at the first seed/], [{ judged: false, everySeed: false }, /not a failure: they are for a small cloud machine/]] as const) {
      const r = report(slow, run);
      expect(r.failed).toBe(false);
      expect(r.lines.join("\n")).toMatch(why);
    }
  });
});

describe("the written limits", () => {
  it("each names a file that exists, is over the common limit, and gives a reason", () => {
    for (const [key, { seconds, why }] of Object.entries(SLOW)) {
      const [file, name] = key.split(" > ");
      expect(existsSync(path.join(ROOT, file!)), key).toBe(true);
      expect(seconds, key).toBeGreaterThan(name === undefined ? fileMax(file!) : TEST_MAX_S);
      expect(why.length, key).toBeGreaterThan(20);
    }
  });
});
