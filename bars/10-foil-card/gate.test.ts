// Bar 10's gate: every check that applies passes at the bar's seeds; the pointer tilts the card and a leave eases it
// back, and it turns the key toward the pointer (the job both). Run alone:
// npx vitest run -c vitest.pages.config.ts bars/10-foil-card/gate.test.ts
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CHECKS, gate } from "../../src/checks/gate.ts";
import { closeBrowsers, openPage, type PageHandle } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { lawLine, partText, partsAt } from "../../test/verdict.ts";
import { seedsToRun } from "../../test/pages/seeds.ts";

afterAll(async () => {
  await closeBrowsers();
});

const ROOT = path.resolve(import.meta.dirname, "../..");
// The page's tilt (index.html TILT): max 8 degrees (the owner, look review), eased with tau 0.1 s.
const MAX = 8;

async function withPage(query: string, fn: (h: PageHandle) => Promise<void>, initScript?: string) {
  const server = await serveRoot(ROOT);
  try {
    const h = await openPage(`${server.url}/bars/10-foil-card/${query}`, { width: 960, height: 600, dpr: 1, ...(initScript ? { initScript } : {}) });
    try {
      await fn(h);
    } finally {
      await h.close();
    }
  } finally {
    await server.close();
  }
}

/** Tips the card fully right, fires `leave` in the page, then reads the tilt about the vertical axis once per frame. */
async function leaveTrace(h: PageHandle, leave: string): Promise<{ before: number; trace: number[] }> {
  await h.page.mouse.move(959, 300, { steps: 4 });
  await h.page.waitForFunction(`window.__paint.tilt()[0] > ${0.95 * MAX}`, undefined, { timeout: 20_000 });
  const before = (await h.hook<[number, number]>("__paint.tilt()"))[0];
  const trace = await h.hook<number[]>(`new Promise((done) => {
    ${leave};
    const out = [];
    const step = () => { out.push(window.__paint.tilt()[0]); out.length < 40 ? requestAnimationFrame(step) : done(out); };
    requestAnimationFrame(step);
  })`);
  return { before, trace };
}

/** An eased return: the first frame after the leave still holds most of the tilt, it never rises, and it falls toward 0. */
function expectEased(r: { before: number; trace: number[] }, what: string) {
  console.log(`${what}: before ${r.before.toFixed(2)}, after ${r.trace.slice(0, 8).map((v) => v.toFixed(2)).join(", ")} ... ${r.trace.at(-1)!.toFixed(2)}`);
  expect(r.trace[0]!, `${what}: the tilt snapped to rest`).toBeGreaterThan(0.5 * r.before);
  for (let i = 1; i < r.trace.length; i++) expect(r.trace[i]!, `${what}: the tilt rose after the leave`).toBeLessThanOrEqual(r.trace[i - 1]! + 1e-9);
  expect(r.trace.at(-1)!, `${what}: the tilt did not ease toward rest`).toBeLessThan(0.25 * r.before);
}

describe("10-foil-card", () => {
  // The checks at three seeds in a software-WebGL browser: minutes, not seconds. One test per seed and check group
  // (bar 07's split), and relight per scheme (with the reflect law one scheme reads in about 57 s), so each stays under
  // the 120 s every page test must keep. The checks do not read each other, so the tests of a seed together assert what
  // one gate at that seed asserts: every check that applies passes, but for the one PARTIAL below.
  const GROUPS: [string, (n: string) => boolean][] = [
    ["detail", (n) => n === "detail"],
    ["the other checks", (n) => n !== "relight" && n !== "detail"],
  ];
  for (const seed of seedsToRun())
    for (const [label, pick] of GROUPS)
      it(`10-foil-card ${label} pass at seed ${seed}`, async () => {
        const r = await gate(path.resolve(import.meta.dirname), { seeds: [seed] }, CHECKS.filter((c) => pick(c.name)));
        console.log(r.lines.join("\n"));
        expect(r.verdict, r.lines.join("\n")).toBe("passed");
      });

  // relight: every law passes but reflect, which reads PARTIAL, the only PARTIAL allowed (bar 12's pattern; a partial law
  // makes relight and the gate partial, src/checks/relight.ts checkScheme and src/checks/gate.ts). The reflect law's (a)
  // is "not measurable here" (the owner's call of 2026-11-30, "Measure only if fits"; notes.md, "Studio readings"): the panel's image,
  // grown by 2 sigma, does not fit either glossy slot along the move. The varnished face is a ring whose hole (the art
  // window) lies on the image's path. The fit's shape is the read set (reflect.ts header), so the window's pixels that
  // (a) leaves out (ink, or over the finish's shoulder) are holes on the image's path too; the image is also longer
  // along the move than the 180 px window. Its (d) is partial by design (one glossy slot per material). (b) and (c)
  // pass. A face that loses its mirror (varnish and ink) fails (a) before the fit's partial: a planted red, Task 33 fix 1.
  // The varnished face's reflection (reflect.sum1, per column, at the first law tilt) must not fall to ink's alone. Gap
  // rule (driver, 2026-11-30, after Task 33 fix round 1): the geometric mean of the weakest honest reading at seeds 1-3 and
  // the strongest with the varnish's mirror planted at 0 (paper.ts `m.mirror = 0.0`). Light: honest 0.00146 to 0.00209,
  // planted 0.0000722 to 0.0000789, floor 0.00034 (4.3x each side). Dark: honest 0.567 to 0.577, planted 0.0000463 to
  // 0.0000979, floor 0.00745 (76x each side). The light card's varnish reflection is small (peak 2 codes) by its values.
  const FACE_SUM_FLOOR = { light: 0.00034, dark: 0.00745 } as const;
  for (const seed of seedsToRun())
    for (const scheme of ["light", "dark"] as const)
      it(`10-foil-card relight at seed ${seed} ${scheme}: every law passes, reflect's (a) and (d) read partial`, async () => {
        const r = await gate(path.resolve(import.meta.dirname), { seeds: [seed], schemes: [scheme] }, CHECKS.filter((c) => c.name === "relight"));
        const text = r.lines.join("\n");
        console.log(text);
        // The varnished face (slot 1) still mirrors the studio: (a) fails only a face that sums to 0, and ink's small mirror
        // keeps a varnish-less face above 0, so its measured sum has a floor (FACE_SUM_FLOOR).
        const face = r.results[0]!.measured[`reflect.sum1.${scheme}`];
        expect(face, `reflect.sum1.${scheme}`).toBeGreaterThan(FACE_SUM_FLOOR[scheme]);
        expect(r.verdict, text).toBe("partial");
        const relight = r.results[0]!;
        // The foil's shine is its grating's, which the iridescence law reads, so the highlight law skips.
        const but: Record<string, string> = { reflect: "partial", highlight: "skip" };
        for (const l of relight.laws!) expect(l.status, l.line).toBe(but[l.law] ?? "pass");
        expect(lawLine(relight, "highlight")).toMatch(/foil \(slot 2\) shows a grating's shine on every pixel/);
        expect(partText(relight, "a", "partial", "reflect")).toMatch(/not measurable here: no glossy slot holds the panel's image along the move at both tilts/);
        expect(text).toMatch(/paper \(slot 1\): at \[0,-?6\] a hole in the slot lies on the path of the image grown by 2 sigma/);
        expect(text).toMatch(/foil \(slot 2, roughness 0\.300\): at \[0,-?6\] a hole in the slot lies on the path of the image grown by 2 sigma \(sigma [\d.]+ px\)/);
        expect(text).toMatch(/\(b\) one second later/);
        expect(partsAt(relight, "pass", "bc", "reflect"), text).toEqual(["b", "c"]);
        expect(partText(relight, "d", "partial", "reflect")).toMatch(/no material has two or more glossy slots/);
      });

  // Review Focus 3 through the window paths a full-viewport canvas uses: the pointer cannot move off the canvas while
  // inside the page, so the leave comes from the root's pointerleave or the window's blur. Either eases the tilt back.
  it("the pointer tilts the card; a pointerleave on the root or a window blur eases it back to rest", async () => {
    await withPage("", async (h) => {
      expect(await h.hook("__paint.tiltOptions()")).toEqual({ max: MAX, drive: "pointer" });
      expectEased(await leaveTrace(h, `document.documentElement.dispatchEvent(new PointerEvent("pointerleave"))`), "pointerleave");
      expectEased(await leaveTrace(h, `window.dispatchEvent(new Event("blur"))`), "blur");
      expect(h.errors).toEqual([]);
    });
  });

  it("the planted fault tilt-leave-snaps (a leave puts the tilt at rest at once) fails the eased return", async () => {
    await withPage(
      "",
      async (h) => {
        const r = await leaveTrace(h, `document.documentElement.dispatchEvent(new PointerEvent("pointerleave"))`);
        console.log(`tilt-leave-snaps: before ${r.before.toFixed(2)}, first frame after ${r.trace[0]!.toFixed(2)}`);
        expect(() => expectEased(r, "pointerleave")).toThrow(/snapped/);
      },
      `globalThis.__PAINT_TEST_FAULT = "tilt-leave-snaps";`,
    );
  });

  // The studio keeps its program while the pointer moves (Task 33 ruling 2, as bar 01's halo row). The light job makes a
  // fresh lightsOf(...) list, the studio included, on each frame the key eases toward the pointer; the studio's panels
  // are uniforms (lights/studio.ts: one program for 0 to 4 panels), so no frame of a sweep compiles a program. The
  // counter is the engine's own: `__paint.stats().compiles` counts the shade pass's compiles. stats() draws one frame to
  // read the canvas, so the sweep's own frames are the frame count's change less that one. A plant that bakes a value
  // that differs per call into the studio's GLSL text turns this row red (task-33-report.md).
  it("the pointer sweeping for 10 frames or more rebuilds the lights, studio included, and compiles no new program", async () => {
    await withPage("", async (h) => {
      type Info = { frames: number; compiles: number };
      const info = () => h.hook<Info>("(({ frames, compiles }) => ({ frames, compiles }))(__paint.stats())");
      const keyDir = () => h.hook<number[]>("__paint.lights()[0].props.dir");
      expect(await h.hook<string>("__paint.lights()[2].id"), "light 2 is the studio").toBe("studio");
      await h.page.mouse.move(200, 300);
      await h.page.waitForTimeout(500);
      const before = await info();
      const dirs = new Set<string>([JSON.stringify(await keyDir())]);
      for (let i = 1; i <= 12; i++) {
        await h.page.mouse.move(200 + 45 * i, 300);
        await h.page.waitForTimeout(50);
        dirs.add(JSON.stringify(await keyDir()));
      }
      await h.page.waitForTimeout(300);
      const after = await info();
      const frames = after.frames - before.frames - 1;
      console.log(`10-foil-card sweep: ${frames} frames, ${dirs.size} key headings (lightsOf calls seen), compiles ${before.compiles} -> ${after.compiles}`);
      expect(frames, "the sweep drew under 10 frames").toBeGreaterThanOrEqual(10);
      expect(dirs.size, "the lights were rebuilt under 10 times").toBeGreaterThanOrEqual(10);
      expect(after.compiles, "a frame of the sweep compiled a program").toBe(before.compiles);
      expect(h.errors).toEqual([]);
    });
  });

  // The paint call's job, both (the owner, look review): the pointer tips the card and turns the key toward it at once.
  it("the pointer to the right tilts the card and turns the key toward it", async () => {
    await withPage("", async (h) => {
      const c = await h.hook<{ x: number; y: number }>("window.__card");
      await h.page.mouse.move(c.x + 320, c.y, { steps: 4 });
      await h.page.waitForFunction(`window.__paint.tilt()[0] > ${0.5 * MAX}`, undefined, { timeout: 20_000 });
      await h.page.waitForTimeout(600);
      const dir = await h.hook<number[]>("__paint.lights()[0].props.dir");
      expect(dir[0], "job both: pointer right, the light does not come from the right").toBeGreaterThan(0);
      expect(h.errors).toEqual([]);
    });
  });
});
