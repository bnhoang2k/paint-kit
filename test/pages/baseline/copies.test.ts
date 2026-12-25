// Each frozen copy of a kept bar (taken at the Phase 4 base commit) opens, loads its engine and draws a frame at seed 1.
// The copies are the pages test/pages/frame-baseline.test.ts frames, so a copy that does not draw would make every
// comparison against it meaningless. One test per bar, each well under 120 s.
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { closeBrowsers, openPage } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const HERE = path.relative(ROOT, import.meta.dirname).split(path.sep).join("/");
const BARS = fs.readdirSync(import.meta.dirname, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await closeBrowsers();
  await server?.close();
});

it("there are ten frozen copies, each with an index.html and a bar.json and no gate.test.ts", () => {
  expect(BARS).toHaveLength(10);
  for (const b of BARS) {
    expect(fs.existsSync(path.join(import.meta.dirname, b, "index.html"))).toBe(true);
    expect(fs.existsSync(path.join(import.meta.dirname, b, "bar.json"))).toBe(true);
    expect(fs.existsSync(path.join(import.meta.dirname, b, "gate.test.ts"))).toBe(false);
  }
});

for (const bar of BARS)
  it(`${bar}: the frozen copy opens, loads its engine and draws a frame at seed 1`, async () => {
    const j = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, bar, "bar.json"), "utf8")) as { view?: { width: number; height: number }; query?: string };
    const h = await openPage(`${server.url}/${HERE}/${bar}/index.html${j.query ? `?${j.query}` : ""}`, { dpr: 1, ...(j.view ?? { width: 960, height: 600 }), t: 2, seed: 1 });
    const f = await h.shot();
    const ready = await h.hook<boolean>("window.__paint?.ready === true");
    const errors = [...h.errors];
    await h.close();
    expect(f.w).toBeGreaterThan(0);
    expect(ready).toBe(true); // openPage does not throw when window.__paint never appears, so ask for it
    expect(errors).toEqual([]);
  });
