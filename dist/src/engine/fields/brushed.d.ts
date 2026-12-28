import type { Field } from "../types.ts";
export type BrushedOptions = {
    /** Brush ridges per tile across the stroke direction (a whole number, at least 1). */
    strokes: number;
    /** The stroke direction in degrees: 0 runs the ridges up the tile (along y), 90 across it (along x). No other angle tiles. */
    angle: 0 | 90;
};
/** The field's fixed look numbers (each has its row in swatches/trim_paint/notes.md, cited or "builder"). Lengths in tiles (1 tile is the swatch's width). */
export declare const BRUSHED_LOOK: {
    /** A ridge's peak height above its trough's middle, in tiles (0.00004 of a 0.5 m tile is 20 um: 40 um peak to valley). */
    readonly ridgeHeight: 0.00004;
    /** The third harmonic's share of the ridge's height, and its seeded phase's place in the ridge. */
    readonly harmonic3: 0.25;
    /** The ridge phase wanders by up to this many cycles (a tiling noise, cells across and along the stroke, whole). The wander's slope must stay under the climb's: checked. */
    readonly wanderCycles: 0.6;
    readonly wanderCells: readonly [12, 6];
    /** The ridge's amplitude is ampMin + (1 - ampMin) x a tiling noise along the stroke (cells across and along, whole). */
    readonly ampMin: 0.2;
    readonly ampCells: readonly [25, 5];
    /** A ridge finer than this many cycles per pixel starts to fade out, and is gone at the second number (0.5 is 2 px per cycle). */
    readonly fadeFrom: 0.35;
    readonly fadeTo: 0.5;
    /** The most of the ground the grain's ghost shows through the paint (ink falls from 1 by up to this), the fine fibres' share at detail 1. */
    readonly ghostInk: 0.1;
    readonly fibreInk: 0.04;
    /** Ghost lattice: cells across the grain and along it (whole); fibre lattice likewise. */
    readonly ghostCells: readonly [160, 4];
    readonly fibreCells: readonly [480, 12];
};
/** The field's fragment code (`field(uv, q)`), with every `BRUSHED_LOOK` number written in. Exported so a planted-fault page can copy it. */
export declare function brushedGlsl(opts: BrushedOptions): string;
export declare function brushed(opts: BrushedOptions): Field;
