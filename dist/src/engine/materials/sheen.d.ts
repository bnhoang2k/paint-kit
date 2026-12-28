import type { Material } from "../types.ts";
import { type ToneOptions } from "./tone.ts";
export type SheenOptions = ToneOptions & {
    /** 0..1: the highlight's width (0.1 polished, 0.5 satin). */
    roughness: number;
    /** 0..1: how far the highlight streaks along the grain (0 round, the default). `roughness` means the same width at every value. */
    anisotropy?: number;
};
/** The brushing lines' slope across the grain at detail 1 (builder). */
export declare const SHEEN_BRUSH = 0.12;
/**
 * The surround's reflection on sheen (Phase 4 Task 32). `f0`: a metal takes its dim body's reflectance, read as the
 * Rec. 709 luminance of the body colour the shader sets (m.albedo, linear, before ink): the plan's "metals take their
 * dim body's reflectance", one number because MatOut.f0 is one channel, so a darker metal mirrors less and a token
 * change reaches it; the reflection is not tinted by the body (a limit). `SHEEN_MIRROR`: 1, a metal's whole surface
 * reflectance is specular (it has no body under it to scatter into); its width is the highlight's own lobe (the blur,
 * lights/surround.ts). Builder.
 */
export declare const SHEEN_MIRROR = 1;
/**
 * MatOut's `aniso` 0 picks specLobe's other lobe, the round one that paper and ink take, whose width reads `rough` on
 * another scale (exponent 8 to 128). A sheen that went through it at `anisotropy` 0 drew its highlight 2.9 times narrower
 * than at 0.01 (roughness 0.5), and could never be polished. So a sheen with no streak takes ANISO_ROUND, never 0.
 */
export declare function sheen(opts: SheenOptions): Material;
