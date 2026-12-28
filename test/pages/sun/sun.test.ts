// lights.sun on its page (Phase 4 Task 25 part A; spec behaviours 26 and 27, interface item 15, plan Review Focus 5).
// Every page opens at 960 x 600 CSS px, dpr 1, frozen at t 2, seed 1, so a CSS px is a drawing-buffer px. test/pages/sun
// is a warped matte sheet with a sheen strip and a small still pool under a low sun, an ambient light and the sky, seen
// by a wide low perspective camera (notes.md). Expected places and colours come from the camera's maths
// (src/engine/camera.ts cameraRay, sunDiscPixel) and the sun's and sky's closed forms (lights/sun.ts sunDome,
// lights/sky.ts skyRadiance) on the numbers `__paint.sky()` publishes, never from a reading.
//   (f) `__paint.sky()` equals the disc's place and colour read from the linear frame: the disc's pixels are the ones
//       the camera's rays put inside the disc, their centroid sits at sunDiscPixel of the published direction, and each
//       disc pixel, and a column of the dome, reads the published sky's radiance plus the published sun's disc and glow;
//   (g) a sun below the horizon, and one exactly at it, gives no direct light, no disc and no NaN: the linear and the
//       display frames equal the frames with the sun at level 0, bit for bit, every value is finite, and sky() names no sun;
//   (h) the disc reads above 1.0 in linear output (light and dark), and the headroom law, which the sun declares,
//       passes on the page (light and dark).
// Part B (the laws):
//   (c) the sky law's part (c), at both test positions, in both schemes: the disc sits within relight.sunPlace px of
//       sunDiscPixel, and the strip's highlight moves the way highlightVerdict expects; test/faults/sun-fixed (the disc
//       at a baked direction) fails (c) on the disc alone, with (a) and (b) holding;
//   (e) the highlight law reads the sun on a page with no key, never partial: test/pages/sun-glint, islands.html's call
//       with its key as a sun, through the ortho camera (under a perspective camera the law's camera rule reads
//       partial), light and dark;
//   (r) relief reads only the sheet's pixels under the perspective camera (CAMERA_MAPS.relief): the page passes, and
//       test/faults/sun-sheet-fixed (the sun's light on the sheet at a baked direction, the disc and glow moving) fails;
//   (a) test/faults/sun-in-sky (the sun's light in the visible sky outside its cap) fails the sky law's (a) on the dome
//       outside the cap (outsideSuns), the cutout in place.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/sun/sun.test.ts -t "<row name>"
// The whole file runs past the ~150 s command budget under SwiftShader (166 s at Task 28 part A). Run it in two slices,
// timed at Task 28 fix round 1 (SwiftShader): -t "\((f|g|h)\)" 7 rows, 93 s; -t "\((c|e|r|a)\)" 14 rows, 124 s.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/target.ts";
import { closeBrowsers, openPage, type OpenOpts, type PageHandle } from "../../../src/checks/harness.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { threshold } from "../../../src/checks/threshold.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { cameraRay, sunDiscPixel } from "../../../src/engine/camera.ts";
import { skyRadiance } from "../../../src/engine/lights/sky.ts";
import { SUN_DISC, SUN_DISC_GAIN, sunDome } from "../../../src/engine/lights/sun.ts";
import type { Vec3 } from "../../../src/engine/palette.ts";

// The sun-place limit, read from thresholds.json so these patterns follow a re-read of it.
const SUN_PLACE = threshold("relight.sunPlace", null);
import type { Camera, SkyData } from "../../../src/engine/types.ts";
import { lawLine, lawStatus, partText, partsAt } from "../../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const W = 960;
const H = 600;
const VIEW = { w: W, h: H };
const PAGE = "test/pages/sun/index.html";
const FROZEN: OpenOpts = { dpr: 1, width: W, height: H, t: 2, seed: 1 };
const UP: Vec3 = [0, 0, 1];
const W709 = [0.2126, 0.7152, 0.0722];
const lum = (c: ArrayLike<number>, o = 0) => W709[0]! * c[o]! + W709[1]! * c[o + 1]! + W709[2]! * c[o + 2]!;
// Builder bounds, set before any reading:
// - a pixel's cosine to the sun within EDGE of the disc's edge cosine may fall either side on the GPU (float32: its ulp
//   near 1 is 2^-24, and a ray and a normalise each round a few times), so the disc's set is compared off those pixels;
// - a pixel's radiance against the closed form within REL of it: RGBA16F's rounding (2^-11 of the value) plus as much
//   again for the float32 maths of the ray, the glow's square and the sky's mix;
// - the centroid within PLACE px of sunDiscPixel: half the pixel grid's step.
const EDGE = 2 ** -20;
const REL = 2 ** -10;
const PLACE = 0.5;
const SUN_INDEX = 0;
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const withPage = async <T>(opts: OpenOpts, fn: (h: PageHandle) => Promise<T>, query = ""): Promise<T> => {
  const h = await openPage(`${server.url}/${PAGE}${query}`, opts);
  try {
    const r = await fn(h);
    expect(h.errors).toEqual([]);
    return r;
  } finally {
    await h.close();
  }
};

const rayAt = (c: Camera, x: number, y: number): Vec3 => cameraRay(c, [((x + 0.5) / W) * 2 - 1, 1 - ((y + 0.5) / H) * 2], W / H).dir;

/** The disc as the linear frame shows it, and as the camera's rays and the published sun put it. */
async function discOf(h: PageHandle) {
  const camera = await h.hook<Camera>("__paint.camera()");
  const sky = (await h.hook<SkyData | null>("__paint.sky()"))!;
  const lin = await h.linear(0, 0, W, H);
  const sun = sky.sun!;
  const at = sunDiscPixel(camera, sun.dir, VIEW)!;
  const ref = Math.max(sun.dir[2], 0.2);
  // The cut between the disc and the rest: half the disc's own radiance (its luminance at SUN_DISC_GAIN x S); the glow
  // and the sky add under 1% of it, so every disc pixel is above the cut and nothing else is.
  const cut = (SUN_DISC_GAIN * lum(sun.colour.map((v) => v / ref))) / 2;
  const cosR = Math.cos((SUN_DISC * Math.PI) / 180);
  let n = 0;
  let sx = 0;
  let sy = 0;
  let wrong = 0;
  let slack = 0;
  let worstRel = 0;
  let least = Infinity;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const gpu = lum(lin.data, o) > cut;
      if (gpu) {
        n++;
        sx += x + 0.5;
        sy += y + 0.5;
        least = Math.min(least, lum(lin.data, o));
      }
      if (Math.abs(x + 0.5 - at[0]) > 16 || Math.abs(y + 0.5 - at[1]) > 16) {
        if (gpu) wrong++;
        continue;
      }
      const w = rayAt(camera, x, y);
      const c = w[0] * sun.dir[0] + w[1] * sun.dir[1] + w[2] * sun.dir[2];
      if (Math.abs(c - cosR) < EDGE) {
        slack++;
        continue;
      }
      if (gpu !== c >= cosR) wrong++;
      if (!gpu) continue;
      const sk = skyRadiance(sky.zenith, sky.horizon, w[2]);
      const dome = sunDome(sun.colour, sun.dir, w, UP);
      for (let k = 0; k < 3; k++) {
        const want = sk[k]! + dome[k]!;
        worstRel = Math.max(worstRel, Math.abs(lin.data[o + k]! - want) / want);
      }
    }
  return { camera, sky, lin, at, n, centroid: [sx / n, sy / n] as [number, number], wrong, slack, worstRel, least };
}

describe("lights.sun: its page", () => {
  it("(f) __paint.sky() equals the disc's place and colour read from the linear frame", async () => {
    await withPage(FROZEN, async (h) => {
      const d = await discOf(h);
      const off = Math.hypot(d.centroid[0] - d.at[0], d.centroid[1] - d.at[1]);
      // A column of the dome far from the sun (column 300; the glow's 10 degrees end well before it, and sunDome says
      // so): the published sky's radiance plus whatever sunDome gives there.
      let domeRel = 0;
      let domePx = 0;
      let glowThere = 0;
      for (let y = 5; y < 185; y++) {
        const o = (y * W + 300) * 4;
        const w = rayAt(d.camera, 300, y);
        const sk = skyRadiance(d.sky.zenith, d.sky.horizon, w[2]);
        const dome = sunDome(d.sky.sun!.colour, d.sky.sun!.dir, w, UP);
        glowThere = Math.max(glowThere, ...dome);
        domePx++;
        for (let k = 0; k < 3; k++) domeRel = Math.max(domeRel, Math.abs(d.lin.data[o + k]! - sk[k]! - dome[k]!) / (sk[k]! + dome[k]!));
      }
      console.log(
        `sun (f): disc ${d.n} px, centroid (${d.centroid.map((v) => v.toFixed(3)).join(", ")}), sunDiscPixel (${d.at.map((v) => v.toFixed(3)).join(", ")}), off by ${off.toFixed(3)} px; ` +
          `${d.wrong} px disagree with the rays (${d.slack} edge px left out); disc rgb off the published sky + sun by at most ${d.worstRel.toExponential(2)} of it; ` +
          `dome column 300: ${domePx} px off by at most ${domeRel.toExponential(2)}, sunDome there ${glowThere}`,
      );
      expect(d.n).toBeGreaterThan(0);
      expect(d.wrong).toBe(0);
      expect(off).toBeLessThanOrEqual(PLACE);
      expect(d.worstRel).toBeLessThanOrEqual(REL);
      expect(domeRel).toBeLessThanOrEqual(REL);
    });
  });

  for (const [name, z] of [["below the horizon", -0.17365], ["exactly at the horizon", 0]] as const)
    it(`(g) a sun ${name} gives no direct light, no disc and no NaN: the frames equal the sun at level 0`, async () => {
      await withPage(FROZEN, async (h) => {
        await h.hook(`__paint.setLight(${SUN_INDEX}, { dir: [0.4924, 0.85287, ${z}] })`);
        const sky = await h.hook<SkyData | null>("__paint.sky()");
        const lin = await h.linear(0, 0, W, H);
        const shot = await h.shot();
        await h.hook(`__paint.setLight(${SUN_INDEX}, null)`);
        await h.hook(`__paint.setLight(${SUN_INDEX}, { level: 0 })`);
        const lin0 = await h.linear(0, 0, W, H);
        const shot0 = await h.shot();
        let nonFinite = 0;
        let linDiff = 0;
        let shotDiff = 0;
        for (let i = 0; i < lin.data.length; i++) {
          if (!Number.isFinite(lin.data[i]!)) nonFinite++;
          linDiff = Math.max(linDiff, Math.abs(lin.data[i]! - lin0.data[i]!));
        }
        for (let i = 0; i < shot.data.length; i++) shotDiff = Math.max(shotDiff, Math.abs(shot.data[i]! - shot0.data[i]!));
        console.log(`sun (g) ${name}: ${nonFinite} non-finite values; against the sun at level 0, linear ${linDiff}, display ${shotDiff}; sky().sun ${JSON.stringify(sky?.sun)}`);
        expect(nonFinite).toBe(0);
        expect(linDiff).toBe(0);
        expect(shotDiff).toBe(0);
        expect(sky!.sun).toBeNull();
      });
    });

  for (const dark of [false, true])
    it(`(h) the disc reads above 1.0 in linear output (${dark ? "dark" : "light"})`, async () => {
      await withPage({ ...FROZEN, dark }, async (h) => {
        const d = await discOf(h);
        console.log(`sun (h) ${dark ? "dark" : "light"}: ${d.n} disc px, the dimmest at linear luminance ${d.least.toFixed(2)}`);
        expect(d.n).toBeGreaterThan(0);
        expect(d.least).toBeGreaterThan(1);
      });
    });

  for (const scheme of ["light", "dark"] as const)
    it(`(h) the headroom law, which the sun declares, passes on the page (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/pages/sun"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["headroom"]);
      console.log(`sun (h) headroom ${scheme}: ${part.line}`);
      expect(part.line).toContain("light 0 (sun) at level"); // read off the sun, which declares the law (not bar.json)
      expect(part.status, part.line).toBe("pass");
    });

  for (const scheme of ["light", "dark"] as const)
    it(`(c) the sky law's part (c): the disc on sunDiscPixel at both test positions and the strip's highlight following it (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/pages/sun"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["sky"]);
      console.log(`sun (c) ${scheme}: ${part.line}`);
      expect(part.line).toMatch(new RegExp(`\\(c\\) light 0's disc sits at .* at test position 0 and at .* at test position 1: at worst [\\d.]+ px off, within ${SUN_PLACE}; \\(c\\) on the strip, toward the glint the mirrored direction places: highlight pass`));
      expect(part.status, part.line).toBe("pass");
    });

  for (const scheme of ["light", "dark"] as const)
    it(`(c) sun-fixed (the disc at a baked direction) fails (c) on the disc alone (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/faults/sun-fixed"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["sky"]);
      console.log(`sun-fixed (c) ${scheme}: ${part.line}`);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "c", "fail")).toContain("the sun's disc is not where its light is");
      expect(partsAt(part, "fail", "ab"), "(a) and (b) hold").toEqual([]);
      expect(partText(part, "c", "pass"), "the highlight holds").toContain("highlight pass");
    });

  // The highlight law's deferral to the sky law's (c) (Task 2b; relight.ts CAMERA_MAPS.highlight `deferTo`). `highlight` is listed
  // FIRST: checkScheme must run sky before it, so these rows go red if the ordering is dropped.
  it("(c) the highlight law under the perspective camera is judged by the sky law's (c), though listed first", async () => {
    const target = resolveTarget(path.join(ROOT, "test/pages/sun"), {}, server.url);
    const part = await checkScheme(target, { seed: 1 }, "light", ["highlight", "sky"]);
    console.log(`sun (c) highlight deferred: ${part.line}`);
    expect(lawStatus(part, "highlight"), part.line).toBe("pass");
    expect(lawLine(part, "highlight")).toMatch(/judged by sky \(c\): .*on the strip, toward the glint the mirrored direction places: highlight pass/);
    expect(lawStatus(part, "sky"), "sky is read too").toBe("pass");
    expect(part.status, part.line).toBe("pass");
  });

  it("(c) sun-fixed fails the deferred highlight: judged by sky (c), the disc is not where its light is", async () => {
    const target = resolveTarget(path.join(ROOT, "test/faults/sun-fixed"), {}, server.url);
    const part = await checkScheme(target, { seed: 1 }, "light", ["highlight", "sky"]);
    console.log(`sun-fixed (c) highlight deferred: ${part.line}`);
    expect(lawStatus(part, "highlight"), part.line).toBe("fail");
    expect(lawLine(part, "highlight")).toMatch(/judged by sky \(c\): FAIL: the sun's disc is not where its light is/);
    expect(part.status, part.line).toBe("fail");
  });

  for (const scheme of ["light", "dark"] as const)
    it(`(e) the highlight law reads the sun on a page with no key, never partial: test/pages/sun-glint (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/pages/sun-glint"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["highlight"]);
      console.log(`sun (e) ${scheme}: ${part.line}`);
      expect(lawStatus(part, "highlight"), part.line).toBe("pass");
      expect(part.status, part.line).toBe("pass");
    });

  for (const scheme of ["light", "dark"] as const)
    it(`(r) relief reads the sheet's pixels under the perspective camera and passes (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/pages/sun"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["relief"]);
      console.log(`sun (r) ${scheme}: ${part.line}`);
      expect(part.line).toMatch(/read on the \d+ px of 576000 whose ray meets the sheet, under a perspective camera\)$/);
      expect(part.status, part.line).toBe("pass");
    });

  for (const scheme of ["light", "dark"] as const)
    it(`(r) sun-sheet-fixed (the sun's light on the sheet at a baked direction) fails relief (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/faults/sun-sheet-fixed"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["relief"]);
      console.log(`sun-sheet-fixed (r) ${scheme}: ${part.line}`);
      expect(part.status, part.line).toBe("fail");
      expect(lawStatus(part, "relief"), part.line).toBe("fail");
      expect(part.line).toContain("whose ray meets the sheet");
    });

  for (const scheme of ["light", "dark"] as const)
    it(`(c) sun-sheet-fixed fails (c) on the strip's highlight while the disc's place still passes (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/faults/sun-sheet-fixed"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["sky"]);
      console.log(`sun-sheet-fixed (c) ${scheme}: ${part.line}`);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "c", "fail")).toMatch(/on the strip.*highlight FAIL \(/);
      expect(part.line, "the disc's place holds").toMatch(new RegExp(`disc sits at .* within ${SUN_PLACE}|at worst [\\d.]+ px off, within ${SUN_PLACE}`));
      expect(partsAt(part, "fail", "ab"), "(a) and (b) hold").toEqual([]);
    });

  for (const scheme of ["light", "dark"] as const)
    it(`(a) sun-in-sky (the sun's light in the sky outside its cap) fails the sky law's (a) on the dome (${scheme})`, async () => {
      const target = resolveTarget(path.join(ROOT, "test/faults/sun-in-sky"), {}, server.url);
      const part = await checkScheme(target, { seed: 1 }, scheme, ["sky"]);
      console.log(`sun-in-sky (a) ${scheme}: ${part.line}`);
      expect(part.status, part.line).toBe("fail");
      expect(partText(part, "a", "fail")).toContain("dome does not scale with the sky");
      expect(partsAt(part, "fail", "bc"), "(b) and (c) hold").toEqual([]);
    });

  // Task 7: `?hue=1` gives the sun the page's --sol hue; `?glow=0` gives it no glow. The default view is unchanged.
  it("(i) ?hue=1: the sun's colour keeps the default sun's luminance with the token's hue, and follows the token when it changes", async () => {
    const def = await withPage(FROZEN, (h) => h.hook<SkyData | null>("__paint.sky()"));
    await withPage(
      FROZEN,
      async (h) => {
        const a = (await h.hook<SkyData | null>("__paint.sky()"))!.sun!.colour;
        const want = lum(def!.sun!.colour);
        console.log(`sun (i): default colour ${JSON.stringify(def!.sun!.colour)}, hue=1 colour ${JSON.stringify(a)}`);
        expect(Math.abs(lum(a) - want) / want).toBeLessThan(1e-6);
        expect(Math.abs(a[2]! / a[0]! - def!.sun!.colour[2]! / def!.sun!.colour[0]!)).toBeGreaterThan(0.05);
        // the stale-hue guard: the page's --sol moves, the sun's colour moves with it, at the same luminance
        await h.hook(`__paint.setPalette({ "--sol": "oklch(0.7 0.12 250)" })`);
        const b = (await h.hook<SkyData | null>("__paint.sky()"))!.sun!.colour;
        console.log(`sun (i): after --sol moves ${JSON.stringify(b)}`);
        expect(b[2]! / b[0]!).toBeGreaterThan((a[2]! / a[0]!) * 2);
        expect(Math.abs(lum(b) - want) / want).toBeLessThan(1e-6);
      },
      "?hue=1",
    );
  });

  it("(j) ?glow=0: the dome round the disc holds the sky alone; by default it holds the glow too", async () => {
    const round = async (h: PageHandle) => {
      const d = await discOf(h);
      const sun = d.sky.sun!;
      let n = 0;
      let rel = 0;
      let glowMax = 0;
      for (let y = Math.round(d.at[1]) - 60; y <= Math.round(d.at[1]) + 60; y += 3)
        for (let x = Math.round(d.at[0]) - 60; x <= Math.round(d.at[0]) + 60; x += 3) {
          const w = rayAt(d.camera, x, y);
          const c = w[0] * sun.dir[0] + w[1] * sun.dir[1] + w[2] * sun.dir[2];
          if (w[2] < 0.05 || c >= Math.cos(((SUN_DISC + 0.05) * Math.PI) / 180)) continue;
          const o = (y * W + x) * 4;
          const sk = skyRadiance(d.sky.zenith, d.sky.horizon, w[2]);
          const off = sunDome(sun.colour, sun.dir, w, UP, SUN_DISC, false);
          const on = sunDome(sun.colour, sun.dir, w, UP);
          n++;
          glowMax = Math.max(glowMax, on[1]! / sk[1]!);
          for (let k = 0; k < 3; k++) rel = Math.max(rel, Math.abs(d.lin.data[o + k]! - sk[k]! - off[k]!) / sk[k]!);
        }
      return { n, rel, glowMax, discPx: d.n };
    };
    const on = await withPage(FROZEN, round);
    const off = await withPage(FROZEN, round, "?glow=0");
    console.log(`sun (j): default ${JSON.stringify(on)}; glow=0 ${JSON.stringify(off)}`);
    expect(off.n).toBeGreaterThan(500);
    expect(off.rel, "glow=0: the dome outside the disc is the sky alone").toBeLessThanOrEqual(REL);
    expect(on.rel, "by default the glow shows (the check can fail)").toBeGreaterThan(0.01);
    expect(off.discPx, "the disc stays").toBe(on.discPx);
  });
});
