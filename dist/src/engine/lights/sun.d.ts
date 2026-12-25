import { type Vec3 } from "../palette.ts";
import { type Light, type SkyData, type Uniforms } from "../types.ts";
import { type KeyOptions } from "./basic.ts";
export type SunOptions = KeyOptions & {
    /** The disc's radius in degrees, in the open range (0, 90). Default 0.27, the real sun's. */
    disc?: number;
    /**
     * The key of a named page token (`fromPage({ named })`): the sun takes that token's hue, set to Rec. 709 luminance 1,
     * times the luminance kelvin x tint x level gives, so only the hue changes. Read from the palette on every resolve.
     * A page without that token gets an Error naming the key, at paint time.
     */
    hue?: string;
    /** Whether the glow round the disc is drawn (default true). False sets the glow's peak to 0, for a sky that carries its own circumsolar light. */
    glow?: boolean;
};
/** The real sun's disc radius in degrees (the spec: "about 0.27 degrees"; the solar half-angle, 0.2666 degrees at 1 au). */
export declare const SUN_DISC = 0.27;
/**
 * The disc's radiance over S, the light a white face square to the sun gets (header). Derivation (stated before any
 * reading): the largest power of two that keeps a level-4 sun (test/pages/headroom's key, the highest level a kit page
 * declares) at the key's lowest reference, 0.2, finite in the half-float linear target at twice its level, as the
 * headroom law draws it: 1024 x (4 / 0.2) x 2 = 40960, under binary16's 65504; 2048 gives 81920, over it. A real
 * disc's ratio (pi / Omega, about 45 000 at 0.27 degrees) does not fit. Far above white either way (spec).
 */
export declare const SUN_DISC_GAIN = 1024;
/**
 * The glow round the disc (header): `share` k of the sun's light (pi S) spread over a cap of `radius` degrees. Builder,
 * set before any reading: k 0.1, the order of a clear sky's aerosol optical depth at 550 nm (the share of a sunbeam the
 * low air scatters); radius 10 degrees, about where the aureole round a low sun fades into the sky to the eye. The
 * sky law's part (b) keeps its patch outside this radius (Task 25 part B).
 */
export declare const SUN_GLOW: {
    readonly share: 0.1;
    readonly radius: 10;
};
/** The glow's peak over S, A = 3 k / (2 (1 - cos R)) (header). */
export declare const glowPeak: (g?: {
    share: number;
    radius: number;
}) => number;
/**
 * What the sun adds along a ray of unit direction `w` that misses the plane (header: the disc and the glow): the twin
 * of GLSL `dome_$`. `colour` is the sun's colour as drawn, `dir` its direction (any length above 0), `up` the world's up
 * (unit), `disc` the radius in degrees. [0, 0, 0] at or below the horizon.
 */
export declare function sunDome(colour: Vec3, dir: Vec3, w: Vec3, up: Vec3, disc?: number, glow?: boolean): Vec3;
/**
 * The sun: a key (`lights.key`'s options and test positions) that gives nothing below the horizon, with a disc of
 * `disc` degrees and a glow round it in the visible sky (header). `laws`: the key's, plus `headroom` (its disc is above
 * white by its nature). A sun behind the sheet, or a `dir` that is not three finite numbers not all 0, or a `disc`
 * outside (0, 90) degrees, is a RangeError; so is a `hue` that is not a non-empty string or a `glow` that is not a boolean.
 */
export declare function sun(opts: SunOptions, declared?: SunOptions): Light;
/**
 * The sky's resolved data (`SkyData`, `__paint.sky()`) from the paint's lights and their uniforms as drawn, and the
 * world's up (unit): the first sun that is on (its level not 0) and above the horizon, and the surround's two colours.
 * A studio (lights/studio.ts) reports its walls' radiance as both: the room's even wall, the light a grade sees from
 * most of the room (its panels are not a two-colour sky). Null when the paint has neither a sun nor a surround.
 */
export declare function skyData(lights: readonly Light[], uniforms: readonly Uniforms[], up: Vec3): SkyData | null;
