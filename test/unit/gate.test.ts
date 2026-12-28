import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECKS, gate, pickChecks, runAll, runEntry } from "../../src/checks/gate.ts";
import { UsageError, REPO_ROOT } from "../../src/checks/root.ts";
import { combineSeeds } from "../../src/checks/combine.ts";
import { resolveTarget } from "../../src/checks/target.ts";
import { loadBar, type BarConfig } from "../../src/bar.ts";
import type { CheckEntry, CheckOpts, CheckResult, Target } from "../../src/checks/types.ts";
import { makeCheck } from "../../src/checks/relight.ts";
import { checkInkSource } from "../../src/engine/hook.ts";

const dir = path.join(REPO_ROOT, "out", "unit-gate-bar");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("resolveTarget", () => {
  it("loads the sibling bar.json when the target is an html path", () => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "index.html"), "<!doctype html>");
    writeFileSync(
      path.join(dir, "bar.json"),
      JSON.stringify({ id: "unit", reference: { shelfKey: "k", title: "t" }, palette: { ground: "--ground", ink: "--ink", accents: [] }, detail: 0.5, seeds: [1], laws: ["relief"], alive: { rests: "still" }, beats: [] }),
    );
    expect(resolveTarget(path.join(dir, "index.html"), {}, "http://x").bar?.id).toBe("unit");
    expect(resolveTarget(dir, {}, "http://x").bar?.id).toBe("unit");
  });

  it("appends the bar's query to the page's url, and leaves a bar with none alone", () => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "index.html"), "<!doctype html>");
    const bar = { id: "unit", reference: { shelfKey: "k", title: "t" }, palette: { ground: "--ground", ink: "--ink", accents: [] }, detail: 0.5, seeds: [1], laws: ["relief"], alive: { rests: "still" }, beats: [] };
    writeFileSync(path.join(dir, "bar.json"), JSON.stringify({ ...bar, query: "burnAt=0" }));
    expect(resolveTarget(dir, {}, "http://x").url).toMatch(/\/index\.html\?burnAt=0$/);
    writeFileSync(path.join(dir, "bar.json"), JSON.stringify(bar));
    expect(resolveTarget(dir, {}, "http://x").url).toMatch(/\/index\.html$/);
  });

  it("gives a bare page no bar", () => {
    expect(resolveTarget(path.join(REPO_ROOT, "test/pages/core.html"), {}, "http://x").bar).toBeNull();
  });

  // Phase 2 Task 2e: a page test runs one seed per test, so the gate takes `seeds` to pick among bar.json's.
  it("keeps only the picked seeds, and refuses a seed bar.json does not list or a page with no bar", () => {
    const bars = path.join(REPO_ROOT, "bars/01-lamp-on-paper");
    expect(resolveTarget(bars, {}, "http://x").bar?.seeds).toEqual([1, 2, 3]);
    expect(resolveTarget(bars, { seeds: [2] }, "http://x").bar?.seeds).toEqual([2]);
    expect(resolveTarget(bars, {}, "http://x").bar?.seeds).toEqual([1, 2, 3]);
    expect(() => resolveTarget(bars, { seeds: [9] }, "http://x")).toThrow(/seed 9 is not in/);
    expect(() => resolveTarget(path.join(REPO_ROOT, "test/pages/core.html"), { seeds: [1] }, "http://x")).toThrow(/no bar\.json/);
  });
});

describe("the gate at every bar seed (check-fix (g))", () => {
  const bar = (seeds: number[]) => ({ id: "unit", seeds }) as unknown as BarConfig;
  const target = (seeds: number[] | null, control = false): Target => ({ url: "http://x/p.html", bar: seeds ? bar(seeds) : null, control });
  const res = (status: CheckResult["status"], v: number): CheckResult => ({ name: "law", status, line: `law: ${status} ${v}`, measured: { v } });
  // A fake check that fails only at the seeds given, and records the seed each run was opened at.
  const entry = (failAt: number[], seen: (number | undefined)[]): CheckEntry => ({
    name: "law",
    run: async (_t, o: CheckOpts) => {
      seen.push(o.seed);
      return res(failAt.includes(o.seed ?? 1) ? "fail" : "pass", o.seed ?? 1);
    },
    control: async (_t, o: CheckOpts) => {
      seen.push(o.seed);
      return res("pass", 0);
    },
  });

  it("runs a bar at every seed in bar.json order, and fails when only a later seed fails, naming it", async () => {
    const seen: (number | undefined)[] = [];
    const r = await runEntry(entry([3], seen), target([1, 2, 3]), {});
    expect(seen).toEqual([1, 2, 3]);
    expect(r.status).toBe("fail");
    expect(r.line).toBe("law: fails at seed 3 of 1, 2, 3; at seed 3: fail 3");
    expect(r.measured).toMatchObject({ v: 3, seed: 3, "v@1": 1, "v@2": 2, "v@3": 3 });
  });

  it("names every failing seed and passes only when each seed passes", async () => {
    expect((await runEntry(entry([1, 3], []), target([2, 1, 3]), {})).line).toBe("law: fails at seeds 1, 3 of 2, 1, 3; at seed 1: fail 1");
    const ok = await runEntry(entry([], []), target([2, 1, 3]), {});
    expect(ok.status).toBe("pass");
    expect(ok.line).toBe("law: passes at seeds 2, 1, 3; at seed 2: pass 2");
  });

  it("keeps one run, at the default seed, for a bare page, a control and a one-seed bar", async () => {
    const bare: (number | undefined)[] = [];
    expect(await runEntry(entry([], bare), target(null), {})).toEqual(res("pass", 1));
    expect(bare).toEqual([undefined]);
    const ctl: (number | undefined)[] = [];
    await runEntry(entry([], ctl), target([1, 2, 3], true), {});
    expect(ctl).toEqual([undefined]);
    const one: (number | undefined)[] = [];
    expect((await runEntry(entry([], one), target([4]), {})).line).toBe("law: pass 4");
    expect(one).toEqual([4]);
  });

  it("is crashed when a seed throws and none fails; a crash outranks a partial and a fail outranks both", async () => {
    let n = 0;
    const throws: CheckEntry = { name: "law", run: async () => (++n === 2 ? Promise.reject(new Error("boom\nstack")) : res("pass", n)), control: { skip: "x" } };
    const r = await runEntry(throws, target([1, 2, 3]), {});
    expect(r.status).toBe("crashed");
    expect(combineSeeds("law", [{ seed: 1, result: res("partial", 1) }, { seed: 2, result: res("crashed", 2) }]).status).toBe("crashed");
    expect(combineSeeds("law", [{ seed: 1, result: res("crashed", 1) }, { seed: 2, result: res("fail", 2) }]).status).toBe("fail");
    expect(r.line).toBe("law: crashed at seed 2 of 1, 2, 3; at seed 2: could not run: boom");
    const mixed = combineSeeds("law", [{ seed: 1, result: res("partial", 1) }, { seed: 2, result: res("fail", 2) }]);
    expect(mixed.status).toBe("fail");
    expect(mixed.line).toBe("law: fails at seed 2 of 1, 2; at seed 2: fail 2");
  });
});

describe("gate() runs each entry per seed through runEntry (check-fix (g), m3)", () => {
  const seedDir = path.join(REPO_ROOT, "out", "unit-gate-seeds");
  afterAll(() => rmSync(seedDir, { recursive: true, force: true }));

  it("a fake check run by gate() on a three-seed bar is opened at seeds 1, 2, 3 and fails by the later seed", async () => {
    mkdirSync(seedDir, { recursive: true });
    writeFileSync(path.join(seedDir, "index.html"), "<!doctype html>");
    writeFileSync(
      path.join(seedDir, "bar.json"),
      JSON.stringify({ id: "unit", reference: { shelfKey: "k", title: "t" }, palette: { ground: "--ground", ink: "--ink", accents: [] }, detail: 0.5, seeds: [1, 2, 3], laws: ["relief"], alive: { rests: "still" }, beats: [] }),
    );
    const seen: (number | undefined)[] = [];
    const fake: CheckEntry = {
      name: "law",
      run: async (_t, o) => {
        seen.push(o.seed);
        return { name: "law", status: o.seed === 3 ? "fail" : "pass", line: `law: ${o.seed}`, measured: { n: 1 } };
      },
      control: { skip: "x" },
    };
    // baseUrl given, so gate() starts no server; the fake opens nothing. Calling c.run(t, opts) in place of
    // runEntry would run once with no seed, and this test would fail.
    const r = await gate(seedDir, { baseUrl: "http://unused" }, [fake], async () => "parts: fake");
    expect(seen).toEqual([1, 2, 3]);
    expect(r.results[0]!.line).toBe("law: fails at seed 3 of 1, 2, 3; at seed 3: 3");
    expect(r.verdict).toBe("failed: 1");
    // runAll is the same path, exported.
    const again: (number | undefined)[] = [];
    await runAll({ url: "http://x/p.html", bar: { id: "unit", seeds: [2, 1] } as unknown as BarConfig, control: false }, {}, [
      { ...fake, run: async (t, o) => (again.push(o.seed), fake.run(t, o)) },
    ]);
    expect(again).toEqual([2, 1]);
  });
});

describe("applicability from the registry (check-fix (f))", () => {
  const t = (control = false): Target => ({ url: "http://x/p.html", bar: { id: "unit", seeds: [4, 5] } as unknown as BarConfig, control });
  const ran: string[] = [];
  const entry = (applies: NonNullable<CheckEntry["applies"]>): CheckEntry => ({
    name: "tc",
    run: async (_t, o) => (ran.push(`run ${o.seed}`), { name: "tc", status: "pass", line: "tc: ran", measured: { n: 1 } }),
    control: async () => (ran.push("control"), { name: "tc", status: "pass", line: "tc: control", measured: { n: 1 } }),
    applies,
  });

  it("skips with the entry's reason, asks once at the first seed, and never runs the check", async () => {
    ran.length = 0;
    const asked: (number | undefined)[] = [];
    const r = await runEntry(entry(async (_t, o) => (asked.push(o.seed), { skip: "does not apply: no text" })), t(), {});
    expect(r).toEqual({ name: "tc", status: "skip", line: "tc: does not apply: no text", measured: {} });
    expect(asked).toEqual([4]);
    expect(ran).toEqual([]);
  });

  it("runs every seed when it applies, and a control ignores applies", async () => {
    ran.length = 0;
    expect((await runEntry(entry(async () => true), t(), {})).status).toBe("pass");
    expect(ran).toEqual(["run 4", "run 5"]);
    ran.length = 0;
    const r = await runEntry(entry(async () => ({ skip: "no" })), t(true), {});
    expect(r.line).toBe("tc: control");
    expect(ran).toEqual(["control"]);
  });

  it("is crashed, never a silent skip, when applies throws", async () => {
    const r = await runEntry(entry(async () => Promise.reject(new Error("page died\nstack"))), t(), {});
    expect(r.status).toBe("crashed");
    expect(r.line).toBe("tc: could not tell whether it applies: page died");
  });
});

describe("setInk's ink source (check-fix (f) fix round 2)", () => {
  it("accepts text and picture, and throws on anything else rather than doing nothing", () => {
    expect(checkInkSource("text")).toBe("text");
    expect(checkInkSource("picture")).toBe("picture");
    for (const bad of ["Text", "pictures", "", null, 1]) expect(() => checkInkSource(bad), String(bad)).toThrow(/unknown ink source/);
  });
});

// A 3-seed gate run took about 160 s, over the 150 s an agent's shell allows, so a blind page wrote its own wrapper
// to run a part. The gate takes the part itself (`--checks`, `--seeds`) and says what a part left out.
describe("gate() runs a part: only the picked checks and seeds", () => {
  const partDir = path.join(REPO_ROOT, "out", "unit-gate-part");
  afterAll(() => rmSync(partDir, { recursive: true, force: true }));
  const fake = (name: string, ran: string[]): CheckEntry => ({
    name,
    run: async (_t, o) => (ran.push(`${name}@${o.seed}`), { name, status: "pass", line: `${name}: ok`, measured: { n: 1 } }),
    control: { skip: "x" },
  });

  it("picks checks by name in the registry's order, and refuses a name that is not a check", () => {
    expect(pickChecks(["relight", "render"]).map((c) => c.name)).toEqual(["render", "relight"]);
    expect(() => pickChecks(["relight", "glow"])).toThrow(UsageError);
    expect(() => pickChecks(["relight", "glow"])).toThrow(/glow is not a check; the checks are render, palette/);
    expect(() => pickChecks([])).toThrow(/names no check/);
    expect(pickChecks(CHECKS.map((c) => c.name))).toHaveLength(CHECKS.length);
  });

  it("runs only the picked checks at the picked seeds and names the part; a whole run names none", async () => {
    mkdirSync(partDir, { recursive: true });
    writeFileSync(path.join(partDir, "index.html"), "<!doctype html>");
    writeFileSync(
      path.join(partDir, "bar.json"),
      JSON.stringify({ id: "unit", reference: { shelfKey: "k", title: "t" }, palette: { ground: "--ground", ink: "--ink", accents: [] }, detail: 0.5, seeds: [1, 2, 3], laws: ["relief"], alive: { rests: "still" }, beats: [] }),
    );
    const ran: string[] = [];
    const checks = [fake("a", ran), fake("b", ran), fake("c", ran)];
    const part = await gate(partDir, { baseUrl: "http://unused", checks: ["c", "a"], seeds: [2] }, checks, async () => "parts: fake");
    expect(ran).toEqual(["a@2", "c@2"]);
    expect(part.results.map((r) => r.name)).toEqual(["a", "c"]);
    expect(part.verdict).toBe("passed");
    expect(part.subset).toBe("a, c (2 of 3 checks) at seed 2 of seeds 1, 2, 3");
    expect((await gate(partDir, { baseUrl: "http://unused", seeds: [1, 3] }, checks, async () => "parts: fake")).subset).toBe("at seeds 1, 3 of seeds 1, 2, 3");
    ran.length = 0;
    const whole = await gate(partDir, { baseUrl: "http://unused" }, checks, async () => "parts: fake");
    expect(ran).toHaveLength(9);
    expect(whole.subset).toBeNull();
    await expect(gate(partDir, { baseUrl: "http://unused", checks: ["d"] }, checks, async () => "parts: fake")).rejects.toThrow(/d is not a check; the checks are a, b, c/);
    // A caller that filters the registry by a name it no longer holds: no check, so no verdict.
    await expect(gate(partDir, { baseUrl: "http://unused" }, checks.filter((c) => c.name === "renamed"), async () => "parts: fake")).rejects.toThrow(/no check to run/);
  });
});

// The gate says "passed" only for what it measured. What a law may say is in unmeasured-sweep.test.ts; this is what the gate
// makes of a check's answer, whichever check it is.
describe("the gate never passes what nothing measured", () => {
  const pageDir = path.join(REPO_ROOT, "out", "unit-gate-unmeasured");
  const page = path.join(pageDir, "index.html");
  beforeAll(() => {
    mkdirSync(pageDir, { recursive: true });
    writeFileSync(page, "<!doctype html>");
  });
  afterAll(() => rmSync(pageDir, { recursive: true, force: true }));
  const says = (name: string, status: CheckResult["status"], measured: Record<string, number> = {}): CheckEntry => ({ name, run: async () => ({ name, status, line: `${name}: ok`, measured }), control: { skip: "x" } });
  const run = (...checks: CheckEntry[]) => gate(page, { baseUrl: "http://unused" }, checks, async () => "parts: fake");

  it.each([
    ["a value that is not a number", { std: 1, diff: NaN }, "a: not measured: diff is not a finite number; ok"],
    ["a value the page sent as null", { diff: null as unknown as number }, "a: not measured: diff is not a finite number; ok"],
    ["no number at all", {}, "a: not measured: the check gives no number; ok"],
  ])("a pass on %s is partial, and the line says what was not measured", async (_, measured, line) => {
    const r = await run(says("a", "pass", measured), says("b", "pass", { n: 1 }));
    expect(r.verdict).toBe("partial");
    expect(r.results.map((x) => x.status)).toEqual(["partial", "pass"]);
    expect(r.results[0]!.line).toBe(line);
  });
  it("keeps a pass with a 0, and a fail with a value that is not a number", async () => {
    expect((await run(says("a", "pass", { moved: 0 }))).verdict).toBe("passed");
    expect((await run(says("a", "fail", { diff: NaN }))).verdict).toBe("failed: 1");
  });
  it("says nothing was measured when every check was skipped, and passes when one of them was not", async () => {
    expect((await run(says("a", "skip"), says("b", "skip"))).verdict).toBe("nothing measured");
    expect((await run(says("a", "skip"), says("b", "pass", { n: 1 }))).verdict).toBe("passed");
  });
  it("a control nothing was read on is not quiet", async () => {
    const t = path.join(REPO_ROOT, "controls/spectral-drape");
    const r = await gate(t, { baseUrl: "http://unused" }, [says("a", "pass", { n: 1 })], async () => "parts: fake");
    expect(r.lines).toContain("control: nothing measured");
    expect(r.verdict).toBe("nothing measured");
  });
});

// Views (Phase 4 Task 3): a view is a named page query with its own laws. A per-view check runs once per view per seed.
describe("views: per-view checks run once per view", () => {
  const viewsDir = path.join(REPO_ROOT, "out", "unit-gate-views");
  afterAll(() => rmSync(viewsDir, { recursive: true, force: true }));
  const views = [{ name: "day", query: "mode=day", laws: ["relief" as const] }];
  const bar = { id: "unit", seeds: [1, 2], laws: ["falloff"], views } as unknown as BarConfig;
  const target = (): Target => ({ url: "http://x/p.html?m=n", bar, control: false });
  const seen: string[] = [];
  const entry = (name: string, perView: boolean, failIn: string[] = []): CheckEntry => ({
    name,
    ...(perView ? { perView: true as const } : {}),
    run: async (t, o) => {
      const v = t.view?.name ?? "default";
      seen.push(`${name}:${v}@${o.seed}:${t.url}:${(t.view?.laws ?? t.bar?.laws)?.join("+")}`);
      return { name, status: failIn.includes(v) ? "fail" : "pass", line: `${name}: ${v} ${failIn.includes(v) ? "bad" : "ok"}`, measured: { m: v === "day" ? 2 : 1 } };
    },
    control: { skip: "x" },
  });

  it("runs a per-view check views.length + 1 times per seed, with each view's url and laws, and another check once", async () => {
    seen.length = 0;
    await runEntry(entry("relight", true), target(), {});
    expect(seen).toEqual([
      "relight:default@1:http://x/p.html?m=n:falloff",
      "relight:day@1:http://x/p.html?mode=day:relief",
      "relight:default@2:http://x/p.html?m=n:falloff",
      "relight:day@2:http://x/p.html?mode=day:relief",
    ]);
    seen.length = 0;
    await runEntry(entry("render", false), target(), {});
    expect(seen).toEqual(["render:default@1:http://x/p.html?m=n:falloff", "render:default@2:http://x/p.html?m=n:falloff"]);
  });

  it("fails the check when the day view fails, names the view first in the line, and suffixes its measured keys", async () => {
    const r = await runEntry(entry("relight", true, ["day"]), target(), {});
    expect(r.status).toBe("fail");
    expect(r.line.startsWith("relight[day]: ")).toBe(true);
    expect(r.measured).toMatchObject({ m: 1, "m@1": 1, "m@2": 1, "m@1@day": 2, "m@2@day": 2 });
  });

  it("a view run alone is named and keyed, the non-per-view checks do not run, and an unknown view is a UsageError", async () => {
    seen.length = 0;
    const r = await runEntry(entry("relight", true), target(), { views: ["day"] });
    expect(seen.map((s) => s.split(":")[1])).toEqual(["day@1", "day@2"]);
    expect(r.line.startsWith("relight[day]: ")).toBe(true);
    seen.length = 0;
    const other = await runEntry(entry("render", false), target(), { views: ["day"] });
    expect(seen).toEqual([]);
    expect(other.status).toBe("skip");
    await expect(runEntry(entry("relight", true), target(), { views: ["night"] })).rejects.toThrow(UsageError);
  });

  it("gate() names a narrowed run in subset and refuses an unknown view, scheme or law", async () => {
    mkdirSync(viewsDir, { recursive: true });
    writeFileSync(path.join(viewsDir, "index.html"), "<!doctype html>");
    writeFileSync(
      path.join(viewsDir, "bar.json"),
      JSON.stringify({ id: "unit", reference: { shelfKey: "k", title: "t" }, palette: { ground: "--ground", ink: "--ink", accents: [] }, detail: 0.5, seeds: [1], laws: ["falloff"], alive: { rests: "still" }, beats: [], views }),
    );
    const run = (o: object) => gate(viewsDir, { baseUrl: "http://unused", ...o }, [entry("relight", true)], async () => "parts: fake");
    expect((await run({ views: ["day"] })).subset).toBe("view day of default, day");
    expect((await run({ laws: ["relief"] })).subset).toBe("laws relief of the page's declared laws");
    expect((await run({ schemes: ["light"] })).subset).toBe("scheme light of light, dark");
    expect((await run({})).subset).toBeNull();
    await expect(run({ views: ["night"] })).rejects.toThrow(UsageError);
    await expect(run({ views: ["night"] })).rejects.toThrow(/night is not a view; the views are default, day/);
    await expect(run({ schemes: ["sepia"] })).rejects.toThrow(UsageError);
    await expect(run({ laws: ["glow"] })).rejects.toThrow(UsageError);
  });

  it("hands relight's scheme runner the narrowed laws as `only` and only the narrowed schemes", async () => {
    const calls: { scheme: string; only: readonly string[] | undefined }[] = [];
    const fake = makeCheck(async (_t, _o, scheme, only) => (calls.push({ scheme, only }), { scheme, status: "pass", line: "ok", measured: {} }));
    await fake(target(), { laws: ["relief"], schemes: ["light"] });
    expect(calls).toEqual([{ scheme: "light", only: ["relief"] }]);
    calls.length = 0;
    await fake(target(), {});
    expect(calls).toEqual([{ scheme: "light", only: undefined }, { scheme: "dark", only: undefined }]);
  });
});

// Task 40 (spec 39): `kitOnly` in bar.json, and the tenth check, `parts`, which only a kit-only bar runs.
describe("kitOnly and the parts check", () => {
  const kitDir = path.join(REPO_ROOT, "out", "unit-gate-kit-only");
  afterAll(() => rmSync(kitDir, { recursive: true, force: true }));
  const bar = { id: "unit", reference: { shelfKey: "k", title: "t" }, palette: { ground: "--ground", ink: "--ink", accents: [] }, detail: 0.5, seeds: [1], laws: ["relief"], alive: { rests: "still" }, beats: [] };
  const write = (extra: Record<string, unknown>) => {
    mkdirSync(kitDir, { recursive: true });
    writeFileSync(path.join(kitDir, "bar.json"), JSON.stringify({ ...bar, ...extra }));
    return kitDir;
  };

  it("loadBar takes kitOnly true or false, and rejects anything else with the field's name", () => {
    expect(loadBar(write({ kitOnly: true })).kitOnly).toBe(true);
    expect(loadBar(write({ kitOnly: false })).kitOnly).toBe(false);
    expect(loadBar(write({})).kitOnly).toBeUndefined();
    expect(() => loadBar(write({ kitOnly: "yes" }))).toThrow(/bar\.json: kitOnly must be true or false/);
    expect(() => loadBar(write({ kitOnly: 1 }))).toThrow(/kitOnly/);
  });

  it("CHECKS has eleven entries, export last (Phase 5 Task 6)", () => {
    expect(CHECKS.map((c) => c.name)).toEqual(["render", "palette", "banding-grain", "still", "hygiene", "relight", "detail", "text-contrast", "flash", "parts", "export"]);
  });

  it("parts skips a bar without kitOnly, a bar with it false, and a bare page; a control skips too", async () => {
    const parts = CHECKS.find((c) => c.name === "parts")!;
    const t = (b: Partial<BarConfig> | null, control = false): Target => ({ url: "http://x/p.html", bar: b === null ? null : ({ ...bar, ...b } as unknown as BarConfig), control });
    for (const target of [t({}), t({ kitOnly: false }), t(null)]) {
      expect(await parts.applies!(target, {})).toEqual({ skip: "the bar does not set kitOnly" });
    }
    expect(await parts.applies!(t({ kitOnly: true }), {})).toBe(true);
    expect(parts.control).toEqual({ skip: expect.any(String) });
    const r = await runEntry(parts, t({}), {});
    expect(r).toEqual({ name: "parts", status: "skip", line: "parts: the bar does not set kitOnly", measured: {} });
  });
});
