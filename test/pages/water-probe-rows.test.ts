// `__paint.waterProbeRows` (the batched water probe) on bar 15, the golden sea: each row of one batched call is bit for
// bit what its own `__paint.waterProbe` call gives, the visible frame after the batch is the frame before it, and a bad
// row throws before anything is drawn. The mirror law and the ocean law read the sea through the batch, so this is the
// proof that they read the same numbers they read one call per row.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle } from "../../src/checks/harness.ts";
import { meanAbsDiff } from "../../src/checks/image.ts";
import { serveRoot } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const open = () => openPage(`${server.url}/bars/15-golden-sea/index.html`, { dpr: 1, width: 960, height: 540, seed: 1, t: 2 });

type Row = { points: [number, number][]; t: number; foot: [number, number, number, number] };
type Got = { h: number; slope: [number, number]; spread: [number, number]; rest: [number, number]; foot: number }[];

// Twelve rows as the mirror law sends them (builder): points across the sheet, each row its own footprint (sheared, from a
// fine one to a coarse one), at the page's time, then a second time, then the first again (a time that comes back after
// another is drawn again).
const ROWS: Row[] = Array.from({ length: 12 }, (_, r) => {
  const s = 1e-4 * 1.8 ** r;
  return {
    points: Array.from({ length: 9 + r }, (_, i) => [0.05 + (1.6 * i) / (8 + r), 0.1 + 0.07 * r] as [number, number]),
    t: r < 5 ? 2 : r < 9 ? 3.25 : 2,
    foot: [s, 0.3 * s, -0.2 * s, 0.7 * s],
  };
});

const single = (h: PageHandle, r: Row) => h.hook<Got>(`__paint.waterProbe(${JSON.stringify(r.points)}, ${JSON.stringify(r.t)}, ${JSON.stringify(r.foot)})`);
const batch = (h: PageHandle, rows: Row[]) => h.hook<Got[]>(`__paint.waterProbeRows(${JSON.stringify(rows)})`);

describe("the batched water probe", () => {
  it("gives each row bit for bit what its own waterProbe call gives, at two times and twelve footprints (and the rows differ, so a mixed-up row shows)", async () => {
    const h = await open();
    try {
      const one: Got[] = [];
      for (const r of ROWS) one.push(await single(h, r));
      const all = await batch(h, ROWS);
      expect(all.length).toBe(ROWS.length);
      // Bit for bit: the JSON of every row is the same (float32 values come back as the same doubles).
      all.forEach((g, r) => expect(JSON.stringify(g), `row ${r}`).toBe(JSON.stringify(one[r])));
      // The test can fail: rows with another footprint or another time read other numbers, so a batch that used one
      // row's footprint or time for another would not match.
      expect(JSON.stringify(one[0]!.slice(0, 9))).not.toBe(JSON.stringify(one[1]!.slice(0, 9)));
      const at2 = await batch(h, [{ ...ROWS[0]!, t: 3.25 }]);
      expect(JSON.stringify(at2[0])).not.toBe(JSON.stringify(one[0]));
    } finally {
      await h.close();
    }
  });

  it("leaves the visible frame as it was, and checks every row before drawing", async () => {
    const h = await open();
    try {
      const before = await h.shot();
      await batch(h, ROWS);
      const after = await h.shot();
      expect(meanAbsDiff(before, after)).toBe(0);
      await expect(batch(h, [ROWS[0]!, { ...ROWS[1]!, foot: [1, 2, 3] as unknown as Row["foot"] }])).rejects.toThrow(/four finite numbers/);
      await expect(batch(h, [])).rejects.toThrow(/at least one row/);
      expect(meanAbsDiff(after, await h.shot())).toBe(0);
    } finally {
      await h.close();
    }
  });
});
