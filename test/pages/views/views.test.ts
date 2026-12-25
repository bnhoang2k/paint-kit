// Views in bar.json (Phase 4 Task 3), on test/pages/views: a lamp page whose `?mode=day` view swaps the lamp for a
// key light. The gate reads relight, text-contrast and banding-grain once per view, and relight reads each view's own
// laws. Run alone: npx vitest run -c vitest.pages.config.ts test/pages/views/views.test.ts
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gate } from "../../../src/checks/gate.ts";
import { closeBrowsers, openPage } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { cellFor, makeSheet } from "../../../src/checks/sheet.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const PAGE = path.join(ROOT, "test/pages/views");
let server: { url: string; close(): Promise<void> };
const scratch = mkdtempSync(path.join(tmpdir(), "paint-kit-views-"));

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
  rmSync(scratch, { recursive: true, force: true });
});

const run = (checks: string[], extra: object = {}) => gate(PAGE, { baseUrl: server.url, seeds: [1], checks, ...extra });
const keys = (r: Awaited<ReturnType<typeof run>>, name: string) => Object.keys(r.results.find((c) => c.name === name)!.measured);

describe("views in bar.json", () => {
  it("the day view's laws are read: relief on the key in the day view, falloff in the default view", async () => {
    const r = await run(["relight"]);
    console.log(r.lines.join("\n"));
    const k = keys(r, "relight");
    // The default view reads relief and falloff on the lamp.
    expect(k).toContain("relief.diff.light");
    expect(k).toContain("falloff.rms.light");
    // The day view reads relief on the key and no falloff: its measured keys carry `@day`.
    expect(k).toContain("relief.diff.light@day");
    expect(k.some((x) => x.startsWith("falloff.") && x.endsWith("@day"))).toBe(false);
  });

  it("text-contrast and banding-grain run in each view", async () => {
    const r = await run(["text-contrast", "banding-grain"]);
    console.log(r.lines.join("\n"));
    for (const name of ["text-contrast", "banding-grain"]) {
      const k = keys(r, name);
      // Each ran in both views and made a real reading; this lab page's look is not held to a pass (see notes.md).
      expect(r.results.find((c) => c.name === name)!.status, r.lines.join("\n")).not.toBe("skip");
      expect(k.some((x) => !x.includes("@")), `${name} default keys`).toBe(true);
      expect(k.some((x) => x.endsWith("@day")), `${name} day keys`).toBe(true);
    }
  });

  it("--views, --schemes and --laws narrow relight and say so", async () => {
    const r = await run(["relight"], { views: ["day"], schemes: ["light"], laws: ["relief"] });
    console.log(r.lines.join("\n"));
    const k = keys(r, "relight");
    expect(k).toContain("relief.diff.light@day");
    expect(k.some((x) => x.startsWith("falloff.") || x.endsWith(".dark") || x.endsWith(".dark@day"))).toBe(false);
    expect(k.some((x) => !x.endsWith("@day"))).toBe(false);
    expect(r.results[0]!.line.startsWith("relight[day]: ")).toBe(true);
    expect(r.subset).toMatch(/view day/);
    expect(r.subset).toMatch(/scheme light/);
    expect(r.subset).toMatch(/laws relief/);
  });

  it("sheet --view day draws the day page: its first cell differs from the default sheet's", async () => {
    const plain = path.join(scratch, "default.png");
    const day = path.join(scratch, "day.png");
    await makeSheet(PAGE, plain, { baseUrl: server.url });
    await makeSheet(PAGE, day, { baseUrl: server.url, view: "day" });
    const { w, h } = cellFor({ width: 960, height: 600 });
    // The first cell sits under its 22 px label. Decode each PNG in a blank page and compare that cell's pixels.
    const page = await openPage("about:blank", { dpr: 1, width: 400, height: 300 });
    try {
      const diff = await page.hook<number>(`(async () => {
        const load = async (b64) => { const i = new Image(); i.src = "data:image/png;base64," + b64; await i.decode(); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const g = c.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 22, ${w}, ${h}).data; };
        const a = await load(${JSON.stringify(readFileSync(plain).toString("base64"))});
        const b = await load(${JSON.stringify(readFileSync(day).toString("base64"))});
        let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
        return s / a.length / 255;
      })()`);
      console.log(`first cell mean difference ${diff}`);
      expect(diff).toBeGreaterThan(0.01);
    } finally {
      await page.close();
    }
  }, 120_000);
});
