import type { Field } from "../types.ts";
export type WoodOptions = {
    /** Growth rings per tile at the mean ring width (the mean width is 1 / rings of a tile); at least 1. */
    rings: number;
    /** How far the cut climbs through the rings along the board, 0 (straight lines, no arches) to 1 (the full runout, `WOOD_LOOK.runout`). */
    figure: number;
    /** How many pores, 0 (none) to 1 (open-grained, as oak). */
    pores: number;
};
/** The field's fixed look numbers (each has its row in swatches/wood/notes.md, cited or "builder"). Lengths in tiles (1 tile is the swatch's width). */
export declare const WOOD_LOOK: {
    /** Boards glued across one tile (whole). */
    readonly boards: 2;
    /** The pith line's place across its board: the board's middle plus up to this share of the board either side. */
    readonly pithSpread: 0.22;
    /** The cut's distance from the pith, in tiles, from the first number to the second (seeded per board). */
    readonly depth: readonly [0.25, 0.5];
    /** Rings the cut climbs per tile along the grain at figure 1 (seeded per board, rounded to a whole number so the board tiles). */
    readonly runout: readonly [2, 4];
    /**
     * The climb is uneven along the board (the log's taper): v is replaced by v + sum of a_n sin(2 pi (n v + phase_n)) / (2 pi n) for
     * n = 1 to `climbHarmonics`, with seeded weights a_n (squared hashes, so a few lead) that sum to `climbWobble` (under 1, so the climb never stops: no closed loop) and
     * seeded phases, per board. The arch tips bunch and spread, and arches broaden where the climb slows.
     */
    readonly climbWobble: 0.8;
    readonly climbHarmonics: 8;
    /**
     * The pith line wanders across its board along the grain (the log's crook): pith + sum of p_n sin(2 pi (n v + phase_n)) for n = 1, 2,
     * seeded weights summing to this many tiles, per board. The tips wander sideways and the arches lean (no closed loop: header).
     */
    readonly pithWander: 0.012;
    /** Eccentric growth: the radius gains up to this share of X on one side of the pith (seeded per board), so the two sides differ. */
    readonly eccentric: 0.15;
    /**
     * Uneven ring widths: year = rho + widthShift x widthCell x a smooth noise of rho / widthCell (a value noise; widthShift x 1.5 must
     * stay under 1 so year never turns back). A ring is w / (1 +- 1.5 widthShift) / (1 +- eccentric) wide: at 240 rings per 0.6 m tile,
     * 2.5 / 1.405 / 1.15 = 1.55 mm to 2.5 / 0.595 / 0.85 = 4.94 mm, inside 1 to 5 mm.
     */
    readonly widthShift: 0.27;
    readonly widthCell: 1.6;
    /** The earlywood band's radial width, in tiles, and the band's share of a ring kept between these two numbers. */
    readonly earlywood: 0.001;
    readonly earlyShare: readonly [0.12, 0.65];
    /** The band's edges, in rings: no softer than this, and never sharper than one pixel's footprint. Both edges alike, so the band never reads as a lit bevel. */
    readonly edge: 0.02;
    /** A ring finer than this many rings per pixel starts to fade to its average colour, and is fully faded at the second number (2 px is 0.5 rings per px). */
    readonly fadeFrom: 0.3;
    readonly fadeTo: 0.5;
    /** Each ring's darkness varies: strengthMin + strengthRange x a smooth noise of the year, cells of this many rings. */
    readonly strengthMin: 0.75;
    readonly strengthRange: 0.5;
    readonly strengthCell: 3;
    /** Ink of the earlywood band at full strength, a pore at full detail, the broad blotch, the mineral streak, the fibres at detail 1. */
    readonly earlyInk: 0.32;
    readonly poreInk: 0.4;
    readonly blotchInk: 0.07;
    readonly streakInk: 0.05;
    readonly fibreInk: 0.04;
    /** Blotch lattice cells per tile (whole, both ways) and octaves; streak lattice cells across and along. */
    readonly blotchCells: 2;
    readonly blotchOctaves: 3;
    readonly streakCells: readonly [40, 3];
    /**
     * An oak earlywood vessel's width, in tiles (290 um on the 0.6 m tile: the Hamburg wood atlas's mean tangential vessel diameter,
     * 130-290-420 um). Each vessel is a line this wide, and a pixel prints the share of its footprint the line covers, so the pores'
     * mean ink does not depend on the resolution: a dash drawn a pixel wide at full ink would be a vessel several times too wide.
     */
    readonly vessel: number;
    /** Pore lattice: cells across and along one tile (whole); one vessel per cell, its line placed within the cell's middle `poreJitter` share. */
    readonly poreCells: readonly [300, 100];
    readonly poreJitter: 0.5;
    /** A pore is the pore noise over a threshold: poreThreshold - poreSlope x pores x detail, soft over poreWidth (the noise is about -1..1). */
    readonly poreThreshold: 0.75;
    readonly poreSlope: 0.75;
    readonly poreWidth: 0.12;
    /** Heights, short-side units (1 is one tile): the latewood's step, a pore's dip, the fibre ripple at detail 1. */
    readonly ringHeight: 0.0001;
    readonly poreHeight: 0.0005;
    readonly fibreHeight: 0.0001;
    /** Fibre lattice: cells across one tile, along it. */
    readonly fibreCells: readonly [192, 12];
};
/** A GLSL float literal: always has a decimal point (a whole value would otherwise read as an int), never an exponent. */
export declare function glFloat(x: number): string;
/** The field's fragment code (`field(uv, q)`), with every `WOOD_LOOK` number written in. Exported so a planted-fault page can copy it. */
export declare function woodGlsl(): string;
export declare function wood(opts: WoodOptions): Field;
