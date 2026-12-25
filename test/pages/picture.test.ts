// materials.picture (Phase 5 Task 4): a surface shaded from a colour, a normal and a roughness picture by the kit's own
// lights. The relight check must find it (relief and highlight) and pass both: moving the key changes its shading where
// the normal picture has bumps. The page is test/pages/picture.html.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CHECKS, gate } from "../../src/checks/gate.ts";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
import { threshold } from "../../src/checks/threshold.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { lawStatus } from "../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

describe("materials.picture", () => {
  it("picture passes relight", async () => {
    const relightOnly = CHECKS.filter((c) => c.name === "relight");
    const r = await gate(path.join(ROOT, "test/pages/picture.html"), { baseUrl: server.url }, relightOnly);
    const relight = r.results[0]!;
    expect(relight.status, r.lines.join("\n")).toBe("pass");
    expect(lawStatus(relight, "relief"), relight.line).toBe("pass");
    expect(lawStatus(relight, "highlight"), relight.line).toBe("pass");
    // The sheet is flat: the relief law read the picture's own slope.
    expect(relight.measured["relief.heightRange.light"]).toBe(0);
    expect(relight.measured["relief.pictureSlope.light"]).toBeGreaterThan(threshold("relight.minPictureSlope", null));
  });

  it("the page's picture material is the kit's (parts reports materials.picture)", async () => {
    const h = await openPage(`${server.url}/test/pages/picture.html`, { dpr: 1, width: 400, height: 400, t: 0 });
    try {
      const parts = await h.hook<{ materials: { id: string; from: string | null }[] }>("__paint.parts()");
      expect(parts.materials.map((m) => [m.id, m.from])).toEqual([["picture", "materials.picture"]]);
    } finally {
      await h.close();
    }
  });
});
