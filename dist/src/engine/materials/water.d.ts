import type { Field, Material } from "../types.ts";
import type { PullTarget } from "../spectrum.ts";
export type WaterMaterialOptions = {
    /** The floor, a tone map (see the header); exactly one of `under` and `body`. */
    under?: HTMLCanvasElement;
    /**
     * The deep water's own colour, a ramp position 0..1 (0 the ground token, 1 the ink), drawn where there is no floor to
     * see (`fields.ocean`): the material compiles no floor, layer or refraction code. Exactly one of `under` and `body`.
     */
    body?: number;
    /**
     * How soft the mirror is, 0 (default, a sharp mirror) to 1: ripples too small to draw, as slope variance (1 is
     * WATER_SOFT_VAR per axis). A lamp's reflection then has a bright middle and soft edges, not one flat tone. It blurs
     * every surround's reflection; without a surround it widens only the highlight, under a perspective camera.
     */
    soft?: number;
    /** Depth absorption (glsl/absorb.ts): `pull` 0..1 toward the ramp, `pullTarget` where; null or unset for none. */
    absorb?: {
        pull: number;
        pullTarget: PullTarget;
    } | null;
    /**
     * The sea's sun glint (header; `body` only): `scale` above 0, finite; `glitter` (optional) cells lit at random, `density`
     * in (0, 1], `rate` in (0, 15] cycles a second and `drift` (optional, default 0) in [0, 1] m/s downwind. null or unset for none.
     */
    glint?: {
        scale: number;
        glitter?: {
            density: number;
            rate: number;
            drift?: number;
        };
    } | null;
};
/** The glitter's fastest rate, 15 Hz: half of 30 fps (a cell's lit time is 1 / rate, so a faster one is not shown). */
export declare const GLITTER_MAX_RATE = 15;
/** The slope variance per axis `soft` 1 adds (builder, by eye: an rms tilt of 3.6 degrees). */
export declare const WATER_SOFT_VAR = 0.004;
export declare function water(opts: WaterMaterialOptions): Material;
/**
 * Throws a RangeError when a material on the paint absorbs (`absorb` set) and the water field declares no `metres`:
 * the path through the water is in metres, and the field's depths are in short-side units. It runs where both are
 * known: `paint()` and `Painter.set` (through options.ts `check`) and the hook's `setField` (`EngineHandle.setFields`).
 * The water field is the one whose shade chunk defines `waterAt` (as `shadeSource` finds it); with none, the shade
 * pass's own error names `fields.water`.
 */
export declare function assertAbsorbMetres(materials: readonly Material[], fields: readonly Field[]): void;
/**
 * Throws a RangeError when a material on the paint has `glint` and the paint has no ocean field: the glint reads the sea's
 * rest point and footprint (`pkSeaP`, `pkSeaFoot`), which only the ocean's chunk gives. The ocean is the field whose shade
 * chunk defines `PK_OCEAN` (as `shadeSource`'s no-floor guard finds it). It runs where `assertAbsorbMetres` does.
 */
export declare function assertGlintOcean(materials: readonly Material[], fields: readonly Field[]): void;
