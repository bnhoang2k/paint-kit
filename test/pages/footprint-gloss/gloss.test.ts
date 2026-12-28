// Sheen's brushing lines, glass's etch and the grain of foil and film, seen by a low camera on a plane to the horizon
// (index.html). Each is noise a few sheet texels across or less (sheen 0.9 cells a texel, glass 0.35, foil and film a
// third), so far away a pixel spans many of them. Drawn anyway, they alias:
// the far part flickers when the camera moves by half a pixel. The engine leaves out what a pixel cannot show and keeps
// its light as a wider highlight (glsl/footprint.ts). Rows, one page each, at 480 x 300:
//   - the far part flickers by less than `relight.footprintShimmer` (the footprint law's limit, in 8-bit levels, for the
//     change a half-pixel turn makes over the change it should make; here the whole change is held under it);
//   - its light lies where it lay with every line drawn (the planted fault `footprint-none`): raw samples of the noise
//     flicker, but their mean over a block of pixels is right, so block by block the two pictures agree. A highlight that
//     was not widened by the lines left out is too narrow and too bright, and one not dimmed is too bright. Read on sheen
//     and glass, the two that widen;
//   - the planted fault flickers past the limit, so the first row can fail.
// The footprint law itself is not run here: its 4x reference draws a sheet 4x as fine, and these noises are sized by
// the sheet's texel, so the reference would hold other lines.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage } from "../../../src/checks/harness.ts";
import { footShifted } from "../../../src/checks/laws/footprint.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { threshold } from "../../../src/checks/threshold.ts";
import { LIN8 } from "../../../src/checks/image.ts";
import { W709 } from "../../../src/engine/colour.ts";
import type { Camera } from "../../../src/engine/types.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const VIEW = { dpr: 1, width: 480, height: 300 } as const;
/** The far third's rows: from 3 px under the horizon (row 75.0: the camera looks down 10.3 degrees, 40 degrees tall) to a third of the way down. */
const FAR = { top: 79, end: 152 } as const;

let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** The blocks the light is averaged over, px: over 400 pixels each, so the raw noise averages out. */
const BLOCK = { w: 24, h: 18 } as const;

/** The mean linear luminance of each block, near rows too, and the far rows' mean change (8-bit levels) when the camera turns half a pixel sideways. */
async function far(m: string, fault?: string): Promise<{ light: number[]; flicker: number }> {
  const init = fault ? { initScript: `globalThis.__PAINT_TEST_FAULT = ${JSON.stringify(fault)};` } : {};
  const h = await openPage(`${server.url}/test/pages/footprint-gloss/index.html?m=${m}`, { ...VIEW, t: 0, ...init });
  try {
    const cam = await h.hook<Extract<Camera, { kind: "perspective" }>>("__paint.camera()");
    const still = await h.shot();
    await h.hook(`__paint.setCamera(${JSON.stringify(footShifted(cam, 0.5, 0, VIEW.height))})`);
    const moved = await h.shot();
    expect(h.errors).toEqual([]);
    const light: number[] = [];
    for (let y0 = FAR.top; y0 + BLOCK.h <= still.h; y0 += BLOCK.h)
      for (let x0 = 0; x0 + BLOCK.w <= still.w; x0 += BLOCK.w) {
        let s = 0;
        for (let y = y0; y < y0 + BLOCK.h; y++) for (let x = x0; x < x0 + BLOCK.w; x++) for (let c = 0; c < 3; c++) s += W709[c]! * LIN8[still.data[(y * still.w + x) * 4 + c]!]!;
        light.push(s / (BLOCK.w * BLOCK.h));
      }
    let change = 0;
    for (let i = FAR.top * still.w * 4; i < FAR.end * still.w * 4; i++) if (i % 4 !== 3) change += Math.abs(still.data[i]! - moved.data[i]!);
    return { light, flicker: change / (3 * (FAR.end - FAR.top) * still.w) };
  } finally {
    await h.close();
  }
}

/**
 * How far one block's light may lie from the picture with every line drawn, as a share. Each is the middle, by ratio, of
 * the honest reading and the nearest of two planted edits (widened but not dimmed; not widened): sheen 0.225 against 0.495
 * and 0.529, glass 0.033 against 0.134 (not widened) and 0.173.
 */
const LIGHT_OFF = { sheen: 0.33, glass: 0.066 } as const;

describe("fine detail of glossy materials under a camera", () => {
  const limit = threshold("relight.footprintShimmer", null);
  it.each(["sheen", "glass", "foil", "film"] as const)("%s: the far part holds still under a half-pixel turn and keeps its light; with every line drawn it flickers", async (m) => {
    const [drawn, every] = await Promise.all([far(m), far(m, "footprint-none")]);
    const off = Math.max(...drawn.light.map((v, k) => Math.abs(v / every.light[k]! - 1)));
    const mean = drawn.light.reduce((a, v, k) => a + Math.abs(v / every.light[k]! - 1), 0) / drawn.light.length;
    console.log(`${m}: far flicker ${drawn.flicker.toFixed(3)} levels, every line drawn ${every.flicker.toFixed(3)} (limit ${limit}); light by block off by ${mean.toFixed(4)} on average, ${off.toFixed(3)} at worst`);
    expect(drawn.flicker).toBeLessThan(limit);
    // Film's grain is the faintest: drawn whole it flickers by 1.17, just under the limit, so its row asks for half.
    if (m === "film") expect(drawn.flicker).toBeLessThan(every.flicker / 2);
    else expect(every.flicker).toBeGreaterThan(limit);
    if (m === "sheen" || m === "glass") expect(off).toBeLessThan(LIGHT_OFF[m]);
  });
});
