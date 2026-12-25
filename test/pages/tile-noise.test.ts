// pkTileNoise and pkTileFbm (src/engine/glsl/noise.ts) on test/pages/tile-noise.html: the picture over uv 0..2 is the
// picture over uv 0..1 twice, so a tiled material shows no seam.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";

let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(path.resolve(import.meta.dirname, "../.."));
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

type Tile = { w: number; noise: number[]; fbm: number[]; fbmInt: number[]; noiseA: number[]; noiseB: number[]; fbmA: number[]; fbmB: number[] };

async function read(): Promise<Tile> {
  const h = await openPage(`${server.url}/test/pages/tile-noise.html`, { dpr: 1, width: 300, height: 300 });
  try {
    expect(h.errors).toEqual([]);
    return await h.hook<Tile>("window.__tile");
  } finally {
    await h.close();
  }
}

// The page's picture is 256 wide over two periods, so column x and column x + 128 are one period apart.
function worstGap(v: number[], w: number): number {
  let worst = 0;
  for (let y = 0; y < w; y++) for (let x = 0; x < w / 2; x++) worst = Math.max(worst, Math.abs(v[y * w + x]! - v[y * w + x + w / 2]!));
  return worst;
}

function std(v: number[]): number {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
}

describe("tile noise", () => {
  it("tile noise repeats at its period", async () => {
    const t = await read();
    expect(worstGap(t.noise, t.w)).toBeLessThan(1e-4);
    expect(std(t.noise)).toBeGreaterThan(0.1);
  }, 120_000);

  it("tile fbm repeats at its period", async () => {
    const t = await read();
    expect(worstGap(t.fbm, t.w)).toBeLessThan(1e-4);
    expect(std(t.fbm)).toBeGreaterThan(0.1);
  }, 120_000);

  it("fbm is not zero at whole-number points", async () => {
    const t = await read();
    // Gradient noise is 0 at every integer p, and octave i samples 2^i p, so an fbm with no octave offset reads 0 here.
    const mean = t.fbmInt.reduce((a, b) => a + Math.abs(b), 0) / t.fbmInt.length;
    expect(mean).toBeGreaterThan(0.02);
  }, 120_000);

  it("a seed changes the picture and each seeded noise still repeats", async () => {
    const t = await read();
    for (const [a, b] of [[t.noiseA, t.noiseB], [t.fbmA, t.fbmB]] as const) {
      expect(worstGap(a, t.w)).toBeLessThan(1e-4);
      expect(worstGap(b, t.w)).toBeLessThan(1e-4);
      expect(std(a)).toBeGreaterThan(0.1);
      let diff = 0;
      for (let i = 0; i < a.length; i++) diff += Math.abs(a[i]! - b[i]!);
      expect(diff / a.length).toBeGreaterThan(0.05);
    }
  }, 120_000);
});
