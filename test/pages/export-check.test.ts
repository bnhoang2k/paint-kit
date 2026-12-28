// What the export check does off its usual ground, through the gate. That every swatch passes it at every seed is held by
// swatches.test.ts, and the planted faults that must fail it are rows in faults.test.ts.
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { gate } from "../../src/checks/gate.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
afterAll(closeBrowsers);

describe("the export check", () => {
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
