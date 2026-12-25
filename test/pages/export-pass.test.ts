// The export pass (src/engine/export.ts, shade.ts "export" variant) and the reduced model, on test/pages/export-pass.html:
// the material's colour, normal and roughness as pictures with no light in them.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle, type Rgba } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { EXPORT_NOT_SQUARE, EXPORT_NOT_TILED, EXPORT_UNSUPPORTED } from "../../src/engine/export.ts";

let server: { url: string; close(): Promise<void> };
const SIZE = 64;

beforeAll(async () => {
  server = await serveRoot(path.resolve(import.meta.dirname, "../.."));
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

type Maps = { size: number; albedo: number[]; normal: number[]; rough: number[] };

async function withPage(q: string, fn: (h: PageHandle) => Promise<void>) {
  const h = await openPage(`${server.url}/test/pages/export-pass.html${q}`, { dpr: 1, width: 400, height: 400, t: 0 });
  try {
    expect(h.errors).toEqual([]);
    await fn(h);
  } finally {
    await h.close();
  }
}

const exportAs = (h: PageHandle, pre = "") =>
  h.hook<Maps>(`(() => { ${pre}; const m = window.__paint.exportMaps(${SIZE}); return { size: m.size, albedo: Array.from(m.albedo), normal: Array.from(m.normal), rough: Array.from(m.rough) }; })()`);

const worstGap = (a: number[], b: number[]) => a.reduce((w, v, i) => Math.max(w, Math.abs(v - b[i]!)), 0);
const channel = (v: number[], c: number) => v.filter((_, i) => i % 4 === c);

describe("export pass", () => {
  it("albedo does not follow the key", async () => {
    await withPage("", async (h) => {
      const a = await exportAs(h, "window.__paint.moveLight(0, 0)");
      const b = await exportAs(h, "window.__paint.moveLight(0, 1)");
      expect(worstGap(a.albedo, b.albedo)).toBeLessThan(1e-5);
      // The picture holds a colour, not a blank.
      expect(Math.max(...channel(a.albedo, 0))).toBeGreaterThan(0.05);
    });
  }, 120_000);

  it("normal is up on flat ground", async () => {
    await withPage("?flat=1", async (h) => {
      const m = await exportAs(h);
      const z = channel(m.normal, 2);
      expect(z.reduce((s, v) => s + v, 0) / z.length).toBeGreaterThan(0.999);
    });
  }, 120_000);

  it("normal ignores tilt", async () => {
    await withPage("", async (h) => {
      const flat = await exportAs(h, "window.__paint.setTilt([0, 0])");
      const tilted = await exportAs(h, "window.__paint.setTilt([4, 0])");
      // The bump gives the normal picture something to show, and the tilt leaves it as it was.
      const x = channel(flat.normal, 0);
      expect(Math.max(...x) - Math.min(...x)).toBeGreaterThan(0.01);
      expect(worstGap(flat.normal, tilted.normal)).toBeLessThan(1e-6);
    });
  }, 120_000);

  it("rough matches the material", async () => {
    await withPage("", async (h) => {
      const m = await exportAs(h);
      // matte is fully rough (matBase: rough 1), in every colour channel.
      for (const c of [0, 1, 2]) expect(worstGap(channel(m.rough, c), channel(m.rough, c).map(() => 1))).toBeLessThan(1e-6);
    });
  }, 120_000);

  it("foil slot throws", async () => {
    await withPage("?slot=foil", async (h) => {
      const msg = await h.hook<string>(`(() => { try { window.__paint.exportMaps(${SIZE}); return ""; } catch (e) { return e.message; } })()`);
      expect(msg).toContain("slot 1");
      expect(msg).toContain("foil");
      expect(msg).toBe(EXPORT_UNSUPPORTED(1, "foil"));
    });
  }, 120_000);

  it("untiled field throws", async () => {
    await withPage("?tiles=0", async (h) => {
      const msg = await h.hook<string>(`(() => { try { window.__paint.exportMaps(${SIZE}); return ""; } catch (e) { return e.message; } })()`);
      expect(msg).toBe(EXPORT_NOT_TILED("shape"));
    });
  }, 120_000);

  it("normal tiles without a seam", async () => {
    await withPage("?smooth=1", async (h) => {
      const m = await exportAs(h);
      const N = m.size;
      const at = (c: number, x: number, y: number) => m.normal[(y * N + x) * 4 + c]!;
      const mean = (f: (i: number) => number) => Array.from({ length: N }, (_, i) => f(i)).reduce((a, b) => a + b, 0) / N;
      // Typical interior neighbour difference, and the differences at the tile's edge: across the seam (first vs last
      // column or row) and into the edge from the inside. A clamped edge read halves the edge texel's slope, so the old
      // export's edge steps run far past the interior's.
      const interior = (c: number, alongX: boolean) => mean((i) => Math.abs(alongX ? at(c, N / 2 + 1, i) - at(c, N / 2, i) : at(c, i, N / 2 + 1) - at(c, i, N / 2)));
      for (const [c, alongX] of [[0, true], [1, false]] as const) {
        const get = (a: number, b: number) => (alongX ? at(c, a, b) : at(c, b, a));
        const limit = 3 * interior(c, alongX) + 1e-5;
        expect(mean((i) => Math.abs(get(0, i) - get(N - 1, i)))).toBeLessThan(limit);
        expect(mean((i) => Math.abs(get(0, i) - get(1, i)))).toBeLessThan(limit);
        expect(mean((i) => Math.abs(get(N - 1, i) - get(N - 2, i)))).toBeLessThan(limit);
      }
    });
  }, 120_000);

  it("export draws a width x height set when asked for one, and refuses one that repeats", async () => {
    await withPage("?ramp=1", async (h) => {
      const m = await h.hook<{ size: number; width: number; height: number; n: number }>(`(() => { const m = window.__paint.exportMaps(64, 96); return { size: m.size, width: m.width, height: m.height, n: m.albedo.length / 4 }; })()`);
      expect(m).toEqual({ size: 64, width: 64, height: 96, n: 64 * 96 });
    });
    await withPage("", async (h) => {
      const msg = await h.hook<string>(`(() => { try { window.__paint.exportMaps(64, 96); return ""; } catch (e) { return e.message; } })()`);
      expect(msg).toBe(EXPORT_NOT_SQUARE(64, 96));
    });
  }, 120_000);

  it("export resolves at its own size", async () => {
    // The view is 200 px; a 512 export drawn from its sheet would repeat each texel over 2.56 px, so most neighbours would be equal.
    const h = await openPage(`${server.url}/test/pages/export-pass.html?fine=1`, { dpr: 1, width: 200, height: 200, t: 0 });
    try {
      expect(h.errors).toEqual([]);
      const big = await h.hook<Maps>(`(() => { const m = window.__paint.exportMaps(512); return { size: m.size, albedo: [], normal: Array.from(m.normal), rough: [] }; })()`);
      const row = (y: number) => Array.from({ length: 512 }, (_, x) => big.normal[(y * 512 + x) * 4]!);
      let equal = 0;
      let pairs = 0;
      for (const y of [100, 200, 300, 400]) {
        const r = row(y);
        for (let x = 1; x < 512; x++) {
          pairs++;
          if (Math.abs(r[x]! - r[x - 1]!) < 1e-7) equal++;
        }
      }
      expect(equal / pairs).toBeLessThan(0.1);
      expect(big.size).toBe(512);
    } finally {
      await h.close();
    }
  }, 120_000);

  it("normal leans away from a rising slope, +X right and +Y up", async () => {
    await withPage("?ramp=1", async (h) => {
      const m = await exportAs(h);
      const N = m.size;
      // Height 0.1 (u - 0.5) - 0.05 (v - 0.5), u to the right and v up (rows run bottom to top): the surface rises to the
      // right, so its normal leans left (x < 0), and falls upward, so it leans up (y > 0); the length is 1.
      const mid = (c: number) => m.normal[((N / 2) * N + N / 2) * 4 + c]!;
      const len = Math.hypot(0.1, 0.05, 1);
      expect(mid(0)).toBeCloseTo(-0.1 / len, 2);
      expect(mid(1)).toBeCloseTo(0.05 / len, 2);
      expect(mid(2)).toBeCloseTo(1 / len, 2);
    });
  }, 120_000);

  // The reduced model (PK_REDUCED, the reset in src/engine/shade.ts) zeroes the wrap in both of its variants. displayVariant (shade.ts) picks
  // "reduced" on a page painted with exportRepeat false and "reduced-tiled" on a repeating page (the default); since the tiled paper fibre
  // and the reduced-tiled compare (e95517a), "reduced-tiled" also swaps in each material's glslTiled, so a repeating paper's reduced picture
  // carries the tiled fibre, not the live one. The full model never draws glslTiled, so on a repeating page the reduced picture can no longer
  // equal the hand-set paper's full picture (they differ by up to 57 levels, all fibre pattern). Each variant is therefore compared with the
  // hand-set paper drawn in the same variant: "reduced" against the hand-set paper's full picture (the live fibre, wrap 0), as before; and
  // "reduced-tiled" against the hand-set paper's own reduced-tiled picture (the tiled fibre, wrap already 0, so the reset changes nothing
  // there). A reduced model that kept the wrap would differ from the hand-set paper in either compare.
  for (const [variant, rq] of [["reduced", "&repeat=0"], ["reduced-tiled", ""]] as const)
    it(`reduced zeroes wrap (${variant})`, async () => {
      const draw = async (h: PageHandle, on: boolean | null): Promise<Rgba> => {
        if (on !== null) await h.hook(`new Promise((r) => { window.__paint.setReduced(${on}); requestAnimationFrame(() => requestAnimationFrame(r)); })`);
        return h.shot();
      };
      const worst = (a: Rgba, b: Rgba) => a.data.reduce((w, v, i) => (i % 4 === 3 ? w : Math.max(w, Math.abs(v - b.data[i]!))), 0);
      let off!: Rgba;
      let on!: Rgba;
      await withPage(`?paper=1${rq}`, async (h) => {
        off = await draw(h, false);
        on = await draw(h, true);
      });
      let hand!: Rgba;
      await withPage(`?paper=1&hand=1${rq}`, async (h) => {
        hand = await draw(h, variant === "reduced" ? null : true);
      });
      // The wrap is on in the full model, so the reduced picture differs; it equals the paper whose wrap is 0 by hand, in the same variant.
      expect(worst(on, off)).toBeGreaterThan(1);
      expect(worst(on, hand)).toBeLessThanOrEqual(1);
    }, 120_000);
});
