// The export pass (Phase 5 Task 2): the material as three pictures, colour, normal and roughness, with no light in them, so
// three.js lights them itself. This file is the plain-data side: the named errors, the channel encodings and the checks that
// run before anything is drawn. The pass itself is shade.ts (`shadeSource`'s "export" variant, `ShadeInput.exportChannel`);
// paint.ts wires both to the hook member `__paint.exportMaps`, and `setReduced` draws the reduced model beside it.

/**
 * The three pictures one export gives: RGBA32F, `width` x `height`, rows bottom to top as the GL target holds them. `size` is the
 * short side in px (`min(width, height)`; the whole side of a square set).
 */
export type ExportMaps = { size: number; width: number; height: number; albedo: Float32Array; normal: Float32Array; rough: Float32Array };

/** The longest side one export may have, in px (builder: a float RGBA target of 8192 x 4096 is 0.5 GB, the most a device is asked for). */
export const EXPORT_MAX_LONG = 8192;

/** The materials three.js's standard material cannot show (spec: foil, film, glass, water). */
const UNSUPPORTED = new Set(["foil", "film", "glass", "water"]);

/** The message for a slot whose material the export cannot carry. */
export const EXPORT_UNSUPPORTED = (slot: number, material: string): string =>
  `paint-kit: exportMaps cannot export slot ${slot}, materials.${material}: three.js's standard material cannot show it`;

/** The message for a field that does not repeat across a tile. */
export const EXPORT_NOT_TILED = (field: string): string =>
  `paint-kit: exportMaps needs a field that repeats across a tile, and fields.${field} does not (set tiles: true on a shape built on pkTileNoise or pkTileFbm), or paint with exportRepeat: false`;

/** The message when the device has no float render targets. */
export const EXPORT_NEEDS_FLOAT = "paint-kit: exportMaps needs float render targets, which this device does not have";

/** A normal's picture encoding: xyz in -1..1 to 0..1, +Y up (the tangent frame's green channel points up). */
export function encodeNormal(n: [number, number, number]): [number, number, number] {
  return [n[0] * 0.5 + 0.5, n[1] * 0.5 + 0.5, n[2] * 0.5 + 0.5];
}

/** The sRGB transfer curve, linear 0..1 to encoded 0..1 (the colour picture's file encoding). */
export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/**
 * The pictures' pixel size for a swatch: the view's aspect decides the pictures' aspect (spec section 7: a swatch frames its whole
 * sheet at the sheet's aspect, so the view is the sheet). `size` is the short side in px; the long side is round(size x aspect), where
 * aspect = long side of the view over its short side. The pictures follow the view's orientation (a tall view gives tall pictures).
 * A square view gives size x size, as before.
 */
export function exportDims(size: number, view: { width: number; height: number }): { width: number; height: number; aspect: number } {
  const aspect = Math.max(view.width, view.height) / Math.min(view.width, view.height);
  const long = Math.round(size * aspect);
  return view.width >= view.height ? { width: long, height: size, aspect } : { width: size, height: long, aspect };
}

/** The message for a picture that is not square on a paint that repeats. */
export const EXPORT_NOT_SQUARE = (width: number, height: number): string =>
  `paint-kit: exportMaps cannot export a ${width} x ${height} picture that repeats: a tile that repeats is square (paint with exportRepeat: false for a sheet that does not tile)`;

/**
 * Stops the export before any draw: a size that is no picture, a material that cannot be shown, a field that cannot repeat.
 * The short side is a whole number from 1 to 4096 and the long side at most `EXPORT_MAX_LONG`; a picture that repeats is square.
 */
export function checkExport(width: number, materials: readonly { id: string }[], fields: readonly { kind: string; tiles?: boolean }[], repeat: boolean, height: number = width): void {
  const short = Math.min(width, height);
  if (!Number.isInteger(width) || !Number.isInteger(height) || short < 1 || short > 4096) throw new RangeError(`paint-kit: exportMaps takes a whole size from 1 to 4096, got ${short}`);
  if (Math.max(width, height) > EXPORT_MAX_LONG) throw new RangeError(`paint-kit: exportMaps takes a long side of at most ${EXPORT_MAX_LONG}, got ${Math.max(width, height)}`);
  if (repeat && width !== height) throw new Error(EXPORT_NOT_SQUARE(width, height));
  materials.forEach((m, i) => {
    if (UNSUPPORTED.has(m.id)) throw new Error(EXPORT_UNSUPPORTED(i, m.id));
  });
  if (repeat) {
    const bad = fields.find((f) => f.tiles !== true);
    if (bad) throw new Error(EXPORT_NOT_TILED(bad.kind));
  }
}
