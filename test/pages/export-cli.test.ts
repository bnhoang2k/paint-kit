// `paint-kit export` on swatches/00-plain and a flip fixture: the four files, their sizes, byte determinism, scheme independence
// and orientation. Nothing here depends on the swatch's look, only on file names, sizes and bytes.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { exportSwatch } from "../../src/checks/export-write.ts";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
const dirs: string[] = [];
const tmp = () => {
  const d = mkdtempSync(path.join(os.tmpdir(), "pk-export-"));
  dirs.push(d);
  return d;
};

beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const plain = path.join(ROOT, "swatches/00-plain");
const run = (target: string, out: string, size: number, seed?: number) => exportSwatch(target, out, { size, ...(seed !== undefined ? { seed } : {}), baseUrl: server.url });
const read = (dir: string, f: string) => readFileSync(path.join(dir, f));
const pngSize = (b: Buffer) => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });
function jpegSize(b: Buffer) {
  for (let i = 2; i < b.length; ) {
    const m = b[i + 1]!;
    if (m >= 0xc0 && m <= 0xc3) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  throw new Error("no JPEG frame header");
}

/** The mean colour (0..255 per channel) of a JPEG, decoded in a blank page. */
async function meanColour(jpg: Buffer): Promise<number[]> {
  const h = await openPage("about:blank", { width: 200, height: 200, dpr: 1 });
  try {
    return await h.hook<number[]>(`(async () => {
      const img = new Image(); img.src = "data:image/jpeg;base64,${jpg.toString("base64")}"; await img.decode();
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const g = c.getContext("2d"); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; const s = [0, 0, 0];
      for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k];
      return s.map((v) => v / (d.length / 4));
    })()`);
  } finally {
    await h.close();
  }
}

describe("paint-kit export", () => {
  it("export writes four files", async () => {
    const out = tmp();
    const r = await run(plain, path.join(out, "made/here"), 256);
    const dir = path.join(out, "made/here");
    expect(readdirSync(dir).sort()).toEqual(["plain.json", "plain_color.jpg", "plain_normal.png", "plain_rough.png"]);
    expect(r.files.map((f) => path.basename(f))).toEqual(["plain_color.jpg", "plain_normal.png", "plain_rough.png", "plain.json"]);
    expect(jpegSize(read(dir, "plain_color.jpg"))).toEqual({ w: 256, h: 256 });
    expect(pngSize(read(dir, "plain_normal.png"))).toEqual({ w: 256, h: 256 });
    expect(pngSize(read(dir, "plain_rough.png"))).toEqual({ w: 256, h: 256 });
    const side = JSON.parse(read(dir, "plain.json").toString()) as Record<string, unknown>;
    expect(Object.keys(side).sort()).toEqual(["aspect", "kit", "metres", "name", "repeat", "seed", "size"]);
    expect(side.aspect).toBe(1);
    expect(side.size).toBe(256);
    expect(side.seed).toBe(1);
  }, 120_000);

  it("export follows a non-square view: size is the short side, the long side follows the aspect, the sidecar says so", async () => {
    const out = tmp();
    await run(path.join(ROOT, "test/pages/export-tall"), out, 192);
    expect(jpegSize(read(out, "tall_color.jpg"))).toEqual({ w: 192, h: 288 });
    expect(pngSize(read(out, "tall_normal.png"))).toEqual({ w: 192, h: 288 });
    expect(pngSize(read(out, "tall_rough.png"))).toEqual({ w: 192, h: 288 });
    const side = JSON.parse(read(out, "tall.json").toString()) as Record<string, number>;
    expect(side.size).toBe(192);
    expect(side.aspect).toBe(1.5);
    expect(side.metres).toBe(1);
  }, 120_000);

  it("a swatch that declares a PNG colour picture gets _color.png, a PNG, and the sidecar names it", async () => {
    const out = tmp();
    const r = await run(path.join(ROOT, "test/pages/export-png"), out, 192);
    expect(r.files.map((f) => path.basename(f))).toEqual(["pngcolor_color.png", "pngcolor_normal.png", "pngcolor_rough.png", "pngcolor.json"]);
    const color = read(out, "pngcolor_color.png");
    expect(color.subarray(1, 4).toString()).toBe("PNG");
    expect(pngSize(color)).toEqual({ w: 192, h: 288 });
    const side = JSON.parse(read(out, "pngcolor.json").toString()) as Record<string, unknown>;
    expect(side.color).toBe("png");
    expect(side.aspect).toBe(1.5);
  }, 120_000);

  it("export is deterministic", async () => {
    const a = tmp();
    const b = tmp();
    await run(plain, a, 128, 1);
    await run(plain, b, 128, 1);
    for (const f of ["plain_color.jpg", "plain_normal.png", "plain_rough.png"]) expect(read(a, f).equals(read(b, f)), f).toBe(true);
  }, 120_000);

  it("export ignores the dark scheme", async () => {
    // The page reads the scheme. Mean sRGB colour (0..255) of the whole sheet as the page draws it in each scheme.
    const srgb = (c: number) => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
    const probe = (dark: boolean) =>
      openPage(`${server.url}/swatches/00-plain/index.html`, { width: 640, height: 640, dpr: 1, seed: 1, dark }).then(async (h) => {
        try {
          const m = await h.hook<number[]>(`(() => { const a = window.__paint.exportMaps(64).albedo; const s = [0, 0, 0]; for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) s[c] += a[i + c]; return s.map((v) => v / (a.length / 4)); })()`);
          return m.map(srgb);
        } finally {
          await h.close();
        }
      });
    const light = await probe(false);
    const dark = await probe(true);
    const gap = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
    expect(gap(light, dark), "the page must differ between schemes for this test to mean anything").toBeGreaterThan(20);
    const out = tmp();
    await run(plain, out, 128, 1);
    const got = await meanColour(read(out, "plain_color.jpg"));
    expect(gap(got, light)).toBeLessThan(6); // JPEG tolerance
    expect(gap(got, dark)).toBeGreaterThan(gap(got, light) + 15);
  }, 120_000);

  it("export passes --seed to the page", async () => {
    const a = tmp();
    const b = tmp();
    await run(plain, a, 128, 1);
    await run(plain, b, 128, 2);
    expect(read(a, "plain_normal.png").equals(read(b, "plain_normal.png"))).toBe(false);
    expect(read(a, "plain_color.jpg").equals(read(b, "plain_color.jpg"))).toBe(false);
    expect((JSON.parse(read(a, "plain.json").toString()) as { seed: number }).seed).toBe(1);
    expect((JSON.parse(read(b, "plain.json").toString()) as { seed: number }).seed).toBe(2);
  }, 120_000);

  it("export puts the sheet's top at the picture's top", async () => {
    const out = tmp();
    await run(path.join(ROOT, "test/pages/export-flip"), out, 128);
    const jpg = read(out, "flip_color.jpg").toString("base64");
    const h = await openPage("about:blank", { width: 200, height: 200, dpr: 1 });
    try {
      const [top, bottom] = await h.hook<[number, number]>(`(async () => {
        const img = new Image(); img.src = "data:image/jpeg;base64,${jpg}"; await img.decode();
        const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
        const g = c.getContext("2d"); g.drawImage(img, 0, 0);
        const lum = (y) => { const d = g.getImageData(0, y, c.width, 1).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4 * 3); };
        return [lum(2), lum(c.height - 3)];
      })()`);
      // The fixture's ink is v: ink (dark) where v is 1, ground (light) where v is 0.
      expect(top).toBeLessThan(bottom - 40);
    } finally {
      await h.close();
    }
  }, 120_000);

  it("export surfaces the engine refusal without a stack", async () => {
    await expect(exportSwatch(path.join(ROOT, "test/pages/export-flip"), tmp(), { size: 5000, baseUrl: server.url })).rejects.toThrow(/^exportMaps takes a whole size/);
  }, 120_000);
});
