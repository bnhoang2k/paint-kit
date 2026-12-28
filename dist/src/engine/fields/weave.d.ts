import type { Field } from "../types.ts";
/** A sett: a repeating sequence of yarn colours, as runs of [material slot 0..3, whole thread count of at least 1]. */
export type WeaveSett = ReadonlyArray<readonly [slot: number, threads: number]>;
/** A named yarn: "fine" (the default, `WEAVE_LOOK`, swatches/cloth), "linen" (coarse slubby linen) or "wool" (thick two-ply wool). */
export type WeaveYarnName = "fine" | "linen" | "wool";
export type WeaveOptions = {
    /** Threads per tile in each direction: a whole even number, at least 2 (64 on a 4 cm tile is 16 threads per cm). */
    threads: number;
    /** The yarn's look (`WEAVE_YARNS`). Default "fine". */
    yarn?: WeaveYarnName;
    /** The warp's colour sett (yarn-dyed cloth): runs of [slot, threads] that repeat across the tile; their sum must divide `threads`. Unset, the cloth is one colour and the field writes no slot. */
    warp?: WeaveSett;
    /** The weft's colour sett, as `warp`. Default the warp's (a balanced plaid). Needs `warp`. */
    weft?: WeaveSett;
};
/**
 * The fine yarn's fixed look numbers at `FINE_THREADS` threads per tile (each has its row in swatches/cloth/notes.md, "builder" with its reason).
 * Lengths in tiles (1 tile is the swatch's width, 4 cm). At another count the yarn keeps its shape: its height, twist and slubs follow the thread's width.
 */
export declare const WEAVE_LOOK: {
    /** A thread's height at full detail and full lift, in tiles (0.0055 of 4 cm is 0.22 mm). */
    readonly threadHeight: 0.0055;
    /** A thread under a crossing thread sits at this share of its over height (the lift runs from this to 1). */
    readonly underShare: 0.35;
    /** Each thread's thickness is 1 + threadSpread x (a seeded number in -1..1). */
    readonly threadSpread: 0.2;
    /** Fibre striations, the detail dial's fine structure: fine ridges along each yarn, the surface fibres' slant. `striations` per thread (whole; 12 on a 0.625 mm thread is a 52 um bundle), tilted at the twist angle tan = pi d / P (d 0.3 mm yarn, P 2.5 mm per turn: 0.377) so `striationTilt` = round(12 x 64 x 0.377) = 290 whole cycles along the tile, height at detail 1 in tiles (0.0003 of 4 cm is 0.012 mm). A ridge finer than about 2 px fades out. */
    readonly striations: 12;
    readonly striationTilt: 290;
    readonly striationHeight: 0.0003;
    readonly fadeFrom: 0.35;
    readonly fadeTo: 0.5;
    /** Slubs: a tiling noise along each thread, this many cells along the tile (whole), thickening a thread by up to this share. */
    readonly slubCells: 6;
    readonly slubShare: 0.3;
    /** Thread tone: ink coverage, a seeded share per thread plus the slub noise's share (0..1 each), scaled by toneInk. */
    readonly toneInk: 0.5;
    readonly toneThread: 0.6;
};
/**
 * A yarn whose lengths are in thread pitches (1 is the distance from one thread to the next), so it keeps its shape at any thread count. The
 * field turns each into whole counts per tile when it is built. Each number has its row in the notes.md of the swatch that uses the yarn.
 */
export type WeaveYarn = {
    /** A thread's height at full lift, in pitches. */
    height: number;
    /** A thread under a crossing thread sits at this share of its over height. */
    underShare: number;
    /** Each thread's thickness is 1 + spread x (a seeded number in -1..1). */
    spread: number;
    /** The cross-section is 1 - |2f / width|^profilePower across a thread (f -0.5..0.5): 2 is round, higher is fuller and flatter on top. */
    profilePower: number;
    /** The lift along a thread is 0.5 + 0.5 sign(s) |s|^liftPower of the over-under sine s: 1 is the sine, under 1 holds a float high along its length and dives at the crossing. */
    liftPower: number;
    /** The yarn's width, in pitches: widthMid where it rides on top (full lift), narrowing to widthEnd where it dives under (no lift). */
    widthMid: number;
    widthEnd: number;
    /** Slub cells along a thread are this many pitches long (the count per tile is rounded to a whole number, at least 1). */
    slubPitches: number;
    /** A slub thickens a thread by up to this share. */
    slubShare: number;
    /** The slub noise is raised to this power before it thickens: 1 is a smooth swell, higher keeps a few short thick slubs. */
    slubPower: number;
    /** Plies twisted together (0: a singles yarn, no ply grooves). */
    plies: number;
    /** One turn of the twist is this many pitches long along the yarn (the count per tile is rounded to a whole number of turns). */
    twistPitches: number;
    /** The surface fibres' slant against the yarn's axis, tan = pi d / P (d the yarn's width, P one turn). */
    twistTan: number;
    /** How deep the grooves between plies cut, as a share of the thread's height (0 none). */
    plyShare: number;
    /** Fibre striations per thread (whole), and their height at detail 1, in pitches. */
    striations: number;
    striationHeight: number;
    /** Fuzz at the dial: tiling noise cells per pitch (the count per tile is rounded to a whole number), and its height at detail 1, in pitches (0 none). */
    fuzzPerPitch: number;
    fuzzHeight: number;
    /** Colour inside a yarn, all as ink coverage (the page's ink token, a darker fibre colour): toneInk x a seeded share per thread (toneThread) and the slubs' share; heatherInk x a tone that wanders along the yarn (cells heatherPitches long); hatchInk x the twist, one ply lighter and the next darker along the twist angle. */
    toneInk: number;
    toneThread: number;
    heatherPitches: number;
    heatherInk: number;
    hatchInk: number;
    /** The colour edge between two yarns is drawn ragged over this width, in pitches: fibres of each yarn lie over its neighbour (0: a hard edge). */
    edgePitches: number;
};
/** The kit's named yarns in pitch units (the fine yarn stays `WEAVE_LOOK`, in tiles, as swatches/cloth set it). Rows: swatches/linen_coarse/notes.md and swatches/wool_plaid/notes.md. */
export declare const WEAVE_YARNS: {
    /** Coarse slubby linen, about 7 threads per cm: a singles yarn, very uneven, with short thick slubs, a mottled tone. */
    readonly linen: {
        readonly height: 0.3;
        readonly underShare: 0.25;
        readonly spread: 0.3;
        readonly profilePower: 2.5;
        readonly liftPower: 0.6;
        readonly widthMid: 0.92;
        readonly widthEnd: 0.6;
        readonly slubPitches: 12;
        readonly slubShare: 0.9;
        readonly slubPower: 2.5;
        readonly plies: 0;
        readonly twistPitches: 3;
        readonly twistTan: 0.5;
        readonly plyShare: 0;
        readonly striations: 12;
        readonly striationHeight: 0.012;
        readonly fuzzPerPitch: 8;
        readonly fuzzHeight: 0;
        readonly toneInk: 0.5;
        readonly toneThread: 0.6;
        readonly heatherPitches: 4;
        readonly heatherInk: 0.5;
        readonly hatchInk: 0.2;
        readonly edgePitches: 0.07;
    };
    /** Thick soft two-ply wool, about 3.5 mm a yarn: plump floats that nearly touch, a visible twist, heathered, fuzz at the dial. */
    readonly wool: {
        readonly height: 0.35;
        readonly underShare: 0.2;
        readonly spread: 0.12;
        readonly profilePower: 3;
        readonly liftPower: 0.5;
        readonly widthMid: 0.97;
        readonly widthEnd: 0.55;
        readonly slubPitches: 8.5;
        readonly slubShare: 0.25;
        readonly slubPower: 1;
        readonly plies: 2;
        readonly twistPitches: 2.86;
        readonly twistTan: 1.1;
        readonly plyShare: 0.3;
        readonly striations: 16;
        readonly striationHeight: 0.012;
        readonly fuzzPerPitch: 8;
        readonly fuzzHeight: 0.02;
        readonly toneInk: 0.1;
        readonly toneThread: 0.6;
        readonly heatherPitches: 3;
        readonly heatherInk: 0.22;
        readonly hatchInk: 0.2;
        readonly edgePitches: 0.17;
    };
};
/** A named yarn's look in tiles at `n` threads per tile, every lattice count rounded to a whole number per tile. */
type YarnLook = {
    threadHeight: number;
    underShare: number;
    threadSpread: number;
    profilePower: number;
    liftPower: number;
    widthMid: number;
    widthEnd: number;
    striations: number;
    striationTilt: number;
    striationHeight: number;
    fadeFrom: number;
    fadeTo: number;
    slubCells: number;
    slubShare: number;
    slubPower: number;
    plies: number;
    turnCycles: number;
    plyCycles: number;
    turnAcross: number;
    plyShare: number;
    fuzzCells: number;
    fuzzHeight: number;
    toneInk: number;
    toneThread: number;
    heatherCells: number;
    heatherInk: number;
    hatchInk: number;
    edge: number;
};
/** A pitch-unit yarn as tile-unit numbers at `n` threads per tile, each lattice count rounded to a whole number. */
export declare function yarnLook(y: WeaveYarn, n: number): YarnLook;
/** The field's fragment code (`field(uv, q)`), with every look number written in. Exported so a planted-fault page can copy it. */
export declare function weaveGlsl(opts: WeaveOptions): string;
export declare function weave(opts: WeaveOptions): Field;
export {};
