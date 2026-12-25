import { exportDims } from "../engine/export.ts";
import type { SwatchConfig } from "../swatch.ts";
export { exportDims };
export declare const EXPORT_MIN_SIZE = 64;
export declare const EXPORT_MAX_SIZE = 4096;
export declare const EXPORT_DEFAULT_SIZE = 1024;
/**
 * The colour picture's file: JPEG by default, PNG when the swatch declares `export.colorFormat: "png"` (swatch.ts; only a sheet that does
 * not tile, with a reason). `ext` is the file's extension and `type` the encoder's media type.
 */
/** The colour picture's JPEG quality: the kit's 0.92, or the higher quality a swatch declares with a reason (swatch.json `export.colorQuality`, swatch.ts). */
export declare function colorQualityOf(s: Pick<SwatchConfig, "export">): number;
export declare function colorFileOf(s: Pick<SwatchConfig, "export">): {
    ext: "jpg" | "png";
    type: "image/jpeg" | "image/png";
};
/** `--size`: a whole number from 64 to 4096, else a usage error that names the range. */
export declare function sizeOf(v: string): number;
/** `--seed`: a whole number, else a usage error. */
export declare function seedOf(v: string): number;
/**
 * The sidecar: only what a loader needs. No path, and no folder name above the swatch, so the files are safe to publish.
 * `metres` is the short side's real length, `size` the short side's pixels, and `aspect` the long side over the short one
 * (1 for a square tile; the pictures' other side is round(size x aspect) px, `exportDims`).
 */
export declare function sidecarOf(s: SwatchConfig, seed: number, size: number, kit: string): Record<string, unknown>;
/**
 * `moveKey`: move the swatch's first key (or sun) light to its second test position (`moveLight(i, 1)`) before the export,
 * so the export check can ask whether the colour picture follows the light. Unset: the light as the page declares it.
 */
export type ExportOpts = {
    size?: number;
    seed?: number;
    baseUrl?: string;
    kit?: string;
    moveKey?: boolean;
    detail?: number;
};
/** Writes the four files into `out` (created if missing, files overwritten) and returns their paths. */
export declare function exportSwatch(targetArg: string, out: string, opts?: ExportOpts): Promise<{
    files: string[];
}>;
