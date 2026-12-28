// The visible sky (Phase 4 Task 24, spec behaviours 7, 23, 25 and 38; plan Review Focus 2). Every page opens at
// 960 x 600 CSS px, dpr 1, frozen at t 2, seed 1, so a CSS px is a drawing-buffer px. test/pages/sky is matte ground and a still pool under a key, an ambient
// light and the sky, seen by a low perspective
// camera with the horizon a quarter of the way down the frame (notes.md). Expected positions and colours come from the
// camera's maths (src/engine/camera.ts cameraRay, hitPlane) and the sky's (src/engine/lights/sky.ts skyColours,
// skyRadiance) on the page's own tokens, never from a reading.
//   (d) under the ortho camera no pixel shows the sky: test/pages/rig (Task 6's page, the sky as fill only) draws the
//       frame it drew before the sky could be seen, display and linear, both schemes (the pinned hashes below), and its
//       shade source is the source with the sky's `emits` taken off, so the emit path does not compile under ortho;
//   (e) a colour-scheme switch mid-run rebuilds the sky's colours in the next frame: in the dome, the matte's fill and
//       the pool's reflection, the linear read taken inside the first animation frame after the switch, and the display
//       frame after it, equal a page opened dark, and each patch differs between the schemes (Review Focus 2); the
//       planted fault test/faults/sky-stale-palette (the engine fault fill-stale-palette: every surround keeps the
//       first palette's colours) fails it in all three patches;
//   (f) in linear output a ray that misses the plane draws the sky's radiance along it with alpha 1, and the bare
//       ground between the horizon and the sheet's far edge stays rgb 0 and alpha 0;
//   (g) in display output a ray that misses the plane draws the dome's colour: the sky's radiance put through the
//       finish (shoulder, then sRGB encode; grain 0) within one 8-bit level;
//   (h) the finish's halftone screen (`?screen=1`) prints on the sheet and not on the visible sky: the dome is the same
//       with the screen as without it, display and linear, and the matte is not;
//   (i) the harness's `linearLuminance` (the sky law's read) is `linear`'s read as Rec. 709 luminance, bit for bit.
// The sky law's rows are test/pages/sky/sky-law.test.ts.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/sky/sky.test.ts -t "<row name>"
import { createHash } from "node:crypto";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle, type Rgba } from "../../../src/checks/harness.ts";
import { shoulder } from "../../../src/checks/laws/headroom.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { linearToSrgb, lumAt } from "../../../src/engine/colour.ts";
import { recorded } from "../machine.ts";
import { cameraRay, hitPlane } from "../../../src/engine/camera.ts";
import { key } from "../../../src/engine/lights/basic.ts";
import { sky, skyColours, skyRadiance } from "../../../src/engine/lights/sky.ts";
import { paper } from "../../../src/engine/materials/paper.ts";
import { buildRamp, parseCssColor, type Vec3 } from "../../../src/engine/palette.ts";
import { shadeSource } from "../../../src/engine/shade.ts";
import type { Camera, Light } from "../../../src/engine/types.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const W = 960;
const H = 600;
const VIEW = { w: W, h: H };
const FROZEN: OpenOpts = { dpr: 1, width: W, height: H, t: 2, seed: 1 };
const PAGE = "test/pages/sky/index.html";
// The page's patches and rows (builder, from the camera's geometry: notes.md, "Row values").
const COLUMNS = [240, 480, 720];
const HORIZON = 150;
const FAR_EDGE = 240;
type Box = { x0: number; x1: number; y0: number; y1: number };
const PATCHES: Record<"dome" | "matte" | "pool", Box> = {
  dome: { x0: 380, x1: 580, y0: 20, y1: 120 },
  matte: { x0: 300, x1: 420, y0: 400, y1: 500 },
  pool: { x0: 540, x1: 660, y0: 400, y1: 500 },
};
const GROUND_ROWS = { y0: 160, y1: 230 };
// The pool's box on the sheet (index.html's BOX) and the sheet's half size at 960 x 600, short-side units.
const POOL_BOX = { min: [0, -0.45], max: [0.7, 0.45] };
const SHEET_HALF = [W / H / 2, 0.5];
const TEXEL = 1 / H;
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
/**
 * Arms the next frame's linear read: on the page's next colour-scheme change, in the first animation frame after it, each
 * patch's linear read. The frame is requested from a change listener added after the engine's own (paint() adds its
 * listener when the page opens), so it is the frame the switch reaches, after anything the engine does for the switch in
 * it; a rebuild that waits for a later frame is still stale there. The comma keeps the hook from awaiting the promise.
 */
const ARM_NEXT_FRAME = `(window.__nextFrame = new Promise((done) => {
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => requestAnimationFrame(() =>
    done(Object.fromEntries(Object.entries(${JSON.stringify(PATCHES)}).map(([n, r]) => [n, Array.from(__paint.linear(r.x0, r.y0, r.x1 - r.x0 + 1, r.y1 - r.y0 + 1).data)])))), { once: true });
}), 0)`;
/** The largest difference between two equal-length float lists. */
const listDiff = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let d = 0;
  for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i]! - b[i]!));
  return d;
};
/** Each patch's linear read, as a float list. */
const patchesLinear = async (h: PageHandle): Promise<Record<string, number[]>> => {
  const out: Record<string, number[]> = {};
  for (const [n, r] of Object.entries(PATCHES)) out[n] = Array.from((await h.linear(r.x0, r.y0, r.x1 - r.x0 + 1, r.y1 - r.y0 + 1)).data);
  return out;
};
/**
 * (e)'s reading on `rel`: the page opened dark, against the page opened light and switched to dark mid-run (the linear
 * read inside the next frame, the display frame after it), per patch; and light against dark, per patch.
 */
async function schemeSwitch(rel: string) {
  const fresh = await withPage(rel, { ...FROZEN, dark: true }, async (h) => {
    await h.hook("__paint.setGrain(0)");
    return { shot: await h.shot(), lin: await patchesLinear(h) };
  });
  const switched = await withPage(rel, FROZEN, async (h) => {
    await h.hook("__paint.setGrain(0)");
    const light = await patchesLinear(h);
    await h.hook(ARM_NEXT_FRAME);
    await h.page.emulateMedia({ colorScheme: "dark" });
    const next = await h.hook<Record<string, number[]>>("window.__nextFrame");
    return { light, next, shot: await h.shot() };
  });
  const diffs = Object.entries(PATCHES).map(([name, r]) => ({
    name,
    display: boxDiff(switched.shot, fresh.shot, r),
    linear: listDiff(switched.next[name]!, fresh.lin[name]!),
    schemes: listDiff(switched.light[name]!, fresh.lin[name]!),
  }));
  console.log(`${rel} (e):\n  ${diffs.map((d) => `${d.name}: switched (next frame) vs opened dark, display ${d.display}, linear ${d.linear.toFixed(5)}; light vs dark linear ${d.schemes.toFixed(5)}`).join("\n  ")}`);
  return diffs;
}
/** The pixel centre's ray (x from the left, y from the top) and its hit on the plane, or null. */
const hitAt = (c: Camera, x: number, y: number) => {
  const r = cameraRay(c, [(2 * x) / VIEW.w - 1, 1 - (2 * y) / VIEW.h], VIEW.w / VIEW.h);
  return { ray: r, hit: hitPlane(r.origin, r.dir) };
};
/** The sky's two colours as the page resolves them: its own sky light's props on the ramp its tokens build. */
const pageSky = async (h: PageHandle): Promise<{ zenith: Vec3; horizon: Vec3 }> => {
  const props = await h.hook<Record<string, number>>(`__paint.lights().find((l) => l.surround).props`);
  const css = await h.hook<string[]>(
    `["--ground", "--ink", "--accent"].map((n) => { const p = document.createElement("span"); p.style.color = "var(" + n + ")"; document.body.append(p); const v = getComputedStyle(p).color; p.remove(); return v; })`,
  );
  const [g, i, a] = css.map(parseCssColor) as [Vec3, Vec3, Vec3];
  return skyColours({ level: props["level"]!, zenith: props["zenith"]!, horizon: props["horizon"]! }, buildRamp(g, i, [a]));
};
/** The sky's radiance along the ray through this pixel's centre (the eye sees it where the ray misses the plane). */
const domeAt = (c: Camera, s: { zenith: Vec3; horizon: Vec3 }, x: number, y: number): Vec3 => {
  const d = hitAt(c, x, y).ray.dir;
  return skyRadiance(s.zenith, s.horizon, d[2] / Math.hypot(...d));
};
const sha = (b: ArrayBufferView) => createHash("sha256").update(new Uint8Array(b.buffer, b.byteOffset, b.byteLength)).digest("hex").slice(0, 16);
/** The largest channel difference between two equal-sized RGBA images over a box. */
const boxDiff = (a: { w: number; data: ArrayLike<number> }, b: { w: number; data: ArrayLike<number> }, r: Box) => {
  let d = 0;
  for (let y = r.y0; y <= r.y1; y++)
    for (let x = r.x0; x <= r.x1; x++)
      for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(a.data[(y * a.w + x) * 4 + k]! - b.data[(y * b.w + x) * 4 + k]!));
  return d;
};

describe("the sky page's geometry", () => {
  it("the patches and rows are where notes.md puts them under the page's camera", async () => {
    const cam = await withPage(PAGE, FROZEN, (h) => h.hook<Camera>("__paint.camera()"));
    for (const x of COLUMNS) {
      expect(hitAt(cam, x + 0.5, HORIZON - 0.5).hit).toBeNull();
      expect(hitAt(cam, x + 0.5, HORIZON + 0.5).hit).not.toBeNull();
    }
    const inside = (q: number[], min: number[], max: number[]) => q.every((v, k) => v >= min[k]! + 2 * TEXEL && v <= max[k]! - 2 * TEXEL);
    for (const [name, r] of Object.entries(PATCHES))
      for (let y = r.y0; y <= r.y1; y++)
        for (let x = r.x0; x <= r.x1; x++) {
          const { hit } = hitAt(cam, x + 0.5, y + 0.5);
          if (name === "dome") expect(hit).toBeNull();
          else if (name === "pool") expect(inside(hit!.q, POOL_BOX.min, POOL_BOX.max)).toBe(true);
          else expect(inside(hit!.q, [-SHEET_HALF[0]!, -SHEET_HALF[1]!], [POOL_BOX.min[0]!, SHEET_HALF[1]!])).toBe(true);
        }
    for (let y = GROUND_ROWS.y0; y <= GROUND_ROWS.y1; y++) expect(hitAt(cam, 480.5, y + 0.5).hit!.q[1]).toBeGreaterThan(SHEET_HALF[1]! + 2 * TEXEL);
    expect(hitAt(cam, 480.5, FAR_EDGE + 1.5).hit!.q[1]).toBeLessThan(SHEET_HALF[1]!);
  });
});

describe("the visible sky", () => {
  // sha256 (first 16 hex digits) of test/pages/rig's frame at seed 1, frozen at t 2, 960 x 600, dpr 1: the display
  // shot's RGBA and the whole-frame linear read's floats, [light, dark]. Taken at 81937a7 (the base before the sky could
  // be seen: Task 23's head, with Task 6's sky as fill only), from a build of that commit's src, once for each kind of machine
  // (test/pages/machine.ts). A change to the rig's pixels under the ortho camera fails here.
  const RIG_BASE = {
    "darwin-arm64": { display: ["2cdd8eba6ab1c3ab", "725da111f15c074f"], linear: ["a48e286dccf008bb", "88d420268d435add"] },
    "linux-x64": { display: ["a22d635a4131bc9e", "c650b8ac47ca85af"], linear: ["c59da76afacff29f", "288fb90a38183d75"] },
  };

  it.each([
    [0, "light"],
    [1, "dark"],
  ] as const)("(d) under the ortho camera test/pages/rig draws Task 6's frame, display and linear (%i: %s)", async (i, scheme) => {
    const got = await withPage("test/pages/rig/index.html", { ...FROZEN, dark: scheme === "dark" }, async (h) => {
      const cam = await h.hook<Camera>("__paint.camera()");
      expect(cam.kind).toBe("ortho");
      const shot = await h.shot();
      const lin = await h.linear(0, 0, W, H);
      return { display: sha(shot.data), linear: sha(lin.data) };
    });
    console.log(`sky (d) rig ${scheme}: display ${got.display}, linear ${got.linear}`);
    const want = recorded("test/pages/rig's frame", "81937a7", RIG_BASE);
    expect(got).toEqual({ display: want.display[i], linear: want.linear[i] });
  });

  it("(d) under the ortho camera the sky's emit path does not compile: the source is the one with the sky's emits taken off", () => {
    // test/pages/rig's materials and lights.
    const m = [paper({ tone: 0 }), paper({ tone: 0 })];
    const l = [key({ dir: [-0.6, 0.55, 0.65], level: 0.8, kelvin: 4500, shadow: { soft: 0.8 } }), sky({ level: 0.95, zenith: 1, horizon: 0.5 })];
    const quiet: Light[] = l.map((x) => (x.surround ? { ...x, emits: false } : x));
    expect(l[1]!.emits).toBe(true);
    for (const output of ["display", "linear"] as const) {
      const src = (lights: Light[], camera: Camera["kind"]) => shadeSource(m, lights, { output, camera });
      // The same text as with no emitting light, and neither define: the emit path's blocks (main()'s PK_EMIT and
      // PK_SKY_SEEN blocks, the sky's pkSkySeen) are text that compiles to nothing.
      expect(src(l, "ortho")).toBe(src(quiet, "ortho"));
      expect(src(l, "ortho")).not.toContain("#define PK_EMIT\n");
      expect(src(l, "ortho")).not.toContain("#define PK_SKY_SEEN\n");
      // Under a perspective camera it does.
      expect(src(l, "perspective")).toContain("#define PK_SKY_SEEN\n");
      expect(src(l, "perspective")).toContain("#define PK_EMIT\n");
    }
  });

  it("(e) a scheme switch mid-run rebuilds the sky's colours in the next frame: the dome, the matte's fill and the pool's reflection", async () => {
    for (const d of await schemeSwitch(PAGE)) {
      expect(d.display, d.name).toBe(0);
      expect(d.linear, d.name).toBe(0);
      expect(d.schemes, d.name).toBeGreaterThan(0);
    }
  });

  it("(e) the planted fault sky-stale-palette (every surround keeps the first palette's colours) fails it in the dome, the matte's fill and the pool's reflection", async () => {
    for (const d of await schemeSwitch("test/faults/sky-stale-palette/index.html")) {
      expect(d.linear, d.name).toBeGreaterThan(0);
      expect(d.display, d.name).toBeGreaterThan(0);
    }
  });

  it("(f) in linear output a ray that misses the plane draws the sky's radiance with alpha 1; the bare ground below the horizon stays transparent", async () => {
    const r = await withPage(PAGE, FROZEN, async (h) => {
      const cam = await h.hook<Camera>("__paint.camera()");
      const s = await pageSky(h);
      let alphaOff = 0;
      let worst = 0;
      let n = 0;
      for (const x of COLUMNS) {
        const lin = await h.linear(x, 0, 1, HORIZON);
        for (let y = 0; y < HORIZON; y++) {
          const p = y * 4;
          alphaOff = Math.max(alphaOff, Math.abs(lin.data[p + 3]! - 1));
          const want = domeAt(cam, s, x + 0.5, y + 0.5);
          for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(lin.data[p + k]! - want[k]!) / want[k]!);
          n++;
        }
      }
      const ground = await h.linear(480, GROUND_ROWS.y0, 1, GROUND_ROWS.y1 - GROUND_ROWS.y0 + 1);
      const groundMax = Math.max(...Array.from(ground.data).map(Math.abs));
      const top = domeAt(cam, s, 480.5, 0.5);
      return { alphaOff, worst, n, groundMax, top };
    });
    console.log(`sky (f): ${r.n} sky pixels, alpha off 1 by at most ${r.alphaOff}, rgb off the sky's radiance by at most ${r.worst.toExponential(2)} of it (top row's radiance ${r.top.map((v) => v.toFixed(4)).join(", ")}); bare ground's largest channel ${r.groundMax}`);
    expect(r.alphaOff).toBe(0);
    // The bound, from the format: RGBA16F keeps 11 significant bits, so a stored value is within one unit in its last
    // place, 2^-10 of it, whatever the GPU's rounding (to nearest gives half that, 2^-11; toward zero up to a whole
    // unit). Plus an allowance for the ray: the GPU works it in float32 (24 bits, about 6e-8 per operation, over about
    // twenty operations: about 1e-6), against the CPU's float64 cameraRay; the allowance is 1e-5, ten times that.
    expect(r.worst).toBeLessThanOrEqual(2 ** -10 + 1e-5);
    expect(r.groundMax).toBe(0);
  });

  it("(g) in display output a ray that misses the plane draws the dome's colour: the sky's radiance through the finish, within one 8-bit level", async () => {
    const r = await withPage(PAGE, FROZEN, async (h) => {
      await h.hook("__paint.setGrain(0)");
      const cam = await h.hook<Camera>("__paint.camera()");
      const s = await pageSky(h);
      const shot: Rgba = await h.shot();
      let worst = 0;
      let n = 0;
      for (const x of COLUMNS)
        for (let y = 0; y < HORIZON - 1; y++) {
          const want = domeAt(cam, s, x + 0.5, y + 0.5);
          for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(shot.data[(y * shot.w + x) * 4 + k]! - 255 * linearToSrgb(shoulder(want[k]!))));
          n++;
        }
      return { worst, n };
    });
    console.log(`sky (g): ${r.n} sky pixels, display off the finished radiance by at most ${r.worst.toFixed(3)} levels`);
    // One 8-bit level: the dither's half level plus the 8-bit rounding's half level (test/pages/linear's (d3)).
    expect(r.worst).toBeLessThanOrEqual(1);
  });

  it("(h) the halftone screen prints on the sheet and not on the visible sky: the dome is the same with the screen as without it", async () => {
    const read = (rel: string) =>
      withPage(rel, FROZEN, async (h) => {
        await h.hook("__paint.setGrain(0)");
        return { shot: await h.shot(), lin: await patchesLinear(h) };
      });
    const plain = await read(PAGE);
    const screened = await read(`${PAGE}?screen=1`);
    const dome = { display: boxDiff(screened.shot, plain.shot, PATCHES.dome), linear: listDiff(screened.lin["dome"]!, plain.lin["dome"]!) };
    const matte = { display: boxDiff(screened.shot, plain.shot, PATCHES.matte), linear: listDiff(screened.lin["matte"]!, plain.lin["matte"]!) };
    console.log(`sky (h): screened vs plain, dome display ${dome.display}, linear ${dome.linear.toFixed(5)}; matte display ${matte.display}, linear ${matte.linear.toFixed(5)}`);
    expect(dome).toEqual({ display: 0, linear: 0 });
    // The screen is on: it prints on the matte.
    expect(matte.display).toBeGreaterThan(0);
    expect(matte.linear).toBeGreaterThan(0);
  });

  it("(i) the harness's linearLuminance is linear's read as Rec. 709 luminance, bit for bit, over the whole frame", async () => {
    const r = await withPage(PAGE, FROZEN, async (h) => {
      const lin = await h.linear(0, 0, W, H);
      const lum = await h.linearLuminance(0, 0, W, H);
      let off = 0;
      for (let p = 0; p < W * H; p++) if (Math.fround(lumAt(lin.data, p * 4)) !== lum.y[p]) off++;
      return { size: [lum.w, lum.h, lum.y.length], off };
    });
    console.log(`sky (i): linearLuminance ${r.size.join(" x ")} values, ${r.off} differ from linear's luminance`);
    expect(r.size).toEqual([W, H, W * H]);
    expect(r.off).toBe(0);
  });
});
