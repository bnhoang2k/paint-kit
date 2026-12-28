// The camera (Phase 4 Task 22 part A, spec behaviours 22, 23 and 43; plan Review Focus 1 and 5). Every page opens at
// 960 x 600 CSS px, dpr 1, frozen at t 2, seed 1, so a CSS px is a drawing-buffer px. Expected positions come from the
// camera's own maths (src/engine/camera.ts: cameraRay, hitPlane, sheetToPixel), never from a reading.
//   (a) an explicit { kind: "ortho" } draws test/pages/paper.html's paint call pixel for pixel as no camera does;
//   (b) the default camera, above the card's near edge looking down its length, draws the card's far edge shorter than
//       its near edge: the coverage mask's width (the linear read's alpha) along a row near each edge, each within its
//       pixel rounding and the sheet's half texel of sheetToPixel's width;
//   (c) the highlight on the sheen strip moves with the view: for two eyes either side of the card's axis, the strip's
//       brightness peak, binned along the strip in sheet x, lies nearer the peak the half vector from cameraRay predicts
//       for its own eye than the other eye's;
//   (d) a ray above the horizon has coverage 0 and sky 1: in the linear read above the horizon alpha is 0 (no sky light),
//       on test/pages/camera?plane=1 (coverage runs to the horizon below it, PK_FIELD_UNBOUNDED);
//   (f) a perspective camera refuses fields.text, a pointer-following light and a pointer-driven tilt by name, at paint
//       and at the hook's setCamera, and setCamera refuses a degenerate camera; a refused call keeps the camera;
//   (g) a resize keeps the horizon row at the same fraction of the height, level across the width, and the card's width
//       on the plane at each size is sheetToPixel's there, so the aspect follows the rect: no stretched picture (Review
//       Focus 1);
//   (h) a camera looking straight down, straight up and along the plane draws no NaN in the linear read, and a frame with
//       the plane in view is not all black (Review Focus 5).
// The planted faults (test/faults/camera-*/index.html, copies of test/pages/camera/index.html with the fault line):
// camera-no-plane must fail (b), camera-view-fixed must fail (c): each has its own row here.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/camera/camera.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { POINTER_LIGHT_NEEDS_ORTHO, POINTER_TILT_NEEDS_ORTHO, TEXT_NEEDS_ORTHO, cameraRay, hitPlane, sheetToPixel } from "../../../src/engine/camera.ts";
import { lumAt } from "../../../src/engine/colour.ts";
import type { Vec3 } from "../../../src/engine/palette.ts";
import type { Camera } from "../../../src/engine/types.ts";
import { CARD, KEY, PERSPECTIVE, SHEEN } from "./scene.js";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const W = 960;
const H = 600;
const VIEW = { w: W, h: H };
const FROZEN: OpenOpts = { dpr: 1, width: W, height: H, t: 2, seed: 1 };
const PAGE = "test/pages/camera/index.html";
type Perspective = Extract<Camera, { kind: "perspective" }>;
// The page's own values, read from the scene module the page builds (scene.js; notes.md has their reasons).
const DEFAULT: Perspective = PERSPECTIVE;
const KEY_DIR: Vec3 = KEY.dir;
// A camera low over the plane that sees the horizon: about a quarter of the frame is above it (builder, notes.md).
const LOW: Perspective = { kind: "perspective", eye: [0, -1.2, 0.3], target: [0, 0.3, 0], up: [0, 0, 1], fovY: 45 };
// The default camera moved back along its line of sight to twice the distance (builder, notes.md): the whole card,
// clipped to the sheet, is in view at every size row (g) resizes to, the narrowest 600 px wide.
const WHOLE: Perspective = { ...DEFAULT, eye: [0, -2, 1.2] };
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const withPage = async <T>(rel: string, opts: OpenOpts, fn: (h: PageHandle) => Promise<T>): Promise<T> => {
  const h = await openPage(`${server.url}/${rel}`, opts);
  try {
    const r = await fn(h);
    expect(h.errors).toEqual([]);
    return r;
  } finally {
    await h.close();
  }
};
const setCamera = (h: PageHandle, c: Camera | null) => h.page.evaluate((c) => (window as unknown as { __paint: { setCamera(c: unknown): void } }).__paint.setCamera(c), c);
/** The error message a hook call throws in the page, or null. */
const thrown = (h: PageHandle, expr: string) => h.hook<string | null>(`(() => { try { ${expr}; return null; } catch (e) { return e.message; } })()`);
const twoFrames = "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))";
/** The pixel centre's ray (x from the left, y from the top) and its hit on the plane, or null. */
const hitAt = (c: Camera, x: number, y: number, v = VIEW) => {
  const r = cameraRay(c, [(2 * x) / v.w - 1, 1 - (2 * y) / v.h], v.w / v.h);
  return { ray: r, hit: hitPlane(r.origin, r.dir) };
};
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
/**
 * Row (b)'s horizontal measure: rows through sheet y = +-0.2 (inside the card's straight sides: its corners round over
 * 0.03 of the 0.32 half), each with the card's width there as sheetToPixel puts it for camera `c` and view `v`, the card
 * clipped to the sheet (bounded coverage ends at the sheet's edges: x = +-w / 2 short sides). Tolerance: a run of pixel
 * centres inside an interval counts within 1 of its length, and the sheet's bilinear coverage puts each edge within half
 * a sheet texel (the sheet is the canvas's size: 1 / its short side, in short-side units) of the box's edge, as many px
 * as sheetToPixel spans for it there.
 */
const widthRows = (c: Camera, v: { w: number; h: number }) =>
  [-0.2, 0.2].map((sy) => {
    const row = Math.floor(sheetToPixel(c, [0, sy, 0], v)![1]);
    // The row's own sheet y (a screen row of these cameras is a line of constant sheet y: their right axis is +x).
    const y = hitAt(c, v.w / 2, row + 0.5, v).hit!.q[1];
    const edge = Math.min(CARD.half[0], v.w / Math.min(v.w, v.h) / 2);
    const [l, r] = [-edge, edge].map((x) => sheetToPixel(c, [x, y, 0], v)![0]);
    const halfTexel = sheetToPixel(c, [edge + 0.5 / Math.min(v.w, v.h), y, 0], v)![0] - r!;
    return { sy, row, want: r! - l!, tol: 1 + 2 * halfTexel };
  });
/** The covered width (linear alpha above a half) along each of `rows`, on a page `w` px wide. */
const coveredWidths = async (h: PageHandle, rows: { row: number }[], w: number) => {
  const out: number[] = [];
  for (const { row } of rows) {
    const lin = await h.linear(0, row, w, 1);
    let n = 0;
    for (let x = 0; x < w; x++) if (lin.data[x * 4 + 3]! > 0.5) n++;
    out.push(n);
  }
  return out;
};

/** Row (b) on `page`: the card's width near its far and near edge, each against sheetToPixel's. */
async function cardWidthsFollowTheCamera(page: string): Promise<void> {
  const rows = widthRows(DEFAULT, VIEW);
  const got = await withPage(page, FROZEN, (h) => coveredWidths(h, rows, W));
  rows.forEach((r, i) => console.log(`camera (b): sheet y ${r.sy} at row ${r.row}: covered ${got[i]} px, sheetToPixel ${r.want.toFixed(2)} px, tolerance ${r.tol.toFixed(2)}`));
  const [near, far] = got as [number, number];
  expect(far).toBeLessThan(near);
  rows.forEach((r, i) => expect(Math.abs(got[i]! - r.want)).toBeLessThanOrEqual(r.tol));
}

/** Row (c) on `page`: for two eyes either side of the card's axis, the strip's brightness peak against the predicted one. */
async function highlightFollowsTheEye(page: string): Promise<void> {
  const eyes: Vec3[] = [
    [-0.3, -1, 0.6],
    [0.3, -1, 0.6],
  ];
  const cams = eyes.map((eye): Perspective => ({ ...DEFAULT, eye }));
  const l = norm(KEY_DIR);
  // sheen's lobe (shade.ts specLobe, its Ward branch: anisotropy above 0) on the flat strip: n = +z, the grain +x
  // (no direction image), widths roughness x (1 + anisotropy) along it and roughness x (1 - 0.9 anisotropy) across.
  const ax = Math.max(SHEEN.roughness * (1 + SHEEN.anisotropy), 0.02);
  const ay = Math.max(SHEEN.roughness * (1 - 0.9 * SHEEN.anisotropy), 0.02);
  const lobe = (view: Vec3) => {
    const hv = norm([l[0] + view[0], l[1] + view[1], l[2] + view[2]]);
    const hn = Math.max(hv[2], 1e-3);
    return Math.exp(-((hv[0] / ax) ** 2 + (hv[1] / ay) ** 2) / (hn * hn));
  };
  // Bins along the strip in sheet x (builder: 48 bins of 0.02 short-side units, wider than a strip pixel's footprint,
  // so every bin holds pixels). Pixels within two sheet texels of the strip's edge are left out (its slot is read
  // bilinearly there).
  const BINS = 48;
  const margin = 2 / H;
  const binOf = (x: number) => Math.min(BINS - 1, Math.floor(((x + CARD.strip[0]) / (2 * CARD.strip[0])) * BINS));
  const centre = (b: number) => -CARD.strip[0] + ((b + 0.5) * 2 * CARD.strip[0]) / BINS;
  const argmax = (a: number[]) => a.reduce((best, v, i) => (v > a[best]! ? i : best), 0);
  const peaks = await withPage(page, FROZEN, async (h) => {
    const out: { want: number; got: number }[] = [];
    for (const c of cams) {
      await setCamera(h, c);
      // The strip's box on screen, from its corners.
      const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => sheetToPixel(c, [sx * CARD.strip[0], sy * CARD.strip[1], 0], VIEW)!));
      const x0 = Math.floor(Math.min(...corners.map((p) => p[0])));
      const x1 = Math.ceil(Math.max(...corners.map((p) => p[0])));
      const y0 = Math.floor(Math.min(...corners.map((p) => p[1])));
      const y1 = Math.ceil(Math.max(...corners.map((p) => p[1])));
      const lin = await h.linear(x0, y0, x1 - x0, y1 - y0);
      const sum = new Array<number>(BINS).fill(0);
      const want = new Array<number>(BINS).fill(0);
      const count = new Array<number>(BINS).fill(0);
      for (let y = 0; y < lin.h; y++)
        for (let x = 0; x < lin.w; x++) {
          const { ray, hit } = hitAt(c, x0 + x + 0.5, y0 + y + 0.5);
          if (!hit || Math.abs(hit.q[0]) > CARD.strip[0] - margin || Math.abs(hit.q[1]) > CARD.strip[1] - margin) continue;
          const p = (y * lin.w + x) * 4;
          const b = binOf(hit.q[0]);
          sum[b]! += lumAt(lin.data, p);
          want[b]! += lobe([-ray.dir[0], -ray.dir[1], -ray.dir[2]]);
          count[b]!++;
        }
      expect(Math.min(...count)).toBeGreaterThan(0);
      const light = sum.map((v, i) => v / count[i]!);
      // A highlight stands on the strip, or the brightest bin is a coin toss: at least twice the strip's median (builder;
      // the honest page reads 13 times, and the fault below, which loses the highlight, 1.00 to 1.01).
      expect(Math.max(...light) / [...light].sort((p, q) => p - q)[BINS / 2]!).toBeGreaterThan(2);
      out.push({ want: centre(argmax(want.map((v, i) => v / count[i]!))), got: centre(argmax(light)) });
    }
    return out;
  });
  const [a, b] = peaks as [{ want: number; got: number }, { want: number; got: number }];
  console.log(`camera (c): eye x -0.3: peak at sheet x ${a.got.toFixed(3)}, predicted ${a.want.toFixed(3)}; eye x 0.3: peak ${b.got.toFixed(3)}, predicted ${b.want.toFixed(3)}`);
  // The setup: the two predicted peaks sit either side of the strip's middle.
  expect(a.want).toBeLessThan(0);
  expect(b.want).toBeGreaterThan(0);
  expect(Math.abs(a.got - a.want)).toBeLessThan(Math.abs(a.got - b.want));
  expect(Math.abs(b.got - b.want)).toBeLessThan(Math.abs(b.got - a.want));
}

describe("the camera", () => {
  it("(a) an explicit ortho camera draws paper.html's paint call pixel for pixel as no camera does", async () => {
    const shot = (q: string) => withPage(`test/pages/paper.html${q}`, FROZEN, (h) => h.shot());
    const [none, ortho] = [await shot(""), await shot("?camera=ortho")];
    let diff = 0;
    for (let k = 0; k < none.data.length; k++) diff = Math.max(diff, Math.abs(none.data[k]! - ortho.data[k]!));
    console.log(`camera (a): ${none.w} x ${none.h}, largest channel difference ${diff}`);
    expect([ortho.w, ortho.h]).toEqual([none.w, none.h]);
    expect(diff).toBe(0);
  });

  it("(b) the card's far edge draws shorter than its near edge, each width as sheetToPixel puts it", () => cardWidthsFollowTheCamera(PAGE));
  it("(b) fails on a camera that draws no plane (camera-no-plane)", () => expect(cardWidthsFollowTheCamera("test/faults/camera-no-plane/index.html")).rejects.toThrow(/^expected /));

  it("(c) the sheen strip's highlight follows the half vector from cameraRay as the eye moves", () => highlightFollowsTheEye(PAGE));
  it("(c) fails on a view that stays with the default camera (camera-view-fixed)", () => expect(highlightFollowsTheEye("test/faults/camera-view-fixed/index.html")).rejects.toThrow(/^expected /));

  it("(d) a ray above the horizon has coverage 0 and sky 1: alpha 0 above the horizon, 1 on the plane below it", async () => {
    // Rows a quarter of the way from the horizon to the frame's top and to its bottom, at three columns.
    const horizon = horizonRow(LOW, VIEW);
    const above = Math.floor(horizon / 2);
    const below = Math.floor((horizon + H) / 2);
    for (const y of [above, below]) expect(hitAt(LOW, W / 2, y + 0.5).hit === null).toBe(y === above);
    const r = await withPage(`${PAGE}?plane=1`, FROZEN, async (h) => {
      await setCamera(h, LOW);
      const read = async (y: number) => (await h.linear(0, y, W, 1)).data;
      return { above: await read(above), below: await read(below) };
    });
    const cols = [5, W / 2, W - 5];
    const at = (d: Float32Array, x: number) => Array.from(d.subarray(x * 4, x * 4 + 4));
    console.log(`camera (d): horizon row ${horizon}; above (row ${above}) ${JSON.stringify(at(r.above, W / 2))}; below (row ${below}) ${JSON.stringify(at(r.below, W / 2).map((v) => +v.toFixed(3)))}`);
    for (const x of cols) {
      expect(at(r.above, x)).toEqual([0, 0, 0, 0]);
      expect(at(r.below, x)[3]).toBe(1);
    }
  });

  describe("(f) the refusals", () => {
    it.each([
      ["text", TEXT_NEEDS_ORTHO],
      ["light", POINTER_LIGHT_NEEDS_ORTHO],
      ["tilt", POINTER_TILT_NEEDS_ORTHO],
    ])("part=%s: paint with a perspective camera throws its named error, and setCamera to one throws it too", async (part, msg) => {
      await withPage(`test/pages/camera/index.html?part=${part}`, FROZEN, async (h) => {
        expect(await h.hook("window.__cameraError ?? null")).toBe(msg);
        expect(await h.hook("window.__paint === undefined")).toBe(true);
      });
      await withPage(`test/pages/camera/index.html?part=${part}&camera=ortho`, FROZEN, async (h) => {
        expect(await thrown(h, `__paint.setCamera(${JSON.stringify(DEFAULT)})`)).toBe(msg);
        expect(await h.hook("__paint.camera()")).toEqual({ kind: "ortho" });
      });
    });

    it("setCamera refuses a degenerate camera and keeps the one drawn; null puts back the declared camera", async () => {
      await withPage("test/pages/camera/index.html", FROZEN, async (h) => {
        for (const bad of [
          { ...DEFAULT, eye: [0, 0, 0] },
          { ...DEFAULT, fovY: 180 },
          { ...DEFAULT, up: [0, 1, -0.6] },
          { ...DEFAULT, target: DEFAULT.eye },
        ])
          expect(await thrown(h, `__paint.setCamera(${JSON.stringify(bad)})`)).toMatch(/^paint-kit: camera /);
        expect(await h.hook("__paint.camera()")).toEqual(DEFAULT);
        await setCamera(h, LOW);
        expect(await h.hook("__paint.camera()")).toEqual(LOW);
        await setCamera(h, null);
        expect(await h.hook("__paint.camera()")).toEqual(DEFAULT);
      });
    });
  });

  it("(g) a resize keeps the horizon row at the same fraction of the height, level across the width", async () => {
    const SIZES = [
      { w: 960, h: 600 },
      { w: 600, h: 900 },
      { w: 1280, h: 480 },
    ];
    const got = await withPage(`${PAGE}?plane=1`, FROZEN, async (h) => {
      await setCamera(h, LOW);
      const out: { w: number; h: number; rows: number[] }[] = [];
      for (const s of SIZES) {
        await h.page.setViewportSize({ width: s.w, height: s.h });
        await h.hook(twoFrames);
        // Per column (every 8th): the first row from the top whose alpha is above a half, read in the page.
        const rows = await h.hook<number[]>(`(() => {
          const l = __paint.linear(0, 0, ${s.w}, ${s.h});
          const rows = [];
          for (let x = 0; x < l.w; x += 8) {
            let y = 0;
            while (y < l.h && !(l.data[(y * l.w + x) * 4 + 3] > 0.5)) y++;
            rows.push(y);
          }
          return rows;
        })()`);
        out.push({ ...s, rows });
      }
      return out;
    });
    const frac = horizonRow(LOW, SIZES[0]!) / SIZES[0]!.h;
    for (const g of got) {
      const want = horizonRow(LOW, g);
      const [lo, hi] = [Math.min(...g.rows), Math.max(...g.rows)];
      console.log(`camera (g): ${g.w} x ${g.h}: horizon rows ${lo} to ${hi} over ${g.rows.length} columns, cameraRay's ${want}; fraction ${(lo / g.h).toFixed(4)} (at 960 x 600: ${frac.toFixed(4)})`);
      // Level: every column's first plane row within one row (a pixel centre within float32 rounding of the horizon can
      // fall either side of it), and that row cameraRay's, within the same one row.
      expect(hi - lo).toBeLessThanOrEqual(1);
      expect(Math.abs(lo - want)).toBeLessThanOrEqual(1);
      // The same fraction of the height at every size: within one row of each size.
      expect(Math.abs(lo / g.h - frac)).toBeLessThanOrEqual(1 / g.h + 1 / SIZES[0]!.h);
    }
    // The horizon row does not depend on the aspect (these cameras have no roll), so a stretched picture would keep it.
    // A width does: at each size, the card's covered width (row (b)'s measure, under WHOLE) is sheetToPixel's at that
    // size, within row (b)'s tolerance.
    const widths = await withPage(PAGE, FROZEN, async (h) => {
      await setCamera(h, WHOLE);
      const out: { w: number; h: number; rows: ReturnType<typeof widthRows>; got: number[] }[] = [];
      for (const s of SIZES) {
        await h.page.setViewportSize({ width: s.w, height: s.h });
        await h.hook(twoFrames);
        const rows = widthRows(WHOLE, s);
        out.push({ ...s, rows, got: await coveredWidths(h, rows, s.w) });
      }
      return out;
    });
    for (const g of widths)
      g.rows.forEach((r, i) => {
        console.log(`camera (g): ${g.w} x ${g.h}: sheet y ${r.sy} at row ${r.row}: covered ${g.got[i]} px, sheetToPixel ${r.want.toFixed(2)} px, tolerance ${r.tol.toFixed(2)}`);
        expect(Math.abs(g.got[i]! - r.want), `${g.w} x ${g.h}, sheet y ${r.sy}`).toBeLessThanOrEqual(r.tol);
      });
  });

  it("(h) cameras straight down, straight up and along the plane draw no NaN, and a frame with the plane in view is not all black", async () => {
    const CAMS: [string, Perspective, boolean][] = [
      ["straight down", { kind: "perspective", eye: [0, 0, 1.5], target: [0, 0, 0], up: [0, 1, 0], fovY: 50 }, true],
      ["straight up", { kind: "perspective", eye: [0, 0, 0.5], target: [0, 0, 2], up: [0, 1, 0], fovY: 50 }, false],
      ["along the plane", { kind: "perspective", eye: [0, -1.2, 0.25], target: [0, 1, 0.25], up: [0, 0, 1], fovY: 50 }, true],
    ];
    for (const q of ["", "?plane=1"]) {
      await withPage(`${PAGE}${q}`, FROZEN, async (h) => {
        for (const [name, c, inView] of CAMS) {
          await setCamera(h, c);
          const r = await h.hook<{ nan: number; lit: number; covered: number }>(`(() => {
            const l = __paint.linear(0, 0, ${W}, ${H});
            let nan = 0, lit = 0, covered = 0;
            for (let p = 0; p < l.data.length; p += 4) {
              for (let k = 0; k < 4; k++) if (Number.isNaN(l.data[p + k])) nan++;
              if (l.data[p + 3] > 0) covered++;
              if (l.data[p] + l.data[p + 1] + l.data[p + 2] > 0) lit++;
            }
            return { nan, lit, covered };
          })()`);
          console.log(`camera (h) ${q || "card"}: ${name}: ${r.nan} NaN channels, ${r.covered} covered px, ${r.lit} lit px`);
          expect(r.nan).toBe(0);
          if (inView) {
            expect(r.covered).toBeGreaterThan(0);
            expect(r.lit).toBeGreaterThan(0);
          } else expect(r.covered).toBe(0);
        }
      });
    }
  });
});

/** The first pixel row from the top whose centre's ray meets the plane (hitPlane: the pass's own miss test, RAY_EPS). */
function horizonRow(c: Camera, v: { w: number; h: number }): number {
  let y = 0;
  while (y < v.h && !hitAt(c, v.w / 2, y + 0.5, v).hit) y++;
  return y;
}
