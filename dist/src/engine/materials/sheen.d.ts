import type { Material } from "../types.ts";
import { type ToneOptions } from "./tone.ts";
export type SheenOptions = ToneOptions & {
    /** 0..1: the highlight's width (0.1 polished, 0.5 satin). */
    roughness: number;
    /** 0..1: how far the highlight streaks along the grain (0 round). */
    anisotropy: number;
};
/**
 * The surround's reflection on sheen (Phase 4 Task 32). `f0`: a metal takes its dim body's reflectance, read as the
 * Rec. 709 luminance of the body colour the shader sets (m.albedo, linear, before ink): the plan's "metals take their
 * dim body's reflectance", one number because MatOut.f0 is one channel, so a darker metal mirrors less and a token
 * change reaches it; the reflection is not tinted by the body (a limit). `SHEEN_MIRROR`: 1, a metal's whole surface
 * reflectance is specular (it has no body under it to scatter into); its width is the highlight's own lobe (the blur,
 * lights/surround.ts). Builder.
 */
export declare const SHEEN_MIRROR = 1;
export declare function sheen(opts: SheenOptions): Material;
