// Phase 5 Task 6: swatches/00-plain passes the export check at every seed, through the gate (the planted faults that must fail
// it are the rows in faults.test.ts). One test per seed keeps each under the page suite's guard.
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { gate } from "../../src/checks/gate.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
afterAll(closeBrowsers);

describe("the export check on swatches/00-plain", () => {
  it.each([1, 2, 3])("passes at seed %i", async (seed) => {
    const r = await gate(path.join(ROOT, "swatches/00-plain"), { checks: ["export"], seeds: [seed] });
    expect(r.verdict, r.lines.join("\n")).toBe("passed");
    expect(r.lines.some((l) => l.includes("export pass"))).toBe(true);
  });

  // A swatch under a perspective camera is not rebuilt by the relit page (default ortho only): PARTIAL, with the reason.
  it("a swatch with a perspective camera is PARTIAL with a line that says why", async () => {
    const r = await gate(path.join(ROOT, "test/pages/export-partial-camera"), { checks: ["export"], seeds: [1] });
    expect(r.results[0]!.status, r.lines.join("\n")).toBe("partial");
    expect(r.results[0]!.line).toMatch(/camera is .*not the default ortho one/);
  });

  it("is skipped on a bar that is not a swatch", async () => {
    const r = await gate(path.join(ROOT, "bars/01-lamp-on-paper"), { checks: ["export"], seeds: [1] });
    expect(r.results[0]!.status).toBe("skip");
    expect(r.results[0]!.line).toContain("not a swatch");
  });
});
