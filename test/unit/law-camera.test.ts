// The laws under a camera (Phase 4 Task 23): the shared helper (src/checks/laws/view.ts), the camera's verdicts, the
// LAWS record's camera rule (src/checks/relight.ts CAMERA_MAPS) and the mirror law's perspective bands
// (src/checks/laws/mirror.ts cameraBands, bandSky, mirrorNumbers). Expected values come from camera.ts's own maths.
import { describe, expect, it } from "vitest";
import { sheetToPixel } from "../../src/engine/camera.ts";
import { schlick } from "../../src/engine/glsl/fresnel.ts";
import { pageToSheet } from "../../src/engine/lights/lamp.ts";
import type { Vec3 } from "../../src/engine/palette.ts";
import type { Camera, Law } from "../../src/engine/types.ts";
import { CAMERA_MAPS, LAWS } from "../../src/checks/relight.ts";
import { reliefChange, reliefSums, sheetPixels } from "../../src/checks/laws/relief.ts";
import { shadowOracle } from "../../src/checks/laws/shadow.ts";
import { tintDistances } from "../../src/checks/laws/tint.ts";
import { HOST_CAMERA_READ } from "../../src/engine/camera.ts";
import { bandSky, cameraBands, mirrorNumbers, type MirrorReading } from "../../src/checks/laws/mirror.ts";
import { cameraVerdict, frameStep, frameToPage, hostVerdict, lawCamera, pageToFrame, texelsInFrame, type LawView } from "../../src/checks/laws/view.ts";
import { MIN_SET_PX } from "../../src/checks/laws/ctx.ts";
import { MILD, STEEP } from "../pages/camera/scene.js";

const ORTHO: LawView = { camera: { kind: "ortho" }, w: 960, h: 600 };
const PERSP: LawView = { camera: MILD, w: 960, h: 600 };
const HOST = { kind: "host" as const, why: "paint-kit: camera() in host mode: ..." };

describe("the shared helper", () => {
  it("under the ortho camera every map hands back its own point, unchanged", () => {
    const p: [number, number] = [0.31, 0.77];
    expect(pageToFrame(ORTHO, p)).toBe(p);
    expect(frameToPage(ORTHO, p)).toBe(p);
  });

  it("under a perspective camera a page point goes through sheetToPixel, and frameToPage takes it back", () => {
    let worst = 0;
    for (const p of [[0.2, 0.3], [0.5, 0.5], [0.8, 0.6], [0.42, 0.45]] as [number, number][]) {
      const f = pageToFrame(PERSP, p)!;
      const px = sheetToPixel(MILD, pageToSheet([p[0], p[1], 0], 1.6), PERSP)!;
      expect(f[0] * 960).toBeCloseTo(px[0], 9);
      expect(f[1] * 600).toBeCloseTo(px[1], 9);
      const back = frameToPage(PERSP, f)!;
      worst = Math.max(worst, Math.abs(back[0] - p[0]), Math.abs(back[1] - p[1]));
    }
    console.log(`law camera round trip: worst ${worst.toExponential(2)} page fractions`);
    expect(worst).toBeLessThan(1e-9);
  });

  it("a frame point above the horizon misses the plane", () => {
    const low: LawView = { camera: { kind: "perspective", eye: [0, -1.2, 0.3], target: [0, 0.3, 0], up: [0, 0, 1], fovY: 45 }, w: 960, h: 600 };
    expect(frameToPage(low, [0.5, 0.01])).toBeNull();
  });

  it("frameStep is the screen move a step across the sheet makes, and zero for no step", () => {
    const p: [number, number] = [0.5, 0.5];
    const s = frameStep(PERSP, p, [0.01, 0])!;
    const a = pageToFrame(PERSP, p)!;
    const b = pageToFrame(PERSP, [0.5 + 0.01 / 1.6, 0.5])!;
    // A small step: the derivative times the step is the frame move, to first order.
    expect(s[0]).toBeCloseTo((b[0] - a[0]) * 960, 3);
    expect(Math.abs(s[1])).toBeLessThan(1e-6);
    expect(frameStep(PERSP, p, [0, 0])).toEqual([0, 0]);
    // Ortho: x right keeps its sign, y up on the sheet goes up the frame (y down negative).
    const o = frameStep(ORTHO, p, [0, 1])!;
    expect(o[0]).toBeCloseTo(0, 6);
    expect(o[1]).toBeLessThan(0);
  });
});

describe("the camera's verdicts", () => {
  it("cameraVerdict: null under ortho, partial naming the camera and the map otherwise", () => {
    expect(cameraVerdict("highlight", "each pixel", { kind: "ortho" })).toBeNull();
    const p = cameraVerdict("highlight", "each pixel", MILD as Camera)!;
    expect(p.status).toBe("partial");
    expect(p.line).toMatch(/^highlight PARTIAL \(the page draws through a perspective camera \(PaintOptions\.camera: eye \[0, -0\.5, 1\.1\]/);
    expect(p.line).toContain("this law maps each pixel one to one");
    const h = cameraVerdict("gobo", "each pixel", HOST)!;
    expect(h.line).toContain("the host draws through its own camera (HostDraw.camera)");
  });

  it("hostVerdict: partial only under a host camera", () => {
    expect(hostVerdict("falloff", { kind: "ortho" })).toBeNull();
    expect(hostVerdict("falloff", MILD as Camera)).toBeNull();
    expect(hostVerdict("falloff", HOST)!.line).toMatch(/^falloff PARTIAL \(the host draws through its own camera/);
  });

  it("every law has a camera rule, and the LAWS record holds every law", () => {
    expect(Object.keys(CAMERA_MAPS).sort()).toEqual(Object.keys(LAWS).sort());
    const mapped = (Object.keys(CAMERA_MAPS) as Law[]).filter((l) => CAMERA_MAPS[l] === "mapped").sort();
    expect(mapped).toEqual(["falloff", "mirror", "ocean", "shadow", "tint"]);
    // Task 3: conserve reads the engine's sky through the probe pass, no frame, so no camera changes what it reads.
    expect((Object.keys(CAMERA_MAPS) as Law[]).filter((l) => CAMERA_MAPS[l] === null).sort()).toEqual(["conserve", "headroom"]);
    // relief (Task 25 part B round 2): the whole frame under ortho and host, the sheet's pixels under perspective.
    const sheet = (Object.keys(CAMERA_MAPS) as Law[]).filter((l) => { const r = CAMERA_MAPS[l]; return r !== null && typeof r === "object" && "sheet" in r; });
    expect(sheet).toEqual(["relief"]);
  });

  it("sheetPixels: every pixel under the ortho camera; under a perspective camera exactly the pixels whose centre's ray meets the sheet", () => {
    const small: LawView = { camera: { kind: "ortho" }, w: 48, h: 30 };
    expect(Array.from(sheetPixels(small))).toEqual(Array.from({ length: 48 * 30 }, (_, i) => i));
    // test/pages/sun's camera: the horizon in frame, so some rays miss the plane and some meet it off the sheet.
    const v: LawView = { camera: { kind: "perspective", eye: [0, -0.64941, 0.13222], target: [0, 0, 0], up: [0, 0, 1], fovY: 60 }, w: 96, h: 60 };
    const got = sheetPixels(v);
    const want: number[] = [];
    for (let y = 0; y < v.h; y++)
      for (let x = 0; x < v.w; x++) {
        const q = frameToPage(v, [(x + 0.5) / v.w, (y + 0.5) / v.h]);
        if (q && q[0] >= 0 && q[0] <= 1 && q[1] >= 0 && q[1] <= 1) want.push(y * v.w + x);
      }
    expect(Array.from(got)).toEqual(want);
    expect(got.length).toBeGreaterThan(0);
    expect(got.length).toBeLessThan(v.w * v.h);
  });

  it("reliefSums over a pixel list reads only those pixels; with no list, the whole frame as before", () => {
    // Two 4 x 1 frames: pixels 0 and 1 differ by 10 (the sheet), pixels 2 and 3 by 100 (the sky).
    const fr = (vals: number[]) => ({ w: 4, h: 1, data: Uint8ClampedArray.from(vals.flatMap((v) => [v, v, v, 255])) });
    const a = fr([100, 100, 50, 50]);
    const b = fr([110, 110, 150, 150]);
    expect(reliefSums(a, b)).toEqual({ raw: (2 * 10 + 2 * 100) / (4 * 255), brightness: (105 + 105 + 100 + 100) / (4 * 255) });
    expect(reliefSums(a, b, Int32Array.from([0, 1]))).toEqual({ raw: 10 / 255, brightness: 105 / 255 });
    expect(reliefChange(a, b, Int32Array.from([0, 1]))).toBeCloseTo(10 / 105, 12);
    expect(reliefChange(a, b)).toBe(reliefSums(a, b).raw / reliefSums(a, b).brightness);
  });

  it("a law that maps the ortho way reads partial under a camera without reading the page", async () => {
    const calls: string[] = [];
    const h = { hook: async (src: string) => (calls.push(src), { camera: MILD }) };
    const r = await LAWS.highlight({ h, target: {}, lights: [], th: () => 0 } as never);
    expect(r.status).toBe("partial");
    expect(r.line).toContain("perspective camera");
    expect(calls.length).toBe(1);
  });
});

describe("the mirror law's perspective bands", () => {
  const px = (n: number, row: number, c: number) => Array.from({ length: n }, (_, k) => ({ p: row * 1000 + k, row, c, u: 0.5 }));

  it("cameraBands cuts the set by row into equal-row bands, head-on first, and refuses a thin band", () => {
    const pix = [...px(MIN_SET_PX, 0, 0.9), ...px(MIN_SET_PX, 10, 0.8), ...px(MIN_SET_PX, 20, 0.7), ...px(MIN_SET_PX, 30, 0.6), ...px(MIN_SET_PX, 40, 0.5)];
    const b = cameraBands(pix)!;
    [0.9, 0.8, 0.7, 0.6, 0.5].forEach((c, k) => expect(b[k]!.c).toBeCloseTo(c, 9));
    expect(b.every((x) => x.set.length === MIN_SET_PX)).toBe(true);
    expect(cameraBands(pix.slice(1))).toBeNull();
  });

  it("bandSky's prediction is Schlick weighted by the surround's luminance per pixel over the band", () => {
    const sky = (q: { u: number }): Vec3 => [q.u, q.u, q.u];
    const pix = [{ p: 0, row: 0, c: 0.9, u: 1 }, { p: 1, row: 0, c: 0.3, u: 0.25 }];
    const s = bandSky(pix, sky, 0.02);
    expect(s.sky).toEqual([0.625, 0.625, 0.625]);
    expect(s.want).toBeCloseTo((schlick(0.02, 0.9) * 1 + schlick(0.02, 0.3) * 0.25) / 1.25, 12);
  });

  it("mirrorNumbers judges a band by its own prediction (want), a tilt by schlick(f0, c)", () => {
    const t = (b: number, c: number, want?: number) => ({ b, c, u: 0.5, sky: [1, 1, 1] as Vec3, reflection: [0.03, 0.03, 0.03] as Vec3, rest: [0, 0, 0] as Vec3, left: { diff: 0, base: 1, lit: MIN_SET_PX }, ...(want === undefined ? {} : { want }) });
    const r = (tilts: ReturnType<typeof t>[]): Exclude<MirrorReading, { notRead: string }> => ({ sky: 0, material: 0, f0: 0.02, ior: 1.33, px: 5000, tilts, swap: { notRead: "-" } });
    expect(mirrorNumbers(r([t(30, 0.8, 0.03)])).fit).toBeCloseTo(0, 12);
    expect(mirrorNumbers(r([t(30, 0.8)])).wants[0]).toBe(schlick(0.02, 0.8));
  });
});

describe("the camera maps the laws read through (fix round 1)", () => {
  it("tintDistances gives each pixel its sheet distance from the glow: 0 where the glow draws, d where a point d away draws", () => {
    const small: LawView = { camera: STEEP, w: 96, h: 60 };
    const at: [number, number] = [0.5, 0.63743]; // the page point STEEP's centre ray meets (camera-tint/notes.md)
    const d = tintDistances(small, at);
    const c = sheetToPixel(STEEP, pageToSheet([at[0], at[1], 0], 1.6), small)!;
    // The pixel whose centre is nearest the glow's own pixel is under a pixel's footprint from it.
    const near = d[Math.floor(c[1]) * 96 + Math.floor(c[0])]!;
    expect(near).toBeLessThan(0.02);
    // A pixel whose centre shows a sheet point: its distance is that point's from the glow.
    const q = frameToPage(small, [(20 + 0.5) / 96, (10 + 0.5) / 60])!;
    const want = Math.hypot((q[0] - at[0]) * 1.6, q[1] - at[1]);
    expect(d[10 * 96 + 20]).toBeCloseTo(want, 6);
  });

  it("texelsInFrame counts the frame's pixels on the texels, and the texels the frame does not show", () => {
    const gw = 160;
    const gh = 100;
    // A 10 x 10 texel block round the frame centre's sheet point (page [0.5, 0.63743]), all in frame.
    const cx = Math.floor(0.5 * gw);
    const cy = Math.floor(0.63743 * gh);
    const block: number[] = [];
    for (let y = cy - 5; y < cy + 5; y++) for (let x = cx - 5; x < cx + 5; x++) block.push(y * gw + x);
    const a = texelsInFrame({ camera: STEEP, w: 96, h: 60 }, block, gw, gh);
    expect(a.outside).toBe(0);
    expect(a.share).toBeGreaterThan(0);
    // The same block plus one texel in the near band (page y 0.99, sheet y -0.49: the frame's bottom row sees -0.45).
    const b = texelsInFrame({ camera: STEEP, w: 96, h: 60 }, [...block, 99 * gw + cx], gw, gh);
    expect(b.outside).toBe(1);
    expect(b.share).toBe(a.share);
  });

  it("lawCamera reads the host's refusal as a host camera and throws any other error on", async () => {
    const hook = (why: string) => ({ h: { hook: async () => ({ why }) } }) as never;
    expect(await lawCamera(hook(HOST_CAMERA_READ))).toEqual({ kind: "host", why: HOST_CAMERA_READ });
    await expect(lawCamera(hook("something else broke"))).rejects.toThrow("something else broke");
  });

  it("shadowOracle lists its shadow texels when asked (their count is its share) and gives the raised region's mean height", () => {
    const w = 40;
    const h = 20;
    const height = new Float32Array(w * h);
    for (let y = 8; y < 12; y++) for (let x = 18; x < 22; x++) height[y * w + x] = 0.05;
    const plain = shadowOracle({ height, w, h }, { dir: [1, 0, 0.5] }, { steps: 40, top: 0.0625, start: 1.5 });
    const listed = shadowOracle({ height, w, h }, { dir: [1, 0, 0.5] }, { steps: 40, top: 0.0625, start: 1.5 }, true);
    expect(plain.hit).toBeUndefined();
    expect(listed.hit!.length).toBeGreaterThan(0);
    expect(listed.hit!.length / (w * h)).toBe(listed.share);
    expect(listed.share).toBe(plain.share);
    expect(listed.raisedZ).toBeCloseTo(0.05, 6);
  });
});

