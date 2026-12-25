// Host mode's surface rectangle, pointer element and frame read (Phase 4 Task 19; spec behaviours 10 and 12,
// "Interface with stage-kit" rows 11, 13 and 16), on the test host (test/pages/host/host.js):
//   (a) with a surface rectangle, a text page draws its ink where the standalone page does: the sheet's ink channel of a
//       host painter whose surface is a placeholder box equals a standalone painter's on a canvas at that box;
//   (b) a live pointer on the pointer element moves a follow light as the window's pointer moves it standalone;
//   (c) with no surface, fields.text, a pointer-following light and a pointer-driven tilt each throw their named error,
//       and fields.halftone sizes its cell from rect.w / dpr; a refused text field leaves the painter as it was and
//       makes no GL objects;
//   (d) host mode with `float: false` and display output matches the standalone frame under `?nofloat=1`, `stats()`
//       reads the same, and `linear()` is refused by name; with linear output `stats()` refuses before it reads; a read
//       of a multisampled framebuffer, or one that raises a GL error, throws by name;
//   (e) the hook's read of a float target returns a value above 1 under a key at level 4: it is the rect of the target
//       as the host holds it, rows top to bottom; a colour-scheme switch moves it; a display-output host's linear read
//       (its own float target) equals it;
//   (f) `moveLight` and `setLight` change a host frame as they change a standalone one.
// Every equality is exact (difference 0): both sides run the same programs on the same inputs. The planted fault
// host-text-at-window (test/faults/host-text-at-window/index.html) must fail (a). HOST_FAULT=<name> runs every row on
// that fault's copy instead.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/host/surface.test.ts -t "<row name>"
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

const withPage = async <T>(rel: string, fn: (h: PageHandle) => Promise<T>): Promise<T> => {
  const h = await openPage(`${server.url}/${rel}`, { dpr: 1, width: 320, height: 200 });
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

/** The surface's box on the page, CSS px (builder: inside the 320 x 200 viewport, off its corner, chosen before any reading). */
const BOX = { left: 40, top: 30, width: 240, height: 140 };

/**
 * (a) The ink channel of the sheet, the whole sheet: a standalone painter on a canvas at BOX, then a host painter whose
 * surface is a placeholder at BOX (rect 0, 0, 240, 140 at dpr 1, so both sheets are 240 x 140).
 */
const readInk = async (h: PageHandle, shot?: string) => {
  const r = await h.page.evaluate(async (box) => {
    const T = (window as Any).T;
    const scene = () => T.scenes.boxedText(box);
    scene();
    await document.fonts.ready;
    const canvas = T.scenes.placed("canvas", box);
    const alone = T.paint(canvas, scene());
    const a = (window as Any).__paint.sheetRegion(0, 0, box.width, box.height).ink as number[];
    alone.dispose();
    canvas.remove();
    const el = T.scenes.placed("div", box);
    const { gl } = T.createContext(box.width, box.height);
    const target = T.createTarget(gl, box.width, box.height, true);
    const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: box.width, h: box.height }, { surface: () => el.getBoundingClientRect(), pointerElement: el }), scene());
    p.draw(0);
    const b = (window as Any).__paint.sheetRegion(0, 0, box.width, box.height).ink as number[];
    p.dispose();
    // The host's frame on a 2D canvas over the placeholder, for a screenshot to read by eye.
    const shown = T.scenes.placed("canvas", box);
    shown.id = "shot";
    T.show(target, shown);
    return { inked: a.filter((v) => v > 0).length, n: a.length, same: T.diff(a, b) as Diff };
  }, BOX);
  if (shot) await h.page.locator("#shot").screenshot({ path: path.join(ROOT, "out/host", shot) });
  return r;
};

/**
 * (b) A frame of the follow scene as the hook's linear read, at rest and after a live move to POINT. Ease 1 (no lag:
 * the eased pointer lands on the live input after one tick on both sides) and warp 0 (no drift with time: the frame
 * depends on the pointer alone), so a live standalone frame and a host draw can be laid side by side.
 */
const POINT = { x: BOX.left + 60, y: BOX.top + 105 };
const settle = (h: PageHandle) => h.page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
const readFollow = async (h: PageHandle, hosted: boolean) => {
  const rest = await h.page.evaluate(
    ({ box, hosted }) => {
      const T = (window as Any).T;
      const el = T.scenes.placed(hosted ? "div" : "canvas", box);
      const W = (window as Any).W = { el } as Any;
      if (hosted) {
        const { gl } = T.createContext(box.width, box.height);
        W.target = T.createTarget(gl, box.width, box.height, true);
        W.p = T.paint(T.hostOn(gl, W.target, { x: 0, y: 0, w: box.width, h: box.height }, { surface: () => el.getBoundingClientRect(), pointerElement: el }), T.scenes.pointed(1, 0));
        W.p.draw(0);
      } else W.p = T.paint(el, T.scenes.pointed(1, 0));
      return Array.from((window as Any).__paint.linear(0, 0, box.width, box.height).data as Float32Array);
    },
    { box: BOX, hosted },
  );
  await h.page.mouse.move(POINT.x, POINT.y);
  await settle(h);
  const moved = await h.page.evaluate((box) => {
    const W = (window as Any).W;
    // A host draw half a second on: the pointer steps the ticks it crossed toward the live input.
    W.p.draw?.(0.5);
    const out = Array.from((window as Any).__paint.linear(0, 0, box.width, box.height).data as Float32Array);
    W.p.dispose();
    return out;
  }, BOX);
  return { rest, moved };
};

/** (c) The error each paint call throws on a host with no surface and no pointer element ("" when none). */
const readNamedErrors = (h: PageHandle) =>
  h.page.evaluate(() => {
    const T = (window as Any).T;
    const { gl } = T.createContext(160, 100);
    const target = T.createTarget(gl, 160, 100, true);
    const rect = { x: 0, y: 0, w: 160, h: 100 };
    const thrown = (fn: () => void) => {
      try {
        fn();
        return "";
      } catch (e) {
        return (e as Error).message;
      }
    };
    const tilted = { ...T.scenes.timeline(), pointer: { ease: 0.2 }, tilt: { max: 12, drive: "pointer" } };
    const still = T.paint(T.hostOn(gl, target, rect), T.scenes.timeline());
    const out = {
      text: thrown(() => T.paint(T.hostOn(gl, target, rect), T.scenes.text())),
      follow: thrown(() => T.paint(T.hostOn(gl, target, rect), T.scenes.pointed())),
      followWithBoxOnly: thrown(() => T.paint(T.hostOn(gl, target, rect, { surface: () => new DOMRect(0, 0, 160, 100) }), T.scenes.pointed())),
      followBySet: thrown(() => still.set({ lights: T.scenes.pointed().lights })),
      tilt: thrown(() => T.paint(T.hostOn(gl, target, rect), tilted)),
    };
    still.dispose();
    return out;
  });

/**
 * (c) fields.halftone with no surface sizes its cell from rect.w / dpr: its frame equals the frame with a surface box
 * of that width (160 CSS px at dpr 1), and differs from one of half that width (the cell's CSS px double in buffer px).
 */
const readHalftoneFallback = (h: PageHandle) =>
  h.page.evaluate(() => {
    const T = (window as Any).T;
    const { gl } = T.createContext(160, 100);
    const frame = (extra: Any) => {
      const target = T.createTarget(gl, 160, 100, true);
      const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: 160, h: 100 }, extra), T.scenes.halftone());
      p.draw(1);
      const out = target.read();
      p.dispose();
      target.dispose();
      return out;
    };
    const none = frame({});
    return { asRect: T.diff(none, frame({ surface: () => new DOMRect(0, 0, 160, 100) })) as Diff, half: T.diff(none, frame({ surface: () => new DOMRect(0, 0, 80, 100) })) as Diff };
  });

/**
 * (c) A refused text field on a host with no surface. `paint`: the GL objects the call makes (create* calls counted on
 * the context). `set({ fields })` on a running painter of grown fields (their runtimes hold GL objects): the throw, the
 * hook's field kinds before and after it, then the next draw against the one before it (the painter still draws its
 * old frame), any throw from that draw, and the GL error it leaves.
 */
const OBJECTS = ["createTexture", "createFramebuffer", "createRenderbuffer", "createBuffer", "createVertexArray", "createProgram", "createShader", "createQuery", "createSampler"];
const readRefusedText = (h: PageHandle) =>
  h.page.evaluate((names) => {
    const T = (window as Any).T;
    const { gl } = T.createContext(160, 100);
    const target = T.createTarget(gl, 160, 100, true);
    const rect = { x: 0, y: 0, w: 160, h: 100 };
    let made = 0;
    for (const k of names) {
      const f = (gl as Any)[k].bind(gl);
      (gl as Any)[k] = (...a: unknown[]) => (made++, f(...a));
    }
    const thrown = (fn: () => void) => {
      try {
        fn();
        return "";
      } catch (e) {
        return (e as Error).message;
      }
    };
    const paintError = thrown(() => T.paint(T.hostOn(gl, target, rect), T.scenes.text()));
    const madeByPaint = made;
    const p = T.paint(T.hostOn(gl, target, rect), T.scenes.grown());
    const kinds = () => ((window as Any).__paint.fields() as { kind: string }[]).map((f) => f.kind).join();
    p.draw(1);
    const before = target.read();
    const kindsBefore = kinds();
    const setError = thrown(() => p.set({ fields: T.scenes.text().fields }));
    const kindsAfter = kinds();
    const drawError = thrown(() => p.draw(1));
    const after = target.read();
    const glError = gl.getError();
    p.dispose();
    return { paintError, madeByPaint, setError, kindsBefore, kindsAfter, drawError, frame: T.diff(before, after) as Diff, glError };
  }, OBJECTS);

/**
 * (d) `stats()` on a host painter with linear output into a float target: its error, and the readPixels calls it made
 * (counted on the context) before it refused.
 */
const readLinearStats = (h: PageHandle) =>
  h.page.evaluate(() => {
    const T = (window as Any).T;
    const { gl } = T.createContext(160, 100);
    const target = T.createTarget(gl, 160, 100, true);
    const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: 160, h: 100 }), T.scenes.timeline());
    p.draw(1);
    let reads = 0;
    const f = gl.readPixels.bind(gl) as (...a: unknown[]) => void;
    (gl as Any).readPixels = (...a: unknown[]) => (reads++, f(...a));
    let error = "";
    try {
      (window as Any).__paint.stats();
    } catch (e) {
      error = (e as Error).message;
    }
    p.dispose();
    return { error, reads };
  });

/**
 * (d) A host read that would give zeros: `stats()` on a display-output painter over a multisampled framebuffer (an RGBA8
 * renderbuffer at 4 samples), and over an RGBA8 target the host calls float (its FLOAT read is a GL error).
 */
const readBadTargets = (h: PageHandle) =>
  h.page.evaluate(() => {
    const T = (window as Any).T;
    const { gl } = T.createContext(160, 100);
    const rect = { x: 0, y: 0, w: 160, h: 100 };
    const statsError = (host: Any) => {
      const p = T.paint(host, T.scenes.timeline());
      p.draw(1);
      let error = "";
      try {
        (window as Any).__paint.stats();
      } catch (e) {
        error = (e as Error).message;
      }
      p.dispose();
      return error;
    };
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, gl.RGBA8, 160, 100);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const multisampled = statsError({ gl, framebuffer: fb, rect: { ...rect }, dpr: 1, float: false, output: "display" });
    const rgba8 = T.createTarget(gl, 160, 100, false);
    const calledFloat = statsError(T.hostOn(gl, rgba8, rect, { float: true, output: "display" }));
    return { complete: status === gl.FRAMEBUFFER_COMPLETE, multisampled, calledFloat };
  });

/** (d) timeline.html under `?nofloat=1&t=1`: its frame (rgb of the canvas, 320 x 200) and its stats. */
const readNoFloatStandalone = (h: PageHandle) =>
  h.page.evaluate(() => {
    const hook = (window as Any).__paint;
    const gl = document.querySelector("canvas")!.getContext("webgl2")!;
    hook.setGrain(hook.grain());
    const data = new Uint8Array(320 * 200 * 4);
    gl.readPixels(0, 0, 320, 200, gl.RGBA, gl.UNSIGNED_BYTE, data);
    const { p5, p50, p95, p99 } = hook.stats();
    return { data: Array.from(data), stats: [p5, p50, p95, p99] as number[] };
  });

/** (d) The host page under `?nofloat=1`: timeline's call into an RGBA8 target (display output) at the whole 320 x 200. */
const readNoFloatHost = (h: PageHandle) =>
  h.page.evaluate(() => {
    const T = (window as Any).T;
    const { gl } = T.createContext(320, 200);
    const target = T.createTarget(gl, 320, 200, false);
    const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: 320, h: 200 }), T.scenes.timeline());
    p.draw(1);
    const hook = (window as Any).__paint;
    const { p5, p50, p95, p99 } = hook.stats();
    let linear = "";
    try {
      hook.linear(0, 0, 10, 10);
    } catch (e) {
      linear = (e as Error).message;
    }
    const out = { data: Array.from(target.read() as Uint8Array), stats: [p5, p50, p95, p99] as number[], linear };
    p.dispose();
    return out;
  });

/** (e) Target 200 x 140, rect (20, 10, 160, 100): the scene drawn at 1, and a host-written mark inside the rect after it. */
const E = { W: 200, H: 140, rect: { x: 20, y: 10, w: 160, h: 100 }, mark: { x: 30, y: 20, w: 8, h: 6, v: 7 } };
const readBright = (h: PageHandle, output: "linear" | "display") =>
  h.page.evaluate(
    ({ W, H, rect, mark, output }) => {
      const T = (window as Any).T;
      const { gl } = T.createContext(W, H);
      const float = output === "linear";
      const target = T.createTarget(gl, W, H, float);
      const p = T.paint(T.hostOn(gl, target, rect, { output }), T.scenes.bright());
      p.draw(1);
      const hook = (window as Any).__paint;
      const read = () => Array.from(hook.linear(0, 0, rect.w, rect.h).data as Float32Array);
      const first = read();
      // The host's own content, written into the rect after paint-kit's draw: the read is of the target as it is now.
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(rect.x + mark.x, rect.y + mark.y, mark.w, mark.h);
      gl.clearColor(mark.v, mark.v, mark.v, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const marked = read();
      // The target's rect, rows flipped to top down, as the hook's read gives them.
      const raw = target.read(rect.x, rect.y, rect.w, rect.h) as Float32Array | Uint8Array;
      const own: number[] = [];
      for (let r = rect.h - 1; r >= 0; r--) for (let i = 0; i < rect.w * 4; i++) own.push(raw[r * rect.w * 4 + i]!);
      (window as Any).E = { p, read };
      let max = 0;
      for (let i = 0; i < first.length; i++) if (i % 4 !== 3) max = Math.max(max, first[i]!);
      return { first, max, marked, own };
    },
    { ...E, output },
  );

/** (e) The next frame's read after the colour scheme switched (the page's own dark tokens; the test writes no colour). */
const readAfterScheme = async (h: PageHandle) => {
  await h.page.emulateMedia({ colorScheme: "dark" });
  await settle(h);
  return h.page.evaluate(() => {
    const { p, read } = (window as Any).E;
    p.draw(1);
    const out = read();
    p.dispose();
    return out as number[];
  });
};

/**
 * (f) The frame at 1 as drawn, after `moveLight(0, 1)` and after `setLight(0, { level: 0.4 })` (builder: a level well
 * under the page's 0.85, chosen before any reading). Standalone: timeline.html `?t=1`, read in the same task as the
 * change's redraw (the drawing buffer is not kept); host: the next `draw(1)` into an RGBA8 target at the whole 320 x 200.
 */
const readLightChanges = (h: PageHandle, hosted: boolean) =>
  h.page.evaluate((hosted) => {
    const T = (window as Any).T;
    const hook = () => (window as Any).__paint;
    let read: () => number[];
    let draw = () => {};
    let done = () => {};
    if (hosted) {
      const { gl } = T.createContext(320, 200);
      const target = T.createTarget(gl, 320, 200, false);
      const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: 320, h: 200 }), T.scenes.timeline());
      draw = () => p.draw(1);
      read = () => Array.from(target.read() as Uint8Array);
      done = () => p.dispose();
    } else {
      const gl = document.querySelector("canvas")!.getContext("webgl2")!;
      hook().setGrain(hook().grain());
      read = () => {
        const data = new Uint8Array(320 * 200 * 4);
        gl.readPixels(0, 0, 320, 200, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return Array.from(data);
      };
    }
    draw();
    const declared = read();
    hook().moveLight(0, 1);
    draw();
    const moved = read();
    hook().setLight(0, { level: 0.4 });
    draw();
    const set = read();
    const { p50 } = hook().stats();
    done();
    return { declared, moved, set, p50: p50 as number };
  }, hosted);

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
const allDiff = (a: number[], b: number[]): Diff => {
  let count = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i]! - b[i]!);
    if (d > 0) count++;
    max = Math.max(max, d);
  }
  return { count, max };
};

describe("host mode: surface, pointer element, frame read", () => {
  it("(a) with a surface rectangle, a text page draws its ink where the standalone page does", async () => {
    const r = await withPage(PAGE, (h) => readInk(h, "surface-a.png"));
    console.log(`SURFACE a (${PAGE}): ${JSON.stringify(r)}`);
    expect(r.inked, "sheet pixels with ink (the row is not vacuous)").toBeGreaterThan(0);
    expect(r.same, "the host sheet's ink against the standalone sheet's").toEqual({ count: 0, max: 0 });
  });

  it("(b) the pointer on the pointer element moves a follow light as standalone", async () => {
    const alone = await withPage(PAGE, (h) => readFollow(h, false));
    const hosted = await withPage(PAGE, (h) => readFollow(h, true));
    const r = { moved: allDiff(alone.rest, alone.moved), rest: allDiff(hosted.rest, alone.rest), same: allDiff(hosted.moved, alone.moved) };
    console.log(`SURFACE b: ${JSON.stringify(r)}`);
    expect(r.moved.count, "the live move changes the standalone frame (the row is not vacuous)").toBeGreaterThan(0);
    expect(r.rest, "at rest").toEqual({ count: 0, max: 0 });
    expect(r.same, "after the move, the host frame against the standalone frame").toEqual({ count: 0, max: 0 });
  });

  it("(c) with no surface, each of the three throws its named error, and the halftone sizes from the rect", async () => {
    const errors = await withPage(PAGE, readNamedErrors);
    const half = await withPage(PAGE, readHalftoneFallback);
    console.log(`SURFACE c: ${JSON.stringify(errors)}; halftone ${JSON.stringify(half)}`);
    const follow = "paint-kit: a light that follows the pointer (a pointer hook or follow) needs PaintHost.pointerElement in host mode";
    expect(errors).toEqual({
      text: "paint-kit: fields.text needs PaintHost.surface or PaintHost.pointerElement in host mode",
      follow,
      followWithBoxOnly: follow,
      followBySet: follow,
      tilt: 'paint-kit: tilt.drive "pointer" needs PaintHost.pointerElement in host mode',
    });
    expect(half.asRect, "no surface against a surface box rect.w / dpr wide").toEqual({ count: 0, max: 0 });
    expect(half.half.count, "a box half as wide changes the cell (the row is not vacuous)").toBeGreaterThan(0);
  });

  it("(c) a refused text field leaves a set() painter drawing as it was, and a refused paint() makes no GL objects", async () => {
    const r = await withPage(PAGE, readRefusedText);
    console.log(`SURFACE c refused: ${JSON.stringify(r)}`);
    const text = "paint-kit: fields.text needs PaintHost.surface or PaintHost.pointerElement in host mode";
    expect(r.madeByPaint, "GL objects a refused paint() made in the host's context").toBe(0);
    expect(r.kindsAfter, "the painter's fields after the refused set").toBe(r.kindsBefore);
    expect(r.drawError, "the next draw after the refused set").toBe("");
    expect(r.frame, "the next draw against the one before the refused set").toEqual({ count: 0, max: 0 });
    expect(r.glError, "the GL error that draw left (0: none)").toBe(0);
    expect(r.paintError).toBe(text);
    expect(r.setError).toBe(text);
  });

  it("(d) host mode with float: false and display output matches the standalone frame under ?nofloat=1", async () => {
    const alone = await withPage("test/pages/timeline.html?nofloat=1&t=1", readNoFloatStandalone);
    const hosted = await withPage(`${PAGE}?nofloat=1`, readNoFloatHost);
    const d = rgbDiff(hosted.data, alone.data);
    console.log(`SURFACE d: rgb ${JSON.stringify(d)}; stats host ${JSON.stringify(hosted.stats)} standalone ${JSON.stringify(alone.stats)}; linear "${hosted.linear}"`);
    // rgb only: the standalone canvas has no alpha channel (alpha: false reads 255).
    expect(d).toEqual({ count: 0, max: 0 });
    expect(hosted.stats).toEqual(alone.stats);
    expect(hosted.linear).toBe("paint-kit: the linear read needs float render targets");
  });

  it("(d) stats() on a linear host refuses before it reads", async () => {
    const r = await withPage(PAGE, readLinearStats);
    console.log(`SURFACE d linear stats: ${JSON.stringify(r)}`);
    expect(r.error).toBe("paint-kit: stats() reads display light; a host painter with linear output has none (read it with linear())");
    expect(r.reads, "readPixels calls before the refusal").toBe(0);
  });

  it("(d) a host read that would give zeros throws by name: a multisampled framebuffer, a GL error", async () => {
    const r = await withPage(PAGE, readBadTargets);
    console.log(`SURFACE d bad targets: ${JSON.stringify(r)}`);
    expect(r.complete, "the multisampled framebuffer is complete (the row is not vacuous)").toBe(true);
    expect(r.multisampled).toBe("paint-kit: a host frame read needs a single-sampled PaintHost.framebuffer (resolve a multisampled one first)");
    // 0x502 is INVALID_OPERATION: a FLOAT read of an RGBA8 framebuffer (WebGL 2, readPixels).
    expect(r.calledFloat).toBe("paint-kit: the host frame read failed with a GL error (0x502)");
  });

  it("(e) the hook's read of a float target returns a value above 1 under a key at level 4", async () => {
    const r = await withPage(PAGE, async (h) => ({ ...(await readBright(h, "linear")), dark: await readAfterScheme(h) }));
    const at = (row: number, col: number) => (row * E.rect.w + col) * 4;
    const markAt = at(E.rect.h - 1 - (E.mark.y + 1), E.mark.x + 1);
    const out = { max: r.max, againstTarget: allDiff(r.marked, r.own), markBefore: r.first[markAt], markAfter: r.marked[markAt], scheme: allDiff(r.first, r.dark) };
    console.log(`SURFACE e: ${JSON.stringify(out)}`);
    expect(r.max, "the largest linear rgb in the rect").toBeGreaterThan(1);
    expect(out.againstTarget, "the hook's read against the target's rect, rows top to bottom").toEqual({ count: 0, max: 0 });
    expect(out.markAfter, "the host's own write, read through the hook").toBe(E.mark.v);
    expect(out.markBefore).not.toBe(E.mark.v);
    expect(out.scheme.count, "a colour-scheme switch moves the linear read").toBeGreaterThan(0);
  });

  it("(e) a display-output host's linear read (its own float target) equals the float target's read", async () => {
    const linear = await withPage(PAGE, (h) => readBright(h, "linear"));
    const display = await withPage(PAGE, (h) => readBright(h, "display"));
    const d = allDiff(display.first, linear.first);
    console.log(`SURFACE e display: ${JSON.stringify(d)}; max ${display.max}`);
    expect(d).toEqual({ count: 0, max: 0 });
  });

  it("(f) moveLight and setLight change a host frame as they change a standalone one", async () => {
    const alone = await withPage("test/pages/timeline.html?t=1", (h) => readLightChanges(h, false));
    const hosted = await withPage(PAGE, (h) => readLightChanges(h, true));
    const r = {
      declared: rgbDiff(hosted.declared, alone.declared),
      moved: rgbDiff(hosted.moved, alone.moved),
      set: rgbDiff(hosted.set, alone.set),
      moveChanged: rgbDiff(alone.declared, alone.moved).count,
      setChanged: rgbDiff(alone.moved, alone.set).count,
      p50: [hosted.p50, alone.p50],
    };
    console.log(`SURFACE f: ${JSON.stringify(r)}`);
    expect(r.moveChanged, "moveLight changes the standalone frame").toBeGreaterThan(0);
    expect(r.setChanged, "setLight changes the standalone frame").toBeGreaterThan(0);
    expect(r.declared).toEqual({ count: 0, max: 0 });
    expect(r.moved).toEqual({ count: 0, max: 0 });
    expect(r.set).toEqual({ count: 0, max: 0 });
    expect(hosted.p50).toBe(alone.p50);
  });

  it("host-text-at-window fails (a)", async () => {
    const r = await withPage(pageOf("host-text-at-window"), (h) => readInk(h, "surface-a-fault.png"));
    console.log(`SURFACE fault host-text-at-window a: ${JSON.stringify(r)}`);
    expect(r.inked).toBeGreaterThan(0);
    expect(r.same.count, "ink laid out from the window's box lands elsewhere").toBeGreaterThan(0);
  });
});
