// lights.studio (Phase 4 Task 31) on test/pages/studio (a still pool under two panels on even walls, tilt drive none),
// at 960 x 600, dpr 1, seed 1, t 2. Rows:
//   (a) the pool shows the hue panel where panelPixel puts it, within 3 px, head-on and at a 15 degree tilt;
//   (b) a studio and a sky on one paint throw;
//   (c) the hue panel's token change moves its reflection's colour toward the new token's (light and dark), and
//       test/faults/studio-panel-baked (each panel's colour resolved once) does not move it;
//   (d) five panels throw a RangeError;
//   (e) the mirror law passes on this page (light and dark);
//   (f) moving, adding and removing panels through setLight compiles no new program (driver's ruling 4);
//   (h) at distance 200 with one panel, the three empty slots leave the walls' frame as it was (Minor 5);
//   (g) a perspective page under a studio draws, with no black (NaN) pixel (driver's ruling 9).
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/studio/studio.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveTarget } from "../../../src/checks/target.ts";
import { closeBrowsers, openPage, type PageHandle, type Rgba } from "../../../src/checks/harness.ts";
import { LIN8, tokenColours } from "../../../src/checks/laws/ctx.ts";
import { checkScheme } from "../../../src/checks/relight.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { panelPixel } from "../../../src/engine/lights/studio.ts";
import { buildRamp, linearToOklab, rampAt, type Vec3 } from "../../../src/engine/palette.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const PAGE = "test/pages/studio/index.html";
const FAULT = "test/faults/studio-panel-baked/index.html";
const VIEW = { width: 960, height: 600, dpr: 1, t: 2, seed: 1 };
// The page's hue panel and distance (test/pages/studio/notes.md).
const HUE_PANEL = { dir: [-0.25, 0.25, 0.93541] as Vec3, hue: 0.5, level: 4.8 };
const DISTANCE = 1;
const STUDIO_INDEX = 0;
/** Row (a)'s window half-width, px (notes.md): it holds the hue panel's image and never the kelvin panel's. */
const WINDOW = 200;
/** Row (c)'s disc radius, px (notes.md): well inside the hue panel's image, so only the panel is mirrored there. */
const DISC = 10;
const W709 = [0.2126, 0.7152, 0.0722] as const;

let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

async function withPage<T>(rel: string, dark: boolean, fn: (h: PageHandle) => Promise<T>): Promise<T> {
  const h = await openPage(`${server.url}/${rel}`, { ...VIEW, dark });
  try {
    await h.hook("__paint.setGrain(0)");
    return await fn(h);
  } finally {
    await h.close();
  }
}

/** The reflection alone (driver's ruling 11): the studio at fill 0 minus the studio at fill 0, mirror 0, linear RGB per px. */
async function reflection(h: PageHandle): Promise<{ w: number; h: number; rgb: Float64Array }> {
  await h.hook(`__paint.setLight(${STUDIO_INDEX}, null)`);
  await h.hook(`__paint.setLight(${STUDIO_INDEX}, { fill: 0 })`);
  const a: Rgba = await h.shot();
  await h.hook(`__paint.setLight(${STUDIO_INDEX}, { fill: 0, mirror: 0 })`);
  const b: Rgba = await h.shot();
  await h.hook(`__paint.setLight(${STUDIO_INDEX}, null)`);
  const rgb = new Float64Array(a.w * a.h * 3);
  for (let p = 0; p < a.w * a.h; p++) for (let k = 0; k < 3; k++) rgb[p * 3 + k] = LIN8[a.data[p * 4 + k]!]! - LIN8[b.data[p * 4 + k]!]!;
  return { w: a.w, h: a.h, rgb };
}

const lumAt = (r: { rgb: Float64Array }, p: number) => W709[0] * r.rgb[p * 3]! + W709[1] * r.rgb[p * 3 + 1]! + W709[2] * r.rgb[p * 3 + 2]!;

/**
 * Row (a)'s centroid (notes.md): over the window round `at`, the pixels above half the window's peak luminance. `border`
 * counts those pixels that lie on the window's edge (the window clipped to the frame): a panel's image sits wholly
 * inside the window, so a reflection that fills the window (no panel shape: the walls alone) puts pixels there.
 */
function centroid(r: { w: number; h: number; rgb: Float64Array }, at: [number, number]): { x: number; y: number; peak: number; px: number; border: number } {
  const x0 = Math.max(0, Math.floor(at[0] - WINDOW));
  const x1 = Math.min(r.w - 1, Math.floor(at[0] + WINDOW));
  const y0 = Math.max(0, Math.floor(at[1] - WINDOW));
  const y1 = Math.min(r.h - 1, Math.floor(at[1] + WINDOW));
  let peak = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) peak = Math.max(peak, lumAt(r, y * r.w + x));
  let sx = 0, sy = 0, n = 0, border = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++)
      if (lumAt(r, y * r.w + x) > peak / 2) {
        // Pixel x covers [x, x + 1): its centre is x + 0.5, panelPixel's frame.
        sx += x + 0.5;
        sy += y + 0.5;
        n++;
        if (x === x0 || x === x1 || y === y0 || y === y1) border++;
      }
  return { x: sx / n, y: sy / n, peak, px: n, border };
}

/** The mean of the reflection alone over a disc of DISC px round `at`. */
function discMean(r: { w: number; h: number; rgb: Float64Array }, at: [number, number]): Vec3 {
  const m: Vec3 = [0, 0, 0];
  let n = 0;
  for (let y = Math.floor(at[1] - DISC); y <= at[1] + DISC; y++)
    for (let x = Math.floor(at[0] - DISC); x <= at[0] + DISC; x++) {
      if (Math.hypot(x + 0.5 - at[0], y + 0.5 - at[1]) > DISC) continue;
      for (let k = 0; k < 3; k++) m[k] = m[k]! + r.rgb[(y * r.w + x) * 3 + k]!;
      n++;
    }
  return m.map((v) => v / n) as Vec3;
}

const chroma = (c: Vec3): [number, number] => {
  const [L, a, b] = linearToOklab(c.map((v) => Math.max(0, v)) as Vec3);
  return [a / L, b / L];
};

/** The tilt [0, b]'s turned normal (ctx.ts turnOfTilt's third column, a = 0): (0, sin b, cos b). */
const normalOf = (b: number): Vec3 => [0, Math.sin((b * Math.PI) / 180), Math.cos((b * Math.PI) / 180)];

describe("lights.studio on the studio page", () => {
  it.each([0, 15])("(a) the pool shows the hue panel where panelPixel puts it, within 3 px: tilt %i", async (b) => {
    await withPage(PAGE, false, async (h) => {
      await h.hook(`__paint.setTilt([0, ${b}])`);
      const r = await reflection(h);
      const want = panelPixel(HUE_PANEL, normalOf(b), [0, 0, 1], { distance: DISTANCE, w: r.w, h: r.h });
      expect(want, "the panel's centre falls on the sheet").not.toBeNull();
      const got = centroid(r, want!);
      const off = Math.hypot(got.x - want![0], got.y - want![1]);
      console.log(`STUDIO (a) tilt ${b}: panelPixel (${want![0].toFixed(2)}, ${want![1].toFixed(2)}), centroid (${got.x.toFixed(2)}, ${got.y.toFixed(2)}) over ${got.px} px above half the peak ${got.peak.toFixed(4)} (${got.border} on the window's border): ${off.toFixed(3)} px off`);
      expect(got.px).toBeGreaterThan(1000);
      // The half-peak set sits wholly inside the window: a uniform reflection fills it and touches its border.
      expect(got.border, "the half-peak set reaches the window's border: no panel-shaped reflection").toBe(0);
      expect(off).toBeLessThan(3);
    });
  });

  it("(b) a studio and a sky on one paint throw", async () => {
    await withPage(PAGE, false, async (h) => {
      const msg = await h.hook<string>(
        "(() => { const k = window.studioKit; try { window.painter.set({ lights: [k.lights.studio(k.STUDIO), k.lights.sky({ level: 1, zenith: 1, horizon: 0.5 })] }); return 'drew'; } catch (e) { return String(e.message); } })()",
      );
      console.log(`STUDIO (b): ${msg}`);
      expect(msg).toMatch(/at most one surround lights a paint, but light 0 \(studio\) and light 1 \(sky\) are both surrounds/);
    });
  });

  /** Row (c)'s reading: the reflection at the hue panel's head-on pixel, before and after the ink and accent tokens swap. */
  async function tokenMove(rel: string, dark: boolean) {
    return withPage(rel, dark, async (h) => {
      const t = resolveTarget(path.join(ROOT, "test/pages/studio"), {}, server.url);
      const tok = await tokenColours({ h, target: t });
      if ("unset" in tok) throw new Error(`unset tokens ${tok.unset.join(", ")}`);
      const before = await reflection(h);
      const at = panelPixel(HUE_PANEL, [0, 0, 1], [0, 0, 1], { distance: DISTANCE, w: before.w, h: before.h })!;
      const ink = tok.names.indexOf("--ink");
      const accent = tok.names.indexOf("--accent");
      await h.hook(`__paint.setPalette(${JSON.stringify({ "--ink": tok.css[accent], "--accent": tok.css[ink] })})`);
      const after = await reflection(h);
      const ramp = (cols: Vec3[]) => buildRamp(cols[0]!, cols[1]!, cols.slice(2));
      const swapped = tok.colours.slice();
      [swapped[ink], swapped[accent]] = [swapped[accent]!, swapped[ink]!];
      // The panel's colour from the tokens, before and after (its hue is a ramp position).
      const from = chroma(rampAt(ramp(tok.colours), HUE_PANEL.hue));
      const to = chroma(rampAt(ramp(swapped), HUE_PANEL.hue));
      const p = chroma(discMean(before, at));
      const q = chroma(discMean(after, at));
      const d = [to[0] - from[0], to[1] - from[1]];
      const move = ((q[0] - p[0]) * d[0]! + (q[1] - p[1]) * d[1]!) / Math.hypot(d[0]!, d[1]!);
      console.log(`STUDIO (c) ${rel} ${dark ? "dark" : "light"}: the panel's colour moves ${Math.hypot(d[0]!, d[1]!).toFixed(4)} (OKLab a/L b/L); its reflection at (${at[0]}, ${at[1]}) moves ${move.toFixed(5)} along it`);
      return move;
    });
  }

  it.each([false, true])("(c) the hue panel's token change moves its reflection's colour toward the new token's: dark %s", async (dark) => {
    // The bound is the sign (the brief's ruling 12): test/faults/studio-panel-baked reads exactly 0 (its frames before
    // and after the swap are the same at the panel's pixels), so no gap-rule margin is there to set.
    expect(await tokenMove(PAGE, dark)).toBeGreaterThan(0);
  });

  it.each([false, true])("(c) studio-panel-baked (each panel's colour resolved once) does not move the reflection: dark %s", async (dark) => {
    // -0 and 0 are both no move.
    expect(Math.abs(await tokenMove(FAULT, dark))).toBe(0);
  });

  it("(d) five panels throw a RangeError", async () => {
    await withPage(PAGE, false, async (h) => {
      const got = await h.hook<[string, string]>(
        "(() => { const k = window.studioKit; const p = k.STUDIO.panels[0]; try { k.lights.studio({ ...k.STUDIO, panels: [p, p, p, p, p] }); return ['none', '']; } catch (e) { return [e.name, String(e.message)]; } })()",
      );
      console.log(`STUDIO (d): ${got[0]}: ${got[1]}`);
      expect(got[0]).toBe("RangeError");
      expect(got[1]).toMatch(/lights\.studio's panels hold at most 4, got 5/);
    });
  });

  it.each(["light", "dark"] as const)("(e) the mirror law passes on this page: seed 1 %s", async (scheme) => {
    const t = resolveTarget(path.join(ROOT, "test/pages/studio"), {}, server.url);
    const part = await checkScheme(t, { seed: 1 }, scheme, ["mirror"]);
    console.log(`STUDIO (e) ${scheme}: ${part.line}`);
    expect(part.status, part.line).toBe("pass");
  });

  it("(f) moving, adding and removing panels through setLight compiles no new program", async () => {
    await withPage(PAGE, false, async (h) => {
      const compiles = () => h.hook<number>("__paint.stats().compiles");
      const before = await compiles();
      const steps = [
        "{ panels: [{ dir: [-0.1, 0.35, 0.93], size: [20, 14], hue: 0.5, level: 12 }, window.studioKit.STUDIO.panels[1]] }",
        "{ panels: [...window.studioKit.STUDIO.panels, { dir: [0, 0.6, 0.8], size: [10, 30], kelvin: 3200, level: 4 }, { dir: [0.3, 0.1, 0.95], size: [5, 5], hue: 0, level: 2 }] }",
        "{ panels: [] }",
        "{ panels: [window.studioKit.STUDIO.panels[0]], walls: 0.5, distance: 1.5 }",
        "null",
      ];
      for (const s of steps) {
        await h.hook(`__paint.setLight(${STUDIO_INDEX}, ${s})`);
        await compiles();
      }
      const after = await compiles();
      console.log(`STUDIO (f): compiles ${before} before, ${after} after ${steps.length} panel changes`);
      expect(before).toBeGreaterThan(0);
      expect(after).toBe(before);
    });
  });

  it("(h) a distance of 200 with one panel: the three empty slots leave the walls' reflection as it was", async () => {
    // The panel's image at distance 200 is far off the sheet (the spot slides with the distance), so the frame shows the
    // walls alone; with no panel at distance 1 it shows the walls alone too. An unused slot must not darken them. Fill 0
    // in both: a panel's fill does not depend on where it sits, only its reflection does.
    await withPage(PAGE, false, async (h) => {
      await h.hook(`__paint.setLight(${STUDIO_INDEX}, { fill: 0, distance: 1, panels: [] })`);
      const walls: Rgba = await h.shot();
      await h.hook(`__paint.setLight(${STUDIO_INDEX}, { fill: 0, distance: 200, panels: [window.studioKit.STUDIO.panels[0]] })`);
      const far: Rgba = await h.shot();
      let max = 0;
      for (let i = 0; i < walls.data.length; i++) max = Math.max(max, Math.abs(walls.data[i]! - far.data[i]!));
      console.log(`STUDIO (h): walls alone vs distance 200 with one panel: max 8-bit difference ${max}`);
      expect(max).toBe(0);
    });
  });

  it("(g) a perspective page under a studio draws with no black (NaN) pixel", async () => {
    await withPage("test/pages/camera-mirror/index.html", false, async (h) => {
      await h.hook(
        "(async () => { const k = await import('/dist/src/engine/index.js'); window.painter.set({ lights: [k.lights.studio({ level: 2.5, walls: 1, distance: 1, panels: [{ dir: [0, 0.9, 0.44], size: [30, 20], hue: 0.5, level: 12 }, { dir: [0.5, 0.3, 0.8124], size: [16, 16], kelvin: 5000, level: 6 }] }), k.lights.ambient(0.5)] }); })()",
      );
      const shot = await h.shot();
      let black = 0;
      for (let p = 0; p < shot.w * shot.h; p++) if (shot.data[p * 4]! + shot.data[p * 4 + 1]! + shot.data[p * 4 + 2]! === 0) black++;
      const camera = await h.hook<{ kind: string }>("__paint.camera()");
      const ids = await h.hook<string[]>("__paint.lights().map((l) => l.id)");
      expect(ids).toEqual(["studio", "ambient"]);
      console.log(`STUDIO (g): camera ${camera.kind}, ${black} black px of ${shot.w * shot.h}`);
      expect(camera.kind).toBe("perspective");
      expect(black).toBe(0);
    });
  });
});
