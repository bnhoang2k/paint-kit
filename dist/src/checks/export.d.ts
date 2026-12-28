import { type Rgba } from "./harness.ts";
import type { Applies, CheckOpts, CheckResult, Target } from "./types.ts";
/**
 * Builder number: the largest picture the check exports, on its SHORT side (as `--size` counts it), so a big view costs a 1024 px export,
 * not the view's size. On the short side, so a non-square swatch whose short side is the shipped `--size` (1024 x 1325, a US letter) is
 * compared 1:1 with the pictures that ship; a square view reads the same either way.
 */
export declare const CHECK_MAX_SIZE = 1024;
export declare const applies: Applies;
/**
 * The size of the pictures the check exports for a view: 1:1 with the view (the short side `size` is the view's own, so the long side
 * is the view's too) up to `CHECK_MAX_SIZE` on the short side, as `--size` counts it, else the short side is `CHECK_MAX_SIZE` and the
 * long side follows at the view's aspect. `border`: the frame px left out of the compare when the pictures are smaller than the view
 * (0 for 1:1).
 */
export declare function checkPictureSize(view: {
    width: number;
    height: number;
}): {
    size: number;
    dims: {
        width: number;
        height: number;
        aspect: number;
    };
    border: number;
};
/** The mean of the largest tenth of `v` (at least one value); NaN for none. */
export declare function worstTenth(v: ArrayLike<number>): number;
/**
 * The per-pixel OKLab distance x 100 between two same-size frames, over the pixels `border` px or more from every edge:
 * `mean`, `worstTenth` and the pixel count. A frame size mismatch throws.
 */
export declare function frameDistance(a: Rgba, b: Rgba, border?: number): {
    mean: number;
    worstTenth: number;
    px: number;
};
/** The largest absolute difference of two same-size RGBA byte pictures over R, G and B (8-bit levels). */
export declare function maxAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number;
/**
 * The periodicity reading's body, as source: one function for the page (it runs on the raw floats, which are too big to pass out) and
 * for the unit tests (`periodicityOf` below is this source). `a` is the unshifted picture and `b` the picture drawn with the domain
 * shifted by half a tile, both as 8-bit levels, `n` x `n` x 3 (row-major, three channels per pixel). For a tile, b[x, y] =
 * a[(x + n/2) % n, (y + n/2) % n]. It returns the largest mean over one column or one row of |b - rolled a| summed over the channels,
 * and where it is.
 */
export declare const PERIODICITY_SRC = "\n  const h = Math.floor(n / 2);\n  const col = new Float64Array(n), row = new Float64Array(n);\n  for (let y = 0; y < n; y++) {\n    const ry = (y + h) % n;\n    for (let x = 0; x < n; x++) {\n      const rx = (x + h) % n, i = (y * n + x) * 3, j = (ry * n + rx) * 3;\n      const d = Math.abs(b[i] - a[j]) + Math.abs(b[i + 1] - a[j + 1]) + Math.abs(b[i + 2] - a[j + 2]);\n      col[x] += d;\n      row[y] += d;\n    }\n  }\n  let level = 0, axis = \"x\", at = 0;\n  for (let k = 0; k < n; k++) {\n    if (col[k] / n > level) { level = col[k] / n; axis = \"x\"; at = k; }\n    if (row[k] / n > level) { level = row[k] / n; axis = \"y\"; at = k; }\n  }\n  if (!n || col.some(Number.isNaN)) level = NaN; // no picture, or a level that is not a number: neither is a tile\n  return { level, axis, at };\n";
export type SeamReading = {
    level: number;
    axis: "x" | "y";
    at: number;
};
export declare const periodicityOf: (a: ArrayLike<number>, b: ArrayLike<number>, n: number) => SeamReading;
/** The three pictures, by the name their thresholds and measured keys carry (`export.seam.color`). */
export declare const SEAM_PICTURES: readonly ["color", "normal", "rough"];
export type SeamPicture = (typeof SEAM_PICTURES)[number];
/** Thrown when the swatch uses something the relit page cannot rebuild: the check is PARTIAL, with this text as its line. */
export declare class ExportPartial extends Error {
}
export type ExportReading = {
    meanDE: number;
    worstTenthDE: number;
    /** Null when the swatch has no key light to move. */
    keyDrift: number | null;
    /** One reading per picture; null when `tile.repeat` is false (the swatch does not promise a tile). */
    seams: {
        name: SeamPicture;
        reading: SeamReading;
    }[] | null;
    /** The `relight` relief law read on the relit page (a plain-paint swatch: `plainSlopeRelief`). */
    relief: {
        status: string;
        line: string;
        measured: Record<string, number>;
    };
    /** The live swatch's plain-paint reasons, or null when it is not plain: the picture-slope floor is then skipped (it fails if reached). */
    plain: string[] | null;
    size: number;
    border: number;
    px: number;
    positions: number;
};
/**
 * Reads everything the check judges, with no threshold in use (scripts/measure.mjs reads the same numbers). Throws
 * `ExportPartial` when the swatch uses a camera or a light the relit page cannot rebuild, and the export's own error text
 * when the export refuses the swatch (the gate turns a throw into a partial).
 */
export declare function readExport(target: Target, opts: CheckOpts): Promise<ExportReading>;
/**
 * The relief reading of a plain-paint swatch (`materials.matte({ plain })`): the picture-slope floor is skipped, with the reason on the line,
 * and the swatch fails if its picture slope reaches the floor ("claims plain but has structure"). Partial when the slope was not read. Pure.
 */
export declare function plainSlopeRelief(read: {
    status: string;
    line: string;
    measured: Record<string, number>;
}, limit: number, reasons: readonly string[]): {
    status: "pass" | "fail" | "partial";
    line: string;
    measured: Record<string, number>;
};
/** The limits as `check` reads them: the seam limit is one per picture. */
export type ExportLimits = {
    meanDE: number;
    worstTenthDE: number;
    keyDrift: number;
    seam: Record<SeamPicture, number>;
};
/** The verdict on a reading: the lines of what failed, or the pass line. Pure, so a unit test can plant a reading. */
export declare function exportVerdict(r: ExportReading, lim: ExportLimits): CheckResult;
/** The `export` check: reads the swatch (`readExport`) and judges it against its thresholds. PARTIAL when the relit page cannot rebuild the swatch. */
export declare function check(target: Target, opts: CheckOpts): Promise<CheckResult>;
