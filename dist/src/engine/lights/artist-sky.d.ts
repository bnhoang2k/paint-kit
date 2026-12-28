import { type Ramp, type Vec3 } from "../palette.ts";
import type { Light } from "../types.ts";
/** A tone: `token` is a key of `fromPage`'s `named`; `strength` scales it after it is set to luminance 1. */
export type Tone = {
    token: string;
    strength: number;
};
export type ArtistSkyOptions = {
    zenith: Tone;
    haze: Tone;
    warm: Tone;
    sol: Tone;
    /** The sun's direction (the same value the page gives `lights.sun`; no light reads another). */
    sun: Vec3;
    /** uB, uW (sines of elevation), q (azimuth power), gc (radians). */
    shape: {
        uB: number;
        uW: number;
        q: number;
        gc: number;
    };
    /** How bright the sky is: it scales every tone. At least 0. Default 1. */
    level?: number;
    /** 0..1, default 1: how much of its fill (the diffuse term) the sky gives. */
    fill?: number;
    /** 0..1, default 1: how much of its reflection (the spec term) the sky gives. */
    mirror?: number;
    /** What a ray below the horizon reads: "none" (0, default) or "bounce" (header). */
    below?: "none" | "bounce";
};
/** The four tones, resolved: linear colours, luminance 1 times strength times level. */
export type ArtistColours = {
    zenith: Vec3;
    haze: Vec3;
    warm: Vec3;
    sol: Vec3;
};
type Shape = ArtistSkyOptions["shape"];
type Below = "none" | "bounce";
/** The four tones read from the ramp's named tokens now: luminance 1, times strength, times level. Throws on a token the page did not name. */
export declare function artistColours(opts: Pick<ArtistSkyOptions, "zenith" | "haze" | "warm" | "sol" | "level">, ramp: Pick<Ramp, "named">): ArtistColours;
/** The sky's radiance toward `dir`: the float64 twin of GLSL `pkSurround`. `sun` and `up` need not be unit; `dir` is normalised. */
export declare function artistRadiance(c: ArtistColours, shape: Shape, sun: Vec3, up: Vec3, below: Below, dir: Vec3): Vec3;
/** The sky's light on a face with unit normal `n`: L over the 32 taps (header): the twin of GLSL `pkSurroundFill`. */
export declare function artistGather(c: ArtistColours, shape: Shape, sun: Vec3, up: Vec3, below: Below, n: Vec3): Vec3;
export declare function artistSky(options: ArtistSkyOptions): Light;
export {};
