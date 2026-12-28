import { type Ramp, type Vec3 } from "../palette.ts";
import type { Light } from "../types.ts";
import { type BlurRay } from "./surround.ts";
export type StudioPanel = {
    /** Toward the panel's centre from the sheet's centre (any length above 0), above the horizon about up. */
    dir: Vec3;
    /** The panel's angular width and height seen from the sheet's centre, degrees, each in (0, 180). */
    size: [number, number];
    /** Its colour as a temperature (K), tinted toward the palette like lights.key's. Exactly one of kelvin and hue. */
    kelvin?: number;
    /** Its colour as a ramp position, 0 the ground to 1 the ink. Exactly one of kelvin and hue. */
    hue?: number;
    /** How bright the panel is, relative to the studio's `level`: its radiance is its colour times this times the studio's `level`. At least 0. */
    level: number;
};
export type StudioOptions = {
    /** How bright the room is: the walls' radiance is the walls' colour times this, and every panel's radiance is scaled by it too (0 switches the studio off). At least 0. */
    level: number;
    /** The walls' colour: a ramp position. */
    walls: number;
    /** How far the panels sit from the sheet's centre, short-side units; above 0. */
    distance: number;
    /** At most 4 panels (STUDIO_PANELS). */
    panels: StudioPanel[];
    /** 0..1, default 1: how much of its fill (the diffuse term) the studio gives. */
    fill?: number;
    /** 0..1, default 1: how much of its reflection (the spec term) the studio gives. */
    mirror?: number;
};
/** The most panels a studio takes: the uniform slots (header). */
export declare const STUDIO_PANELS = 4;
/** The soft edge (builder, header): one degree seen from the sheet's centre. */
export declare const STUDIO_EDGE_DEG = 1;
/** The uniform names of the four panel colours, which the test fault 'studio-panel-baked' holds (paint.ts). */
export declare const STUDIO_PANEL_COLOURS: readonly ["col0", "col1", "col2", "col3"];
/** A rectangle's solid angle from its angular width and height (degrees), seen on its axis: 4 asin(sin a sin b). */
export declare function panelSolidAngle(size: [number, number]): number;
/** A panel's frame (header): its unit direction, centre, width and height axes and half-extents. The twin of `pkStudioAxes`. */
export declare function panelFrame(panel: Pick<StudioPanel, "dir" | "size">, distance: number, up: Vec3): {
    d: Vec3;
    c: Vec3;
    ew: Vec3;
    eh: Vec3;
    half: [number, number];
};
/** The studio resolved against a ramp: the walls' radiance and each panel's colour times its level. */
export type StudioRoom = {
    walls: Vec3;
    panels: Vec3[];
    opts: StudioOptions;
};
/** Each colour resolved (header): the walls' ramp position times the level, each panel's colour times its own level and the studio's. */
export declare function studioColours(opts: StudioOptions, ramp: Ramp | null): StudioRoom;
/**
 * The room's radiance from sheet point `p` along `dir` (header): the twin of GLSL `pkSurroundAt`. With `cone` > 0 (radians),
 * the reference taps' filtered read (lights/surround.ts, part A's `surroundBlur`, TS only since part C): each panel's soft
 * edge widens to the cone's width where the ray meets the panel, at most to the panel's own half-extent on each axis.
 */
export declare function studioRadiance(room: StudioRoom, up: Vec3, p: Vec3, dir: Vec3, cone?: number): Vec3;
/**
 * The soft edge's variance over the uniform edge width squared (header): the smoothstep over [-e, e], e = edge / 2, is the
 * hard edge convolved with a Beta(2, 2) bump on [-e, e], whose variance is (2e)^2 / 20 = edge^2 / 20.
 */
export declare const STUDIO_EDGE_VAR: number;
/**
 * The room over a blurred ray from sheet point `p` (header): the walls by the chance the ray is above the horizon, plus
 * each panel's (P_k - W) times its closed-form cover. The twin of GLSL `pkSurroundBlurAt`.
 */
export declare function studioBlur(room: StudioRoom, up: Vec3, p: Vec3, r: BlurRay): Vec3;
/** The studio's brightest direction and its light (header): the panel with the most luminance x solid angle. The twin of GLSL `pkSurroundBright`. */
export declare function studioBright(room: StudioRoom, up: Vec3): {
    dir: Vec3;
    light: Vec3;
};
/** The room's light on a face with unit normal `n` (header: the walls' closed form plus each panel's change): the twin of GLSL `pkSurroundFill`. */
export declare function studioGather(room: StudioRoom, up: Vec3, n: Vec3): Vec3;
/**
 * Where a panel's centre shows in a flat mirror (driver's ruling 3), closed form: the mirror ray r = reflect(-view,
 * normal); the sheet point p on the plane z = 0 with p + t r = C (C = distance x the panel's unit dir), so t = C.z / r.z
 * and p = C - t r; then p (short-side units, centred) to a frame pixel of a `w` x `h` frame (x from the left edge, y from
 * the top, continuous: pixel i covers [i, i + 1)). Null when r.z <= 0, when the panel is behind the ray (t <= 0), or
 * when p falls off the sheet.
 */
export declare function panelPixel(panel: Pick<StudioPanel, "dir">, normal: Vec3, view: Vec3, sheet: {
    distance: number;
    w: number;
    h: number;
}): [number, number] | null;
/**
 * A studio's panels sit above the horizon about the paint's up (no floor lights: the ground is the bounce's). The light
 * cannot know up, so paint() checks it when it resolves its options (options.ts `resolve`): throws a RangeError naming
 * the first panel at or below the horizon.
 */
export declare function checkStudioUp(lights: readonly Pick<Light, "id" | "props">[], up: Vec3): void;
/**
 * The studio: a surround of panels on even walls (header). `walls` and each panel's `hue` are ramp positions, a panel's
 * `kelvin` a temperature; `level` scales the whole room, each panel's `level` the panel within it; `distance` places the panels;
 * `fill` and `mirror` (0..1, default 1) scale its two terms. No law of its own.
 */
export declare function studio(opts: StudioOptions): Light;
