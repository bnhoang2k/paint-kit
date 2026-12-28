import type { Vec3 } from "../palette.ts";
/**
 * The reference taps' count (header; TS only since part C). Chosen by convergence on the TS twin (`surroundBlur`) with
 * the studio page's room and a sheen strip's lobes: see test/unit/reflect.test.ts and the Task 32 part A report.
 */
export declare const SURROUND_BLUR_TAPS = 128;
/** The blur's taps (header): `n` points of a unit 2D Gaussian, the midpoints of n equal-probability rings at the golden angle. */
export declare function blurTaps(n?: number): [number, number][];
/**
 * A highlight's lobe as the blur reads it: MatOut's `rough` and `aniso`, the grain (`tdir`, turned by the tilt) in the
 * room's frame, and MatOut's `blurRough` (the blur's own width where a material sets one, paper's varnish; the round
 * lobe reads it in place of `rough`, as `pkSurroundBlur` does; unset or below 0, `rough`).
 */
export type BlurLobe = {
    rough: number;
    aniso: number;
    grain: Vec3;
    blurRough?: number;
};
/**
 * The lobe's frame and slope widths (header), the GLSL `pkSurroundBlur`'s own: round, any frame about n and 1 / sqrt(e),
 * e = mix(8, 128, 1 - r) with r the lobe's blurRough where set (0 or above), else its rough; streaked, specLobe's frame
 * and (ax, ay) / sqrt(2). The reflect law's fit reads its widths (checks/laws/reflect.ts `blurSlopeSigma`).
 */
export declare function blurFrame(n: Vec3, lobe: BlurLobe): {
    t: Vec3;
    b: Vec3;
    sig: [number, number];
    e: number | null;
};
/** specLobe's lobe (shade.ts) for a light at unit `l`, before m.spec and the light: the blur's weight on the sphere, with the ray in front of the surface. */
export declare function lobeAt(n: Vec3, v: Vec3, l: Vec3, lobe: BlurLobe): number;
/**
 * The blurred reflection (header), the TS twin of GLSL `pkSurroundBlur`: the surround `L` (a unit direction to a
 * radiance) averaged over the lobe about the mirror of unit `v` in unit `n`, each tap by Schlick's curve on its own
 * facet, the weights normalised. `taps` defaults to SURROUND_BLUR_TAPS of `blurTaps`.
 */
export declare function surroundBlur(L: (dir: Vec3, cone: number) => Vec3, n: Vec3, v: Vec3, lobe: BlurLobe, f0: number, taps?: [number, number][]): Vec3;
/** The standard normal's CDF Phi (header), from Abramowitz and Stegun 7.1.26's erf (|error| under 1.5e-7): the twin of GLSL `pkPhi`. */
export declare function phi(x: number): number;
/** The standard normal's density phi (header): the twin of GLSL `pkPdf`. */
export declare const gaussPdf: (x: number) => number;
/**
 * The blurred ray as a Gaussian (header): the mirror ray `r0` and its moves `g1`, `g2` per unit of the lobe's two
 * Gaussian coordinates (the slope sigma along t and b, times the mirror map's derivative, perpendicular to r0), so the
 * ray is r0 + x1 g1 + x2 g2 with (x1, x2) a unit 2D Gaussian. The twin of the head of GLSL `pkSurroundBlur`.
 */
export type BlurRay = {
    r0: Vec3;
    g1: Vec3;
    g2: Vec3;
    sig: [number, number];
};
export declare function blurRay(n: Vec3, v: Vec3, lobe: BlurLobe): BlurRay;
/** The blurred ray's cosine to up as a Gaussian (header): its mean, pulled toward the horizon by exp(-spread / 2), and its sigma. The twin of GLSL `pkBlurUp`. */
export declare function blurUp(r: BlurRay, up: Vec3): {
    mu: number;
    su: number;
};
/**
 * The mean of a clamped gradient over u ~ N(mu, su^2) (header): 0 below u = 0, H + (Z - H) u on [0, 1], Z above 1. The
 * twin of GLSL `pkBlurGradient`: the sky's blur, and with H = Z the studio's walls.
 */
export declare function blurGradient(mu: number, su: number, H: Vec3, Z: Vec3): Vec3;
/**
 * The blurred reflection in closed form (header), the TS twin of GLSL `pkSurroundBlur`: Schlick's curve once at the
 * mirror direction times the surround's own closed read of the blurred ray (`at`: sky.ts `skyBlur`, studio.ts `studioBlur`).
 */
export declare function surroundBlurClosed(at: (r: BlurRay) => Vec3, n: Vec3, v: Vec3, lobe: BlurLobe, f0: number): Vec3;
/** The default diffuse: the surround's fill, scaled by its share. A surround may pass its own block (its faults). */
export declare const SURROUND_DIFFUSE = "  r.diffuse = vec3(0.0); // not-colour: a fill of 0 gathers nothing\n  if (u_$_fill > 0.0) r.diffuse = u_$_fill * pkSurroundFill(s.n);\n";
/**
 * The shared terms, after the surround's own GLSL: the fault 'fresnel-albedo', the reflection under a perspective
 * camera, and the light function. `diffuse` is the GLSL that sets r.diffuse.
 */
export declare const surroundTerms: (diffuse: string) => string;
/**
 * What a surround gives the shade pass, each member the body of one GLSL function (or a block) in the file's own names
 * (`u_$_...`). Every member is required, so a surround that leaves one out does not compile in TypeScript: the shade
 * pass, the haze, foil and the planted faults call all of them, each on some pages only.
 */
export type SurroundGlsl = {
    /** Its uniforms, constants and helper functions. `u_$_fill` and `u_$_mirror` (the two terms' shares) must be among them. */
    decls: string;
    /** `vec3 pkSurround(vec3 dir)`: the radiance from the sheet's centre along a direction. */
    radiance: string;
    /** `vec3 pkSurroundAt(vec3 p, vec3 dir)`: the radiance from the sheet point p. `return pkSurround(dir);` for one at infinity. */
    radianceAt: string;
    /** `vec3 pkSurroundBlurAt(vec3 p, vec3 r0, vec3 g1, vec3 g2)`: the mean over a blurred ray (header). It may call `pkBlurUp`, `pkBlurGradient` and `pkPhi`. */
    blurAt: string;
    /** `vec3 pkSurroundFill(vec3 n)`: the radiance gathered over the half of it a face sees. */
    fill: string;
    /** `vec3 pkSurroundBright(out vec3 dir)`: its brightest direction and the light from there (foil's grating). */
    bright: string;
    /** The lines of the light function that set `r.diffuse`: SURROUND_DIFFUSE, or that with the surround's own faults. */
    diffuse: string;
    /** The test fault 'fill-painted': the block that defines `vec3 pkFillPainted(vec3 col, vec3 light)`, or null for a surround the fault does not change. */
    fillPainted: string | null;
};
/** The one place a surround's GLSL is put together: its own functions, then the shared terms. */
export declare const surroundGlsl: (g: SurroundGlsl) => string;
