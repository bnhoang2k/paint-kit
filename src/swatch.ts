// `swatch.json`: the contract a swatch page signs. A swatch is a bar built to be exported as a tileable material: a
// sheet of one material under one key light. It is bar-shaped (the gate checks it like a bar) plus a name and
// the tile's real size. `loadSwatch` reads and validates it.
import path from "node:path";
import { readFileSync } from "node:fs";
import { loadBarFile, type BarConfig } from "./bar.ts";

/** The view of a swatch that names none, in CSS pixels: every check and the export read it from here. */
const SWATCH_VIEW = { width: 640, height: 640 };

export type SwatchConfig = BarConfig & {
  view: NonNullable<BarConfig["view"]>;
  /** The export's file stem: lower-case letters, digits and `_`, starting with a letter. */
  name: string;
  /** `metres`: the real length of the tile's short side (its width when square). `repeat`: whether the export promises it tiles (paint's `exportRepeat`). `detailScaleMm`: the size in mm of the finest feature the detail dial adds (a structure's period when it fills its cell, a sparse feature's width otherwise; the detail check reads the swatch at a quarter of it per pixel, so it spans 4 px; notes.md names the source). */
  tile: { metres: number; repeat: boolean; detailScaleMm?: number };
  /**
   * How the export writes the colour picture. Unset: JPEG (`<name>_color.jpg`). `colorFormat: "png"` writes a lossless
   * `<name>_color.png` instead, with `colorFormatReason` saying why (the decision "PNG colour picture only for a non-repeating sheet
   * with text": JPEG blurs hairline strokes of 1 to 2 px). Refused for a swatch whose tile repeats and for a blank reason.
   */
  export?: { colorFormat?: "jpeg" | "png"; colorFormatReason?: string; colorQuality?: number; colorQualityReason?: string };
  /*
   * `colorQuality` (with `colorQualityReason`): the JPEG colour picture's quality for this swatch, in place of the kit's 0.92
   * (JPEG_QUALITY). Only higher, in (0.92, 1.0], only with a reason (a sentence naming the measured export check
   * readings that need it), and only for a JPEG colour picture. A swatch whose colour has sharp edges a few pixels apart (a yarn-dyed
   * plaid) may need it: JPEG at 0.92 smears those edges past the export check's relit-colour limits.
   */
};

/** The refusal for a PNG colour picture on a swatch whose tile repeats. Exported so tests and the planted fault pin it. */
export const COLOR_PNG_REPEATS = "export.colorFormat must not be \"png\" for a swatch whose tile repeats: a PNG colour picture is only for a sheet that does not tile (tile.repeat false), such as a sheet with text";
/** The refusal for a PNG colour picture with no reason. */
export const COLOR_PNG_NO_REASON = "export.colorFormatReason must be a sentence saying why the colour picture is PNG (a blank reason is refused)";

/** Builder number: the colour picture is a JPEG at quality 0.92, high enough that its blocks do not show on a smooth material. */
export const JPEG_QUALITY = 0.92;
/** The refusal for a colour quality outside (0.92, 1.0]: the kit's default is 0.92, and a swatch may only raise it. */
export const COLOR_QUALITY_RANGE = `export.colorQuality must be a number over ${JPEG_QUALITY} and at most 1.0 (the kit's JPEG quality is ${JPEG_QUALITY}; a swatch may only raise it)`;
/** The refusal for a colour quality with no reason. */
export const COLOR_QUALITY_NO_REASON = "export.colorQualityReason must be a sentence saying why this swatch's JPEG needs a higher quality (a blank reason is refused)";
/** The refusal for a colour quality on a PNG colour picture, which has no quality. */
export const COLOR_QUALITY_PNG = "export.colorQuality applies only to a JPEG colour picture; a PNG colour picture is lossless";

export const SWATCH_NAME = /^[a-z][a-z0-9_]*$/;

/** Reads `<dir>/swatch.json`. Throws an Error naming the first field that is wrong, as `loadBar` does. */
export function loadSwatch(dir: string): SwatchConfig {
  const file = path.join(dir, "swatch.json");
  const bar = loadBarFile(file);
  const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  const bad = (field: string, want: string): never => {
    throw new Error(`swatch.json: ${field} must be ${want} (${file})`);
  };
  if (typeof raw.name !== "string" || !SWATCH_NAME.test(raw.name)) bad("name", "lower-case letters, digits and _, starting with a letter");
  const tile = raw.tile as Record<string, unknown> | undefined;
  if (typeof tile !== "object" || tile === null || Array.isArray(tile)) return bad("tile", "{ metres, repeat }");
  if (typeof tile.metres !== "number" || !Number.isFinite(tile.metres) || tile.metres <= 0) bad("tile.metres", "a number over 0 (the tile's width in metres)");
  if (typeof tile.repeat !== "boolean") bad("tile.repeat", "true or false");
  const scale = tile.detailScaleMm;
  if (scale !== undefined && (typeof scale !== "number" || !Number.isFinite(scale) || scale <= 0)) bad("tile.detailScaleMm", "a number over 0 (the size in mm of the finest structure the detail dial adds)");
  if (tile.repeat === true && bar.view !== undefined && bar.view.width !== bar.view.height) {
    bad("tile.repeat", `false for a swatch whose view is not square (${bar.view.width} x ${bar.view.height}): a tile that repeats is square, and a non-square repeating swatch is not built yet`);
  }
  const ex = raw.export;
  let exportOpt: SwatchConfig["export"];
  if (ex !== undefined) {
    if (typeof ex !== "object" || ex === null || Array.isArray(ex)) return bad("export", "{ colorFormat, colorFormatReason } or { colorQuality, colorQualityReason }");
    const e = ex as Record<string, unknown>;
    if (e.colorFormat === undefined && e.colorQuality === undefined) bad("export", "{ colorFormat, colorFormatReason } or { colorQuality, colorQualityReason }");
    if (e.colorFormat !== undefined && e.colorFormat !== "jpeg" && e.colorFormat !== "png") bad("export.colorFormat", '"jpeg" or "png"');
    if (e.colorFormat === "png") {
      if (tile.repeat === true) throw new Error(`swatch.json: ${COLOR_PNG_REPEATS} (${file})`);
      if (typeof e.colorFormatReason !== "string" || e.colorFormatReason.trim() === "") throw new Error(`swatch.json: ${COLOR_PNG_NO_REASON} (${file})`);
    }
    if (e.colorQuality !== undefined) {
      if (e.colorFormat === "png") throw new Error(`swatch.json: ${COLOR_QUALITY_PNG} (${file})`);
      const q = e.colorQuality;
      if (typeof q !== "number" || !Number.isFinite(q) || !(q > JPEG_QUALITY && q <= 1)) throw new Error(`swatch.json: ${COLOR_QUALITY_RANGE}, got ${JSON.stringify(q)} (${file})`);
      if (typeof e.colorQualityReason !== "string" || e.colorQualityReason.trim() === "") throw new Error(`swatch.json: ${COLOR_QUALITY_NO_REASON} (${file})`);
    }
    exportOpt = {
      ...(e.colorFormat === undefined ? {} : { colorFormat: e.colorFormat as "jpeg" | "png" }),
      ...(typeof e.colorFormatReason === "string" ? { colorFormatReason: e.colorFormatReason } : {}),
      ...(e.colorQuality === undefined ? {} : { colorQuality: e.colorQuality as number, colorQualityReason: e.colorQualityReason as string }),
    };
  }
  return {
    ...bar,
    view: bar.view ?? SWATCH_VIEW,
    name: raw.name as string,
    tile: { metres: tile.metres as number, repeat: tile.repeat as boolean, ...(scale === undefined ? {} : { detailScaleMm: scale as number }) },
    ...(exportOpt === undefined ? {} : { export: exportOpt }),
  };
}
