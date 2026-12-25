// Opt-in slope moments (Phase 4 Task 28 part D2, driver's ruling 5 of task-28-dec-brief; the owner's threeway handoff
// HO-1: "An opt-in float test demonstrates that slope moments can recover unresolved variance and widen a highlight
// without introducing artificial roughness at fully resolved detail"; "The forced RGBA8 path remains stable and
// correctly omits slope moments"). On test/pages/moments (a test-only material that opts in, on ripples of known slope;
// notes.md), frozen at t 1, seed 1, 960 x 600 at dpr 1:
//   (a) recovery: the moments' level 0 holds one texel's slope, so sigma^2 there is 0 but for half-float rounding; at
//       levels 4 to 6 each texel spans whole ripple periods and sigma^2 is the ripples' slope variance;
//   (b) the highlight widens: under the low camera the far highlight spreads (its light-weighted radius grows) and its
//       peak falls, against the same material without the opt-in;
//   (c) no spurious roughness: where a pixel's footprint is under a texel (level 0), the frame with moments is the
//       frame without them, within the half-float bound of (a);
//   (d) the 8-bit sheet (`nofloat=1`) runs no moments pass, allocates no moments image and draws;
//   (e) the moments follow the sheet, never the camera: ten camera moves add 0 moments passes.
// The planted fault for (a) is a temporary edit of derive.ts's MOMENTS (heights stored in place of slopes), shown red
// then restored, in the part D2 report. The allocation row for paper and denim is test/pages/mips/mips.test.ts (d).
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/moments/moments.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const FROZEN: OpenOpts = { dpr: 1, width: 960, height: 600, t: 1, seed: 1 };
// The ripples (index.html, notes.md): amplitude A short-side units, period P texels.
const A = 0.001;
const P = 16;
// Half float's unit roundoff (2^-11, IEEE 754 binary16: 11 significant bits).
const U = 2 ** -11;
type Prep = { fieldDraws: number; derives: number; mipGens: number; moments: number };
type Info = { frames: number; prep: Prep };
type Level = { level: number; w: number; h: number; meanVar: number; maxVar: number; minVar: number; meanSS: number };
type Spot = { total: number; peak: number; radius: number };
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const withPage = async <T>(query: string, fn: (h: PageHandle) => Promise<T>): Promise<T> => {
  const h = await openPage(`${server.url}/test/pages/moments/index.html${query}`, FROZEN);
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
  return h.hook<Info>("__paint.stats()");
};
/**
 * Per level: the recovered sigma^2 = max(E[s.s] - |E[s]|^2, 0), its mean over every texel, its least and largest over
 * the inner columns, and E[s.s]'s mean. The first and last column are left out of the least and largest: their boxes
 * hold the sheet's edge texel, whose central difference reads its clamped neighbour (the sheet's CLAMP_TO_EDGE), so its
 * slope is not the sine's.
 */
const levels = (h: PageHandle, list: number[]) =>
  h.hook<(Level | null)[]>(`${JSON.stringify(list)}.map((level) => {
    const m = __paint.slopeMoments(level);
    if (!m) return null;
    let sum = 0, max = -Infinity, min = Infinity, ss = 0;
    const n = m.w * m.h;
    for (let i = 0; i < n; i++) {
      const d = m.data.subarray(i * 4, i * 4 + 4);
      const v = Math.max(d[2] - d[0] * d[0] - d[1] * d[1], 0);
      sum += v; ss += d[2];
      const x = i % m.w;
      if (x === 0 || x === m.w - 1) continue;
      if (v > max) max = v;
      if (v < min) min = v;
    }
    return { level, w: m.w, h: m.h, meanVar: sum / n, maxVar: max, minVar: min, meanSS: ss / n };
  })`);
/**
 * The highlight on one page: the linear frame's luminance with the opt-in material, with the same material declared
 * without it, and with the key's highlight off (`specular: 0`, the base both subtract). Per frame: the highlight's
 * total light, its peak and its light-weighted radius about its centroid, in px. Also the largest |on - off| per pixel.
 */
const spots = (h: PageHandle) =>
  h.hook<{ on: Spot; off: Spot; maxDiff: number }>(`(() => {
    const W = 960, H = 600;
    const lum = () => { const d = __paint.linear(0, 0, W, H).data; const L = new Float64Array(W * H); for (let i = 0; i < W * H; i++) L[i] = 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]; return L; };
    const on = lum();
    painter.set({ materials: [bump(false)] });
    const off = lum();
    painter.set({ lights: lightsOf(0) });
    const base = lum();
    const spot = (L) => {
      let t = 0, peak = 0, cx = 0, cy = 0;
      for (let i = 0; i < W * H; i++) { const v = Math.max(L[i] - base[i], 0); t += v; peak = Math.max(peak, v); cx += v * (i % W); cy += v * Math.floor(i / W); }
      cx /= t; cy /= t;
      let r = 0;
      for (let i = 0; i < W * H; i++) { const v = Math.max(L[i] - base[i], 0); r += v * ((i % W - cx) ** 2 + (Math.floor(i / W) - cy) ** 2); }
      return { total: t, peak, radius: Math.sqrt(r / t) };
    };
    let maxDiff = 0;
    for (let i = 0; i < W * H; i++) maxDiff = Math.max(maxDiff, Math.abs(on[i] - off[i]));
    return { on: spot(on), off: spot(off), maxDiff };
  })()`);

describe("moments: opt-in slope moments recover the variance the mips average away (test/pages/moments)", () => {
  it("(a) recovery: sigma^2 is 0 at level 0 and the ripples' slope variance at levels 4 to 6", async () => {
    await withPage("", async (h) => {
      await info(h);
      const got = await levels(h, [0, 1, 2, 3, 4, 5, 6]);
      console.log(JSON.stringify(got));
      const l0 = got[0]!;
      // The sheet's size is read, not assumed: a width of whole 64-texel blocks keeps levels 4 to 6's boxes on whole periods.
      expect(l0.w % 64).toBe(0);
      const side = Math.min(l0.w, l0.h);
      // The slope the pass's central differences give a sine of period P texels: A side sin(2 pi / P) cos(...), so the
      // variance over whole periods is half its square (the mean of cos^2 over a period).
      const amp = A * side * Math.sin((2 * Math.PI) / P);
      const V = 0.5 * amp * amp;
      // Level 0: E[s.s] is a linear quantity, its mean the variance; sigma^2 per inner texel is half-float rounding only:
      // |half(s.s) - half(sx)^2| <= 3 U s.s, and s.s <= amp^2.
      expect(Math.abs(l0.meanSS / V - 1)).toBeLessThan(0.02);
      expect(l0.maxVar).toBeLessThanOrEqual(3 * U * amp * amp);
      // Levels 4 to 6: 16, 32 and 64 texels a side, whole periods along x, so every inner texel's sigma^2 is V (within 2%:
      // builder, set before reading; half-float rounding of the sheet and three moments over six box levels is well
      // under 1%).
      for (const l of got.slice(4)) {
        expect(Math.abs(l!.meanVar / V - 1)).toBeLessThan(0.02);
        expect(Math.abs(l!.minVar / V - 1)).toBeLessThan(0.02);
        expect(Math.abs(l!.maxVar / V - 1)).toBeLessThan(0.02);
      }
      // Levels 1 to 3 hold part of a period: the recovered share rises with the footprint.
      for (let k = 1; k <= 4; k++) expect(got[k]!.meanVar).toBeGreaterThan(got[k - 1]!.meanVar);
    });
  });

  it("(b) the highlight widens: its light-weighted radius grows and its peak falls against the material without the opt-in", async () => {
    await withPage("", async (h) => {
      await info(h);
      const s = await spots(h);
      console.log(JSON.stringify(s));
      expect(s.off.total).toBeGreaterThan(0);
      expect(s.on.radius).toBeGreaterThan(s.off.radius);
      expect(s.on.peak).toBeLessThan(s.off.peak);
    });
  });

  it("(c) no spurious roughness: where the footprint is under a texel the frame with moments is the frame without", async () => {
    await withPage("?camera=top", async (h) => {
      await info(h);
      const s = await spots(h);
      console.log(JSON.stringify(s));
      expect(s.off.peak).toBeGreaterThan(0);
      // At level 0 sigma^2 <= 3 U amp^2 (row a), about 7.7e-5: the round lobe's exponent 116 falls by under 0.6 and
      // its scale by under 0.5% (glsl/moments.ts), so 1% of the highlight's peak bounds any pixel's change (builder,
      // twice that, set before reading).
      expect(s.maxDiff).toBeLessThanOrEqual(0.01 * s.off.peak);
    });
  });

  it("(d) the 8-bit sheet (nofloat=1) runs no moments pass, allocates no moments image, and draws", async () => {
    await withPage("?nofloat=1", async (h) => {
      const i = await info(h);
      expect(i.prep.derives).toBeGreaterThanOrEqual(1);
      expect(i.prep.moments).toBe(0);
      expect(await h.hook("__paint.slopeMoments(0)")).toBeNull();
      expect((await h.hook<{ p50: number }>("__paint.stats()")).p50).toBeGreaterThan(0);
    });
  });

  it("(e) one moments pass per sheet change; ten camera moves add 0 moments passes", async () => {
    await withPage("", async (h) => {
      const before = await info(h);
      expect(before.prep.moments).toBe(before.prep.derives);
      // The sheet and the moments: no direction image or derived image on this page.
      expect(before.prep.mipGens).toBe(2 * before.prep.derives);
      for (let k = 1; k <= 10; k++) await h.hook(`__paint.setCamera(${JSON.stringify({ kind: "perspective", eye: [k * 0.001, -0.72596, 0.13211], target: [0, 0, 0], up: [0, 0, 1], fovY: 40 })})`);
      const after = await info(h);
      expect(after.frames - before.frames).toBeGreaterThanOrEqual(10);
      expect(after.prep).toEqual(before.prep);
      await h.hook("__paint.setDetail(0.5)");
      const changed = await info(h);
      expect(changed.prep.moments - before.prep.moments).toBe(1);
    });
  });
});
