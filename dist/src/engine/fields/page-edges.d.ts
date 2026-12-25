import type { Field } from "../types.ts";
export type PageEdgesOptions = {
    /** Leaves (visible ridges) per tile: a whole number, at least 2 (160 on a 6 cm tile is 0.375 mm a leaf). */
    leaves: number;
};
/** The field's fixed look numbers (each has its row in swatches/pages/notes.md, "builder" with its reason). Lengths in tiles (1 tile is the swatch's width, 6 cm). */
export declare const PAGE_EDGES_LOOK: {
    /** The tallest a leaf stands, in tiles (0.0045 of 6 cm is 0.27 mm). */
    readonly leafHeight: 0.0045;
    /** A leaf's protrusion is this share of leafHeight at least (a seeded number takes it up to 1). */
    readonly protrudeMin: 0.35;
    /** A leaf's gap is a seeded share of its pitch, between these. */
    readonly gapMin: 0.12;
    readonly gapMax: 0.4;
    /** The cross-section's sharpness: height = 1 - |2u - 1|^profilePower across the ridge (2: a soft rounded ridge, mean 1 - 1/3 = 2/3; the owner's decision of 2026-12-04, rounder ridges). */
    readonly profilePower: 2;
    readonly profileMean: number;
    /** Along each leaf, a tiling noise with this many cells per tile (whole) lifts or lowers it by up to this share. */
    readonly alongCells: 6;
    readonly alongShare: 0.25;
    /** Paper-fibre roughness, the detail dial's fine structure: a tiling noise with this many cells per tile each way (whole; 1200 on 6 cm is 0.05 mm), height at detail 1 in tiles (0.0003 of 6 cm is 0.018 mm). A bump finer than about 2 px fades out. */
    readonly fibreCells: 1200;
    readonly fibreHeight: 0.0003;
    readonly fadeFrom: 0.35;
    readonly fadeTo: 0.5;
    /** Anti-alias box width along the leaf coordinate, in pixels: the kit's rule (no transition drawn narrower than a pixel is above Nyquist), builder, standing for Nyquist. */
    readonly aaPx: 1;
    /** Ink coverage: toneInk scales a seeded leaf share (toneLeaf) plus a gap share (toneGap), 0..1 each. */
    readonly toneInk: 0.5;
    readonly toneLeaf: 0.5;
    readonly toneGap: 0.5;
};
/** The field's fragment code (`field(uv, q)`), with every `PAGE_EDGES_LOOK` number written in. Exported so a planted-fault page can copy it. */
export declare function pageEdgesGlsl(opts: PageEdgesOptions): string;
export declare function pageEdges(opts: PageEdgesOptions): Field;
