import type { Material } from "../types.ts";
export type PictureOptions = {
    /** URL of the colour picture: sRGB-encoded, as the export writes it (decoded to linear here). */
    color: string;
    /** URL of the normal picture: tangent space, +X right, +Y up (three.js's normalMap), `n * 0.5 + 0.5`. */
    normal: string;
    /** URL of the roughness picture: roughness in the green channel, 0..1. */
    rough: string;
    /** Metres one repeat of the pictures spans (the export's sidecar value). Carried for the page; the picture repeats once over the sheet. */
    metres?: number;
};
/**
 * The highlight's scale, `MatOut.spec`: three.js's standard material's dielectric reflectance at normal incidence,
 * F0 = 0.04 (an interface from air into index 1.5, `INK_F0`), the one highlight it lights a non-metal with; the live swatch drawn reduced takes the same value (shade.ts REDUCED_RESET). Reused from
 * the ink's own F0 so the two never drift apart.
 */
export declare const PICTURE_SPEC: number;
/** The material, from three pictures. Resolves when all three have loaded and decoded. */
export declare function picture(opts: PictureOptions): Promise<Material>;
