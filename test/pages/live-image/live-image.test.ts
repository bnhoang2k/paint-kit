// A field's live GPU image (Phase 4 Task 35, `Field.shade.live`). On test/pages/live-image (a formula field of low
// domes that owns a 4 x 4 RGBA8 texture bound as `uLive`; the page's material reads it on the left half and its own
// `textures` picture on the right half; index.html), frozen at t 1, seed 1, 960 x 600 at dpr 1:
//   (a) the page draws with no error and both images bind;
//   (b) setLive(1) swaps the live texture: the left half's pixel changes, and `info().compiles` does not;
//   (c) the two units read their own images, each pixel compared with itself: the right pixel (the material's
//       picture) changes when the picture goes from 1 to 0 (`?pic=0`) and not when the live image swaps; the left pixel
//       (the live image) does not change when the picture does. (The two halves are not compared with each other: the
//       same tone reads up to 10 levels apart across the sheet, a reading of the shading, not of the images.)
// Bounds (builder, chosen before any reading): in (b) "changes" means a channel moves by more than half of the
// ground-to-ink gap the first frame shows between the two pixels; in (c) "match" means within 3 levels per channel (the
// finish's dither and 8-bit rounding) and "differ" means more than that.
// The planted fault live-bound-once (test/faults/live-bound-once, the engine keeps the first live record) fails (b).
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/live-image/live-image.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const FROZEN: OpenOpts = { dpr: 1, width: 960, height: 600, t: 1, seed: 1 };
const LEFT = [180, 240] as const;
const RIGHT = [660, 240] as const;
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const withPage = async <T>(rel: string, fn: (h: PageHandle) => Promise<T>): Promise<T> => {
  const h = await openPage(`${server.url}/${rel}`, FROZEN);
  try {
    const r = await fn(h);
    expect(h.errors).toEqual([]);
    return r;
  } finally {
    await h.close();
  }
};
const twoFrames = "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))";
type Read = { left: number[]; right: number[]; compiles: number };
const read = async (h: PageHandle): Promise<Read> => {
  await h.hook(twoFrames);
  // stats() draws one frame, then reads info.
  const { compiles } = await h.hook<{ compiles: number }>("__paint.stats()");
  const s = await h.shot();
  const px = ([x, y]: readonly [number, number]) => Array.from(s.data.slice((y * s.w + x) * 4, (y * s.w + x) * 4 + 3));
  return { left: px(LEFT), right: px(RIGHT), compiles };
};
const maxDiff = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - (b[i] ?? 0))));

// Row (b), on the page or on its fault copy.
const swapShows = async (rel: string) =>
  withPage(rel, async (h) => {
    const before = await read(h);
    const gap = maxDiff(before.left, before.right);
    await h.hook("setLive(1)");
    const after = await read(h);
    console.log(`live-image ${rel}: before ${JSON.stringify(before)} after ${JSON.stringify(after)} gap ${gap}`);
    expect(maxDiff(after.left, before.left)).toBeGreaterThan(gap / 2);
    expect(after.compiles).toBe(before.compiles);
  });

describe("live-image: a field's shade chunk binds a live GPU image (test/pages/live-image)", () => {
  it("(a) the page draws with no error", async () => {
    await withPage("test/pages/live-image/index.html", async (h) => {
      const r = await read(h);
      expect(r.compiles).toBeGreaterThanOrEqual(1);
    });
  });

  it("(b) a swapped live texture shows on the next draw, with no recompile", async () => {
    await swapShows("test/pages/live-image/index.html");
  });

  it("(c) the live image and the material's picture each read their own image", async () => {
    await withPage("test/pages/live-image/index.html", async (h) => {
      const before = await read(h);
      await h.hook("setLive(1)");
      const after = await read(h);
      expect(maxDiff(after.right, before.right)).toBeLessThanOrEqual(3);
      const noPic = await withPage("test/pages/live-image/index.html?pic=0", read);
      console.log(`live-image (c): pic 1 ${JSON.stringify(before)} pic 0 ${JSON.stringify(noPic)}`);
      expect(maxDiff(noPic.right, before.right)).toBeGreaterThan(3);
      expect(maxDiff(noPic.left, before.left)).toBeLessThanOrEqual(3);
    });
  });

  it("(fault) live-bound-once fails (b): the swapped texture never shows", async () => {
    await expect(swapShows("test/faults/live-bound-once/index.html")).rejects.toThrow();
  });
});
