// The flash check (WCAG 2.3.1) on planted pages: a full-viewport light/dark swap at 5 Hz must fail, the same at
// 2 Hz must pass, and a saturated red / grey swap at 5 Hz (equal luminance) must fail on the red rule alone.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadBar } from "../../src/bar.ts";
import { check as flash, scaleOf } from "../../src/checks/flash.ts";
import { open } from "../../src/checks/frames.ts";
import { resolveTarget } from "../../src/checks/target.ts";
import { closeBrowsers, decodePng, fastShooter, type Rgba } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import type { Target } from "../../src/checks/types.ts";

let server: { url: string; close(): Promise<void> };
const ROOT = path.resolve(import.meta.dirname, "../..");
const target = (rel: string): Target => ({ url: `${server.url}/${rel}`, bar: null, control: false });

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

describe("flash", () => {
  it("fails test/faults/flash-5hz: 5 general flashes per s over the whole viewport", async () => {
    const r = await flash(target("test/faults/flash-5hz/index.html"), {});
    expect(r.status, r.line).toBe("fail");
    expect(r.measured.generalFlashes).toBe(5);
    expect(r.measured.redFlashes).toBe(0);
  });

  it("passes test/pages/flash-2hz.html: 2 general flashes per s", async () => {
    const r = await flash(target("test/pages/flash-2hz.html"), {});
    expect(r.status, r.line).toBe("pass");
    expect(r.measured.generalFlashes).toBe(2);
  });

  it("fails test/faults/flash-red-5hz on red flashes alone", async () => {
    const r = await flash(target("test/faults/flash-red-5hz/index.html"), {});
    expect(r.status, r.line).toBe("fail");
    expect(r.measured.redFlashes).toBe(5);
    expect(r.measured.generalFlashes).toBe(0);
  });

  it("fails test/faults/flash-css-5hz: a CSS @keyframes swap at 5 Hz, stepped with the page clock", async () => {
    const r = await flash(target("test/faults/flash-css-5hz/index.html"), {});
    expect(r.status, r.line).toBe("fail");
    expect(r.measured.generalFlashes, r.line).toBe(5);
  });

  // A bar's seeds after its first are read at half size: the counts are the same, over a quarter of the pixels. One over the
  // limit there is read again whole, and that reading is the verdict.
  it.each([
    ["test/faults/flash-5hz/index.html", "fail", 5, 0, 1],
    ["test/faults/flash-red-5hz/index.html", "fail", 0, 5, 1],
    ["test/pages/flash-2hz.html", "pass", 2, 0, 0.5],
  ])("reads %s at a later seed, with the same counts", async (page, status, general, red, scale) => {
    const r = await flash({ ...target(page), allSeeds: [1, 2] }, { seed: 2 });
    expect(r.measured.scale, r.line).toBe(scale);
    expect([r.status, r.measured.generalFlashes, r.measured.redFlashes], r.line).toEqual([status, general, red]);
    expect(r.line).toContain("at half size");
  });

  it("does not fail a later seed on a pattern too fine for half size: test/pages/flash-fine.html is still when read whole", async () => {
    const page = { ...target("test/pages/flash-fine.html"), allSeeds: [1, 2] };
    const h = await open(page, {}, { t: 0, dpr: 0.5 });
    try {
      // What half size shows of it: one phase of the pattern alone, so the swap is a flash of the whole view.
      const level = async (t: number) => {
        await h.hook(`__paint.setTime(${t})`);
        const f = decodePng(await h.page.screenshot({ type: "png" }));
        return f.data.reduce((sum, v, i) => (i % 4 === 0 ? sum + v : sum), 0) / (f.w * f.h);
      };
      expect(Math.abs((await level(0)) - (await level(0.1)))).toBeGreaterThan(100);
    } finally {
      await h.close();
    }
    const r = await flash(page, { seed: 2 });
    expect([r.status, r.measured.generalFlashes, r.measured.scale], r.line).toEqual(["pass", 0, 1]);
    expect(r.line).toContain("read again");
  });

  it("reads the first seed of bar.json whole, also when a run picks another one, and any seed when the cell has no half", () => {
    const rule = { cell: 4, stride: 2 };
    const bar = { allSeeds: [3, 1, 2] };
    expect([3, 1, 2, undefined].map((s) => scaleOf(bar, s, rule))).toEqual([1, 0.5, 0.5, 1]);
    expect(scaleOf({}, 2, rule)).toBe(1); // a bare page
    expect(scaleOf(bar, 2, { cell: 5, stride: 2 })).toBe(1);
    expect(scaleOf(bar, 2, { cell: 4, stride: 1 })).toBe(1);
    const picked = resolveTarget(path.join(ROOT, "bars/12-burn-card"), { seeds: [2] }, server.url);
    expect([picked.bar!.seeds, scaleOf(picked, 2, rule)]).toEqual([[2], 0.5]);
  });

  // The pointer on the stepped clock: a glow that follows the engine's eased pointer, nothing moving with time.
  const POINTER = "test/faults/flash-pointer-5hz";
  const pointerTarget = (withPath: boolean): Target => {
    const { flash: declared, ...rest } = loadBar(path.join(ROOT, POINTER));
    return { url: `${server.url}/${POINTER}/index.html`, bar: withPath && declared ? { ...rest, flash: declared } : rest, control: false };
  };

  it("fails test/faults/flash-pointer-5hz with its declared pointer path: the glow flashes at 5 Hz as the pointer swings", async () => {
    const r = await flash(pointerTarget(true), {});
    expect(r.status, r.line).toBe("fail");
    expect(r.measured.generalFlashes).toBeGreaterThan(3);
    expect(r.measured.pointerLegs).toBe(21);
    expect(r.line).toContain("pointer path: 21 legs");
  });

  it("passes the same page with no pointer path: the path is what catches it", async () => {
    const r = await flash(pointerTarget(false), {});
    expect(r.status, r.line).toBe("pass");
    expect(r.measured.generalFlashes).toBe(0);
    expect(r.line).toContain("pointer path: none");
  });

  // The check reads its frames through fastShooter; every count above rests on those pixels being the page's own.
  // `cols` leaves out the last column of an odd width at half size: it hangs half over the view's edge, where the two ways differ.
  const differing = (a: Rgba, b: Rgba, cols = a.w): number => {
    if (a.w !== b.w || a.h !== b.h) return Infinity;
    let n = 0;
    for (let i = 0; i < a.data.length; i++) if ((i >> 2) % a.w < cols && a.data[i] !== b.data[i]) n++;
    return n;
  };
  const barTarget = (id: string, query = ""): Target => ({ url: `${server.url}/bars/${id}/index.html${query}`, bar: loadBar(path.join(ROOT, "bars", id)), control: false });
  // At ratio 1, as most checks open a page, and at the flash check's own half size.
  it.each<[string, () => Target, number[], number, number?]>([
    ["bar 12 through its burn", () => barTarget("12-burn-card", "?burnAt=0"), [0, 1, 2, 3, 4, 5, 6], 1],
    ["bar 05 at its phone size", () => barTarget("05-pool-light"), [0, 1, 2, 3], 0.5],
    ["bar 04 scrolled down", () => barTarget("04-paper-shred"), [0], 1, 900],
    ["the 5 Hz page", () => target("test/faults/flash-5hz/index.html"), [0, 0.1, 0.2], 0.5],
    ["the red 5 Hz page", () => target("test/faults/flash-red-5hz/index.html"), [0, 0.1, 0.2], 2],
  ])("the fast screenshot has page.screenshot's pixels, value for value: %s", async (_name, at, times, dpr, scrollY) => {
    const t0 = at();
    const h = await open(t0, {}, { t: 0, dpr });
    try {
      const shoot = await fastShooter(h.page);
      if (scrollY) {
        await h.page.evaluate((y) => window.scrollTo(0, y), scrollY);
        expect(await h.page.evaluate(() => window.scrollY)).toBe(scrollY);
      }
      let before: Rgba | undefined;
      for (const t of times) {
        await h.hook(`__paint.setTime(${t})`);
        const fast = decodePng(await shoot());
        const normal = decodePng(await h.page.screenshot({ type: "png" }));
        expect(fast.w).toBe(Math.round(h.page.viewportSize()!.width * dpr));
        expect(differing(fast, normal, Math.floor(h.page.viewportSize()!.width * dpr)), `colour values that differ at ${t} s`).toBe(0);
        // The comparison can fail: the frame at the time before is another picture.
        if (before) expect(differing(before, normal), `the page did not change by ${t} s, so this time compares nothing new`).toBeGreaterThan(0);
        before = fast;
      }
    } finally {
      await h.close();
    }
  });

  it("the fast screenshot refuses a picture that is not the view's size", async () => {
    const h = await open(target("test/faults/flash-5hz/index.html"), {}, { t: 0, dpr: 0.5 });
    try {
      const shoot = await fastShooter(h.page);
      await h.page.evaluate("Object.defineProperty(window, 'devicePixelRatio', { value: 2 })"); // the page says 2, the picture is at 0.5
      await expect(shoot()).rejects.toThrow("a 480 x 300 picture of a 1920 x 1200 view");
    } finally {
      await h.close();
    }
  });

  it("replays the pointer path deterministically: the same t gives the same frame", async () => {
    const t = pointerTarget(true);
    const h = await open(t, {}, { t: 0 });
    try {
      await h.hook(`__paint.setPointerPath(${JSON.stringify(t.bar!.flash!.pointer)})`);
      await h.hook("__paint.setTime(0.55)");
      const a = await h.page.screenshot({ type: "png" });
      await h.hook("__paint.setTime(1.3)");
      const mid = await h.page.screenshot({ type: "png" });
      await h.hook("__paint.setTime(0.55)");
      const b = await h.page.screenshot({ type: "png" });
      expect(a.equals(mid), "the pointer moved the glow between 0.55 s and 1.3 s").toBe(false);
      expect(a.equals(b), "setTime(0.55) twice gave two frames").toBe(true);
    } finally {
      await h.close();
    }
  });
});
