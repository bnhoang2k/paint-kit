// Named page tokens (Phase 4 Task 2, part B): the palette check's S3 (every token, named ones too, goes to a far colour at once)
// must move the frame of a page whose sky reads its colours from named tokens, and must catch a sky that keeps its first reading.
//   test/pages/artist-sky.html (honest): 88.4 percent of the frame moves (seed 1, light, 960x600)
//   test/faults/palette-named-stale (engine fault 'artist-sky-stale': the sky keeps the colours of its first resolve; a sky-only
//     page, the artist sky over a plain matte whose colour is the ground, so the stale sky is most of the frame): 37.2 percent moves (the matte, which follows the ground; the stale dome does not), under 0.493. With the fault flag taken out of the page the same page reads 86.0 percent and passes
// palette.moveShare is 0.493. The fault's moved share was read before this test asserted it (the line above).
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECKS, gate } from "../../src/checks/gate.ts";
import { closeBrowsers } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const PALETTE = CHECKS.filter((c) => c.name === "palette");
const palette = async (rel: string) => {
  const r = await gate(path.join(ROOT, rel), { baseUrl: server.url }, PALETTE);
  const res = r.results.find((c) => c.name === "palette")!;
  console.log(`PALETTE-NAMED ${rel}: ${res.status} ${res.line} ${JSON.stringify(res.measured)}`);
  return res;
};

describe("the palette check on named tokens", () => {
  it("passes test/pages/artist-sky.html: the sky follows the named tokens", async () => {
    const res = await palette("test/pages/artist-sky.html");
    expect(res.status, res.line).toBe("pass");
  }, 120_000);

  it("fails S3 on palette-named-stale: the sky keeps its first colours", async () => {
    const res = await palette("test/faults/palette-named-stale/index.html");
    expect(res.status, res.line).toBe("fail");
    expect(res.line).toMatch(/the frame ignores the page's tokens/);
    expect(res.measured["movedShare"]).toBeLessThan(0.493);
  }, 120_000);
});
