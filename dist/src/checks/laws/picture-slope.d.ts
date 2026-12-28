import type { Ctx } from "./ctx.ts";
/** The export size the slope is read at: 32 x 32 texels, a read of the whole tile (the pictures are 64 x 64 or larger; builder: a coarse grid is enough for an rms). */
export declare const PICTURE_RELIEF: {
    readonly size: 32;
};
/** The rms slope of an RGBA normal picture (xyz in -1..1, rows of 4). NaN for none. */
export declare function rmsTilt(normal: ArrayLike<number>): number;
/**
 * The page's picture relief: the rms slope, `null` when the page has a picture material the export cannot read (no float
 * render targets, or a field that does not repeat without `exportRepeat: false`), `undefined` when it has none.
 */
export declare function readPictureSlope(c: Ctx): Promise<number | null | undefined>;
