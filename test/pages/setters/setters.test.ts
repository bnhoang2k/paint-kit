// The hook's setMaterial and setField, and relight's restore of what a law changed through them (Phase 4 Task 5), on
// test/pages/setters. Run alone: npx vitest run -c vitest.pages.config.ts test/pages/setters/setters.test.ts
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle, type Rgba } from "../../../src/checks/harness.ts";
import { hideText } from "../../../src/checks/frames.ts";
import { restore, setField, setMaterial, type LightInfo } from "../../../src/checks/laws/ctx.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import type { PageParts } from "../../../src/engine/hook.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

// Frozen at t 2, as the gate's relight check opens a page, at 480 x 300 and dpr 1.
const open = (query = "") => openPage(`${server.url}/test/pages/setters/index.html?seed=1${query}`, { t: 2, width: 480, height: 300, dpr: 1 });
const withPage = async (query: string, f: (h: PageHandle) => Promise<void>) => {
  const h = await open(query);
  try {
    await f(h);
    expect(h.errors).toEqual([]);
  } finally {
    await h.close();
  }
};
/** Pixels whose RGB differs at all between two frames of one size. */
const differing = (a: Rgba, b: Rgba) => {
  expect([a.w, a.h]).toEqual([b.w, b.h]);
  let n = 0;
  for (let p = 0; p < a.data.length; p += 4) if (a.data[p] !== b.data[p] || a.data[p + 1] !== b.data[p + 1] || a.data[p + 2] !== b.data[p + 2]) n++;
  return n;
};
const parts = (h: PageHandle) => h.hook<PageParts>("__paint.parts()");

describe("__paint.setMaterial and __paint.setField", () => {
  it("setMaterial(0, { fibre: 0 }) on paper flattens the fibre relief and parts() still reads materials.paper", async () => {
    let flat: Rgba | undefined;
    await withPage("&fibre=0", async (h) => {
      flat = await h.shot();
    });
    await withPage("", async (h) => {
      const before = await h.shot();
      const frames = await h.hook<number>("__paint.stats().frames");
      await h.hook("__paint.setMaterial(0, { fibre: 0 })");
      // The frozen page drew a frame for the change (stats() itself reads the canvas without counting one).
      expect(await h.hook<number>("__paint.stats().frames")).toBe(frames + 1);
      const after = await h.shot();
      // The fibres moved the light before; after, the frame is the one a page built with paper({ fibre: 0 }) draws.
      expect(differing(before, after)).toBeGreaterThan(0);
      expect(differing(after, flat!)).toBe(0);
      expect((await parts(h)).materials[0]).toMatchObject({ id: "paper", from: "materials.paper" });
    });
  });

  it("setField(0, { depth: 0 }) on water gives a flat sheet height", async () => {
    await withPage("&part=water", async (h) => {
      const span = async () => {
        const hs = (await h.hook<{ height: number[] }>("__paint.sheet()")).height;
        return Math.max(...hs) - Math.min(...hs);
      };
      expect(await span()).toBeGreaterThan(0);
      await h.hook("__paint.setField(0, { depth: 0 })");
      expect(await span()).toBe(0);
      // Still the kit's water, at the frozen time.
      expect((await parts(h)).fields[0]).toEqual({ id: "shape", from: "fields.water" });
      expect(await h.hook<string>("__paint.motion()")).toBe("still");
    });
  });

  it("setField makes only that field again: the text field keeps the ink it printed while the page's text is hidden", async () => {
    await withPage("", async (h) => {
      const ink = async () => (await h.hook<{ ink: number[] }>("__paint.sheet()")).ink.reduce((a, b) => a + b, 0);
      const printed = await ink();
      expect(printed).toBeGreaterThan(0);
      // As the relight check does before every law: the page's HTML text is hidden, so a text field made again now
      // would find nothing to print.
      await hideText(h);
      await h.hook("__paint.setField(0, { warp: 0 })");
      expect(await ink()).toBe(printed);
      expect((await parts(h)).fields).toEqual([
        { id: "shape", from: "fields.sheet" },
        { id: "ink", from: "fields.text" },
      ]);
    });
  });

  it("a custom material with no with throws its named error", async () => {
    await withPage("&part=custom", async (h) => {
      await expect(h.hook("__paint.setMaterial(0, { tone: 1 })")).rejects.toThrow(/__paint\.setMaterial: material 0 \(plain\) has no with/);
      await expect(h.hook("__paint.setField(0, { warp: 0 })")).rejects.toThrow(/__paint\.setField: field 0 \(shape\) has no with/);
      await expect(h.hook("__paint.setMaterial(4, { tone: 1 })")).rejects.toThrow(/no material at index 4/);
      // A put-back of a part the hook never changed does nothing, so it does not throw on a part with no `with`.
      await h.hook("__paint.setMaterial(0, null)");
      await h.hook("__paint.setField(0, null)");
    });
  });

  it("setLight(i, null) puts back the declared light, a prop it never declared included, and restore uses it", async () => {
    await withPage("", async (h) => {
      const before = await h.shot();
      const declared = await h.hook<LightInfo[]>("__paint.lights()");
      // A null on a light the hook never changed does nothing.
      await h.hook("__paint.setLight(1, null)");
      // `specular` is a prop the page's key never declared; a second change to the same light still goes back to the page's own.
      await h.hook("__paint.setLight(0, { specular: 0 })");
      await h.hook("__paint.moveLight(0, 1)");
      expect(differing(before, await h.shot())).toBeGreaterThan(0);
      await h.hook("__paint.setLight(0, null)");
      expect(differing(before, await h.shot())).toBe(0);
      expect(await h.hook<LightInfo[]>("__paint.lights()")).toEqual(declared);
      expect(declared[0]!.props).not.toHaveProperty("specular");
      await h.hook("__paint.setLight(0, { specular: 0, level: 0 })");
      await restore({ h, lights: declared });
      expect(differing(before, await h.shot())).toBe(0);
      expect(await h.hook<LightInfo[]>("__paint.lights()")).toEqual(declared);
    });
  });

  it("restore puts the page back pixel for pixel", async () => {
    await withPage("", async (h) => {
      const before = await h.shot();
      const declared = await parts(h);
      const c = { h, lights: await h.hook<LightInfo[]>("__paint.lights()") };
      await setMaterial(c, 0, { fibre: 0 });
      await setField(c, 0, { warp: 0 });
      // A second change to the same part: restore still goes back to the page's own, not to the first change.
      await setMaterial(c, 0, { translucency: 1 });
      expect(differing(before, await h.shot())).toBeGreaterThan(0);
      await restore(c);
      expect(differing(before, await h.shot())).toBe(0);
      expect(await parts(h)).toEqual(declared);
    });
  });
});
