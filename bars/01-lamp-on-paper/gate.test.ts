// Bar 01's gate: every check that applies passes at the bar's seeds. Run alone:
// npx vitest run -c vitest.pages.config.ts bars/01-lamp-on-paper/gate.test.ts
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHECKS, gate, type GateOpts } from "../../src/checks/gate.ts";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { seedsToRun } from "../../test/pages/seeds.ts";

afterAll(async () => {
  await closeBrowsers();
});

describe("01-lamp-on-paper", () => {
  // The checks at three seeds and two views in a software-WebGL browser: minutes, not seconds.
  // One test per seed, view and check group (Task 2e split by seed and view, Task 14 by view, Task 29 fix 1 by group), so
  // no row nears the 120 s limit. Task 29's halo law added frames to relight, and the default-view rows had grown to 104
  // to 112 s. GateOpts splits a row by `checks`, and `relight` by `schemes`. A part run's verdict is "passed" and its
  // subset names what it left out. The first group is every check no other group names, so a new check joins it by itself
  // (`parts` and `export` skip on this bar), and the relight rows name both schemes, so the rows together cover the gate at every seed and view (the
  // day view runs only the per-view checks, so one row).
  // Timings per row on SwiftShader, from `pnpm test:pages:steps` (the same at seeds 1 to 3, within 3 s): render, palette,
  // still, hygiene, detail, flash 65 to 67 s (the slowest; was 104 to 112 s for the whole default view); banding-grain,
  // text-contrast 10 to 12 s; relight light scheme 16 s; relight dark scheme 17 s; day view 34 to 38 s.
  const REST = CHECKS.map((c) => c.name).filter((n) => !["banding-grain", "text-contrast", "relight"].includes(n));
  const GROUPS: { name: string; opts: GateOpts }[] = [
    { name: "every other check", opts: { checks: REST } },
    { name: "banding-grain, text-contrast", opts: { checks: ["banding-grain", "text-contrast"] } },
    { name: "relight, light scheme", opts: { checks: ["relight"], schemes: ["light"] } },
    { name: "relight, dark scheme", opts: { checks: ["relight"], schemes: ["dark"] } },
  ];
  for (const seed of seedsToRun()) {
    for (const g of GROUPS)
      it(`01-lamp-on-paper gate passes at seed ${seed}, view default, ${g.name}`, async () => {
        const r = await gate(path.resolve(import.meta.dirname), { seeds: [seed], views: ["default"], ...g.opts });
        console.log(r.lines.join("\n"));
        expect(r.verdict, r.lines.join("\n")).toBe("passed");
      });
    it(`01-lamp-on-paper gate passes at seed ${seed}, view day`, async () => {
      const r = await gate(path.resolve(import.meta.dirname), { seeds: [seed], views: ["day"] });
      console.log(r.lines.join("\n"));
      expect(r.verdict, r.lines.join("\n")).toBe("passed");
    });
  }

  // The halo keeps its program while the lamp moves (Task 29 ruling 5). The frame loop makes a fresh lights.lamp(...) at
  // each new x; the bulb's place is a uniform (lamp.ts `u_$_at`, and `haloAt` for the planted fault), so no frame of a
  // slide compiles a program. The counter is the engine's own: `__paint.stats().compiles` counts the shade pass's
  // compiles, the program a change of lights would rebuild. stats() draws one frame to read the canvas, so the slide's
  // own frames are the frame count's change less that one. A plant that bakes the bulb's place into the halo's GLSL
  // text turned this row red (task-29-report.md).
  it("night: the lamp sliding along the rail for 10 frames or more compiles no new program", async () => {
    const server = await serveRoot(path.resolve(import.meta.dirname, "../.."));
    try {
      const h = await openPage(`${server.url}/bars/01-lamp-on-paper/`, { width: 960, height: 600, dpr: 1 });
      try {
        type Info = { frames: number; compiles: number };
        const info = () => h.hook<Info>("(({ frames, compiles }) => ({ frames, compiles }))(__paint.stats())");
        const lampX = () => h.hook<number>("__paint.lights()[0].props.at[0]");
        expect(await h.hook<string>("document.documentElement.dataset.mode")).toBe("night");
        expect(await h.hook<unknown>("__paint.lights()[0].props.scatter"), "the night lamp has no halo").toBe(1);
        // Rest, then sweep the pointer across the rail: 12 moves of 30 px, 50 ms apart.
        await h.page.mouse.move(300, 300);
        await h.page.waitForTimeout(500);
        const before = await info();
        const xs = new Set<number>([await lampX()]);
        for (let i = 1; i <= 12; i++) {
          await h.page.mouse.move(300 + 30 * i, 300);
          await h.page.waitForTimeout(50);
          xs.add(await lampX());
        }
        await h.page.waitForTimeout(300);
        const after = await info();
        const frames = after.frames - before.frames - 1;
        console.log(`01-lamp-on-paper night slide: ${frames} frames, ${xs.size} lamp places, compiles ${before.compiles} -> ${after.compiles}`);
        expect(frames, "the slide drew under 10 frames").toBeGreaterThanOrEqual(10);
        expect(xs.size, "the lamp took under 10 places").toBeGreaterThanOrEqual(10);
        expect(after.compiles, "a frame of the slide compiled a program").toBe(before.compiles);
        expect(h.errors).toEqual([]);
      } finally {
        await h.close();
      }
    } finally {
      await server.close();
    }
  });

  // The hold beat (review I1): a drag on the capsule slides the lamp and never switches day and night; a still
  // hold of the same length does. 1 s is more than twice the hold time, so a missed cancel cannot hide.
  it("a 1 s drag on the capsule keeps night; a still 1 s hold switches to day", async () => {
    const server = await serveRoot(path.resolve(import.meta.dirname, "../.."));
    try {
      const h = await openPage(`${server.url}/bars/01-lamp-on-paper/`, { width: 960, height: 600, dpr: 1 });
      try {
        const mode = () => h.hook<string>("document.documentElement.dataset.mode");
        const centre = async () => {
          const b = (await h.page.locator(".capsule").boundingBox())!;
          return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
        };
        expect(await mode()).toBe("night");

        // Drag: 10 moves of 20 px, 100 ms apart, with the button held.
        let p = await centre();
        await h.page.mouse.move(p.x, p.y);
        await h.page.mouse.down();
        for (let i = 1; i <= 10; i++) {
          await h.page.mouse.move(p.x - 20 * i, p.y);
          await h.page.waitForTimeout(100);
        }
        await h.page.mouse.up();
        await h.page.waitForTimeout(300);
        expect(await mode(), "a drag switched day and night").toBe("night");

        // Still hold: 1 s with no movement.
        await h.page.waitForTimeout(500);
        p = await centre();
        await h.page.mouse.move(p.x, p.y);
        await h.page.waitForTimeout(300);
        await h.page.mouse.down();
        await h.page.waitForTimeout(1000);
        await h.page.mouse.up();
        expect(await mode(), "a still hold did not switch").toBe("day");
        expect(h.errors).toEqual([]);
      } finally {
        await h.close();
      }
    } finally {
      await server.close();
    }
  });
});
