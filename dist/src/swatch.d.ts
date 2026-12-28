import { type BarConfig } from "./bar.ts";
export type SwatchConfig = BarConfig & {
    view: NonNullable<BarConfig["view"]>;
    /** The export's file stem: lower-case letters, digits and `_`, starting with a letter. */
    name: string;
    /** `metres`: the real length of the tile's short side (its width when square). `repeat`: whether the export promises it tiles (paint's `exportRepeat`). `detailScaleMm`: the size in mm of the finest feature the detail dial adds (a structure's period when it fills its cell, a sparse feature's width otherwise; the detail check reads the swatch at a quarter of it per pixel, so it spans 4 px; notes.md names the source). */
    tile: {
        metres: number;
        repeat: boolean;
        detailScaleMm?: number;
    };
    /**
     * How the export writes the colour picture. Unset: JPEG (`<name>_color.jpg`). `colorFormat: "png"` writes a lossless
     * `<name>_color.png` instead, with `colorFormatReason` saying why (the decision "PNG colour picture only for a non-repeating sheet
     * with text": JPEG blurs hairline strokes of 1 to 2 px). Refused for a swatch whose tile repeats and for a blank reason.
     */
    export?: {
        colorFormat?: "jpeg" | "png";
        colorFormatReason?: string;
        colorQuality?: number;
        colorQualityReason?: string;
    };
};
/** The refusal for a PNG colour picture on a swatch whose tile repeats. Exported so tests and the planted fault pin it. */
export declare const COLOR_PNG_REPEATS = "export.colorFormat must not be \"png\" for a swatch whose tile repeats: a PNG colour picture is only for a sheet that does not tile (tile.repeat false), such as a sheet with text";
/** The refusal for a PNG colour picture with no reason. */
export declare const COLOR_PNG_NO_REASON = "export.colorFormatReason must be a sentence saying why the colour picture is PNG (a blank reason is refused)";
/** Builder number: the colour picture is a JPEG at quality 0.92, high enough that its blocks do not show on a smooth material. */
export declare const JPEG_QUALITY = 0.92;
/** The refusal for a colour quality outside (0.92, 1.0]: the kit's default is 0.92, and a swatch may only raise it. */
export declare const COLOR_QUALITY_RANGE = "export.colorQuality must be a number over 0.92 and at most 1.0 (the kit's JPEG quality is 0.92; a swatch may only raise it)";
/** The refusal for a colour quality with no reason. */
export declare const COLOR_QUALITY_NO_REASON = "export.colorQualityReason must be a sentence saying why this swatch's JPEG needs a higher quality (a blank reason is refused)";
/** The refusal for a colour quality on a PNG colour picture, which has no quality. */
export declare const COLOR_QUALITY_PNG = "export.colorQuality applies only to a JPEG colour picture; a PNG colour picture is lossless";
export declare const SWATCH_NAME: RegExp;
/** Reads `<dir>/swatch.json`. Throws an Error naming the first field that is wrong, as `loadBar` does. */
export declare function loadSwatch(dir: string): SwatchConfig;
