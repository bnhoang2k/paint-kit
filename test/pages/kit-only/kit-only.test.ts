// The parts check (src/checks/parts.ts; Phase 4 Task 40, spec 39: "A bar with `kitOnly: true` fails its gate when any
// part is custom") on test/pages/kit-only (notes.md), each row one page at seed 1 through the gate's own runEntry:
//   the kit-only page passes parts and names its kit parts;
//   test/faults/parts-custom-material (a material the page writes) fails, and its line names the material;
//   test/faults/parts-spread-light ({ ...lights.key(...) }, a kit key spread into a new object) fails, and its line
//   names the light;
//   a bar without kitOnly (bar 02) skips with the reason.
// The fault folders run at seeds 1 to 3 in test/pages/faults.test.ts too.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/kit-only/kit-only.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECKS, runEntry } from "../../../src/checks/gate.ts";
import { resolveTarget } from "../../../src/checks/target.ts";
import { closeBrowsers } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const parts = CHECKS.find((c) => c.name === "parts")!;

async function partsOn(rel: string) {
  const r = await runEntry(parts, resolveTarget(path.join(ROOT, rel), { seeds: [1] }, server.url), {});
  console.log(`${rel}: ${r.status} | ${r.line} | ${JSON.stringify(r.measured)}`);
  return r;
}

describe("the parts check", () => {
  it("the kit-only page passes and names its kit parts", async () => {
    const r = await partsOn("test/pages/kit-only");
    expect(r.status, r.line).toBe("pass");
    expect(r.line).toBe("parts: every part is from the kit: fields.sheet, materials.paper, lights.key, lights.ambient");
  });

  it("a page-written material fails and is named", async () => {
    const r = await partsOn("test/faults/parts-custom-material");
    expect(r.status, r.line).toBe("fail");
    expect(r.line).toBe("parts: the bar sets kitOnly, but 1 part is custom: material ownpaper (slot 0, declares relief)");
  });

  it("a spread kit key fails and is named", async () => {
    const r = await partsOn("test/faults/parts-spread-light");
    expect(r.status, r.line).toBe("fail");
    expect(r.line).toBe("parts: the bar sets kitOnly, but 1 part is custom: light key (index 0)");
  });

  it("a bar without kitOnly (bar 02) skips with the reason", async () => {
    const r = await partsOn("bars/02-denim-zip");
    expect(r).toEqual({ name: "parts", status: "skip", line: "parts: the bar does not set kitOnly", measured: {} });
  });
});
