// Ink has one highlight, whatever it is printed on (shade.ts printInk, INK_ROUGH and INK_WIDTH). The shade pass has two
// lobes on two width scales; ink on a streaked material once kept that material's streak and read its own roughness on the
// streaked scale, so on denim and metal it was three times as wide as on paper, and dark words went pale. Read on
// ink-lobe.html: the light with the key's highlight on, less the light with it off.
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { lumAt } from "../../src/engine/colour.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

/** The mean linear luminance of the frame's middle, 40 x 40 px. */
async function light(query: string): Promise<number> {
  const h = await openPage(`${server.url}/test/pages/ink-lobe.html?${query}`, { dpr: 1, width: 320, height: 200, t: 0 });
  try {
    const f = await h.linear(140, 80, 40, 40);
    expect(h.errors).toEqual([]);
    let s = 0;
    for (let i = 0; i < f.data.length; i += 4) s += lumAt(f.data, i);
    return s / (f.data.length / 4);
  } finally {
    await h.close();
  }
}

it("ink's highlight is the same on paper, matte, foil, denim, round metal and brushed metal", async () => {
  const read: Record<string, number> = {};
  for (const m of ["paper", "matte", "foil", "denim", "round", "brushed"]) {
    const [on, off] = await Promise.all([light(`m=${m}`), light(`m=${m}&off`)]);
    read[m] = on - off;
  }
  console.log(`ink's highlight, linear light: ${Object.entries(read).map(([m, v]) => `${m} ${v.toFixed(5)}`).join(", ")}`);
  expect(read["paper"]).toBeGreaterThan(0.001);
  // The two lobes have one slope sigma and not quite one shape: at this lean cos^68 is 0.197 of the peak and the Gaussian
  // 0.188, 5% apart, so 10% (builder: twice that). Read on the streaked scale at 0.5 it was 0.82 of the peak.
  for (const [m, v] of Object.entries(read)) expect(Math.abs(v / read["paper"]! - 1), m).toBeLessThan(0.1);
});
