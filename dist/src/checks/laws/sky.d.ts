import type { Vec3 } from "../../engine/palette.ts";
import type { Camera } from "../../engine/types.ts";
import type { CheckOpts, Scheme, Target } from "../types.ts";
import { type Ctx, type LawMaterial, type LawResult, type LightInfo } from "./ctx.ts";
import { type HighlightReading } from "./highlight-verdict.ts";
import { type LawView } from "./view.ts";
import type { ThresholdName } from "../threshold.ts";
/** Why (a) does not read the dome while a lamp's halo is on (header): the halo is light in the dome that is not the sky's. */
export declare const DOME_HALO = "a lamp's halo lights the dome";
/**
 * Which lights the law treats how (header), by index into `lights`, the sky at `sky`. `others`: (b)'s, every light that
 * is on, has a numeric level and puts no light into the dome (not the sky, not `dome`, not `inAir`). `suns`: the `dome`
 * lights that are on, (c)'s. `halos`: the `inAir` lights that are on, whose light in the dome makes (a)'s dome partial.
 */
export declare function skyRoles(lights: readonly LightInfo[], sky: number): {
    others: number[];
    suns: number[];
    halos: number[];
};
/** The margin (builder), px, the dome's pixels keep from the horizon: two pixels, so the GPU's float rounding of a ray at the horizon cannot put a sheet pixel into the dome. */
export declare const SKY_MARGIN = 2;
/** The three patches the law reads, in the order its line names them. */
export declare const SKY_PATCHES: readonly ["dome", "matte", "pool"];
export type SkyPatchName = (typeof SKY_PATCHES)[number];
/** One patch's reading for (a): how many pixels, the sum of its quantity at L, and its departure from double; or why it is not read. */
/** `notApplicable`: the page has no slot of that kind (no non-mirroring material, so no matte), which leaves the verdict as it was. */
export type SkyPatch = {
    notRead: string;
} | {
    notApplicable: string;
} | {
    px: number;
    at1: number;
    departure: number;
};
/** The sky law's reading; `notRead` when it cannot read at all, `broken` when the linear read fails with another error. */
export type SkyReading = {
    notRead: string;
} | {
    broken: string;
} | {
    sky: number;
    level: number;
    patches: Record<SkyPatchName, SkyPatch>;
    /** (b): the lights changed and the dome's change at twice their levels and at level 0; or why it is not read. */
    others: {
        notRead: string;
    } | {
        notApplicable: string;
    } | {
        lights: number[];
        doubled: number;
        off: number;
    };
    /** (c): the sun's disc and highlight at its two test positions; or why it is not read, or not judged (no sun). */
    sun: SunPart;
};
/** (c) at one test position: where sunDiscPixel puts the disc's centre, the disc's centroid in the linear read, how far apart they are (px), and the disc's pixels. */
export type SunPlace = {
    at: [number, number];
    centroid: [number, number];
    off: number;
    px: number;
};
/** (c)'s reading: not judged on a page with no light that emits into the dome; not read, with why; or the two places and the strip's highlight. */
export type SunPart = {
    notJudged: string;
} | {
    notRead: string;
} | {
    light: number;
    places: [SunPlace, SunPlace]; /** The swing (degrees) of test position 1; under SUN_SWING it was shrunk to keep the disc in view. */
    swing?: number;
    highlight: HighlightReading | {
        notApplicable: string;
    };
};
/**
 * Whether the sun's strip has nothing to be read on: no material on the page declares the highlight law (an all-water
 * sea until `materials.water` declares it). The disc's place is still read; the strip's highlight is then not applicable.
 */
export declare const noStrip: (mats: readonly LawMaterial[]) => string | null;
/** The limits: (a) `relight.skyScale`, (b) `relight.skyOthers`, (c) `relight.sunPlace` (px), and the highlight law's `relight.highlightShift` and `relight.brightShift`. */
export type SkyLimits = {
    scale: number;
    others: number;
    place: number;
    shift: number;
    bright: number;
};
/** The measured keys of a reading (none when it was not read). */
export declare function skyMeasured(r: SkyReading): Record<string, number>;
/** The sky law's verdict: (a) and (b), each named in the line; a fail outranks a partial. */
export declare function skyVerdict(r: SkyReading, lim: SkyLimits): LawResult;
/**
 * The highlight law's verdict under a perspective camera: the sky law's part (c) (the sun's disc and the highlight on its
 * strip, read toward the glint the mirrored direction places), when the sky law was read in the same relight run. The
 * worst judged (c) part wins (fail over partial over pass). Null (the highlight law stays partial, as under any camera
 * before) when the sky law was not read, or judged no (c): no dome light on the page, so the sky law has no sun to read.
 */
export declare function highlightFromSky(skyResult: LawResult | undefined): LawResult | null;
/** (a) on one patch: sum |X2 - 2 X1| over sum 2 X1, X = a - b per pixel (b absent: X = a). Null when X1 sums to 0 or under. */
export declare function departure(set: Int32Array, a1: ArrayLike<number>, a2: ArrayLike<number>, b1?: ArrayLike<number>, b2?: ArrayLike<number>): {
    at1: number;
    departure: number;
} | null;
/** (b) on the dome: sum |Y' - Y| over sum Y. */
export declare function change(set: Int32Array, base: ArrayLike<number>, moved: ArrayLike<number>): number;
/**
 * (b)'s dome: the dome's pixels outside every dome light's disc and glow. Why: a sun's disc and glow are its own light
 * in the dome, not the sky's, and part (c) reads them; (b) asks whether the dome follows the lights that do not emit
 * into it, and a disc 1024 times the light on a face square to the sun would swamp the sum of Y that (b) divides by.
 * Each sun's cap is centred on sunDiscPixel's point (the direction `dir` seen from the eye) with the glow's stated
 * radius (lights/sun.ts SUN_GLOW.radius: past it the glow is exactly 0; the disc's own radius when that is wider).
 * Under a perspective camera that cap is not a circle of fixed px, so each pixel's ray is tested against its cone: a
 * pixel is kept when the angle from its ray to `dir` is over the radius.
 */
export declare function outsideSuns(v: LawView, set: Int32Array, suns: readonly {
    dir: readonly number[];
    radius: number;
}[]): Int32Array;
/** The key's second test position swings its `dir` this many degrees about the view axis (lights/basic.ts). */
export declare const SUN_SWING = 60;
/** The step the swing search shrinks by, in degrees. */
export declare const SWING_STEP = 0.5;
/** Whether the whole disc (radius `disc` degrees about `dir`) lies in the frame: its centre and RIM_POINTS rim points all do. */
export declare function discInFrame(camera: Camera, dir: Vec3, disc: number, view: {
    w: number;
    h: number;
}): boolean;
/**
 * The swing for a sun's second test position (owner's rule, Decision 7: the largest swing up to 60 degrees that keeps
 * the disc in frame): from SUN_SWING down in SWING_STEP steps, the first at which the WHOLE disc (radius `disc`
 * degrees, its rim as well as its centre) lies inside the frame; null when none above 0 does. Fixed before any
 * reading: it depends only on the camera, the view, the declared direction and the disc's size.
 */
export declare function swingInView(camera: Camera, dir: Vec3, disc: number, view: {
    w: number;
    h: number;
}): number | null;
/** (c) on an open page whose sun is light `i` (header): the disc's place and the strip's highlight at both test positions. */
/** Why a sun at `dir` cannot be read (it is at or below the horizon of `up`, so no disc draws), else null. */
export declare function sunBelowHorizon(dir: Vec3, up: Vec3, step: number): string | null;
/** The sky law's reading on an open page (header). Puts every light back. */
export declare function readSky(c: Ctx): Promise<SkyReading>;
/** The sky law's limits from the thresholds. */
export declare const skyLimits: (th: (n: ThresholdName) => number) => SkyLimits;
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export declare function sky(c: Ctx): Promise<LawResult>;
/** The sky law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export declare function skySchemeReading(target: Target, opts: CheckOpts, scheme: Scheme): Promise<SkyReading>;
