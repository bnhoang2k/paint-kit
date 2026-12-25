// The host camera (Phase 4 Task 22 part B; spec behaviour 8, "Interface with stage-kit" row 18): a host passes a
// world-space camera and the surface's model matrix with each draw (`HostDraw.camera`), and paint-kit casts the sheet-frame
// rays a standalone perspective camera casts. On the test host (test/pages/host/host.js), the camera page's call
// (scenes.js `camera`), 320 x 200 buffer px at dpr 1.
//   (e)  a world camera with the identity model draws the same perspective camera's standalone frame, pixel for pixel:
//        display output (RGBA8) and linear output (RGBA16F against the standalone hook's linear read);
//   (e2) a translated and rotated surface: the card's coverage (the linear alpha) is where the JS maths puts it, the
//        world rays (cameraRay of the world camera) taken into the sheet's frame by the model's inverse and met with
//        the plane (hitPlane), at every pixel the sheet's bilinear read cannot blur; the same pixels predicted with the
//        model left out disagree, so the row reads the model;
//   (h)  a host eye at or behind the surface's plane (sheet-frame eye z <= 0): every ray misses, no NaN in the linear
//        read and alpha 0 everywhere, on the camera page's unbounded plane (a hit would read alpha 1);
//   (i)  a hook draw (setTime) after a host draw with a camera redraws that draw's view: the same camera and model (and
//        quality 1); before any host draw with a camera a hook draw is ortho;
//   (f)  a host draw with a camera refuses fields.text, a pointer-following light and a pointer-driven tilt by name, and
//        a malformed camera; a refused draw draws nothing; a perspective PaintOptions.camera throws in host mode (at
//        paint and at Painter.set), an explicit ortho one does not.
//   (j)  the hook's camera() in host mode is ortho while no host camera is in force and throws HOST_CAMERA_READ while
//        one is; setCamera() always throws; a relight law then reads the host's refusal and its partial names the host
//        camera (Task 23, the driver's ruling 2).
// The hook's camera members make no GL call in host mode: test/pages/host/gl-state.test.ts (a).
// Expected values come from the camera's maths (src/engine/camera.ts), never from a reading. Every equality in (e) is
// exact: both sides run the same program on the same uniforms (the identity model's inverse is exact).
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/host/camera.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { HOST_CAMERA_READ, HOST_CAMERA_SET, POINTER_LIGHT_NEEDS_ORTHO, POINTER_TILT_NEEDS_ORTHO, TEXT_NEEDS_ORTHO, cameraMatrices, cameraRay, hitPlane } from "../../../src/engine/camera.ts";
import { cameraVerdict, lawCamera } from "../../../src/checks/laws/view.ts";
import type { Vec3 } from "../../../src/engine/palette.ts";
import type { Camera } from "../../../src/engine/types.ts";
import { CARD, PERSPECTIVE } from "../camera/scene.js";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const PAGE = process.env.HOST_FAULT ? `test/faults/${process.env.HOST_FAULT}/index.html` : "test/pages/host/index.html";
const W = 320;
const H = 200;
const ASPECT = W / H;
const T_DRAW = 2; // the camera page's frozen time (test/pages/camera/camera.test.ts FROZEN)
type Perspective = Extract<Camera, { kind: "perspective" }>;
// test/pages/camera's default camera, in the sheet's frame, and its card: the scene module both pages build (scene.js).
const DEFAULT: Perspective = PERSPECTIVE;
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
// The sheet is the rect times sheetScale 1 (src/engine/host.ts `hostMount` measure): 200 px on its short side, so one
// texel is 1/200 short-side units.
const TEXEL = 1 / H;
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const withPage = async <T>(fn: (h: PageHandle) => Promise<T>): Promise<T> => {
  const h = await openPage(`${server.url}/${PAGE}`, { dpr: 1, width: W, height: H });
  try {
    await h.page.waitForFunction("window.T?.ready === true");
    const r = await fn(h);
    expect(h.errors).toEqual([]);
    return r;
  } finally {
    await h.close();
  }
};

type Diff = { count: number; max: number };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type WorldCamera = { eye: Vec3; invViewProj: number[]; model: number[] };

/** A perspective camera given in a world frame as a host gives it: its eye and inverse view-projection there, and `model`. */
const worldOf = (c: Perspective, model: number[]): WorldCamera => ({ eye: [...c.eye], invViewProj: cameraMatrices(c, ASPECT).invViewProj, model });

// A rigid motion (rotation r, then translation t) as a column-order model matrix, and its inverse applied to a point and
// a direction (the transpose of r), written here apart from camera.ts's general inverse.
type Rigid = { r: number[][]; t: Vec3 };
const rotX = (deg: number) => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return [
    [1, 0, 0],
    [0, c, -s],
    [0, s, c],
  ];
};
const rotZ = (deg: number) => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return [
    [c, -s, 0],
    [s, c, 0],
    [0, 0, 1],
  ];
};
const mat3 = (a: number[][], b: number[][]) => a.map((row) => [0, 1, 2].map((j) => row[0]! * b[0]![j]! + row[1]! * b[1]![j]! + row[2]! * b[2]![j]!));
const modelOf = (m: Rigid) => [m.r[0]![0]!, m.r[1]![0]!, m.r[2]![0]!, 0, m.r[0]![1]!, m.r[1]![1]!, m.r[2]![1]!, 0, m.r[0]![2]!, m.r[1]![2]!, m.r[2]![2]!, 0, ...m.t, 1];
const turn = (m: Rigid, v: Vec3): Vec3 => [0, 1, 2].map((i) => m.r[i]![0]! * v[0] + m.r[i]![1]! * v[1] + m.r[i]![2]! * v[2]) as Vec3;
const place = (m: Rigid, p: Vec3): Vec3 => turn(m, p).map((v, i) => v + m.t[i]!) as Vec3;
const unturn = (m: Rigid, v: Vec3): Vec3 => [0, 1, 2].map((i) => m.r[0]![i]! * v[0] + m.r[1]![i]! * v[1] + m.r[2]![i]! * v[2]) as Vec3;
const unplace = (m: Rigid, p: Vec3): Vec3 => unturn(m, [p[0] - m.t[0], p[1] - m.t[1], p[2] - m.t[2]]);
/** The sheet camera `c` seen in the world where the surface sits at `m`: its eye, target and up taken out by `m`. */
const intoWorld = (c: Perspective, m: Rigid): Perspective => ({ ...c, eye: place(m, c.eye), target: place(m, c.target), up: turn(m, c.up) });
// The surface (e2) and (i): turned 30 degrees about z and tipped 20 about x, then moved off the world's origin (builder
// values, chosen before any reading: any motion that moves the card in the frame would do).
const MOVED: Rigid = { r: mat3(rotZ(30), rotX(20)), t: [0.4, -0.3, 0.2] };
// A surface turned over (180 degrees about x): its sheet frame's z points down the world's, so an eye above it in the
// world is behind it.
const FLIPPED: Rigid = { r: rotX(180), t: [0, 0, 0] };
const boxSd = (q: [number, number]) => {
  const d = [Math.abs(q[0]) - CARD.half[0] + CARD.corner, Math.abs(q[1]) - CARD.half[1] + CARD.corner];
  return Math.hypot(Math.max(d[0]!, 0), Math.max(d[1]!, 0)) + Math.min(Math.max(d[0]!, d[1]!), 0) - CARD.corner;
};

/** (e) The host's frame (one output) with `cam`, and with no camera, and the standalone painter's with DEFAULT, at T_DRAW. */
const hostAndStandalone = (h: PageHandle, float: boolean, cam: WorldCamera) =>
  h.page.evaluate(
    async ({ W, H, t, float, cam, standalone }) => {
      const T = (window as Any).T;
      const { gl } = T.createContext(W, H);
      const target = T.createTarget(gl, W, H, float);
      const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }), T.scenes.camera());
      target.clear([0, 0, 0, 0]);
      p.draw(t);
      const ortho = target.read();
      target.clear([0, 0, 0, 0]);
      p.draw(t, { camera: cam });
      const hosted = target.read();
      p.dispose();
      const canvas = T.scenes.placed("canvas", { left: 0, top: 0, width: W, height: H });
      T.paint(canvas, { ...T.scenes.camera(), camera: standalone });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const hook = (window as Any).__paint;
      hook.setTime(t);
      let alone: Float32Array | Uint8Array;
      if (float) {
        // The hook's linear read is top down; the host's target bottom up.
        const top = hook.linear(0, 0, W, H).data as Float32Array;
        alone = new Float32Array(W * H * 4);
        for (let r = 0; r < H; r++) alone.set(top.subarray((H - 1 - r) * W * 4, (H - r) * W * 4), r * W * 4);
      } else {
        // A redraw forced through the hook, read in the same task (the drawing buffer is not kept).
        hook.setGrain(hook.grain());
        const sgl = canvas.getContext("webgl2")!;
        alone = new Uint8Array(W * H * 4);
        sgl.readPixels(0, 0, W, H, sgl.RGBA, sgl.UNSIGNED_BYTE, alone);
      }
      // Display: RGB only (the canvas's alpha is the page's, not the light's).
      const keep = (d: Float32Array | Uint8Array) => (float ? d : d.filter((_, k) => k % 4 !== 3));
      return { camera: T.diff(keep(hosted), keep(alone)) as Diff, ortho: T.diff(keep(ortho), keep(alone)) as Diff };
    },
    { W, H, t: T_DRAW, float, cam, standalone: DEFAULT },
  );

/** One linear draw (RGBA16F target cleared to 0) of the camera scene (`plane`: the unbounded plane) with `cam`: every channel, bottom up. */
const linearFrame = (h: PageHandle, cam: WorldCamera, plane: boolean) =>
  h.page.evaluate(
    ({ W, H, t, cam, plane }) => {
      const T = (window as Any).T;
      const { gl } = T.createContext(W, H);
      const target = T.createTarget(gl, W, H, true);
      target.clear([0, 0, 0, 0]);
      const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }), T.scenes.camera(plane));
      p.draw(t, { camera: cam });
      const data = Array.from(target.read() as Float32Array);
      p.dispose();
      return data;
    },
    { W, H, t: T_DRAW, cam, plane },
  );

/**
 * (e2) The JS maths' coverage at pixel (x, y) from the bottom: 1 or 0 where the card's edge is more than sqrt(2) texels
 * from the ray's hit point, null nearer (the sheet is read bilinearly, so a read's value comes from the texels within one
 * texel of it along each axis, whose centres lie within sqrt(2) texels; boxSd is a distance, so beyond that they all
 * agree). `toSheet` takes a world ray into the sheet's frame.
 */
const predicted = (world: Perspective, toSheet: (o: Vec3, d: Vec3) => { o: Vec3; d: Vec3 }) => {
  const out: (0 | 1 | null)[] = [];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const r = cameraRay(world, [(2 * (x + 0.5)) / W - 1, (2 * (y + 0.5)) / H - 1], ASPECT);
      const s = toSheet(r.origin, r.dir);
      const hit = hitPlane(s.o, s.d);
      if (!hit) {
        out.push(0);
        continue;
      }
      const d = boxSd(hit.q);
      out.push(Math.abs(d) <= Math.SQRT2 * TEXEL ? null : d < 0 ? 1 : 0);
    }
  return out;
};
const against = (alpha: number[], want: (0 | 1 | null)[]) => {
  let inside = 0;
  let outside = 0;
  let wrong = 0;
  for (let i = 0; i < want.length; i++) {
    const w = want[i];
    if (w === null || w === undefined) continue;
    if (w === 1) inside++;
    else outside++;
    // Placement, not edge shape: since Task 28 D1 (95eacbf) a perspective draw reads coverage through the footprint's
    // mips, so the card's edge is soft over a few pixels. A pixel is wrong when its coverage sits on the far side of half.
    if (Math.round(alpha[i]!) !== w) wrong++;
  }
  return { inside, outside, wrong };
};

describe("host mode: the host camera", () => {
  it.each([false, true])("(e) a world camera with the identity model draws the standalone perspective frame, pixel for pixel (float %s)", async (float) => {
    const d = await withPage((h) => hostAndStandalone(h, float, worldOf(DEFAULT, IDENTITY)));
    console.log(`HOST CAMERA e float=${float}: ${JSON.stringify(d)}`);
    // Sensitivity: the host's ortho frame differs from the standalone perspective frame, so both frames were read.
    expect(d.ortho.count, "the ortho host frame against the standalone perspective frame").toBeGreaterThan(0);
    expect(d.camera).toEqual({ count: 0, max: 0 });
  });

  it("(e2) a translated and rotated surface draws its card where the model's inverse puts the world rays", async () => {
    const world = intoWorld(DEFAULT, MOVED);
    const alpha = (await withPage((h) => linearFrame(h, worldOf(world, modelOf(MOVED)), false))).filter((_, k) => k % 4 === 3);
    const withModel = against(alpha, predicted(world, (o, d) => ({ o: unplace(MOVED, o), d: unturn(MOVED, d) })));
    const noModel = against(alpha, predicted(world, (o, d) => ({ o, d })));
    console.log(`HOST CAMERA e2: with the model ${JSON.stringify(withModel)}; with the model left out ${JSON.stringify(noModel)}`);
    expect(withModel.inside, "pixels the card surely covers").toBeGreaterThan(0);
    expect(withModel.outside, "pixels the card surely misses").toBeGreaterThan(0);
    expect(withModel.wrong, "pixels whose coverage is not the maths' (model applied)").toBe(0);
    expect(noModel.wrong, "the maths with the model left out disagrees with the frame").toBeGreaterThan(0);
  });

  it.each([
    { name: "below the plane, looking down", world: { ...DEFAULT, eye: [0, -1, -0.4], target: [0, 0, -1] } as Perspective, model: IDENTITY },
    { name: "below the plane, looking up at it", world: { ...DEFAULT, eye: [0, -1, -0.4], target: [0, 0, 0] } as Perspective, model: IDENTITY },
    { name: "on the plane, looking along it", world: { ...DEFAULT, eye: [0, -1, 0], target: [0, 1, 0] } as Perspective, model: IDENTITY },
    { name: "above a surface turned over (behind it)", world: DEFAULT, model: modelOf(FLIPPED) },
  ])("(h) a host eye at or behind the surface's plane: every ray misses, no NaN ($name)", async ({ world, model }) => {
    const data = await withPage((h) => linearFrame(h, worldOf(world, model), true));
    const nan = data.filter((v) => Number.isNaN(v)).length;
    const covered = data.filter((v, k) => k % 4 === 3 && v !== 0).length;
    console.log(`HOST CAMERA h ${JSON.stringify(world.eye)} model ${model === IDENTITY ? "identity" : "turned over"}: ${nan} NaN channels, ${covered} px with alpha not 0`);
    expect(nan).toBe(0);
    expect(covered).toBe(0);
  });

  it("(h) control: the same unbounded plane seen from above covers the frame below the horizon", async () => {
    const data = await withPage((h) => linearFrame(h, worldOf(DEFAULT, IDENTITY), true));
    const covered = data.filter((v, k) => k % 4 === 3 && v === 1).length;
    console.log(`HOST CAMERA h control: ${covered} px with alpha 1 of ${W * H}`);
    expect(data.filter((v) => Number.isNaN(v)).length).toBe(0);
    expect(covered).toBeGreaterThan(0);
  });

  it("(i) a hook draw (setTime) reuses the last host draw's camera and model; before one it is ortho", async () => {
    const world = intoWorld(DEFAULT, MOVED);
    const r = await withPage((h) =>
      h.page.evaluate(
        ({ W, H, t, cam }) => {
          const T = (window as Any).T;
          const { gl } = T.createContext(W, H);
          const target = T.createTarget(gl, W, H, true);
          const frame = (draw: () => void) => {
            target.clear([0, 0, 0, 0]);
            draw();
            return target.read();
          };
          const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }), T.scenes.camera());
          const hook = (window as Any).__paint;
          // Before any host draw with a camera: the hook's draw is the ortho draw.
          const hookFirst = frame(() => hook.setTime(t));
          const ortho = frame(() => p.draw(t));
          const hosted = frame(() => p.draw(t, { camera: cam }));
          const hookAfter = frame(() => hook.setTime(t));
          p.dispose();
          return { first: T.diff(hookFirst, ortho) as Diff, after: T.diff(hookAfter, hosted) as Diff, sensitivity: T.diff(ortho, hosted) as Diff };
        },
        { W, H, t: T_DRAW, cam: worldOf(world, modelOf(MOVED)) },
      ),
    );
    console.log(`HOST CAMERA i: ${JSON.stringify(r)}`);
    // Sensitivity: the camera draw and the ortho draw differ, so an ortho hook draw would fail the second equality.
    expect(r.sensitivity.count, "the host's camera draw against its ortho draw").toBeGreaterThan(0);
    expect(r.first, "a hook draw before any camera draw against the ortho draw").toEqual({ count: 0, max: 0 });
    expect(r.after, "a hook draw after a camera draw against that draw").toEqual({ count: 0, max: 0 });
  });

  it("(j) camera() in host mode: ortho with no host camera in force, the named error while one is; a law then names the host camera", async () => {
    const cam = worldOf(intoWorld(DEFAULT, MOVED), modelOf(MOVED));
    const r = await withPage(async (h) => {
      const read = () => h.page.evaluate(() => {
        try {
          return (window as Any).__paint.camera();
        } catch (e) {
          return (e as Error).message;
        }
      });
      await h.page.evaluate(
        ({ W, H, t }) => {
          const T = (window as Any).T;
          const { gl } = T.createContext(W, H);
          const target = T.createTarget(gl, W, H, true);
          (window as Any).__p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }), T.scenes.camera());
          (window as Any).__p.draw(t);
        },
        { W, H, t: T_DRAW },
      );
      const before = await read();
      await h.page.evaluate(({ t, cam }) => (window as Any).__p.draw(t, { camera: cam }), { t: T_DRAW, cam });
      const during = await read();
      const law = cameraVerdict("highlight", "each frame pixel to the sheet texel under it", await lawCamera({ h }));
      const set = await h.page.evaluate(() => {
        try {
          (window as Any).__paint.setCamera(null);
          return null;
        } catch (e) {
          return (e as Error).message;
        }
      });
      await h.page.evaluate(({ t }) => (window as Any).__p.draw(t), { t: T_DRAW });
      const after = await read();
      await h.page.evaluate(() => (window as Any).__p.dispose());
      return { before, during, law, set, after };
    });
    console.log(`HOST CAMERA j: ${JSON.stringify(r)}`);
    expect(r.before, "before any host camera").toEqual({ kind: "ortho" });
    expect(r.during, "while a host camera is in force").toBe(HOST_CAMERA_READ);
    expect(r.law?.status).toBe("partial");
    expect(r.law?.line).toContain("the host draws through its own camera (HostDraw.camera)");
    expect(r.set, "setCamera always throws in host mode").toBe(HOST_CAMERA_SET);
    expect(r.after, "after a host draw with no camera").toEqual({ kind: "ortho" });
  });

  it("(f) a host draw with a camera refuses text, a pointer light, a pointer tilt and a malformed camera, drawing nothing", async () => {
    const r = await withPage((h) =>
      h.page.evaluate(
        ({ W, H, cam, standalone }) => {
          const T = (window as Any).T;
          const thrown = (fn: () => unknown) => {
            try {
              fn();
              return null;
            } catch (e) {
              return (e as Error).message;
            }
          };
          const el = T.scenes.placed("div", { left: 0, top: 0, width: W, height: H });
          const extra = { surface: () => el.getBoundingClientRect(), pointerElement: el };
          const { gl } = T.createContext(W, H);
          const target = T.createTarget(gl, W, H, true);
          const base = T.scenes.camera();
          const calls: Record<string, [unknown, unknown]> = {
            text: [T.scenes.text(), cam],
            light: [T.scenes.pointed(), cam],
            tilt: [{ ...base, tilt: { max: 20, drive: "pointer" }, pointer: { ease: 0.25 } }, cam],
            singular: [base, { ...cam, model: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] }],
            notAffine: [base, { ...cam, model: [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
            eye: [base, { ...cam, eye: [0, Number.NaN, 1] }],
          };
          const refusals: Record<string, { error: string | null; changed: number }> = {};
          for (const [name, [call, camera]] of Object.entries(calls)) {
            const p = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }, extra), call);
            target.clear([0, 0, 0, 0]);
            p.draw(1);
            const before = target.read();
            const error = thrown(() => p.draw(1.5, { camera }));
            refusals[name] = { error, changed: T.diff(before, target.read()).count };
            p.dispose();
          }
          const host = T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H });
          const ortho = T.paint(host, { ...base, camera: { kind: "ortho" } });
          const setError = thrown(() => ortho.set({ camera: standalone }));
          ortho.draw(1);
          ortho.dispose();
          return { refusals, paintError: thrown(() => T.paint(host, { ...base, camera: standalone })), setError };
        },
        { W, H, cam: worldOf(DEFAULT, IDENTITY), standalone: DEFAULT },
      ),
    );
    console.log(`HOST CAMERA f: ${JSON.stringify(r)}`);
    expect(r.refusals.text!.error).toBe(TEXT_NEEDS_ORTHO);
    expect(r.refusals.light!.error).toBe(POINTER_LIGHT_NEEDS_ORTHO);
    expect(r.refusals.tilt!.error).toBe(POINTER_TILT_NEEDS_ORTHO);
    for (const k of ["singular", "notAffine", "eye"]) expect(r.refusals[k]!.error, k).toMatch(/^paint-kit: camera \(HostDraw\.camera\) /);
    for (const [k, v] of Object.entries(r.refusals)) expect(v.changed, `channels a refused draw changed (${k})`).toBe(0);
    expect(r.paintError).toMatch(/^paint-kit: camera in host mode is the host's/);
    expect(r.setError).toMatch(/^paint-kit: camera in host mode is the host's/);
  });
});
