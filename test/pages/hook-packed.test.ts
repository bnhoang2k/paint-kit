// `hookPacked` (src/checks/packed.ts) against plain `page.evaluate` (`hook`) on a real sheet grid: bar 02's denim,
// whose twill writes direction, so the grid carries `dir`'s [x, y] pairs beside height, coverage, ink, slot and param.
// The page plants -0, NaN, the infinities and a float64-only value into the grid before it is sent, so the exact cases cross both ways. Every
// key, length and value must match by Object.is, and every array must come back a plain array. The view is 480 x 300
// at dpr 1 (144,000 texels), so the plain read stays well under the page-test timeout.
// The linear read (`PageHandle.linear`, now float32 bytes in base64) is held to the old route, `Array.from` of the same
// Float32Array, bit for bit, on a region of the same page.
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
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

/** The full-view grid, with exact cases planted in each array (a fresh grid per call, so both reads see the same one). */
const GRID = `(() => {
  const s = __paint.stats();
  const g = { ...__paint.sheetRegion(0, 0, innerWidth, innerHeight), w: s.sheetW, h: s.sheetH };
  const odd = [-0, NaN, Infinity, -Infinity];
  for (const k of ["height", "coverage", "ink", "slot", "param"]) odd.forEach((v, i) => { g[k][17 + i] = v; });
  g.height[21] = 0.1; // a float64-only value: height then crosses as float64, the other arrays as 8-bit or float32
  if (g.dir) { g.dir[5] = [-0, NaN]; g.dir[6] = [Infinity, 1 / 3]; }
  return g;
})()`;

/** Counts the values that differ by Object.is (and fails on any shape or plain-array difference). */
function differing(a: unknown, b: unknown, at = "$"): number {
  if (typeof a === "number") return Object.is(a, b) ? 0 : 1;
  if (Array.isArray(a)) {
    expect(Array.isArray(b) && Object.getPrototypeOf(b) === Array.prototype, `${at} is a plain array`).toBe(true);
    expect((b as unknown[]).length, `${at} length`).toBe(a.length);
    let n = 0;
    for (let i = 0; i < a.length; i++) n += differing(a[i], (b as unknown[])[i], `${at}[${i}]`);
    return n;
  }
  if (a !== null && typeof a === "object") {
    expect(Object.keys(b as object), `${at} keys`).toEqual(Object.keys(a));
    let n = 0;
    for (const k of Object.keys(a)) n += differing((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`);
    return n;
  }
  expect(b, at).toBe(a);
  return 0;
}

it("hookPacked gives back plain evaluate's grid, every value equal by Object.is, -0 and NaN included", async () => {
  const h = await openPage(`${server.url}/bars/02-denim-zip/index.html`, { seed: 1, t: 2, dpr: 1, width: 480, height: 300 });
  try {
    const t0 = Date.now();
    const plain = await h.hook<Record<string, number[]>>(GRID);
    const t1 = Date.now();
    const packed = await h.hookPacked<Record<string, number[]>>(GRID);
    const t2 = Date.now();
    const n = plain.coverage!.length;
    const off = differing(plain, packed);
    console.log(`hook-packed: ${Object.keys(plain).join(",")}; ${n} texels; ${off} values differ; plain ${t1 - t0} ms, packed ${t2 - t1} ms`);
    expect(plain.dir, "the denim grid carries dir").toBeDefined();
    expect(n).toBeGreaterThan(100_000);
    expect(Object.is(packed.height![17], -0) && Number.isNaN(packed.slot![18]) && packed.ink![19] === Infinity).toBe(true);
    expect(off).toBe(0);

    const l = await h.linear(40, 30, 200, 120);
    const old = await h.page.evaluate(() => Array.from((window as unknown as { __paint: { linear(x: number, y: number, w: number, h: number): { data: Float32Array } } }).__paint.linear(40, 30, 200, 120).data));
    const was = Float32Array.from(old);
    let bits = 0;
    for (let i = 0; i < was.length; i++) if (!Object.is(was[i], l.data[i])) bits++;
    console.log(`hook-packed: linear ${l.w} x ${l.h}, ${l.data.length} floats, ${bits} differ from Array.from`);
    expect(l.data.length).toBe(was.length);
    expect(bits).toBe(0);
  } finally {
    await h.close();
  }
});
