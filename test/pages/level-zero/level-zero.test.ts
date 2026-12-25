// A light at level 0 declares nothing (Phase 4 Task 4), on test/pages/level-zero: light 0 is a key at level 0, light 1
// a lit lamp. Run alone: npx vitest run -c vitest.pages.config.ts test/pages/level-zero/level-zero.test.ts
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gate } from "../../../src/checks/gate.ts";
import { closeBrowsers, openPage } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { lawLine, lawStatus } from "../../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const PAGE = path.join(ROOT, "test/pages/level-zero");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const run = (extra: object = {}) => gate(PAGE, { baseUrl: server.url, seeds: [1], checks: ["relight"], schemes: ["light"], laws: ["relief"], ...extra });

describe("a light at level 0 declares nothing", () => {
  it("relief reads the lamp when the only key is at level 0", async () => {
    const r = await run({ views: ["default"] });
    console.log(r.lines.join("\n"));
    expect(lawStatus(r.results[0]!, "relief"), r.results[0]!.line).toBe("pass");
    expect(lawLine(r.results[0]!, "relief")).toMatch(/moving lamp 1 changes/);
    expect(Object.keys(r.results[0]!.measured)).toContain("relief.diff.light");
  });

  it("__paint.laws() lists falloff and not the key's relief twice", async () => {
    const h = await openPage(`${server.url}/test/pages/level-zero/index.html?seed=1`);
    try {
      const laws = await h.hook<string[]>("__paint.laws()");
      // The key declares relief and shadow; at level 0 it declares neither (shadow is declared by nothing else).
      expect([...laws].sort()).toEqual(["falloff", "relief"]);
      expect(laws).not.toContain("shadow");
      // The key is light 0 at level 0; the lamp is light 1. The hook reports the level as drawn now, and what each
      // light declares in `laws`.
      const lights = await h.hook<{ id: string; level?: number; laws: string[] }[]>("__paint.lights()");
      expect(lights[0]).toMatchObject({ id: "key", level: 0 });
      expect(lights[0]!.laws).toContain("shadow");
      expect(lights[1]).toMatchObject({ id: "lamp", level: 0.1 });
    } finally {
      await h.close();
    }
    const lit = await openPage(`${server.url}/test/pages/level-zero/index.html?seed=1&key=0.5`);
    try {
      expect(await lit.hook<string[]>("__paint.laws()")).toContain("shadow");
      expect((await lit.hook<{ level?: number }[]>("__paint.lights()"))[0]!.level).toBe(0.5);
    } finally {
      await lit.close();
    }
  });

  it("in the lit view relief reads the key", async () => {
    const r = await run({ views: ["lit"] });
    console.log(r.lines.join("\n"));
    expect(lawStatus(r.results[0]!, "relief"), r.results[0]!.line).toBe("pass");
    expect(lawLine(r.results[0]!, "relief")).toMatch(/moving key 0 changes/);
    expect(Object.keys(r.results[0]!.measured)).toContain("relief.diff.light@lit");
  });
});
