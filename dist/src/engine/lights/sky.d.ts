import { type Ramp, type Vec3 } from "../palette.ts";
import type { Light, Uniforms } from "../types.ts";
import { type BlurRay } from "./surround.ts";
export type SkyOptions = {
    /** How bright the sky is: it scales both colours. At least 0. */
    level: number;
    /** The zenith's colour: a ramp position, 0 the ground to 1 the ink. */
    zenith: number;
    /** The horizon's colour: a ramp position. */
    horizon: number;
    /** 0..1, default 1: how much of its fill (the diffuse term) the sky gives. The fill law reads the frame at 0. */
    fill?: number;
    /** 0..1, default 1: how much of its reflection (the spec term) the sky gives. The fill law reads the frame at 0. */
    mirror?: number;
};
/** The sky's radiance toward a direction whose cosine to up is `u`: the twin of GLSL `pkSurround`. */
export declare function skyRadiance(zenith: Vec3, horizon: Vec3, u: number): Vec3;
/** The sky's light on a face whose normal is at cosine `c` to up (header: E = H A + (Z - H) B): the twin of GLSL `pkSurroundFill`. */
export declare function skyGather(zenith: Vec3, horizon: Vec3, c: number): Vec3;
/** The sky over a blurred ray (header: the clamped gradient's mean over the ray's cosine to up): the twin of GLSL `pkSurroundBlurAt`. */
export declare function skyBlur(zenith: Vec3, horizon: Vec3, up: Vec3, r: BlurRay): Vec3;
/** The sky's brightest direction and its light (header): up, and pi times the gather on a face square to up. The twin of GLSL `pkSurroundBright`. */
export declare function skyBright(zenith: Vec3, horizon: Vec3, up: Vec3): {
    dir: Vec3;
    light: Vec3;
};
/** The sky's two colours, resolved: each ramp position as a linear colour, times the level. */
export declare function skyColours(opts: Pick<SkyOptions, "level" | "zenith" | "horizon">, ramp: Ramp): {
    zenith: Vec3;
    horizon: Vec3;
};
/**
 * The test fault 'fill-grey' (paint.ts): every sky's two colours take the first key's or lamp's hue (its kelvin tinted
 * toward the ground, as it resolves, whatever its level) at their own luminance, so the fill is the key's light made
 * dimmer: a fill in the key's hue. Returns the uniforms with that change; unchanged when the page has no key or lamp.
 * It keys on `lights.sky` (the zenith and horizon it recolours are the sky's): a studio is left as it is under the fault.
 */
export declare function fillGreyUniforms(lights: Light[], uniforms: Uniforms[], ramp: Ramp): Uniforms[];
/**
 * The sky: a surround, the fill on every surface and what a mirror reflects (header). `zenith` and `horizon` are ramp
 * positions; `level` scales them; `fill` and `mirror` (0..1, default 1) scale its two terms, so a law reads one term
 * alone. No law of its own: the fill law needs a shadow from another light, so a bar lists it.
 */
export declare function sky(opts: SkyOptions): Light;
