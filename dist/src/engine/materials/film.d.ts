import type { Material } from "../types.ts";
import type { PullTarget } from "../spectrum.ts";
import { type ToneOptions } from "./tone.ts";
/** The default `roughness`. Builder: foil's default, the same satin lobe, chosen before any film was read. */
export declare const FILM_ROUGHNESS = 0.3;
/**
 * The surround's reflection on film (Phase 4 Task 32). `f0`: on a metal base the dim body's reflectance (sheen.ts
 * `SHEEN_MIRROR`'s reading: its luminance); on a dielectric base the film's top face, air into the film's `ior`
 * (pkF0), the first interface the ray meets; the interference that colours the highlight is not carried into the
 * reflection (a limit: the reflection is the plain Fresnel mirror). The mirror share 1 (builder: a film is a smooth
 * coat; its width is its own lobe through the blur).
 */
export declare const FILM_MIRROR = 1;
export type FilmOptions = ToneOptions & {
    /** The film's thickness in nm at param 0 and at param 1. A reversed range runs the thickness the other way. */
    range: [number, number];
    /** The film's index of refraction, 1 or more. */
    ior: number;
    /** What lies under the film: `"metal"` (iron, a conductor) or `"dielectric"` (a clear base of index 1.5). */
    base: "metal" | "dielectric";
    /** 0..1: how far the film's colour is pulled toward the page's ramp (0 the raw spectrum). */
    pull: number;
    /** Where the pull goes: `"nearest"` ramp stop, or the `"ground"`'s hue (`pullToRamp`). */
    pullTarget: PullTarget;
    /** 0..1: the width of the highlight; default 0.3 (builder). */
    roughness?: number;
};
export declare function film(opts: FilmOptions): Material;
