/**
 * The three pictures one export gives: RGBA32F, `width` x `height`, rows bottom to top as the GL target holds them. `size` is the
 * short side in px (`min(width, height)`; the whole side of a square set).
 */
export type ExportMaps = {
    size: number;
    width: number;
    height: number;
    albedo: Float32Array;
    normal: Float32Array;
    rough: Float32Array;
};
/** The longest side one export may have, in px (builder: a float RGBA target of 8192 x 4096 is 0.5 GB, the most a device is asked for). */
export declare const EXPORT_MAX_LONG = 8192;
/** The message for a slot whose material the export cannot carry. */
export declare const EXPORT_UNSUPPORTED: (slot: number, material: string) => string;
/** The message for a field that does not repeat across a tile. */
export declare const EXPORT_NOT_TILED: (field: string) => string;
/** The message when the device has no float render targets. */
export declare const EXPORT_NEEDS_FLOAT = "paint-kit: exportMaps needs float render targets, which this device does not have";
/** A normal's picture encoding: xyz in -1..1 to 0..1, +Y up (the tangent frame's green channel points up). */
export declare function encodeNormal(n: [number, number, number]): [number, number, number];
/** The sRGB transfer curve, linear 0..1 to encoded 0..1 (the colour picture's file encoding). */
export declare function linearToSrgb(c: number): number;
/**
 * The pictures' pixel size for a swatch: the view's aspect decides the pictures' aspect (spec section 7: a swatch frames its whole
 * sheet at the sheet's aspect, so the view is the sheet). `size` is the short side in px; the long side is round(size x aspect), where
 * aspect = long side of the view over its short side. The pictures follow the view's orientation (a tall view gives tall pictures).
 * A square view gives size x size, as before.
 */
export declare function exportDims(size: number, view: {
    width: number;
    height: number;
}): {
    width: number;
    height: number;
    aspect: number;
};
/** The message for a picture that is not square on a paint that repeats. */
export declare const EXPORT_NOT_SQUARE: (width: number, height: number) => string;
/**
 * Stops the export before any draw: a size that is no picture, a material that cannot be shown, a field that cannot repeat.
 * The short side is a whole number from 1 to 4096 and the long side at most `EXPORT_MAX_LONG`; a picture that repeats is square.
 */
export declare function checkExport(width: number, materials: readonly {
    id: string;
}[], fields: readonly {
    kind: string;
    tiles?: boolean;
}[], repeat: boolean, height?: number): void;
