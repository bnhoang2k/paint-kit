import type { Field, PerFrame, Uniforms } from "../types.ts";
/** One ring a page places on the water (`WaterOptions.touch`). */
export type WaterTouch = {
    /**
     * Where, on the sheet: short-side units about its centre, x right, y up. `canvasToSheet` gives it for a canvas point, and
     * null for a point on the sky: a touch with null draws nothing.
     */
    at: readonly [number, number] | null;
    /**
     * When, in the paint's seconds: the t a `touch` function is given, or in host mode the t passed to `painter.draw`. It lives
     * 1.1 s, and draws nothing before or after.
     */
    start: number;
    /** 0 to 1 (default), 1 the strongest raindrop's. */
    strength?: number;
    /** The ring's reach, short-side units, default 0.24 (a raindrop's widest is `rain.size`, 0.16). */
    size?: number;
};
export type WaterOptions = {
    /** Wave crests per short side of the canvas, for the base wavelength; the swell runs 0.67 to 1.8 times this. */
    waves: number;
    /** Rate: at 1 a base wave's period is 2 s; 0 holds the waves still (rain keeps its own time). */
    speed: number;
    /** Wave height, 0 (a still pool) to 1: it scales every wave's slope. */
    depth: number;
    /**
     * Where the surface holds under reduced motion, in seconds (default 1). The engine rests on `setTime` there; the
     * field never reads the media query itself.
     */
    settle?: number;
    /**
     * Depth of the floor under the surface, short-side units, or a function of t (a floor that comes up); default 1.
     * It sets the focus: the caustic lines are sharpest near the waves' focal depth (1.0 at waves 6, depth 0.6; at 0.6
     * the same waves give soft pools of light).
     */
    floor?: PerFrame<number>;
    /** The water's refractive index (default 1.33, water). */
    ior?: number;
    /**
     * The floor pictures' offset on the floor (the material's `under` and the rise map together), short-side units
     * [x right, y up], or a function of t; default [0, 0].
     */
    shift?: PerFrame<[number, number]>;
    /**
     * Per-pixel floor height. `map`'s red channel (0..1, drawn at the canvas's aspect like `under`, rows top down) times
     * `height` (short-side units, or a function of t) is how far that point sits above the floor: the floor's depth
     * there is `floor - height x red`, never under 0. Red 0 (or no `rise`) is the plain floor. The map uploads once;
     * a card rises by `height`, per frame, through a uniform.
     */
    rise?: {
        map: TexImageSource;
        height: PerFrame<number>;
    };
    /**
     * A lifted layer, seen through the water at its own depth: `picture` holds its tone in red (a ramp position, as
     * `under`) and its coverage in green (0 floor, 1 layer), drawn at the canvas's aspect, rows top down, uploaded
     * once. `rise` (short-side units, or a function of t) is how far it lies above the floor: its depth is
     * `floor - rise`, never under 0. A negative rise is read as 0 (the layer lies on the floor), not thrown: it is
     * read per frame, and an easing that overshoots must not stop the page. Where a `rise` map lifts the floor above
     * the layer, the floor hides the layer there. `shift` moves it on its own (short-side units [x right, y up], or a
     * function of t); default the field's `shift`. The material and the light draw it with no option of their own.
     */
    layer?: {
        picture: TexImageSource;
        rise: PerFrame<number>;
        shift?: PerFrame<[number, number]>;
    };
    /**
     * How many metres one short side of the canvas is, above 0. The field's depths are in short-side units; a water
     * material that absorbs (`materials.water({ absorb })`) reads its path in metres through this, and `paint()` throws
     * a RangeError when such a material is on the paint and the field has no `metres`. Unset: no scale, which only an
     * absorbing material needs.
     */
    metres?: number;
    /**
     * Under a perspective camera, the water runs to the horizon (default false): its shade chunk defines
     * PK_FIELD_UNBOUNDED, so coverage holds past the sheet's edges. Page-wide: every slot on the page then reads to the
     * horizon, each where the sheet's reads clamp to its edge. Without it the plane past the sheet is bare ground. Under
     * the ortho camera it changes nothing.
     */
    horizon?: boolean;
    /**
     * Raindrop rings (glsl/water.ts GLSL_WATER_RAIN): `amount` in (0, 1], the chance a patch of water takes a drop each 1.1 s,
     * and `size` above 0, the reach of the widest ring, short-side units (default 0.16). They bend what the water mirrors,
     * what lies under it and its caustic. They keep their own time: `speed` and `depth` do not touch them. null or unset: none,
     * and the page compiles none of it.
     */
    rain?: {
        amount: number;
        size?: number;
    } | null;
    /**
     * Rings the page places (a press, a drag), the rain's own ring, with or without `rain`: a list, or a function of t that
     * gives one, read at every draw, so a page may push to the list it passed. A new touch recompiles nothing. The newest 8
     * alive are drawn: a ninth cuts the oldest off at once, with no fade. Like the rain they keep their own time. null or
     * unset: none, and the page compiles none of it.
     */
    touch?: PerFrame<readonly WaterTouch[]> | null;
};
/**
 * The touches alive at `t` as the chunk's uniforms: the newest WATER_TOUCHES that have started and not ended, whatever the
 * list's order. A touch with no place (a press on the sky), a number that is not finite, or no strength or size draws
 * nothing, and no list is an empty one: it is read per frame, and one bad event must not stop the page.
 */
export declare function touchUniforms(touch: PerFrame<readonly WaterTouch[]>, t: number): Uniforms;
export declare function water(opts: WaterOptions): Field;
