// The command that picks page tests for a small change (scripts/pick-tests.ts): what counts as near a change, and how the
// time is spent.
import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CORE, near, notRun, pick } from "../../scripts/pick-tests.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const row = (file: string, name = "", text = "", pages = "") => ({ file, row: name, text, pages });

describe("near: how close a page test is to a changed file", () => {
  it("a changed test file, a bar's own gate, and a row that names the changed page or fixture are nearest", () => {
    expect(near("test/pages/glass.test.ts", row("test/pages/glass.test.ts"))).toBe(4);
    expect(near("bars/05-pool-light/index.html", row("bars/05-pool-light/gate.test.ts"))).toBe(4);
    expect(near("bars/05-pool-light/index.html", row("bars/06-glimmer/gate.test.ts"))).toBe(0);
    const faults = `const F = [["footprint-none", "relight"], ["ghost", "render"]];`;
    expect(near("test/faults/footprint-none/fault.json", row("test/pages/faults.test.ts", "faults > footprint-none fails relight (footprint) at seed 1", faults))).toBe(4);
    expect(near("swatches/wood/index.html", row("test/pages/swatches.test.ts", "swatches/wood > passes detail at seed 1"))).toBe(4);
    expect(near("swatches/wood/index.html", row("test/pages/swatches.test.ts", "swatches/linen > passes detail at seed 1"))).toBe(0);
  });

  it("a test that opens the changed page comes next, and one in the same folder is not near for that alone", () => {
    expect(near("test/pages/glass.html", row("test/pages/glass-grain.test.ts", "grain", `open("/test/pages/glass.html")`))).toBe(3);
    expect(near("test/pages/glass.html", row("test/pages/water.test.ts", "x", `open("/test/pages/water.html")`))).toBe(0);
  });

  it("a source file is near the tests named after it, then the rows that say its name, then the pages that use that part", () => {
    expect(near("src/engine/materials/glass.ts", row("test/pages/glass-grain.test.ts"))).toBe(3);
    expect(near("src/checks/laws/footprint.ts", row("test/pages/faults.test.ts", "footprint-none fails relight"))).toBe(2);
    expect(near("src/engine/materials/glass.ts", row("test/pages/hold.test.ts", "holds", "", "materials.glass({})"))).toBe(1);
    expect(near("src/engine/fields/reaction-diffusion.ts", row("test/pages/grown.test.ts", "x", "", "fields.reactionDiffusion()"))).toBe(1);
    // A part of a word is not the name.
    expect(near("src/engine/sea.ts", row("test/pages/seam.test.ts", "the seam holds"))).toBe(0);
    expect(near("src/engine/materials/glass.ts", row("test/pages/hold.test.ts", "holds", "", "materials.glassy()"))).toBe(0);
  });

  it("a file no page can show is near nothing", () => {
    expect(near("README.md", row("test/pages/readme.test.ts", "readme"))).toBe(0);
    expect(near("test/unit/glass.test.ts", row("test/pages/glass.test.ts"))).toBe(0);
  });
});

describe("pick: how the time is spent", () => {
  const r = (name: string, n: number, seconds: number, file = "f") => ({ file, row: name, near: n, seconds });

  it("takes the nearest first, the quickest of the same distance first, and leaves what does not fit", () => {
    const { taken, sum, of, ofSum } = pick([r("far", 1, 5), r("slow", 3, 90), r("quick", 3, 10), r("not", 0, 1), r("mid", 2, 30)], 60, 1);
    expect(taken.map((t) => t.row)).toEqual(["quick", "mid", "far"]);
    expect([sum, of, ofSum]).toEqual([45, 4, 135]);
  });

  it("gives each file the time of one worker, and all of them the time of every worker", () => {
    const rows = [r("a1", 3, 40, "a"), r("a2", 3, 50, "a"), r("b1", 2, 50, "b"), r("c1", 1, 50, "c")];
    expect(pick(rows, 60, 2).taken.map((t) => t.row)).toEqual(["a1", "b1"]);
    expect(pick(rows, 60, 3).taken.map((t) => t.row)).toEqual(["a1", "b1", "c1"]);
  });

  it("takes the nearest even when it alone is over the time, so a change is never left without a test", () => {
    expect(pick([r("only", 3, 200), r("next", 1, 5)], 60, 3).taken.map((t) => t.row)).toEqual(["only"]);
  });
});

it("a picked test that did not run is named: vitest passes when a name matches no test", () => {
  const taken = [{ file: "a", row: "x > one" }, { file: "a", row: "x > gone" }];
  expect(notRun(taken, [{ file: "a", name: "x > one", seconds: 1 }, { file: "b", name: "x > gone", seconds: 1 }])).toEqual([taken[1]]);
});

it("the tests for a change that no test is named after exist", () => {
  for (const f of CORE) expect(existsSync(path.join(ROOT, f)), f).toBe(true);
});
