// A check's changes to a still page wait for one draw (`PaintHook.defer`, harness.ts `OpenOpts.hold`), and a program the
// page drew with before is not compiled again (shade.ts `KEPT_PROGRAMS`). Neither may change a pixel a check reads.
import { createHash } from "node:crypto";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const FROZEN: OpenOpts = { dpr: 1, width: 480, height: 300, t: 2, seed: 1 };
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

type Info = { frames: number; compiles: number };
const info = (h: PageHandle) => h.hook<Info>("__paint.info()");
const hash = (d: ArrayLike<number> & ArrayBufferView) => createHash("sha256").update(new Uint8Array(d.buffer, d.byteOffset, d.byteLength)).digest("hex");
const look = async (h: PageHandle) => hash((await h.shot()).data);

async function onPage(rel: string, opts: OpenOpts, fn: (h: PageHandle) => Promise<void>) {
  const h = await openPage(`${server.url}/${rel}`, { ...FROZEN, ...opts });
  try {
    await fn(h);
    expect(h.errors).toEqual([]);
  } finally {
    await h.close();
  }
}

// One change of each kind a check makes: a light, a material, a field, the dial, the finish, the ink, the tokens, the clock.
const CHANGES = [
  "__paint.moveLight(0, 1)",
  "__paint.setLight(0, { level: 0.4 })",
  "__paint.setMaterial(0, { gloss: 0.7 })",
  "__paint.setField(0, {})",
  "__paint.setDetail(1)",
  "__paint.setGrain(0)",
  "__paint.setInk(false)",
  '__paint.setPalette({ "--ground": "rgb(40, 60, 90)" })',
  "__paint.setTime(3)",
];

describe("a held page draws when it is looked at", () => {
  it("many changes cost one draw, and give the pixels that a draw for each gives", async () => {
    let each = "";
    await onPage("test/pages/paper.html", {}, async (h) => {
      const before = (await info(h)).frames;
      for (const c of CHANGES) await h.hook(c);
      expect((await info(h)).frames - before, "unheld, each change draws").toBeGreaterThanOrEqual(CHANGES.length);
      each = await look(h);
    });
    await onPage("test/pages/paper.html", { hold: true }, async (h) => {
      const start = await look(h);
      const before = (await info(h)).frames;
      for (const c of CHANGES) await h.hook(c);
      expect((await info(h)).frames - before, "no change draws").toBe(0);
      const held = await look(h);
      expect((await info(h)).frames - before, "the look draws once").toBe(1);
      expect(held).toBe(each);
      expect(held, "the changes show").not.toBe(start);
      await look(h);
      expect((await info(h)).frames - before, "a second look draws nothing").toBe(1);
    });
  });

  it("a page at rest puts its draws off too, a change of its sheet included", async () => {
    const h = await openPage(`${server.url}/test/pages/paper.html`, { dpr: 1, width: 480, height: 300, seed: 1, hold: true, reduced: true });
    try {
      await look(h);
      expect(await h.hook("__paint.motion()")).toBe("still");
      const before = (await info(h)).frames;
      await h.hook("__paint.setDetail(1)");
      await h.hook("__paint.setGrain(0)");
      expect((await info(h)).frames - before, "no change draws").toBe(0);
      await look(h);
      expect((await info(h)).frames - before, "the look draws once").toBe(1);
    } finally {
      await h.close();
    }
  });

  it("a read gives the state as set, drawn or not", async () => {
    const reads = async (h: PageHandle) => {
      await h.hook("__paint.setLight(0, { level: 0.4 })");
      await h.hook("__paint.setDetail(1)");
      const { p5, p50, p95, p99 } = await h.hook<Record<"p5" | "p50" | "p95" | "p99", number>>("__paint.stats()");
      return { stats: [p5, p50, p95, p99], linear: hash((await h.linear(0, 0, 480, 300)).data), sheet: await h.hook("__paint.sheet().height.slice(0, 64)") };
    };
    let plain: unknown;
    await onPage("test/pages/paper.html", {}, async (h) => void (plain = await reads(h)));
    await onPage("test/pages/paper.html", { hold: true }, async (h) => expect(await reads(h)).toEqual(plain));
  });

  it("without the flush a screenshot shows the old frame, so the flush is what the look depends on", async () => {
    await onPage("test/pages/paper.html", { hold: true }, async (h) => {
      const start = await look(h);
      await h.hook("window.__flush = __paint.flush, __paint.flush = () => {}, __paint.setGrain(0)");
      expect(await look(h)).toBe(start);
      await h.hook("void (__paint.flush = window.__flush)");
      expect(await look(h)).not.toBe(start);
    });
  });

  it("turned off again, it draws what is undrawn", async () => {
    await onPage("test/pages/paper.html", { hold: true }, async (h) => {
      await look(h);
      const before = (await info(h)).frames;
      await h.hook("__paint.setGrain(0)");
      await h.hook("__paint.defer(false)");
      expect((await info(h)).frames - before).toBe(1);
      await h.hook("__paint.setGrain(1)");
      expect((await info(h)).frames - before).toBe(2);
    });
  });
});

describe("a program drawn with before", () => {
  it("is found again: a term switched off and on compiles once, and draws the same pixels", async () => {
    // The shadow's march is stitched into the shader's text, so switching it changes the program.
    await onPage("test/pages/shadow.html", { hold: true }, async (h) => {
      const with0 = await look(h);
      const c0 = (await info(h)).compiles;
      await h.hook("__paint.setLight(0, { shadow: null })");
      const without = await look(h);
      expect(without).not.toBe(with0);
      expect((await info(h)).compiles - c0, "the other program is new").toBe(1);
      await h.hook("__paint.setLight(0, null)");
      expect(await look(h)).toBe(with0);
      await h.hook("__paint.setLight(0, { shadow: null })");
      expect(await look(h)).toBe(without);
      expect((await info(h)).compiles - c0, "nothing compiles again").toBe(1);
    });
  });

  it("goes once eight newer ones were drawn, so a page that keeps changing its parts does not pile programs up", async () => {
    await onPage("test/pages/paper.html", {}, async (h) => {
      // A painter of its own, frozen by the page's ?t= as every painter here is. A comment in the material's text makes a new program.
      await h.hook(`(async () => {
        const { paint, materials, lights, fromPage } = await import("paint-kit");
        const own = materials.matte();
        const p = paint(document.createElement("canvas"), { palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }), materials: [own], lights: [lights.ambient(1)], fields: [] });
        window.__draw = (k) => { const n = __paint.info().compiles; p.set({ materials: [k === 0 ? own : { ...own, glsl: own.glsl + "// " + k }] }); return __paint.info().compiles - n; };
      })()`);
      const draw = (k: number) => h.hook<number>(`__draw(${k})`);
      for (let k = 1; k <= 8; k++) expect(await draw(k), `program ${k} is new`).toBe(1);
      expect(await draw(1), "the oldest of the eight is still there").toBe(0);
      expect(await draw(0), "the page's first is the ninth, and went").toBe(1);
    });
  });
});
