import { type Vec3 } from "../../engine/palette.ts";
import { type StudioOptions, type StudioPanel } from "../../engine/lights/studio.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
/**
 * The two tilts the law turns the card to, degrees (`setTilt([0, b])`, about the horizontal axis). Builder: small, so a
 * panel straight overhead at the reflect page's distance shows its image inside the strips at both (test/pages/reflect
 * notes.md: about +-38 px from the centre row, a 77 px move), and symmetric about head-on, so neither tilt is favoured.
 */
export declare const REFLECT_TILTS: readonly [[number, number], [number, number]];
/**
 * k, the fit rule's growth in blur sigmas (header, "Where (a) reads"). Builder, chosen before any reading: a Gaussian
 * keeps 95.4% of its light within +-2 sigma on an axis, so a slot that holds the image grown by 2 sigma along the move
 * clips only the tails, and a clip moves the centroid by at most the tails' share.
 */
export declare const REFLECT_FIT_K = 2;
/**
 * A glossy slot's blur lobe as a slope sigma (header, "Where (a) reads"): the wider of `blurFrame`'s two slope widths
 * (lights/surround.ts, the TS twin of the GLSL `pkSurroundBlur`'s lobe, so the formula lives in one TS place). A
 * varnished paper's lobe is round at the varnish's VARNISH_ROUGH (its `blurRough`; paper writes no aniso); any other
 * slot's is its reported `rough` and `aniso`. A streaked lobe's wider axis lies along the grain, so the fit is judged
 * against the wider spread whichever way the grain turns: the grain is set to x here, and the widths do not depend on
 * it. Null when the slot reports no roughness.
 */
export declare function blurSlopeSigma(m: {
    id: string;
    rough?: number;
    aniso?: number;
    varnish?: number;
}): number | null;
/**
 * The panel's sharp image on the frame at one card normal (header, "Where (a) reads"): its four corners (panelFrame's
 * centre +- each half-extent along its axes) carried along the mirror ray onto the sheet plane z = 0, as `panelPixel`
 * carries the centre, in frame px (x right, y down); and `t`, the centre's distance along the ray to the panel in short
 * sides (panelPixel's t = C.z / r.z). Unlike panelPixel a corner may land off the sheet: the fit rule reads the frame's
 * edge as the slot's. Null when the ray does not rise (r.z <= 0) or a corner is behind it.
 */
export declare function panelImage(panel: Pick<StudioPanel, "dir" | "size">, distance: number, up: Vec3, normal: Vec3, sheet: {
    w: number;
    h: number;
}): {
    corners: [number, number][];
    t: number;
} | null;
/** One tilt's fit (header, "Where (a) reads"). */
export type FitTilt = {
    fits: boolean;
    /** The smallest gap along the move between the grown image and a pixel off the slot (or the frame's edge), px; below 0 where it crosses. */
    gap: number;
    /** The lines along the move that cross the slot inside the grown image's across-extent. */
    lines: number;
    /** The grown image's extent along the move, px. */
    span: number;
    /** The longest the slot runs along the move on any of those lines (its first to last slot pixel), px. */
    slotSpan: number;
    /** A pixel off the slot inside the grown extent lies between slot pixels on its line: a hole on the image's path. */
    hole: boolean;
};
/**
 * The fit rule (header, "Where (a) reads"), pure. `mask` is the slot's shape on the frame (1 a slot pixel), `u` the
 * predicted move's unit direction (frame px), `image` the panel's sharp image corners at one tilt, `sigma` its blur in
 * px. Frame pixel (i, j) has its centre at (i + 0.5, j + 0.5), along coordinate a = centre . u and across c = centre . u'
 * (u' = (-u.y, u.x)); a line along the move is the pixels with one floor(c). The grown image spans the corners' a and c
 * ranges, each widened by k sigma at both ends. Every line inside the grown across range that holds a slot pixel must
 * hold slot pixels over the whole grown along range (each pixel taken as [a - 0.5, a + 0.5]), and that range must lie
 * on the frame. Fits when it holds on every such line and at least one line crosses the slot.
 */
export declare function reflectFits(mask: {
    w: number;
    h: number;
    data: ArrayLike<number>;
}, u: [number, number], image: [number, number][], sigma: number, k: number): FitTilt;
/** Why a slot does not fit at a tilt (header): no line of the slot under the image, a hole on its path, the image longer than the slot, or the slot's edge crossed. */
export declare function fitWhy(f: FitTilt, sigma: number, tilt: [number, number]): string;
/**
 * A glossy slot's fit (header): whether (a) reads it (it fits at both tilts), the smallest gap along the move over both
 * tilts (px, below 0 where it crosses; null when not measured), the blur's sigma per tilt in px, and why it does not fit
 * (null when it fits).
 */
export type ReflectFit = {
    fits: boolean;
    gap: number | null;
    sigma: [number, number] | null;
    why: string | null;
};
/** The kit materials that set a mirror share (part A): the glossy slots the law reads. */
export declare const GLOSSY_IDS: readonly string[];
/**
 * A slot is glossy (header) when its material is one of GLOSSY_IDS, or paper with a varnish above 0: the report's
 * `varnish` (hook.ts `materialReport`, from the slot's props).
 */
export declare function isGlossy(m: {
    id: string;
    varnish?: number;
}): boolean;
/** One glossy slot's reading (header). Per tilt: I's sum, centroid and width; `px` the set's pixels, `cols` its columns. */
export type ReflectSlot = {
    slot: number;
    id: string;
    /** The roughness the material reports (`__paint.materials()`), or null when it reports none. */
    rough: number | null;
    px: number;
    cols: number;
    /** Per tilt (REFLECT_TILTS' order). */
    sum: [number, number];
    centroid: [[number, number], [number, number]];
    width: [number, number];
    /** The band's peak, A - W in 8-bit codes at the brightest set pixel, at the first tilt. */
    peak: number;
    /** Whether (a) reads this slot (header, "Where (a) reads"). */
    fit: ReflectFit;
};
/** The reflect law's reading; `notRead` when it cannot read. */
export type ReflectReading = {
    notRead: string;
} | {
    surround: number;
    panel: number;
    tilts: [[number, number], [number, number]];
    /** mirrorShift between the tilts, frame px. */
    want: [number, number];
    slots: ReflectSlot[];
    /** (b): set pixels whose channels differ one second later, and the largest code difference. */
    still: {
        px: number;
        max: number;
    };
    /** (c): per tilt, over the glossy texels with no ink and no grooves; or why not read. */
    gone: {
        diff: number;
        base: number;
        lit: number;
    }[] | {
        notRead: string;
    };
};
export type ReflectLimits = {
    shift: number;
    gone: number;
    energy: number;
};
/**
 * A slot's image over its set at one tilt: the signed sum, the centroid (frame px, pixel centres) and the standard
 * deviation along the unit direction `u`. Null centroid and width when the sum is 0 or less.
 */
export declare function bandMoments(values: ArrayLike<number>, xs: ArrayLike<number>, ys: ArrayLike<number>, u: [number, number]): {
    sum: number;
    centroid: [number, number] | null;
    width: number | null;
};
/**
 * The (d) groups: each material id with two or more glossy slots of different roughness, ordered by roughness (header).
 * Slots of one roughness give bands of one width, so they are one step of the comparison: the first of them stands for it.
 */
export declare function roughGroups(slots: readonly ReflectSlot[]): ReflectSlot[][];
/**
 * The numbers the verdict judges: (a) each slot's move (null when its image sums to 0 or less at a tilt), `dark` the
 * slots with no move over every glossy slot, fit or not (header, (a)), and the worst distance from the want and the least
 * share along the want (move . want / |want|^2; 1 is a mirror's, 0 a reflection that stands still, below 0 the wrong
 * way), over the slots that fit (header, "Where (a) reads"; both null when none fits); (c) the worst tilt's share, null when C lights under MIN_SET_PX at a tilt or (c) was not read; (d) per group the
 * widths and energies, the least width ratio between neighbours and the worst |ln(E_k / E_0)|, null with no group.
 */
export declare function reflectNumbers(r: Exclude<ReflectReading, {
    notRead: string;
}>): {
    moves: ([number, number] | null)[];
    dark: number[];
    shift: number | null;
    along: number | null;
    gone: number | null;
    lit: number | null;
    rise: number | null;
    energy: number | null;
    groups: {
        id: string;
        widths: (number | null)[];
        energies: number[];
    }[];
};
/** The measured keys of a reading (none when it was not read). Infinite values are measured as 1e9, so JSON keeps them. */
export declare function reflectMeasured(r: ReflectReading): Record<string, number>;
/** The reflect law's verdict: (a) to (d), each named in the line; a fail outranks a partial. */
export declare function reflectVerdict(r: ReflectReading, lim: ReflectLimits): LawResult;
/** The studio's brightest panel's index (studioBright's rule: the most luminance x solid angle, the first on a tie), or -1 with none lit. */
export declare function brightestPanel(opts: StudioOptions, colours: Vec3[]): number;
/** The reflect law's reading on an open page (header). Puts every light, the tilt, the time and the grain back. */
export declare function readReflect(c: Ctx): Promise<ReflectReading>;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function reflect(c: Ctx): Promise<LawResult>;
/** The reflect law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function reflectSchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<ReflectReading>;
