// Host mode (Phase 4 Task 17; spec behaviour 2, "Interface with stage-kit" rows 1, 2, 5, 12): `paint(host, opts)` on
// the test host (test/pages/host/host.js), a WebGL2 context and render targets of its own and a plain `PaintHost`.
//   (a)  no frame loop: three draws make no requestAnimationFrame call from paint-kit, and the host's canvas keeps its size;
//        a host whose gl is not a WebGL2 context throws a named error;
//   (b)  the picture is in the host's framebuffer, and the default framebuffer is untouched;
//   (c)  no pixel outside the rect changes (the target cleared to a known value, an inset rect), float and RGBA8;
//   (c2) two rects of one size give the same pixels, with grain, a halftone screen, foil and film, in both outputs;
//   (d)  seek, with fields.reactionDiffusion: draw(1), draw(3), draw(2) gives at 2 a fresh painter's draw(2); one
//        draw(3) equals 180 draws tick by tick, also with a pointer path set on a pointer-following key;
//   (e)  draw(settle) equals test/pages/timeline.html's reduced-motion frame;
//   (f)  a rect change between draws resizes the sheet, keeps the stateful plate's state and writes nothing outside the
//        new rect; a dpr change between draws redraws at the new ratio and writes nothing outside the rect.
// Every equality is exact (difference 0): both sides run the same program on the same inputs, so any difference is a
// fault, not rounding. The planted faults (test/faults/host-*/index.html, each a copy of the host page with only
// `globalThis.__PAINT_TEST_FAULT` set) must fail their row: host-own-loop (a), host-capped-step (d),
// host-ignores-rect (c), host-frag-at-window (c2), host-settle-tick-off (e: engine fault 'settle-tick-off').
// HOST_FAULT=<name> runs every row on that fault's copy instead.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/host/host.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const pageOf = (fault?: string) => (fault ? `test/faults/${fault}/index.html` : "test/pages/host/index.html");
const PAGE = pageOf(process.env.HOST_FAULT);
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const withPage = async <T>(rel: string, fn: (h: PageHandle) => Promise<T>, opts: { reduced?: boolean } = {}): Promise<T> => {
  const h = await openPage(`${server.url}/${rel}`, { dpr: 1, width: 320, height: 200, ...opts });
  try {
    if (rel.includes("host")) await h.page.waitForFunction("window.T?.ready === true");
    const r = await fn(h);
    expect(h.errors).toEqual([]);
    return r;
  } finally {
    await h.close();
  }
};

type Diff = { count: number; max: number };
// The page's helpers (host.js, scenes.js, paint) as `window.T`, untyped in the test.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

/** (a) Three draws on a fresh painter: rAF calls whose caller is paint-kit, the host canvas's size, and `settle`. */
const readLoop = (h: PageHandle) =>
  h.page.evaluate(async () => {
    const T = (window as Any).T;
    const raf = (window as Any).__raf;
    const { gl, canvas } = T.createContext(64, 40);
    const target = T.createTarget(gl, 64, 40, true);
    const before = raf.fromKit;
    const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: 64, h: 40 }), T.scenes.timeline());
    p.draw(0);
    p.draw(0.5);
    p.draw(1);
    // A loop started by paint-kit would have asked for its next frame by now.
    await new Promise((r) => setTimeout(r, 250));
    const out = { fromKit: raf.fromKit - before, canvas: [canvas.width, canvas.height], settle: p.settle as number, motion: (window as Any).__paint.motion() };
    p.dispose();
    return out;
  });

/** (c) A target cleared to a known value, one draw into an inset rect: channels changed outside and inside the rect. */
const readRect = (h: PageHandle, float: boolean) =>
  h.page.evaluate((float) => {
    const T = (window as Any).T;
    const W = 160;
    const H = 100;
    const rect = { x: 30, y: 20, w: 100, h: 60 };
    const { gl } = T.createContext(W, H);
    const target = T.createTarget(gl, W, H, float);
    target.clear([0.2, 0.4, 0.6, 0.8]);
    const before = target.read();
    const p = T.paint(T.hostOn(gl, target, rect), T.scenes.timeline());
    p.draw(1);
    const out = { ...T.changedByRect(before, target.read(), W, rect), pixels: rect.w * rect.h };
    p.dispose();
    return out;
  }, float);

/** (c2) The printed scene in two rects of one size on one target: the two rects' pixels compared. */
const readTwoRects = (h: PageHandle, float: boolean, shot?: string) =>
  h.page.evaluate((float) => {
    const T = (window as Any).T;
    const a = { x: 5, y: 3, w: 160, h: 100 };
    const b = { x: 187, y: 121, w: 160, h: 100 };
    const { gl } = T.createContext(360, 230);
    const target = T.createTarget(gl, 360, 230, float);
    target.clear([0, 0, 0, 0]);
    const pa = T.paint(T.hostOn(gl, target, a), T.scenes.printed());
    const pb = T.paint(T.hostOn(gl, target, b), T.scenes.printed());
    pa.draw(2);
    pb.draw(2);
    const out: Diff = T.diff(target.read(a.x, a.y, a.w, a.h), target.read(b.x, b.y, b.w, b.h));
    T.show(target, T.view);
    pa.dispose();
    pb.dispose();
    return out;
  }, float).then(async (d) => {
    if (shot) await h.page.screenshot({ path: path.join(ROOT, "out/host", shot), clip: { x: 0, y: 0, width: 360, height: 230 } });
    return d;
  });

/**
 * (d) The grown scene (fields.reactionDiffusion) on a 96 x 60 float target. `seek`: draw(1), draw(3), draw(2) against a
 * fresh painter's draw(2), with the frames at 3 and 2 compared too (the seek is not vacuous: the plate moves); `ticks`:
 * one draw(3) against 180 draws, one tick each.
 */
const readSeek = (h: PageHandle, part: "seek" | "ticks" | "path") =>
  h.page.evaluate((part) => {
    const T = (window as Any).T;
    const { gl } = T.createContext(96, 60);
    // "path": the pointer-following key (scenes.js `pointed`) with a path set through the hook, across the sheet and
    // back over the 3 s (builder stops, chosen before any reading).
    const PATH = [
      { t: 0, x: 0.1, y: 0.2 },
      { t: 1.5, x: 0.9, y: 0.8 },
      { t: 3, x: 0.3, y: 0.6 },
    ];
    // A pointer-following light needs a pointer element in host mode (Task 19). It covers the whole viewport, so the
    // path's viewport fractions are its fractions too, as before the surface (fractions of the rect).
    const el = part === "path" ? T.scenes.placed("div", { left: 0, top: 0, width: innerWidth, height: innerHeight }) : null;
    const frame = (draws: number[]) => {
      const target = T.createTarget(gl, 96, 60, true);
      const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: 96, h: 60 }, el ? { pointerElement: el } : {}), part === "path" ? T.scenes.pointed() : T.scenes.grown());
      if (part === "path") (window as Any).__paint.setPointerPath(PATH);
      const reads: Float32Array[] = [];
      for (const t of draws) {
        p.draw(t);
        reads.push(target.read());
      }
      p.dispose();
      target.dispose();
      return reads;
    };
    if (part === "seek") {
      const [, at3, at2] = frame([1, 3, 2]);
      const [fresh2] = frame([2]);
      return { seek: T.diff(at2, fresh2) as Diff, moved: T.diff(at3, at2) as Diff };
    }
    const [once] = frame([3]);
    const stepped = frame(Array.from({ length: 180 }, (_, k) => (k + 1) / 60));
    // The path half is not vacuous: the frame at 3 differs from the frame at 1/60 (the key moved with the pointer).
    return { ticks: T.diff(once, stepped[179]) as Diff, moved: T.diff(stepped[0], stepped[179]) as Diff };
  }, part);

/** (e) The host's draw(settle) of timeline.html's call on a 320 x 200 RGBA8 target (display output). */
const readSettleHost = (h: PageHandle) =>
  h.page.evaluate(() => {
    const T = (window as Any).T;
    const { gl } = T.createContext(320, 200);
    const target = T.createTarget(gl, 320, 200, false);
    const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: 320, h: 200 }), T.scenes.timeline());
    p.draw(p.settle);
    const out = { settle: p.settle as number, data: Array.from(target.read() as Uint8Array) };
    p.dispose();
    return out;
  });

/**
 * (e) The standalone page's reduced-motion frame, as the GL values the canvas holds: a redraw forced through the hook
 * (setGrain at the page's own grain) and read in the same task, as the drawing buffer is not kept.
 */
const readSettleStandalone = (h: PageHandle) =>
  h.page.evaluate(() => {
    const hook = (window as Any).__paint;
    const gl = document.querySelector("canvas")!.getContext("webgl2")!;
    hook.setGrain(hook.grain());
    const data = new Uint8Array(320 * 200 * 4);
    gl.readPixels(0, 0, 320, 200, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return { settle: hook.stats().settle as number, motion: hook.motion() as string, data: Array.from(data) };
  });

/**
 * (f) The grown scene drawn at rect A, then at rect B (a new size and corner) after the target is cleared, against a
 * fresh painter drawn at rect B on a second target: channels changed outside B, B's pixels compared, and how many
 * times the moved painter made its plate (its field's `init`, counted by a wrapper).
 */
const readRectChange = (h: PageHandle) =>
  h.page.evaluate(() => {
    const T = (window as Any).T;
    const W = 260;
    const H = 170;
    const a = { x: 10, y: 10, w: 120, h: 80 };
    const b = { x: 50, y: 40, w: 200, h: 120 };
    const { gl } = T.createContext(W, H);
    const moved = T.createTarget(gl, W, H, true);
    const host = T.hostOn(gl, moved, a);
    const scene = T.scenes.grown();
    const plate = scene.fields[0];
    let inits = 0;
    scene.fields[0] = {
      ...plate,
      init(gl: unknown, ctx: unknown) {
        inits++;
        return plate.init(gl, ctx);
      },
    };
    const p = T.paint(host, scene);
    p.draw(0.5);
    host.rect = { ...b };
    moved.clear([0.2, 0.4, 0.6, 0.8]);
    const before = moved.read();
    p.draw(1);
    const after = moved.read();
    const fresh = T.createTarget(gl, W, H, true);
    const q = T.paint(T.hostOn(gl, fresh, b), T.scenes.grown());
    q.draw(1);
    const out = { ...T.changedByRect(before, after, W, b), same: T.diff(moved.read(b.x, b.y, b.w, b.h), fresh.read(b.x, b.y, b.w, b.h)) as Diff, inits };
    p.dispose();
    q.dispose();
    return out;
  });

/**
 * (f) dpr: the printed scene (its halftone screen's cell is CSS px times the dpr) drawn at one rect at dpr 1, then at
 * dpr 2 with the same rect after the target is cleared, against a fresh painter at dpr 2: channels changed outside
 * the rect, the rect's pixels compared, and the frames at dpr 1 and 2 compared (the change is not vacuous).
 */
const readDprChange = (h: PageHandle) =>
  h.page.evaluate(() => {
    const T = (window as Any).T;
    const W = 220;
    const H = 150;
    const r = { x: 30, y: 20, w: 160, h: 100 };
    const { gl } = T.createContext(W, H);
    const moved = T.createTarget(gl, W, H, true);
    const host = T.hostOn(gl, moved, r);
    const p = T.paint(host, T.scenes.printed());
    p.draw(1);
    const at1 = moved.read(r.x, r.y, r.w, r.h);
    host.dpr = 2;
    moved.clear([0.2, 0.4, 0.6, 0.8]);
    const before = moved.read();
    p.draw(1);
    const after = moved.read();
    const fresh = T.createTarget(gl, W, H, true);
    const q = T.paint(T.hostOn(gl, fresh, r, { dpr: 2 }), T.scenes.printed());
    q.draw(1);
    const at2 = moved.read(r.x, r.y, r.w, r.h);
    const out = { ...T.changedByRect(before, after, W, r), same: T.diff(at2, fresh.read(r.x, r.y, r.w, r.h)) as Diff, moved: T.diff(at1, at2) as Diff };
    p.dispose();
    q.dispose();
    return out;
  });

/** rgb channels of two RGBA arrays that differ (alpha left out), and the largest difference. */
const rgbDiff = (a: number[], b: number[]): Diff => {
  let count = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    if (i % 4 === 3) continue;
    const d = Math.abs(a[i]! - b[i]!);
    if (d > 0) count++;
    max = Math.max(max, d);
  }
  return { count, max };
};

describe("host mode", () => {
  it("(a) no frame loop: three draws make no requestAnimationFrame call from paint-kit, and no canvas resize", async () => {
    const r = await withPage(PAGE, readLoop);
    console.log(`HOST a: ${JSON.stringify(r)}`);
    expect(r.fromKit, "requestAnimationFrame calls from paint-kit").toBe(0);
    expect(r.canvas, "the host canvas's size").toEqual([64, 40]);
    // timeline.html's SETTLE_TICKS (60) at STEP 1/60 s.
    expect(r.settle).toBe(1);
    expect(r.motion).toBe("still");
  });

  it("(a) a host whose gl is not a WebGL2 context throws a named error", async () => {
    const r = await withPage(PAGE, (h) =>
      h.page.evaluate(() => {
        const T = (window as Any).T;
        const rect = { x: 0, y: 0, w: 64, h: 40 };
        const thrown = (gl: unknown) => {
          try {
            T.paint({ gl, framebuffer: null, rect, dpr: 1, float: false }, T.scenes.timeline()).dispose();
            return "no error";
          } catch (e) {
            return (e as Error).message;
          }
        };
        const webgl1 = document.createElement("canvas").getContext("webgl");
        return { none: thrown(null), webgl1: webgl1 ? thrown(webgl1) : "no WebGL1 context here" };
      }),
    );
    console.log(`HOST a gl: ${JSON.stringify(r)}`);
    expect(r.none).toBe("paint-kit: PaintHost.gl must be a WebGL2 context");
    if (r.webgl1 !== "no WebGL1 context here") expect(r.webgl1).toBe("paint-kit: PaintHost.gl must be a WebGL2 context");
  });

  it("(b) the picture is in the host's framebuffer, and the default framebuffer is untouched", async () => {
    const r = await withPage(PAGE, (h) =>
      h.page.evaluate(() => {
        const T = (window as Any).T;
        const { gl } = T.createContext(64, 40);
        T.clearDefault(gl, [0.25, 0.5, 0.75, 1]);
        const before = T.readDefault(gl, 0, 0, 64, 40);
        const target = T.createTarget(gl, 64, 40, true);
        target.clear([0, 0, 0, 0]);
        const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: 64, h: 40 }), T.scenes.timeline());
        p.draw(1);
        const frame: Float32Array = target.read();
        let opaque = 0;
        let lit = 0;
        for (let i = 0; i < frame.length; i += 4) {
          if (frame[i + 3] === 1) opaque++;
          if (frame[i]! > 0 && frame[i + 1]! > 0 && frame[i + 2]! > 0) lit++;
        }
        const out = { defaultChanged: T.diff(before, T.readDefault(gl, 0, 0, 64, 40)) as Diff, pixels: 64 * 40, opaque, lit };
        p.dispose();
        return out;
      }),
    );
    console.log(`HOST b: ${JSON.stringify(r)}`);
    expect(r.defaultChanged.count, "default framebuffer channels changed").toBe(0);
    // The sheet field writes no coverage, so the surface covers every pixel: linear output's alpha is 1 there, and lit.
    expect(r.opaque, "pixels of the target with the surface's alpha 1").toBe(r.pixels);
    expect(r.lit, "pixels of the target with light in every channel").toBe(r.pixels);
  });

  it("(c) no pixel outside the rect changes, float and RGBA8 targets", async () => {
    const r = await withPage(PAGE, async (h) => ({ float: await readRect(h, true), rgba8: await readRect(h, false) }));
    console.log(`HOST c: ${JSON.stringify(r)}`);
    for (const k of ["float", "rgba8"] as const) {
      expect(r[k].outside, `${k}: channels changed outside the rect`).toBe(0);
      // Every pixel inside is drawn: at least its alpha (0.8 before, 1 after) changes.
      expect(r[k].inside, `${k}: channels changed inside the rect`).toBeGreaterThanOrEqual(r[k].pixels);
    }
  });

  it("(c2) two rects of one size give the same pixels: grain, a halftone screen, foil and film", async () => {
    const r = await withPage(PAGE, async (h) => ({ display: await readTwoRects(h, false, "c2-display.png"), linear: await readTwoRects(h, true) }));
    console.log(`HOST c2: ${JSON.stringify(r)}`);
    expect(r.display, "display output (grain, dither, screen), RGBA8").toEqual({ count: 0, max: 0 });
    expect(r.linear, "linear output (screen), RGBA16F").toEqual({ count: 0, max: 0 });
  });

  it("(d) seek: draw(1), draw(3), draw(2) gives a fresh painter's draw(2)", async () => {
    const r = await withPage(PAGE, (h) => readSeek(h, "seek"));
    console.log(`HOST d seek: ${JSON.stringify(r)}`);
    expect(r.seek, "the frame at 2 after 3 against a fresh draw(2)").toEqual({ count: 0, max: 0 });
    expect(r.moved!.count, "the frames at 3 and at 2 differ (the plate moves)").toBeGreaterThan(0);
  });

  it("(d) seek: one draw(3) equals 180 draws tick by tick", async () => {
    const r = await withPage(PAGE, (h) => readSeek(h, "ticks"));
    console.log(`HOST d ticks: ${JSON.stringify(r)}`);
    expect(r.ticks, "draw(3) against draws at 1/60, 2/60, ... 3").toEqual({ count: 0, max: 0 });
  });

  it("(d) seek with a pointer path: one draw(3) equals 180 draws tick by tick", async () => {
    const r = await withPage(PAGE, (h) => readSeek(h, "path"));
    console.log(`HOST d path: ${JSON.stringify(r)}`);
    expect(r.ticks, "draw(3) against draws at 1/60, 2/60, ... 3, the pointer on its path").toEqual({ count: 0, max: 0 });
    expect(r.moved!.count, "the frames at 1/60 and at 3 differ (the key follows the pointer)").toBeGreaterThan(0);
  });

  it("(e) draw(settle) equals the standalone page's reduced-motion frame (timeline.html)", async () => {
    const alone = await withPage("test/pages/timeline.html", readSettleStandalone, { reduced: true });
    const hosted = await withPage(PAGE, readSettleHost);
    const d = rgbDiff(hosted.data, alone.data);
    console.log(`HOST e: standalone settle ${alone.settle} motion ${alone.motion}; host settle ${hosted.settle}; rgb ${JSON.stringify(d)}`);
    expect(alone.motion, "the standalone page rests").toBe("still");
    expect(hosted.settle).toBe(alone.settle);
    // rgb only: the standalone canvas has no alpha channel (alpha: false reads 255).
    expect(d).toEqual({ count: 0, max: 0 });
  });

  it("(f) a rect change between draws resizes the sheet and writes nothing outside the new rect", async () => {
    const r = await withPage(PAGE, readRectChange);
    console.log(`HOST f: ${JSON.stringify(r)}`);
    expect(r.outside, "channels changed outside the new rect").toBe(0);
    expect(r.inside).toBeGreaterThan(0);
    // The moved painter's frame in its new rect is a fresh painter's there: the sheet is the new rect's size, and the
    // plate's state survives the resize (it is not lost: it steps on from tick 30 to tick 60 as the fresh one steps
    // from 0). The plate (512 x 512) does not depend on the rect, so a plate made again at the resize would give this
    // frame too: by a replay from the seed, or as a new plate that catches up on its own tick clock (MAX_CATCHUP ticks
    // a draw, caught up well before tick 60; fix round 1's plant measured `same` 0 for it). The plate made once (one
    // `init`, at paint) shows that the resize kept the state rather than rebuilt it.
    expect(r.same, "the moved painter against a fresh painter at the new rect").toEqual({ count: 0, max: 0 });
    expect(r.inits, "times the moved painter made its plate").toBe(1);
  });

  it("(f) dpr: a dpr change between draws redraws at the new ratio and writes nothing outside the rect", async () => {
    const r = await withPage(PAGE, readDprChange);
    console.log(`HOST f dpr: ${JSON.stringify(r)}`);
    expect(r.outside, "channels changed outside the rect").toBe(0);
    expect(r.inside).toBeGreaterThan(0);
    expect(r.same, "the painter after the change against a fresh painter at dpr 2").toEqual({ count: 0, max: 0 });
    expect(r.moved.count, "the frames at dpr 1 and dpr 2 differ (the screen's cell doubles)").toBeGreaterThan(0);
  });
});

describe("host mode: the planted faults fail their rows", () => {
  it("host-own-loop fails (a)", async () => {
    const r = await withPage(pageOf("host-own-loop"), readLoop);
    console.log(`HOST fault host-own-loop a: ${JSON.stringify(r)}`);
    expect(r.fromKit).toBeGreaterThan(0);
  });

  it("host-ignores-rect fails (c)", async () => {
    const r = await withPage(pageOf("host-ignores-rect"), (h) => readRect(h, true));
    console.log(`HOST fault host-ignores-rect c: ${JSON.stringify(r)}`);
    expect(r.outside).toBeGreaterThan(0);
  });

  it("host-frag-at-window fails (c2)", async () => {
    const r = await withPage(pageOf("host-frag-at-window"), async (h) => ({ display: await readTwoRects(h, false), linear: await readTwoRects(h, true) }));
    console.log(`HOST fault host-frag-at-window c2: ${JSON.stringify(r)}`);
    expect(r.display.count).toBeGreaterThan(0);
    expect(r.linear.count).toBeGreaterThan(0);
  });

  it("host-settle-tick-off fails (e)", async () => {
    const alone = await withPage("test/pages/timeline.html", readSettleStandalone, { reduced: true });
    const hosted = await withPage(pageOf("host-settle-tick-off"), readSettleHost);
    const d = rgbDiff(hosted.data, alone.data);
    console.log(`HOST fault host-settle-tick-off e: standalone settle ${alone.settle}; host settle ${hosted.settle}; rgb ${JSON.stringify(d)}`);
    expect(hosted.settle).not.toBe(alone.settle);
    expect(d.count, "rgb channels of the host's settle frame that differ from the standalone one").toBeGreaterThan(0);
  });

  it("host-capped-step fails (d)", async () => {
    const r = await withPage(pageOf("host-capped-step"), async (h) => ({ ...(await readSeek(h, "seek")), ...(await readSeek(h, "ticks")) }));
    console.log(`HOST fault host-capped-step d: ${JSON.stringify(r)}`);
    expect(r.seek!.count).toBeGreaterThan(0);
    expect(r.ticks!.count).toBeGreaterThan(0);
  });
});
