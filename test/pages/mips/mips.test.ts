// Baked sheet detail under a perspective camera (Phase 4 Task 28 part D1, driver's ruling 2; the owner's threeway handoff
// HO-1: "Camera-only movement over an already prepared unchanged sheet must not cause field redraws, mip regeneration or
// moment regeneration"). The hook's info().prep counts field draws (the sheet's version), derive passes and mip chains
// (src/engine/derive.ts) since the painter was made. On test/pages/mips (paper and denim on a twill, the sky page's low
// camera; notes.md), frozen at t 1, seed 1, 960 x 600 at dpr 1:
//   (a) ten camera moves over the unchanged sheet draw ten frames and add 0 field draws, 0 derives and 0 mip chains;
//   (b) a sheet change (setDetail) draws the fields again and derives and mips once: one derive, three chains (the
//       sheet, the direction image with the warp share in its alpha, denim's derived cavity and crest);
//   (c) on the ortho page nothing is derived or mipped, at load or after ortho draws; the first perspective draw derives
//       once (lazily), and switching back to ortho and to perspective again over the same sheet derives no more;
//   (d) under the camera the 8-bit sheet (nofloat=1) draws the float sheet's picture; without its mip chains it does not (the row's own planted fault).
// The planted fault for (a) is a temporary edit of derive.ts (prepare ignores its cache), shown red then restored, in
// the part D1 report.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/mips/mips.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle } from "../../../src/checks/harness.ts";
import { meanAbsDiff } from "../../../src/checks/image.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import type { Camera } from "../../../src/engine/types.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const FROZEN: OpenOpts = { dpr: 1, width: 960, height: 600, t: 1, seed: 1 };
// The sky page's camera (notes.md), and the same eye shifted on x by k * 0.001 short-side units (builder, notes.md).
const SKY: Camera = { kind: "perspective", eye: [0, -0.72596, 0.13211], target: [0, 0, 0], up: [0, 0, 1], fovY: 40 };
const moved = (k: number): Camera => ({ ...SKY, eye: [k * 0.001, -0.72596, 0.13211] }) as Camera;
/**
 * (d)'s limit on the mean difference of the 8-bit sheet's frame from the float sheet's (0..1), by the gap rule: over seeds 1 to 3, light and
 * dark, the honest page reads 0.0076 to 0.0099 (the 8-bit sheet's dither) and the page with no mips 0.077 to 0.164: sqrt(0.0099 x 0.077).
 */
const EIGHT_BIT = 0.028;
type Prep = { fieldDraws: number; derives: number; mipGens: number };
type Info = { frames: number; prep: Prep };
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
const info = async (h: PageHandle): Promise<Info> => {
  await h.hook(twoFrames);
  // stats() draws one frame, then reads info: the prep counts after that draw.
  return h.hook<Info>("__paint.stats()");
};
const setCamera = (h: PageHandle, c: Camera) => h.hook(`__paint.setCamera(${JSON.stringify(c)})`);

describe("mips: derived data follows the sheet, never the camera (test/pages/mips)", () => {
  it("(a) ten camera moves over an unchanged sheet add 0 field draws, 0 derives and 0 mip chains", async () => {
    await withPage("test/pages/mips/index.html", async (h) => {
      const before = await info(h);
      expect(before.prep.derives).toBeGreaterThanOrEqual(1);
      expect(before.prep.mipGens).toBe(3 * before.prep.derives);
      for (let k = 1; k <= 10; k++) await setCamera(h, moved(k));
      const after = await info(h);
      expect(after.frames - before.frames).toBeGreaterThanOrEqual(10);
      expect(after.prep).toEqual(before.prep);
    });
  });

  it("(b) a sheet change draws the fields again and derives and mips once: one derive, three chains", async () => {
    await withPage("test/pages/mips/index.html", async (h) => {
      const before = await info(h);
      await h.hook("__paint.setDetail(0.5)");
      const after = await info(h);
      expect(after.prep.fieldDraws).toBeGreaterThan(before.prep.fieldDraws);
      expect(after.prep.derives - before.prep.derives).toBe(1);
      expect(after.prep.mipGens - before.prep.mipGens).toBe(3);
    });
  });

  it("(c) the ortho page derives nothing; the first perspective draw derives once; switching back and again derives no more", async () => {
    await withPage("test/pages/mips/index.html?camera=ortho", async (h) => {
      const load = await info(h);
      expect(load.prep).toMatchObject({ derives: 0, mipGens: 0 });
      await setCamera(h, { kind: "ortho" });
      expect((await info(h)).prep).toMatchObject({ derives: 0, mipGens: 0 });
      await setCamera(h, SKY);
      const first = await info(h);
      expect(first.prep).toEqual({ fieldDraws: load.prep.fieldDraws, derives: 1, mipGens: 3 });
      await setCamera(h, { kind: "ortho" });
      await setCamera(h, moved(3));
      await setCamera(h, SKY);
      expect((await info(h)).prep).toEqual(first.prep);
    });
  });

  it("(d) the 8-bit sheet (nofloat=1) is derived, mipped and drawn as the float one; with its mips never built it is not", async () => {
    const open = async (query: string, initScript?: string) => {
      const h = await openPage(`${server.url}/test/pages/mips/index.html${query}`, { ...FROZEN, ...(initScript ? { initScript } : {}) });
      try {
        const { prep } = await info(h);
        const frame = await h.shot();
        expect(h.errors).toEqual([]);
        return { prep, frame };
      } finally {
        await h.close();
      }
    };
    const float = await open("");
    const bytes = await open("?nofloat=1");
    expect(bytes.prep.mipGens).toBe(3 * bytes.prep.derives);
    expect(meanAbsDiff(float.frame, bytes.frame)).toBeLessThan(EIGHT_BIT);
    // The planted fault: no chain is ever built, so the camera's trilinear read finds an incomplete texture.
    const bare = await open("?nofloat=1", "WebGL2RenderingContext.prototype.generateMipmap = function () {};");
    expect(meanAbsDiff(float.frame, bare.frame)).toBeGreaterThan(EIGHT_BIT);
  });
});
