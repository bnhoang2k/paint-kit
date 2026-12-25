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
//   (d) part D2's allocation row: paper and denim do not opt in to slope moments (Material.moments), so under the
//       perspective camera their page runs no moments pass, allocates no moments image and builds no moments chain
//       (HO-1: "Paper and denim must not allocate, generate or sample slope-moment textures"; the sampling side is
//       test/unit/moments.test.ts). Its planted fault (denim opting in) is shown red then restored in the D2 report.
// The planted fault for (a) is a temporary edit of derive.ts (prepare ignores its cache), shown red then restored, in
// the part D1 report.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/mips/mips.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import type { Camera } from "../../../src/engine/types.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const FROZEN: OpenOpts = { dpr: 1, width: 960, height: 600, t: 1, seed: 1 };
// The sky page's camera (notes.md), and the same eye shifted on x by k * 0.001 short-side units (builder, notes.md).
const SKY: Camera = { kind: "perspective", eye: [0, -0.72596, 0.13211], target: [0, 0, 0], up: [0, 0, 1], fovY: 40 };
const moved = (k: number): Camera => ({ ...SKY, eye: [k * 0.001, -0.72596, 0.13211] }) as Camera;
type Prep = { fieldDraws: number; derives: number; mipGens: number; moments: number };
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
      // `moments: 0` joined the counts with part D2 (no material here opts in); the row stays exact.
      expect(first.prep).toEqual({ fieldDraws: load.prep.fieldDraws, derives: 1, mipGens: 3, moments: 0 });
      await setCamera(h, { kind: "ortho" });
      await setCamera(h, moved(3));
      await setCamera(h, SKY);
      expect((await info(h)).prep).toEqual(first.prep);
    });
  });

  it("(d) paper and denim run no moments pass, allocate no moments image and build no moments chain", async () => {
    await withPage("test/pages/mips/index.html", async (h) => {
      const at = await info(h);
      expect(at.prep.derives).toBeGreaterThanOrEqual(1);
      expect(at.prep.moments).toBe(0);
      // Three chains a prepare (the sheet, the direction image, denim's derived image): none for moments.
      expect(at.prep.mipGens).toBe(3 * at.prep.derives);
      expect(await h.hook("__paint.slopeMoments(0)")).toBeNull();
      await h.hook("__paint.setDetail(0.5)");
      const changed = await info(h);
      expect(changed.prep.derives).toBe(at.prep.derives + 1);
      expect(changed.prep.moments).toBe(0);
      expect(await h.hook("__paint.slopeMoments(0)")).toBeNull();
    });
  });
});
