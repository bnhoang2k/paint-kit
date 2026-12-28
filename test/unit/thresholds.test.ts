// Every limit says what kind it is and keeps the readings behind it as fields, and the readings still agree with it.
import { describe, expect, it } from "vitest";
import { loadBar } from "../../src/bar.ts";
import { disagreements, quietFaults, ruleGives, withReadings, type Limit } from "../../src/checks/limit-rule.ts";
import table from "../../src/checks/thresholds.json" with { type: "json" };
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../../src/checks/root.ts";
import { tempFolder } from "../temp.ts";

const LIMITS = Object.entries(table as Record<string, Limit>);
const KEYS = ["value", "kind", "passes", "honest", "fault", "rule", "note", "why"];

describe("thresholds.json", () => {
  it.each(LIMITS)("%s has its fields", (_, l) => {
    expect(Object.keys(l).filter((k) => !KEYS.includes(k))).toEqual([]);
    expect(["measured", "constant", "held"]).toContain(l.kind);
    expect(l.why.length).toBeGreaterThan(20);
    if (l.kind === "measured") expect([l.passes, typeof l.honest, typeof l.rule]).toEqual([expect.stringMatching(/^(over|under)$/), "number", "string"]);
  });
  it.each(LIMITS.filter(([, l]) => l.kind === "measured"))("%s agrees with the readings it keeps", (_, l) => {
    expect(disagreements(l)).toEqual([]);
  });
  it.each(LIMITS.filter(([, l]) => l.kind === "held"))("%s, held by a decision, still parts its readings", (_, l) => {
    expect(disagreements(l).filter((d) => d.includes("side"))).toEqual([]);
  });
});

describe("the rules", () => {
  it("gives the geometric mean, or half of the one reading that is not zero", () => {
    expect(ruleGives({ rule: "gap", honest: 4, fault: 1 })).toBe(2);
    expect(ruleGives({ rule: "gap", honest: 4, fault: 0 })).toBeNull();
    expect(ruleGives({ rule: "half-honest", honest: 4, fault: 0 })).toBe(2);
    expect(ruleGives({ rule: "half-fault", honest: 0, fault: 6 })).toBe(3);
  });
  it("names a reading on the wrong side, and a value the rule does not give", () => {
    const l: Limit = { value: 2, kind: "measured", passes: "over", honest: 4, fault: 1, rule: "gap", why: "" };
    expect(disagreements(l)).toEqual([]);
    expect(disagreements({ ...l, honest: 1.9 }).join()).toMatch(/honest reading 1\.9 is on the failing side/);
    expect(disagreements({ ...l, fault: 3 }).join()).toMatch(/fault reading 3 is on the passing side/);
    expect(disagreements({ ...l, honest: 100 }).join()).toMatch(/gives 10/);
  });
});

describe("a page's own thresholds", () => {
  it("refuses a name no check reads", () => {
    const dir = tempFolder("thresholds");
    const bar = JSON.parse(readFileSync(path.join(REPO_ROOT, "bars/02-denim-zip/bar.json"), "utf8"));
    const put = (name: string) => writeFileSync(path.join(dir, "bar.json"), JSON.stringify({ ...bar, thresholds: { [name]: { value: 1, why: "x" } } }));
    put("relight.reliefDif");
    expect(() => loadBar(dir)).toThrow(/relight\.reliefDif is not one/);
    put("relight.reliefDiff");
    expect(() => loadBar(dir)).not.toThrow();
  });
});

describe("readings against a limit (scripts/measure.mjs --table)", () => {
  const limit: Limit = { value: 1, kind: "measured", passes: "over", honest: 4, fault: 0.25, rule: "gap", why: "" };
  it("takes the honest reading nearest the limit and the nearest fault that fails it", () => {
    expect(withReadings(limit, [5, 0.9], [0.2, 0.5, 3])).toMatchObject({ honest: 0.9, fault: 0.5 });
    expect(disagreements(withReadings(limit, [5, 0.9], [])).join()).toMatch(/honest reading 0.9 is on the failing side/);
    expect(withReadings(limit, [], [])).toEqual(limit);
  });
  it("names a planted fault that reads honest on every limit it was read against", () => {
    const under: Limit = { ...limit, passes: "under" };
    const reads = [
      { fault: "caught by one", limit, values: [2] },
      { fault: "caught by one", limit: under, values: [2] },
      { fault: "quiet", limit, values: [2] },
      { fault: "quiet", limit: under, values: [0.5] },
      { fault: "not read", limit, values: [] },
    ];
    expect(quietFaults(reads)).toEqual(["quiet"]);
  });
});
