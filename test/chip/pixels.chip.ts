// On the graphics chip, no pixel of a page is broken. A chip answers a sum that GLSL leaves undefined with NaN, and the
// shade pass turns that into a surface with no light at all: a black dot. SwiftShader gives a plain number there, so no
// page test on it can see the dot. Read from the linear frame (`__paint.linear`), before grain and rounding: a pixel is
// broken when a channel is no finite number, or when the surface covers it (alpha over 0) and a colour channel is exactly 0
// (a chip may answer the cut of light below 0, `pkLinearOut`, with 0 for a NaN). No limit is chosen: the pages read 0 such pixels, and the
// sea of 0.2.0 reads 24 to 42 a frame. A page with `pure` in the list has sound pixels with a channel at 0, so there only a
// pixel with no light in any channel is broken, and a NaN in one channel goes unseen.
// It does not see a NaN in the coverage itself, which leaves a hole as bare ground does.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { CHIP_PAGES } from "./list.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const VIEW = { width: 960, height: 600, dpr: 1 };
const SEA = "bars/15-golden-sea/index.html";
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** The line that fixed the sea, and the line 0.2.0 had (src/engine/glsl/ocean.ts). */
const SEA_NOW = "sh > 1.0 ? pow(max(b, 0.0), sh - 1.0) : 1.0";
const SEA_020 = "pow(b, sh - 1.0)";
/** Page script: puts 0.2.0's line back into the sea's shader on its way to the compiler. */
const PLANT = `{
  const set = WebGL2RenderingContext.prototype.shaderSource;
  window.__planted = 0;
  WebGL2RenderingContext.prototype.shaderSource = function (shader, text) {
    if (text.includes(${JSON.stringify(SEA_NOW)})) { text = text.replaceAll(${JSON.stringify(SEA_NOW)}, ${JSON.stringify(SEA_020)}); window.__planted++; }
    return set.call(this, shader, text);
  };
}`;

/** How many pixels of a page are broken, over its frames at t 1 and t 11. Fails on a page error or an empty page. */
async function broken(page: string, seed: number, pure: boolean, initScript?: string): Promise<number> {
  const h = await openPage(`${server.url}/${page}`, { ...VIEW, seed, t: 1, ...(initScript ? { initScript } : {}) });
  try {
    if (initScript) expect(await h.hook<number>("window.__planted"), "the planted line is in no shader").toBeGreaterThan(0);
    let n = 0;
    let lit = 0;
    for (const t of [1, 11]) {
      await h.hook(`__paint.setTime(${t})`);
      const { data } = await h.linear(0, 0, VIEW.width, VIEW.height);
      expect(data.length).toBeGreaterThanOrEqual(VIEW.width * VIEW.height * 4);
      for (let i = 0; i < data.length; i += 4) {
        const rgb = [data[i]!, data[i + 1]!, data[i + 2]!];
        const cover = data[i + 3]!;
        const dark = pure ? !rgb.some((c) => c > 0) : !rgb.every((c) => c > 0);
        if (!rgb.every(Number.isFinite) || !Number.isFinite(cover) || (cover > 0 && dark)) n++;
        else if (cover > 0) lit++;
      }
    }
    expect(lit, "the surface covers nothing, so the page shows nothing").toBeGreaterThan(0);
    expect(h.errors).toEqual([]);
    return n;
  } finally {
    await h.close();
  }
}

describe("chip:", () => {
  it("the browser draws on a graphics chip, not in software", async () => {
    const h = await openPage(`${server.url}/${SEA}`, { ...VIEW, seed: 1, t: 1 });
    try {
      const name = await h.hook<string>(`(() => { const gl = document.createElement("canvas").getContext("webgl2"); return String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)); })()`);
      console.log(`chip: ${name}`);
      expect(name).not.toMatch(/swiftshader|llvmpipe|software/i);
    } finally {
      await h.close();
    }
  });

  it.each(CHIP_PAGES.flatMap(({ page, shows, seeds, pure }) => seeds.map((seed) => ({ page, shows: shows.join(" and "), seed, pure: pure !== undefined }))))("no broken pixel: $shows, $page, seed $seed", async ({ page, seed, pure }) => {
    expect(await broken(page, seed, pure), "covered pixels with no light in a channel, or with a channel that is no number").toBe(0);
  });

  it("the read can see a broken pixel: 0.2.0's sea line, planted, shows its specks", async () => {
    expect(await broken(SEA, 1, false, PLANT)).toBeGreaterThan(0);
  });
});
