// A close-up (`PaintHook.closeUp`) shows a part of a bigger picture on the canvas a page has. The detail check judges the
// swatches through it, so the part must be the pixels a page of that size would draw there, for every swatch: the sheet is
// drawn only around the part shown, and a material that reads further to the side than that margin would differ here.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepareRead, showClose } from "../../src/checks/detail.ts";
import { open, viewOf } from "../../src/checks/frames.ts";
import { resolveTarget } from "../../src/checks/target.ts";
import { closeBrowsers, openPage, type Rgba } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const SWATCHES = readdirSync(path.join(ROOT, "swatches")).filter((s) => existsSync(path.join(ROOT, "swatches", s, "swatch.json")));

/** How many pixels differ, and the most one channel differs by. */
function apart(a: Rgba, b: Rgba) {
  expect([a.w, a.h]).toEqual([b.w, b.h]);
  let px = 0;
  let most = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map((c) => Math.abs(a.data[i + c]! - b.data[i + c]!)));
    if (d > 0) px++;
    most = Math.max(most, d);
  }
  return { px, most };
}

const part = (width: number, height: number, x: number, y: number) => `__paint.closeUp(${JSON.stringify({ width, height, x, y })})`;

it("there are swatches to test", () => {
  expect(SWATCHES.length).toBeGreaterThan(5);
});

it.each(SWATCHES)("the part shown is what a page of the whole size draws there: %s", async (name) => {
  const target = resolveTarget(path.join(ROOT, "swatches", name), {}, server.url);
  const view = viewOf(target);
  const [width, height] = [view.width * 2, view.height * 2];
  // Off centre on both axes, by amounts that differ, so a swapped or flipped axis shows.
  const [x, y] = [Math.round(view.width * 0.3), Math.round(view.height * 0.8)];
  const read = { t: 2, detail: 1, hold: true };

  const whole = await open(target, { seed: 1 }, { ...read, width, height });
  let there: Rgba;
  try {
    await prepareRead(whole);
    there = await whole.shot(undefined, { x, y, ...view });
  } finally {
    await whole.close();
  }

  const h = await open(target, { seed: 1 }, read);
  try {
    await prepareRead(h);
    const before = await h.shot();
    await h.hook(part(width, height, x, y));
    expect(apart(await h.shot(), there)).toEqual({ px: 0, most: 0 });
    await h.hook("__paint.closeUp(null)");
    expect(apart(await h.shot(), before), "the whole canvas again").toEqual({ px: 0, most: 0 });
    expect(h.errors).toEqual([]);
  } finally {
    await h.close();
  }
});

// Denim reads the height on a ring 0.02 of the sheet's short side out: 80 texels on this picture, past the margin drawn round
// a part. So what a pixel shows must not depend on where the part's edge is: two parts that overlap agree on the overlap.
it("a material that reads further to the side than the margin draws the same at a part's edge as inside it", async () => {
  const [width, height, step] = [6400, 4000, 100];
  const h = await openPage(`${server.url}/test/pages/cloth.html`, { dpr: 1, width: 240, height: 200, t: 2, seed: 1, hold: true });
  try {
    await prepareRead(h);
    const crop = async (x: number, at: number) => {
      await h.hook(part(width, height, x, 600));
      return h.shot(undefined, { x: at, y: 0, width: 240 - step, height: 200 });
    };
    const edge = await crop(3000 + step, 0); // read first: the other part would leave the sheet drawn past this one's edge
    expect(apart(edge, await crop(3000, step))).toEqual({ px: 0, most: 0 });
  } finally {
    await h.close();
  }
});

describe("closeUp's own rules", () => {
  it("moves within a picture of one size, and refuses a part it cannot show", async () => {
    const h = await openPage(`${server.url}/swatches/wood/index.html`, { dpr: 1, width: 200, height: 160, t: 2, seed: 1, hold: true });
    try {
      await h.hook(part(800, 640, 0, 0));
      const corner = await h.shot();
      await h.hook(part(800, 640, 600, 480));
      const far = await h.shot();
      expect(apart(corner, far).px, "another part").toBeGreaterThan(1000);
      await h.hook(part(800, 640, 0, 0));
      expect(apart(await h.shot(), corner), "the first part again").toEqual({ px: 0, most: 0 });
      expect(await h.hook<{ sheetW: number; sheetH: number }>("__paint.info()")).toMatchObject({ sheetW: 800, sheetH: 640 });

      await expect(h.hook(part(800, 640, 800, 0))).rejects.toThrow(/whole CSS px, its corner inside the picture/);
      await expect(h.hook(part(800.5, 640, 0, 0))).rejects.toThrow(/whole CSS px/);
      await expect(h.hook(part(1e6, 640, 0, 0))).rejects.toThrow(/over this device's largest texture/);
      await expect(h.hook("void __paint.exportMaps(64)")).rejects.toThrow(/call __paint\.closeUp\(null\) first/);
    } finally {
      await h.close();
    }
  });

  it("a picture that fits only at one px per CSS px is refused on a finer screen, and the page still draws", async () => {
    const h = await openPage(`${server.url}/swatches/wood/index.html`, { dpr: 2, width: 200, height: 160, t: 2, seed: 1, hold: true });
    try {
      const before = await h.shot();
      const most = await h.hook<number>("document.createElement('canvas').getContext('webgl2').getParameter(3379)");
      await expect(h.hook(part(most, 640, 0, 0))).rejects.toThrow(/at 1\.5 px per CSS px is over this device's largest texture/);
      expect(apart(await h.shot(), before)).toEqual({ px: 0, most: 0 });
    } finally {
      await h.close();
    }
  });

  it("follows the window: the canvas at a new size shows the part of the picture that fits it", async () => {
    const h = await openPage(`${server.url}/swatches/wood/index.html`, { dpr: 1, width: 300, height: 240, t: 2, seed: 1, hold: true });
    const fresh = await openPage(`${server.url}/swatches/wood/index.html`, { dpr: 1, width: 200, height: 160, t: 2, seed: 1, hold: true });
    try {
      await h.hook(part(900, 900, 100, 100));
      await h.shot();
      await h.page.setViewportSize({ width: 200, height: 160 });
      await h.page.waitForFunction("document.querySelector('canvas').width === 200");
      await fresh.hook(part(900, 900, 100, 100));
      expect(apart(await h.shot(), await fresh.shot())).toEqual({ px: 0, most: 0 });
    } finally {
      await h.close();
      await fresh.close();
    }
  });

  it("a change that needs more of the sheet draws it: a light that casts, turned on under a close-up", async () => {
    const shown = async (...calls: string[]) => {
      const h = await openPage(`${server.url}/test/pages/shadow.html`, { dpr: 1, width: 200, height: 160, t: 2, seed: 1, hold: true });
      try {
        for (const c of calls) await h.hook(c);
        return await h.shot();
      } finally {
        await h.close();
      }
    };
    const look = part(4000, 3200, 2420, 1300);
    const off = "__paint.setLight(0, { shadow: null })";
    const want = await shown(look);
    const whole = await openPage(`${server.url}/test/pages/shadow.html`, { dpr: 1, width: 4000, height: 3200, t: 2, seed: 1, hold: true });
    try {
      expect(apart(await whole.shot(undefined, { x: 2420, y: 1300, width: 200, height: 160 }), want), "as the whole page draws it").toEqual({ px: 0, most: 0 });
    } finally {
      await whole.close();
    }
    expect(apart(await shown(off, look), want).px, "the shadow shows here").toBeGreaterThan(1000);
    expect(apart(await shown(off, look, "__paint.setLight(0, null)"), want)).toEqual({ px: 0, most: 0 });
  });

  it("on a page whose copy of the engine has none, the detail check says to run init again", async () => {
    const h = await openPage(`${server.url}/swatches/wood/index.html`, { dpr: 1, width: 200, height: 160, t: 2, seed: 1 });
    try {
      await h.hook("void (window.__paint = { ...window.__paint, closeUp: undefined })");
      await expect(showClose(h, { mmPerPx: 0.1, width: 800, height: 640, clip: { x: 0, y: 0, width: 200, height: 160 } })).rejects.toThrow(/run paint-kit init again/);
    } finally {
      await h.close();
    }
  });
});
