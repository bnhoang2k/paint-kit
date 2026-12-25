// `paint-kit export`: a swatch as an unlit, tileable picture set that three.js lights itself. It opens the swatch page in
// the light scheme, reads `__paint.exportMaps`, encodes the three maps in the page (so every run uses the same Chromium
// JPEG and PNG encoders), and writes `<name>_color.jpg`, `<name>_normal.png`, `<name>_rough.png` and `<name>.json`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { UsageError, resolveTarget, servedRootFor } from "./gate.ts";
import { openPage } from "./harness.ts";
import { EXPORT_NOT_SQUARE, exportDims } from "../engine/export.ts";
import { KEY_KINDS } from "./relight.ts";
import { REPO_ROOT } from "./root.ts";
import { serveRoot } from "./serve.ts";
import type { SwatchConfig } from "../swatch.ts";

export { exportDims };
export const EXPORT_MIN_SIZE = 64;
export const EXPORT_MAX_SIZE = 4096;
// Builder number: a tile big enough for a close-up on a wall, small enough to encode in a few seconds.
export const EXPORT_DEFAULT_SIZE = 1024;
// Builder number: the colour picture is a JPEG at quality 0.92, high enough that its blocks do not show on a smooth material.
const JPEG_QUALITY = 0.92;

/**
 * The colour picture's file: JPEG by default, PNG when the swatch declares `export.colorFormat: "png"` (swatch.ts; only a sheet that does
 * not tile, with a reason). `ext` is the file's extension and `type` the encoder's media type.
 */
/** The colour picture's JPEG quality: the kit's 0.92, or the higher quality a swatch declares with a reason (swatch.json `export.colorQuality`, swatch.ts). */
export function colorQualityOf(s: Pick<SwatchConfig, "export">): number {
  return s.export?.colorQuality ?? JPEG_QUALITY;
}

export function colorFileOf(s: Pick<SwatchConfig, "export">): { ext: "jpg" | "png"; type: "image/jpeg" | "image/png" } {
  return s.export?.colorFormat === "png" ? { ext: "png", type: "image/png" } : { ext: "jpg", type: "image/jpeg" };
}

/** `--size`: a whole number from 64 to 4096, else a usage error that names the range. */
export function sizeOf(v: string): number {
  const n = Number(v);
  if (v.trim() === "" || !Number.isInteger(n) || n < EXPORT_MIN_SIZE || n > EXPORT_MAX_SIZE) {
    throw new UsageError(`--size takes a whole number from ${EXPORT_MIN_SIZE} to ${EXPORT_MAX_SIZE}; got "${v}"`);
  }
  return n;
}

/** `--seed`: a whole number, else a usage error. */
export function seedOf(v: string): number {
  const n = Number(v);
  if (v.trim() === "" || !Number.isInteger(n)) throw new UsageError(`--seed takes a whole number; got "${v}"`);
  return n;
}

/**
 * The sidecar: only what a loader needs. No path, and no folder name above the swatch, so the files are safe to publish.
 * `metres` is the short side's real length, `size` the short side's pixels, and `aspect` the long side over the short one
 * (1 for a square tile; the pictures' other side is round(size x aspect) px, `exportDims`).
 */
export function sidecarOf(s: SwatchConfig, seed: number, size: number, kit: string): Record<string, unknown> {
  const view = s.view ?? { width: 640, height: 640 };
  // `color` only when the colour picture is not the default JPEG, so a JPEG swatch's sidecar is as it was.
  const color = colorFileOf(s).ext === "png" ? { color: "png" } : {};
  return { name: s.name, metres: s.tile.metres, repeat: s.tile.repeat, seed, size, aspect: exportDims(size, view).aspect, ...color, kit };
}

/** The kit's own `package.json` version, for the sidecar. */
const kitVersion = (): string => (JSON.parse(readFileSync(path.join(REPO_ROOT, "package.json"), "utf8")) as { version: string }).version;

/**
 * `moveKey`: move the swatch's first key (or sun) light to its second test position (`moveLight(i, 1)`) before the export,
 * so the export check can ask whether the colour picture follows the light. Unset: the light as the page declares it.
 */
export type ExportOpts = { size?: number; seed?: number; baseUrl?: string; kit?: string; moveKey?: boolean; detail?: number };

/** Runs in the page before the export: the first key or sun light goes to its second test position. */
const MOVE_KEY = `(() => { const i = __paint.lights().findIndex((l) => ${JSON.stringify(KEY_KINDS)}.includes(l.id)); if (i >= 0) __paint.moveLight(i, 1); })()`;

/** Runs in the page. Encodes the maps top row first (a picture's top is the sheet's top, v = 1; GL row 0 is the bottom). */
const ENCODE = (width: number, height: number, quality: number, colorType: "image/jpeg" | "image/png" = "image/jpeg") => `(async () => {
  const m = window.__paint.exportMaps(${width}, ${height});
  const W = m.width, H = m.height;
  const srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055); // linearToSrgb, src/engine/export.ts
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  const encode = async (kind, type, q) => {
    const px = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) {
      const src = (H - 1 - y) * W * 4;
      for (let x = 0; x < W; x++) {
        const i = src + x * 4, o = (y * W + x) * 4;
        if (kind === "albedo") { px[o] = byte(srgb(m.albedo[i])); px[o + 1] = byte(srgb(m.albedo[i + 1])); px[o + 2] = byte(srgb(m.albedo[i + 2])); }
        else if (kind === "normal") { px[o] = byte(m.normal[i] * 0.5 + 0.5); px[o + 1] = byte(m.normal[i + 1] * 0.5 + 0.5); px[o + 2] = byte(m.normal[i + 2] * 0.5 + 0.5); }
        else { const r = byte(m.rough[i]); px[o] = r; px[o + 1] = r; px[o + 2] = r; } // three.js reads roughness from green
        px[o + 3] = 255;
      }
    }
    const c = new OffscreenCanvas(W, H);
    c.getContext("2d").putImageData(new ImageData(px, W, H), 0, 0);
    const blob = await c.convertToBlob(q === undefined ? { type } : { type, quality: q });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  return { size: m.size, color: await encode("albedo", "${colorType}", ${colorType === "image/png" ? "undefined" : quality}), normal: await encode("normal", "image/png"), rough: await encode("rough", "image/png") };
})()`;

/** Writes the four files into `out` (created if missing, files overwritten) and returns their paths. */
export async function exportSwatch(targetArg: string, out: string, opts: ExportOpts = {}): Promise<{ files: string[] }> {
  const size = opts.size ?? EXPORT_DEFAULT_SIZE;
  const server = opts.baseUrl === undefined ? await serveRoot(servedRootFor(targetArg)) : undefined;
  try {
    const target = resolveTarget(targetArg, { control: false }, opts.baseUrl ?? server!.url);
    const swatch = target.swatch;
    if (swatch === undefined) throw new UsageError(`export: ${targetArg} has no swatch.json, so it is not a swatch`);
    const seed = opts.seed ?? swatch.seeds[0]!;
    const view = swatch.view ?? { width: 640, height: 640 };
    const dims = exportDims(size, view);
    if (swatch.tile.repeat && dims.width !== dims.height) throw new Error(EXPORT_NOT_SQUARE(dims.width, dims.height).replace(/^paint-kit: /, ""));
    // The light scheme, whatever the caller's context: the export holds no light, but a page may read the scheme for its palette.
    const h = await openPage(target.url, { width: view.width, height: view.height, dpr: 1, seed, detail: opts.detail ?? swatch.detail, dark: false });
    try {
      let r: { size: number; color: string; normal: string; rough: string };
      try {
        if (opts.moveKey === true) await h.hook(MOVE_KEY);
        r = await h.hook(ENCODE(dims.width, dims.height, colorQualityOf(swatch), colorFileOf(swatch).type));
      } catch (e) {
        // Playwright wraps the page's error text; the kit's own refusals already start with "paint-kit:".
        const msg = (e as Error).message;
        const own = /paint-kit: [^\n]*/.exec(msg);
        throw new Error(own ? own[0].replace(/^paint-kit: /, "") : (msg.split("\n")[0] ?? msg));
      }
      const dir = path.resolve(out);
      mkdirSync(dir, { recursive: true });
      const files = [`${swatch.name}_color.${colorFileOf(swatch).ext}`, `${swatch.name}_normal.png`, `${swatch.name}_rough.png`, `${swatch.name}.json`].map((f) => path.join(dir, f));
      writeFileSync(files[0]!, Buffer.from(r.color, "base64"));
      writeFileSync(files[1]!, Buffer.from(r.normal, "base64"));
      writeFileSync(files[2]!, Buffer.from(r.rough, "base64"));
      writeFileSync(files[3]!, `${JSON.stringify(sidecarOf(swatch, seed, r.size, opts.kit ?? kitVersion()), null, 2)}\n`);
      return { files };
    } finally {
      await h.close();
    }
  } finally {
    await server?.close();
  }
}
