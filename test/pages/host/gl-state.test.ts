// Host mode's GL state (Phase 4 Task 18; spec behaviour 6, "Interface with stage-kit" row 3): paint-kit draws on the
// host's context, and every host-mode call saves the listed state, sets paint-kit's baseline and restores the state
// (src/engine/gl-state.ts). The test host (test/pages/host/host.js) reads the state with code of its own.
//   (a) every listed state reads back unchanged: the host sets each state on its list to a non-default value (objects
//       of its own, a texture and a sampler on every unit), then paint, draw, set and dispose each leave it as it was,
//       with halftone.html's call (its pass turns blending on) and paper.html's (fields.text: an upload), both outputs;
//   (b) the same draw from default state and from that non-default state gives the same pixels, exactly;
//   (c) a host's own draw after paint-kit's draw gives the same pixels as with no paint-kit draw: the host draws one
//       triangle with its own program, vertex array, depth test and blending, paint-kit draws, the host draws a second
//       triangle trusting its state (as three.js does from its cache), exactly;
//   (d) over a pre-filled float target in linear output: islands.html's call leaves the fill on bare ground exactly and
//       draws a disc's full-coverage pixels as over an empty target; shadow.html?bare=1&ground=1's call darkens the
//       fill under the ground shadow, and with the fill the ground token, the result equals the standalone page's
//       ground shadow within one 8-bit level (the plan's bound, Task 18 Step 1).
//   (a) also: the palette watcher, run by a colour-scheme switch between host draws (halftone.html's palette hook
//       uploads), leaves the host's state as it was, and the next draw equals a fresh painter's made after the switch;
//       and the hook members that issue no GL (paint.ts NO_GL) make no GL call at all, while a guarded one does; the
//       camera members make no GL call either: camera() is ortho there (no host camera is in force, Task 23) and
//       setCamera() throws its host-mode error (Task 22 part B).
// Every other equality is exact (difference 0). The planted faults, each a copy of the host page with only
// `globalThis.__PAINT_TEST_FAULT` set (test/faults/<name>/): host-leaves-blend must fail (a); host-linear-unblended
// (linear output drawn with blending off) must fail (d) ground shadow's 8-bit bound. HOST_FAULT=<name> runs every row
// on that fault's copy instead.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/host/gl-state.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle, type Rgba } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { HOST_CAMERA_SET } from "../../../src/engine/camera.ts";
import { parseCssColor } from "../../../src/engine/palette.ts";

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

const withPage = async <T>(rel: string, fn: (h: PageHandle) => Promise<T>, opts: OpenOpts = {}): Promise<T> => {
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Diff = { count: number; max: number };
type Kept = { changed: Record<string, string[]>; glErrors: number[]; lists: { missing: string[]; extra: string[] }; thrown: string[] };

// The rows that draw halftone.html's and paper.html's calls use a full-target rect and give the host a surface box of
// the rect's CSS size (dpr 1): fields.text needs a surface in host mode, and fields.halftone sizes its cell from it
// (Task 19).
const W = 160;
const H = 100;

/** (a) After each step (paint, draw, set, draw, dispose): the listed states that changed, per scene and output. */
const readKept = (h: PageHandle) =>
  h.page.evaluate(
    async ({ W, H }) => {
      const T = (window as Any).T;
      // paint-kit's own list, from the built module (an indirect eval: the test runner rewrites a plain import()).
      const { GL_STATE } = await (0, eval)(`import("/dist/src/engine/gl-state.js")`);
      const changed: Record<string, string[]> = {};
      const glErrors: number[] = [];
      const thrown: string[] = [];
      for (const scene of ["halftone", "text"])
        for (const float of [true, false]) {
          const { gl } = T.createContext(W, H);
          const target = T.createTarget(gl, W, H, float);
          target.clear([0, 0, 0, 0]);
          const names = T.dirtyState(gl);
          gl.getError();
          const before = JSON.stringify(T.readState(gl, names));
          const steps: [string, () => void][] = [];
          let p: Any = null;
          steps.push(["paint", () => (p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }, { surface: () => new DOMRect(0, 0, W, H) }), T.scenes[scene]()))]);
          steps.push(["draw", () => p.draw(0.5)]);
          steps.push(["set", () => p.set({ seed: 2 })]);
          steps.push(["draw after set", () => p.draw(1)]);
          steps.push(["dispose", () => p.dispose()]);
          for (const [step, run] of steps) {
            // A step that throws is recorded, and the states read after it as after any other step.
            try {
              run();
            } catch (e) {
              thrown.push(`${scene} ${float ? "linear" : "display"} ${step}: ${(e as Error).message}`);
            }
            glErrors.push(gl.getError());
            const now = T.readState(gl, names);
            const was = JSON.parse(before);
            const diff = Object.keys(was).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k]));
            changed[`${scene} ${float ? "linear" : "display"} ${step}`] = diff;
            if (!p) break;
          }
        }
      const lists = { missing: GL_STATE.filter((n: string) => !T.STATE_NAMES.includes(n)), extra: T.STATE_NAMES.filter((n: string) => !GL_STATE.includes(n)) };
      return { changed, glErrors, lists, thrown } as Kept;
    },
    { W, H },
  );

/** (b) One draw from a fresh context's default state and one from `dirtyState`: their pixels, per scene and output. */
const readSame = (h: PageHandle) =>
  h.page.evaluate(
    ({ W, H }) => {
      const T = (window as Any).T;
      const out: Record<string, { diff: Diff; drawn: number }> = {};
      const CLEAR = [0.2, 0.3, 0.4, 1];
      for (const scene of ["halftone", "text"])
        for (const float of [true, false]) {
          const frame = (dirty: boolean) => {
            const { gl } = T.createContext(W, H);
            const target = T.createTarget(gl, W, H, float);
            target.clear(CLEAR);
            const blank = target.read();
            if (dirty) T.dirtyState(gl);
            const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }, { surface: () => new DOMRect(0, 0, W, H) }), T.scenes[scene]());
            p.draw(0.5);
            p.dispose();
            const px = target.read();
            return { px, drawn: T.diff(blank, px).count };
          };
          const clean = frame(false);
          const dirty = frame(true);
          out[`${scene} ${float ? "linear" : "display"}`] = { diff: T.diff(clean.px, dirty.px), drawn: clean.drawn };
        }
      return out;
    },
    { W, H },
  );

/**
 * (c) The host's scene: begin, a first triangle, then (with `kit`) paint-kit made and drawn into a float target of its
 * own, then a second triangle drawn on the host's trusted state; the scene's pixels. Also the scene with the first
 * triangle only, so a second triangle that drew nothing fails.
 */
const readAfter = (h: PageHandle) =>
  h.page.evaluate(
    ({ W, H }) => {
      const T = (window as Any).T;
      const out: Record<string, { diff: Diff; second: number }> = {};
      for (const scene of ["halftone", "text"]) {
        const run = (kit: boolean, second: boolean) => {
          const { gl } = T.createContext(W, H);
          const target = T.createTarget(gl, W, H, true);
          const s = T.hostScene(gl, W, H);
          s.begin();
          s.tri(0.5, [0.9, 0.5, 0.1, 1]);
          if (kit) {
            const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }, { surface: () => new DOMRect(0, 0, W, H) }), T.scenes[scene]());
            p.draw(0.5);
          }
          if (second) s.tri(-0.5, [0.1, 0.6, 0.9, 0.5]);
          return s.read();
        };
        const without = run(false, true);
        out[scene] = { diff: T.diff(without, run(true, true)), second: T.diff(without, run(false, false)).count };
      }
      return out;
    },
    { W, H },
  );

// (d): the standalone pages' frame, 960 x 600 CSS px at dpr 1, so a CSS px is a buffer px and the short side is 600.
// A sheet point q (short-side units, centred, y up) is CSS (480 + 600 q.x, 300 - 600 q.y); in the host's target (rows
// from the bottom) that CSS row y is row 599 - y.
const DW = 960;
const DH = 600;
const SIDE = Math.min(DW, DH);
const cssAt = (q: [number, number]): [number, number] => [Math.round(DW / 2 + q[0] * SIDE), Math.round(DH / 2 - q[1] * SIDE)];
/**
 * (d) A float target DW x DH filled with `fill`, the scene drawn in linear output at t 2 over it with a full-target rect;
 * with `empty`, the same painter drawn again at t 2 over the target cleared to 0. Returns the reads at the given points
 * (n x n patches), so the page sends back only those.
 */
const readOver = (h: PageHandle, scene: string, fill: number[], points: Record<string, [number, number]>, n: number, empty: boolean) =>
  h.page.evaluate(
    ({ scene, fill, rects, n, empty, DW, DH }) => {
      const T = (window as Any).T;
      const { gl } = T.createContext(DW, DH);
      const target = T.createTarget(gl, DW, DH, true);
      const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: DW, h: DH }, { surface: () => new DOMRect(0, 0, DW, DH) }), T.scenes[scene]());
      const region = (x: number, y: number) => Array.from(target.read(x, y, n, n) as Float32Array);
      target.clear(fill);
      const filled = Object.fromEntries(rects.map(([name, x, y]: [string, number, number]) => [name, region(x, y)]));
      p.draw(2);
      const over = Object.fromEntries(rects.map(([name, x, y]: [string, number, number]) => [name, region(x, y)]));
      let onEmpty: Record<string, number[]> = {};
      if (empty) {
        target.clear([0, 0, 0, 0]);
        p.draw(2);
        onEmpty = Object.fromEntries(rects.map(([name, x, y]: [string, number, number]) => [name, region(x, y)]));
      }
      p.dispose();
      return { filled, over, onEmpty };
    },
    {
      scene,
      fill,
      n,
      empty,
      DW,
      DH,
      // Each patch's bottom-left corner in GL px: CSS rows run down, GL rows up.
      rects: Object.entries(points).map(([name, q]) => {
        const [cx, cy] = cssAt(q);
        return [name, cx - (n >> 1), DH - 1 - (cy + (n >> 1))] as [string, number, number];
      }),
    },
  );

/** A GL-order n x n region (bottom row first) as pixels in CSS order (top row first), each with its CSS x, y. */
const toCss = (region: number[], q: [number, number], n: number) => {
  const [cx, cy] = cssAt(q);
  const px: { x: number; y: number; v: number[] }[] = [];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const o = ((n - 1 - j) * n + i) * 4;
      px.push({ x: cx - (n >> 1) + i, y: cy - (n >> 1) + j, v: region.slice(o, o + 4) });
    }
  return px;
};

/** sRGB encode and the finish's shoulder (src/engine/finish.ts `srgbEncode`, `_shoulder`), as test/pages/linear/linear.test.ts. */
const encode = (c: number) => (c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const KNEE = 0.8;
const shoulder = (c: number) => Math.min(c, KNEE) + (1 - KNEE) * (1 - Math.exp(-Math.max(c - KNEE, 0) / (1 - KNEE)));
/** RGBA16F keeps 11 significant bits: one rounding of a value is at most 2^-11 of it. Its largest effect in 8-bit levels after the finish. */
const halfLevels = (c: number) => 255 * Math.abs(encode(shoulder(c * (1 + 2 ** -11))) - encode(shoulder(c)));

/**
 * (d) ground shadow: shadow.html?bare=1&ground=1's call drawn in linear output over a float target filled with that
 * page's ground token, against the standalone page's display frame at the same points. Returns the worst difference in
 * 8-bit levels after the finish (less the half-float rounding; `raw` without that term), the least share of the fill
 * kept per point, and the largest change of the fill per point.
 */
const readShadow = async (page: string) => {
  // shadow.html?bare=1&ground=1's geometry (test/pages/linear/linear.test.ts (d3)): the card is centred at
  // q (-0.12, 0.06), half 0.25 x 0.15, under a key from the upper left, so its ground shadow falls right of and below
  // it, about 0.038 wide. 5 x 5 patches: the ground 0.01 past the card's right edge and 0.01 below its bottom edge (in
  // shadow); the ground on the light's side and far to the lower right (no shadow).
  const POINTS: Record<string, [number, number]> = { "shadow right": [0.14, 0.06], "shadow below": [-0.12, -0.1], "ground lit side": [-0.45, 0.3], "ground far": [0.6, -0.35] };
  const N = 5;
  const alone = await withPage(
    "test/pages/shadow.html?bare=1&ground=1",
    async (h) => {
      await h.hook("__paint.setGrain(0)");
      const shot: Rgba = await h.shot();
      const ground = parseCssColor(await h.hook<string>("getComputedStyle(document.body).backgroundColor"));
      return { shot: { w: shot.w, data: Array.from(shot.data) }, ground: Array.from(ground) };
    },
    { width: DW, height: DH, t: 2, seed: 1 },
  );
  // The fill is the standalone page's ground token in linear light, opaque: the host's view behind paint-kit's.
  const fill = [...alone.ground.slice(0, 3), 1];
  const r = await withPage(page, (h) => readOver(h, "shadowGround", fill, POINTS, N, false));
  const lines: string[] = [];
  let worst = 0;
  let raw = 0;
  const darkest: Record<string, number> = {};
  const keptFill: Record<string, number> = {};
  for (const [name, q] of Object.entries(POINTS)) {
    const over = toCss(r.over[name]!, q, N);
    const filled = toCss(r.filled[name]!, q, N);
    let patchWorst = 0;
    darkest[name] = Infinity;
    keptFill[name] = 0;
    over.forEach(({ x, y, v }, i) => {
      for (let k = 0; k < 3; k++) {
        const shot = alone.shot.data[(y * alone.shot.w + x) * 4 + k]!;
        // One 8-bit level: the display's dither (half a level) plus its 8-bit rounding (half a level), the plan's
        // bound. Less two RGBA16F roundings of the host's target: the fill stored in it, and the blended result.
        patchWorst = Math.max(patchWorst, Math.abs(255 * encode(shoulder(v[k]!)) - shot) - 2 * halfLevels(v[k]!));
        // Reported only: the same with no half-float term.
        raw = Math.max(raw, Math.abs(255 * encode(shoulder(v[k]!)) - shot));
        darkest[name] = Math.min(darkest[name]!, v[k]! / filled[i]!.v[k]!);
        keptFill[name] = Math.max(keptFill[name]!, Math.abs(v[k]! - filled[i]!.v[k]!));
      }
    });
    worst = Math.max(worst, patchWorst);
    lines.push(`${name} ${patchWorst.toFixed(3)}`);
  }
  console.log(`GLSTATE d shadow (${page}): worst |display - finish(host over fill)| in 8-bit levels, less the half-float rounding: ${lines.join(", ")} (${raw.toFixed(3)} with no half-float term); least share of the fill kept ${JSON.stringify(Object.fromEntries(Object.entries(darkest).map(([k, v]) => [k, +v.toFixed(3)])))}; fill ${JSON.stringify(fill.map((v) => +v.toFixed(4)))}`);
  return { worst, raw, darkest, keptFill };
};

/**
 * (a) palette: halftone.html's call (its palette hook uploads a new picture) drawn once in each output; then the host
 * sets its non-default state, the page's colour scheme switches (Playwright's emulateMedia: the page's own dark or
 * light tokens), and the palette watcher runs on its own, between host draws. The states it changed, then the states
 * the next draw changed, and that draw's pixels against a fresh painter made after the switch on a fresh context.
 */
const readPalette = async (h: PageHandle) => {
  const dark = await h.page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
  await h.page.evaluate(
    ({ W, H }) => {
      const T = (window as Any).T;
      const runs: Any[] = [];
      for (const float of [true, false]) {
        const { gl } = T.createContext(W, H);
        const target = T.createTarget(gl, W, H, float);
        target.clear([0, 0, 0, 0]);
        const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }), T.scenes.halftone());
        p.draw(0.5);
        // Read before the host's state is set: a read binds a framebuffer and sets the pack state.
        const old = target.read();
        const names = T.dirtyState(gl);
        gl.getError();
        runs.push({ float, gl, target, p, names, before: JSON.stringify(T.readState(gl, names)), old });
      }
      // Resolves after the page's scheme change: paint-kit's watcher listened first, so it has run by then.
      const media = matchMedia("(prefers-color-scheme: dark)");
      (window as Any).__palette = { runs, switched: new Promise((ok) => media.addEventListener("change", ok, { once: true })) };
    },
    { W, H },
  );
  await h.page.emulateMedia({ colorScheme: dark ? "light" : "dark" });
  return h.page.evaluate(
    async ({ W, H }) => {
      const T = (window as Any).T;
      const { runs, switched } = (window as Any).__palette;
      await switched;
      await new Promise((ok) => setTimeout(ok, 0));
      const changedOf = (r: Any, before: string) => {
        const was = JSON.parse(before);
        const now = T.readState(r.gl, r.names);
        return Object.keys(was).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k]));
      };
      const out = { thrown: [] as string[], changedByWatcher: [] as string[], changedByDraw: [] as string[], glErrors: [] as number[], schemeMoved: { count: 0, max: 0 }, againstFresh: { count: 0, max: 0 } };
      for (const r of runs) {
        const tag = r.float ? "linear" : "display";
        out.changedByWatcher.push(...changedOf(r, r.before).map((k: string) => `${tag} ${k}`));
        out.glErrors.push(r.gl.getError());
        // The host clears its target (that binds a framebuffer and turns the scissor off), then draws: the states the
        // draw changed are read against the state after the clear.
        r.target.clear([0, 0, 0, 0]);
        const beforeDraw = JSON.stringify(T.readState(r.gl, r.names));
        try {
          r.p.draw(0.5);
        } catch (e) {
          out.thrown.push(`${tag}: ${(e as Error).message}`);
        }
        out.changedByDraw.push(...changedOf(r, beforeDraw).map((k: string) => `${tag} ${k}`));
        out.glErrors.push(r.gl.getError());
        const got = r.target.read();
        r.p.dispose();
        // The expected frame: a fresh painter made after the switch, from a fresh context's default state.
        const { gl } = T.createContext(W, H);
        const target = T.createTarget(gl, W, H, r.float);
        target.clear([0, 0, 0, 0]);
        const fresh = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }), T.scenes.halftone());
        fresh.draw(0.5);
        const want = target.read();
        fresh.dispose();
        const moved = T.diff(r.old, want);
        const against = T.diff(got, want);
        out.schemeMoved = { count: out.schemeMoved.count + moved.count, max: Math.max(out.schemeMoved.max, moved.max) };
        out.againstFresh = { count: out.againstFresh.count + against.count, max: Math.max(out.againstFresh.max, against.max) };
      }
      return out;
    },
    { W, H },
  );
};

/** (a) no-GL members: the hook members (window.__paint) whose engine members are on paint.ts's NO_GL list, each with a call. */
const NO_GL_HOOK = ["up()", "camera()", "sky()", "tiltOptions()", "detail()", "grain()", "screen()", "tokens()", "laws()", "lights()", "materials()", "fields()", "parts()", "motion()", "setScreen(false)", "setPointerPath(null)"];
/**
 * (a) no-GL members that throw in host mode (Task 22 part B: the host owns the camera), each with its named error.
 * `camera()` is not here: with no host camera in force it is ortho (Task 23), and the halftone scene passes none; its
 * throw while one is in force is test/pages/host/camera.test.ts (j).
 */
const NO_GL_THROWS: Record<string, string> = { "setCamera(null)": HOST_CAMERA_SET };
/**
 * (a) no-GL members: on the halftone scene, counts every GL call each listed hook member makes (the context's methods
 * wrapped). Then the same count around `sheet()` (the engine's sheetGrid), which reads the sheet's pixels and so is
 * guarded: the count sees a guarded member's save.
 */
const readNoGl = (h: PageHandle) =>
  h.page.evaluate(
    ({ W, H, calls, throws }) => {
      const T = (window as Any).T;
      const { gl } = T.createContext(W, H);
      const target = T.createTarget(gl, W, H, true);
      const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }), T.scenes.halftone());
      p.draw(0.5);
      const counts: Record<string, number> = {};
      let now = "";
      const proto = Object.getPrototypeOf(gl);
      for (const k of Object.getOwnPropertyNames(proto)) {
        const f = (gl as Any)[k];
        if (typeof f !== "function" || k === "constructor") continue;
        (gl as Any)[k] = (...a: unknown[]) => {
          if (now) counts[`${now} ${k}`] = (counts[`${now} ${k}`] ?? 0) + 1;
          return f.apply(gl, a);
        };
      }
      const called: string[] = [];
      for (const c of calls) {
        now = c;
        (0, eval)(`window.__paint.${c}`);
        called.push(c);
      }
      const thrown: Record<string, string | null> = {};
      for (const c of throws) {
        now = c;
        try {
          (0, eval)(`window.__paint.${c}`);
          thrown[c] = null;
        } catch (e) {
          thrown[c] = (e as Error).message;
        }
      }
      now = "sheetGrid";
      (window as Any).__paint.sheet();
      now = "";
      const guarded = Object.entries(counts).filter(([k]) => k.startsWith("sheetGrid ")).reduce((n, [, v]) => n + v, 0);
      for (const k of Object.keys(counts)) if (k.startsWith("sheetGrid ")) delete counts[k];
      p.dispose();
      return { called, thrown, glCalls: counts, guarded };
    },
    { W, H, calls: NO_GL_HOOK, throws: Object.keys(NO_GL_THROWS) },
  );

describe("host mode: GL state is saved, set to paint-kit's baseline and restored", () => {
  it("(a) every listed state reads back unchanged after paint, draw, set and dispose", async () => {
    const r = await withPage(PAGE, readKept);
    console.log(`GLSTATE a: ${JSON.stringify(r)}`);
    expect(r.thrown, "steps that threw").toEqual([]);
    expect(r.lists, "paint-kit's GL_STATE and the test host's list differ").toEqual({ missing: [], extra: [] });
    for (const [step, diff] of Object.entries(r.changed)) expect(diff, `states changed by ${step}`).toEqual([]);
    expect(r.glErrors.filter((e) => e !== 0), "GL errors").toEqual([]);
  });

  it("(b) the same draw from default state and from the non-default state gives the same pixels", async () => {
    const r = await withPage(PAGE, readSame);
    console.log(`GLSTATE b: ${JSON.stringify(r)}`);
    for (const [k, v] of Object.entries(r)) {
      expect(v.drawn, `${k}: the draw changed no pixel`).toBeGreaterThan(0);
      expect(v.diff, `${k}: the draw from the host's state against the draw from default state`).toEqual({ count: 0, max: 0 });
    }
  });

  it("(c) a host's own draw after paint-kit's draw gives the same pixels as with no paint-kit draw", async () => {
    const r = await withPage(PAGE, readAfter);
    console.log(`GLSTATE c: ${JSON.stringify(r)}`);
    for (const [k, v] of Object.entries(r)) {
      expect(v.second, `${k}: the host's second triangle drew nothing`).toBeGreaterThan(0);
      expect(v.diff, `${k}: the host's scene with paint-kit's draw between its triangles against without`).toEqual({ count: 0, max: 0 });
    }
  });

  it("(d) islands over a pre-filled target: bare ground keeps the fill, a disc reads the surface", async () => {
    // islands.html's geometry: one disc's centre is q (0, 0); q (0.1, 0) is half way between two discs (0.03 from
    // either rim); q (0.65, 0) is past the grid's right edge (0.5). 3 x 3 patches. The fill is a builder value, any
    // colour unlike the discs, chosen before any reading.
    const FILL = [0.2, 0.4, 0.6, 1];
    const POINTS: Record<string, [number, number]> = { disc: [0, 0], gap: [0.1, 0], past: [0.65, 0] };
    const r = await withPage(PAGE, (h) => readOver(h, "islands", FILL, POINTS, 3, true));
    const d = (a: number[], b: number[]) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);
    const out = {
      gap: d(r.over.gap!, r.filled.gap!),
      past: d(r.over.past!, r.filled.past!),
      disc: d(r.over.disc!, r.onEmpty.disc!),
      discAgainstFill: d(r.over.disc!, r.filled.disc!),
      emptyGround: Math.max(...r.onEmpty.gap!, ...r.onEmpty.past!),
      discAlpha: Math.min(...r.over.disc!.filter((_, i) => i % 4 === 3)),
    };
    console.log(`GLSTATE d islands: ${JSON.stringify(out)}`);
    expect(out.gap, "bare ground between discs against the fill").toBe(0);
    expect(out.past, "bare ground past the grid against the fill").toBe(0);
    expect(out.disc, "a disc over the fill against the same disc over an empty target").toBe(0);
    expect(out.discAgainstFill, "the disc reads the fill").toBeGreaterThan(0);
    expect(out.emptyGround, "bare ground over an empty target is not transparent").toBe(0);
    expect(out.discAlpha).toBe(1);
  });

  it("(d) a ground shadow over a pre-filled target equals the standalone page's ground shadow within one 8-bit level", async () => {
    const r = await readShadow(PAGE);
    // The bound is the plan's (Task 18 Step 1, row (d): "within one 8-bit level"), cited, not set by the gap rule. The
    // worst honest reading at 9cf90d6 is 0.853 levels ("shadow below"; 0.912 with no half-float term), a 1.17x margin
    // under the bound. That is under the gap rule's 1.5x; the owner kept the plan's bound (Task 18 review, Minor 3).
    // The reading is steady: grain 0, and the dither is a fixed function of the pixel and the seed. The bound is
    // checked first, so a fault that moves any patch's pixels fails here (host-linear-unblended, below).
    expect(r.worst, "worst |display - finish(host over fill)| in 8-bit levels, less the half-float rounding").toBeLessThanOrEqual(1);
    for (const name of ["shadow right", "shadow below"]) expect(r.darkest[name], `the shadow does not darken the fill at "${name}"`).toBeLessThan(1);
    for (const name of ["ground lit side", "ground far"]) expect(r.keptFill[name], `"${name}" changed the fill`).toBe(0);
  });

  it("(a) the palette watcher between host draws: the host's state stays, and the next draw uses the new tokens", async () => {
    const r = await withPage(PAGE, readPalette);
    console.log(`GLSTATE a palette: ${JSON.stringify(r)}`);
    expect(r.thrown, "calls that threw").toEqual([]);
    expect(r.changedByWatcher, "states the palette watcher changed between draws").toEqual([]);
    expect(r.changedByDraw, "states the draw after the token change changed").toEqual([]);
    expect(r.glErrors.filter((e) => e !== 0), "GL errors").toEqual([]);
    expect(r.schemeMoved.count, "the colour scheme switch changed no pixel of a fresh painter's frame").toBeGreaterThan(0);
    expect(r.againstFresh, "the draw after the switch against a fresh painter's draw made after it").toEqual({ count: 0, max: 0 });
  });

  it("(a) members that issue no GL read and set no GL state", async () => {
    const r = await withPage(PAGE, readNoGl);
    console.log(`GLSTATE a no-GL members: ${JSON.stringify(r)}`);
    expect(r.called.length, "members called").toBe(NO_GL_HOOK.length);
    expect(r.thrown, "host mode's camera members throw their named errors").toEqual(NO_GL_THROWS);
    expect(r.glCalls, "GL calls made by members that issue no GL").toEqual({});
    expect(r.guarded, "GL reads around sheetGrid, a member that issues GL").toBeGreaterThan(0);
  });
});

describe("host mode: the planted GL state faults fail their rows", () => {
  it("host-leaves-blend fails (a)", async () => {
    const r = await withPage(pageOf("host-leaves-blend"), readKept);
    console.log(`GLSTATE fault host-leaves-blend a: ${JSON.stringify(r.changed)}`);
    const steps = Object.values(r.changed);
    expect(steps.every((diff) => diff.length === 1 && diff[0] === "BLEND"), "every step changes the blend switch, and only it").toBe(true);
  });

  it("host-linear-unblended fails (d) ground shadow on its pixels", async () => {
    const r = await readShadow(pageOf("host-linear-unblended"));
    // The draw replaces the fill: the shadow and the bare ground both read paint-kit's premultiplied light alone.
    expect(r.worst, "worst |display - finish(host over fill)| in 8-bit levels").toBeGreaterThan(1);
  });
});
