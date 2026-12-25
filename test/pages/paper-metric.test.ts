// Paper's fibre on a sheet of real size (`PaintOptions.metres`, materials/paper.ts `PAPER_PX_PER_MM`): it keeps its size in mm at any
// export size. The fixture (test/pages/paper-metric) is a flat paper sheet at detail 1. The test exports it at 256 and 512 px, box-
// averages the 512 px normal picture 2 x 2 down to 256, and reads it against the 256 px picture:
// - `corr`: the correlation of the two pictures' normal x about their means. The same fibre in mm is the same pattern at both sizes
//   (close to 1); fibre counted in sheet pixels is a pattern half the size in the larger picture (no match, near 0).
// - `rms`: the 512 px picture's rms normal x over the 256 px one's. On a metric sheet the fibre's slope is taken over one reference
//   pixel, so it is the same at both sizes (close to 1); a slope over one sheet pixel of a fibre sized in mm halves in the larger picture.
// The sheet: 128 reference px on its short side (0.128 / 3.7795 m), so the pulp (2.2 reference px) is 4.4 px at 256, over Nyquist.
// With no `metres` (an art page) the fibre stays in sheet pixels, as before: the same reading tells the two apart.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { PAPER_PX_PER_MM } from "../../src/engine/materials/paper.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const METRES = 128 / PAPER_PX_PER_MM / 1000;

/** The two readings for the fixture opened with `query`. */
async function read(query: string): Promise<{ corr: number; rms: number }> {
  const h = await openPage(`${server.url}/test/pages/paper-metric/index.html?${query}`, { width: 256, height: 256, dpr: 1, t: 0 });
  try {
    const r = await h.hook<{ corr: number; rms: number }>(`(() => {
      const nx = (m, n) => { const out = new Float64Array(n * n); for (let i = 0; i < n * n; i++) out[i] = m.normal[i * 4]; return out; };
      const a = nx(window.__paint.exportMaps(256), 256);
      const big = nx(window.__paint.exportMaps(512), 512);
      const b = new Float64Array(256 * 256);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++)
        b[y * 256 + x] = (big[2 * y * 512 + 2 * x] + big[2 * y * 512 + 2 * x + 1] + big[(2 * y + 1) * 512 + 2 * x] + big[(2 * y + 1) * 512 + 2 * x + 1]) / 4;
      const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
      const ma = mean(a), mb = mean(b), mbig = mean(big);
      let sab = 0, saa = 0, sbb = 0, sbig = 0;
      for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
      for (let i = 0; i < big.length; i++) sbig += (big[i] - mbig) ** 2;
      return { corr: sab / Math.sqrt(saa * sbb), rms: Math.sqrt(sbig / big.length) / Math.sqrt(saa / a.length) };
    })()`);
    console.log(`paper-metric ?${query}: corr ${r.corr.toFixed(4)}, rms ratio ${r.rms.toFixed(4)}`);
    return r;
  } finally {
    await h.close();
  }
}

describe("paper on a sheet of real size", () => {
  it("keeps its fibre's size in mm at any export size (the sheet as it is)", async () => {
    const r = await read(`metres=${METRES}`);
    expect(r.corr, `correlation ${r.corr}`).toBeGreaterThan(0.8);
    expect(r.rms, `rms ratio ${r.rms}`).toBeGreaterThan(0.8);
    expect(r.rms).toBeLessThan(1.25);
  });

  it("keeps it as a tile too (the tiled export's whole counts come from the same size)", async () => {
    const r = await read(`metres=${METRES}&repeat=1`);
    expect(r.corr, `correlation ${r.corr}`).toBeGreaterThan(0.8);
    expect(r.rms, `rms ratio ${r.rms}`).toBeGreaterThan(0.8);
    expect(r.rms).toBeLessThan(1.25);
  });

  it("a set keeps the sheet's real size: moving the key (painter.set) leaves the fibre as it was", async () => {
    const h = await openPage(`${server.url}/test/pages/paper-metric/index.html?metres=${METRES}`, { width: 256, height: 256, dpr: 1, t: 0 });
    try {
      const drift = await h.hook<number>(`(() => {
        const a = window.__paint.exportMaps(256).normal;
        window.__paint.moveLight(0, 1);
        const b = window.__paint.exportMaps(256).normal;
        let d = 0;
        for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
        return d;
      })()`);
      console.log(`paper-metric set: largest normal change after moveLight ${drift}`);
      expect(drift).toBe(0);
    } finally {
      await h.close();
    }
  });

  // The dial contract on a sheet of real size (paper.ts METRIC_TONE): the strands' coarse tone stays at detail 0, the dial adds only the
  // pulp's fine tone. Read on the exported colour picture's luminance at detail 0 and 1: `std0` (detail 0 is not flat), `coarse` (the
  // correlation of the two pictures' 4 px box blurs: the coarse tone is the same at both), `fine0`, `fine1` (the energy of the picture
  // minus its blur: the dial adds it).
  const tone = async (query: string) => {
    const h = await openPage(`${server.url}/test/pages/paper-metric/index.html?${query}`, { width: 256, height: 256, dpr: 1, t: 0 });
    try {
      const r = await h.hook<{ std0: number; coarse: number; fine0: number; fine1: number }>(`(() => {
        const N = 256, R = 4;
        const lum = (d) => { window.__paint.setDetail(d); const a = window.__paint.exportMaps(N).albedo; const l = new Float64Array(N * N); for (let i = 0; i < N * N; i++) l[i] = 0.2126 * a[i * 4] + 0.7152 * a[i * 4 + 1] + 0.0722 * a[i * 4 + 2]; return l; };
        const blur = (l) => { const o = new Float64Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0, n = 0; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const yy = y + dy, xx = x + dx; if (yy < 0 || yy >= N || xx < 0 || xx >= N) continue; s += l[yy * N + xx]; n++; } o[y * N + x] = s / n; } return o; };
        const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
        const corr = (a, b) => { const ma = mean(a), mb = mean(b); let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; } return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0; };
        const fine = (l, b) => { let e = 0; for (let i = 0; i < l.length; i++) e += (l[i] - b[i]) ** 2; return e / l.length; };
        const l0 = lum(0), l1 = lum(1), b0 = blur(l0), b1 = blur(l1), m0 = mean(l0);
        return { std0: Math.sqrt(l0.reduce((s, x) => s + (x - m0) ** 2, 0) / l0.length), coarse: corr(b0, b1), fine0: fine(l0, b0), fine1: fine(l1, b1) };
      })()`);
      console.log(`paper-metric tone ?${query}: std0 ${r.std0.toExponential(3)}, coarse corr ${r.coarse.toFixed(4)}, fine ${r.fine0.toExponential(3)} -> ${r.fine1.toExponential(3)}`);
      return r;
    } finally {
      await h.close();
    }
  };

  it("keeps the strands' coarse tone at detail 0 and lets the dial add only the fine pulp tone", async () => {
    const r = await tone(`metres=${METRES}`);
    expect(r.std0, "detail 0 must not be flat").toBeGreaterThan(1e-4);
    expect(r.coarse, "the coarse tone is the same at detail 0 and 1").toBeGreaterThan(0.95);
    // The strands also hold some fine energy (across a strand, 4.8 reference px), so the pulp adds a part: 1.25 x read at first; a dial
    // wired to nothing reads 1 x. The bound 1.1 follows the gap rule: the dead-dial reading is 1.0 and the honest reading 1.25, their
    // midpoint is sqrt(1.25 x 1.0) = 1.118, and 1.1 sits just under it. Both margins (1.25 over 1.0, 1.1 under 1.25) are under the 1.5 x rule.
    expect(r.fine1, "the dial adds fine tone").toBeGreaterThan(r.fine0 * 1.1);
  });

  it("with no metres (an art page) the tone is still flat at detail 0, as before", async () => {
    const r = await tone("");
    expect(r.std0).toBeLessThan(1e-6);
  });

  it("with no metres (an art page) the fibre stays in sheet pixels, as before", async () => {
    const r = await read("");
    expect(r.corr, `correlation ${r.corr}`).toBeLessThan(0.5);
  });
});
