import type { Field } from "../types.ts";
export type PlasterOptions = {
    /** Lump cells across one tile, a whole number, at least 1: one cell is the lumps' base size. */
    lumps: number;
    /** Trowel-stroke cells across one tile, a whole number, at least 1: one cell holds one stroke (36 on 1.5 m is a stroke about 4 cm across). */
    trowel: number;
};
/** The field's fixed look numbers (each has its row in swatches/plaster/notes.md, "builder" with its reason). Lengths in tiles (1 tile is the swatch's width, 1.5 m). */
export declare const PLASTER_LOOK: {
    /** The lumps' height scale: the fbm (about -0.7..0.7) times this, in tiles (0.0033 of 1.5 m is 4.95 mm). */
    readonly lumpHeight: 0.0033;
    readonly lumpOctaves: 3;
    /** The trowel mask is smoothstep(patchLo, patchHi, fbm); lumps keep (1 - flatten) of their height inside a patch. */
    readonly patchOctaves: 2;
    readonly patchLo: -0.05;
    readonly patchHi: 0.1;
    readonly flatten: 0.75;
    /** A patch sits this proud of the plaster around it, in tiles (0.0002 of 1.5 m is 0.3 mm). */
    readonly patchStep: 0.0002;
    /** Lime-wash mottle, ink coverage: soft cloudy tone shifts at three scales (cells per tile, whole; 1.5 m tile: 50 cm, 17 cm, 5.5 cm), each with its share; the sum is scaled by mottleInk. The page's ink token sits a little off its ground, so full coverage shifts the tone by that much. */
    readonly mottleInk: 0.55;
    readonly mottleCells: readonly [3, 9, 27];
    readonly mottleShare: readonly [0.5, 0.3, 0.2];
    /** Flat-patch lattice: cells per tile (whole). */
    readonly patchCells: 6;
    /** A stroke's ridge: peak height in tiles (0.00055 of 1.5 m is 0.8 mm), the ridge's width scale and the stroke's half length and half width, in stroke cells. */
    readonly ridgeHeight: 0.00055;
    readonly ridgeWidth: 0.12;
    readonly strokeHalfLength: 0.8;
    readonly strokeHalfWidth: 0.5;
    /** The stroke's edge softness, in stroke cells (builder): the smoothstep runs from strokeHalfWidth - this up to strokeHalfWidth across the stroke. */
    readonly strokeEdgeSoft: 0.15;
    /** A stroke's place wanders from its cell's middle by up to this many cells; its ridge strength is ridgeMin + (1 - ridgeMin) x a seeded number. */
    readonly strokeJitter: 0.5;
    readonly ridgeMin: 0.4;
    /** Sand grain at detail 1: cells per tile, height in tiles (0.0002 of 1.5 m is 0.3 mm). A grain finer than about 2 px fades out. */
    readonly grainCells: 1500;
    readonly grainHeight: 0.0002;
    readonly fadeFrom: 0.35;
    readonly fadeTo: 0.5;
};
/** The field's fragment code (`field(uv, q)`), with every `PLASTER_LOOK` number written in. Exported so a planted-fault page can copy it. */
export declare function plasterGlsl(opts: PlasterOptions): string;
export declare function plaster(opts: PlasterOptions): Field;
