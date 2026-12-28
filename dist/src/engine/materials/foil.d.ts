import type { Material } from "../types.ts";
import type { PullTarget } from "../spectrum.ts";
import { type ToneOptions } from "./tone.ts";
/** Groove spacing range in um: holo film is sold at 500 to 1000 lines per mm (bars/10-foil-card/study.md, "The grating mechanism"). */
export declare const FOIL_SPACING: {
    readonly min: 1;
    readonly max: 2;
};
/** Orders a foil may sum: 1 up to Stam's 7 (GPU Gems chapter 8). */
export declare const FOIL_ORDERS: {
    readonly min: 1;
    readonly max: 7;
    readonly default: 2;
};
/**
 * The default `roughness`: how far the grooves wander from straight and the film from flat, as the width of the lobe
 * along the grooves. Builder: 0.3 is `sheen`'s satin end, wide enough that a key light off the grooves' square still
 * finds colour on a laid-on foil (an ideal grating shows colour only exactly square to the light); no source gives it.
 */
export declare const FOIL_ROUGHNESS = 0.3;
/**
 * The film's grain, the fine structure the detail dial draws: laminated holo film is not glass-flat. Up close it shows
 * an orange-peel waviness from the board under it, and that waviness breaks a band of colour into a fine sparkle. It is
 * drawn as a micro-slope on the foil's normal, two seeded noises (one per slope axis, zero-mean) at the rest position,
 * scaled by `uDetail`: none at detail 0, so a point's colour there is its groove's and its tilt's alone.
 * - `cycles`: noise cycles per sheet texel, 1 / 3. Builder: features about 3 texels across, the size film's orange peel
 *   shows at on a card drawn a few hundred px wide (a few tenths of a mm); finer than sheen's brushing along the grain
 *   (0.015 cycles per texel), coarser than its 0.9 across, as the grain is round, not streaked.
 * - `slope`: the micro-slope at detail 1, 0.025. Builder: tipping the normal by s moves X.(l + v) by up to about
 *   1.8 s, so 0.025 moves it by up to 0.045, within one band's spread (`GRATING_SPREAD`, 0.05, which already counts the
 *   film's waviness). The sparkle then stays inside each band's colour family; it never jumps a pixel to another hue.
 *   Sheen's brush is 0.12, but a metal's white highlight can take that; a grating's hue would scatter across the
 *   spectrum (hue soup).
 */
export declare const FOIL_GRAIN: {
    readonly cycles: number;
    readonly slope: 0.025;
};
/**
 * The surround's reflection on foil (Phase 4 Task 32), as sheen's (sheen.ts `SHEEN_MIRROR`): `f0` the luminance of the
 * dim metal body; the mirror share 1 (builder: a metal film scatters nothing into a body). On grooved texels the plain
 * share (1 - diffract) and the zeroth order (diffract x FOIL_ZERO_ORDER, below) take it, and the grating share reads the
 * surround's brightest direction (lights/surround.ts).
 */
export declare const FOIL_MIRROR = 1;
/**
 * The grating's zeroth order (Phase 4 Task 32 part C, ruling 5; the owner's call of 2026-11-30): a grooved texel still
 * mirrors part of the surround, as a real grating does in its zeroth order. On foil the surround's mirror term is scaled
 * by (1 - diffract) + diffract x FOIL_ZERO_ORDER (lights/surround.ts, the light function's PK_GRATING block); the grating
 * share it takes from the surround is unchanged, and the key lights' grating mix is not touched (an open owner note).
 * Builder: 0.1, reasoned from a derivation that needs no source, not from a measured foil. A thin sinusoidal phase
 * grating of peak-to-peak phase excursion m multiplies the light by exp(i (m / 2) sin x). The Jacobi-Anger expansion is
 * exp(i (m / 2) sin x) = sum over q of J_q(m / 2) e^(i q x), so order q carries J_q(m / 2)^2 of the light and the zeroth
 * order's share is J_0(m / 2)^2. A foil embossed for the brightest first order sits at m / 2 = 1.841, where J_1^2 = 0.339
 * is largest; its zeroth order there is J_0(1.841)^2 = 0.0999. The value 0.1 is labelled builder for that depth choice:
 * no source gave the depth of a sold holographic foil's grooves, so the brightest-first-order foil stands in. Written
 * before any reading.
 */
export declare const FOIL_ZERO_ORDER = 0.1;
/**
 * Foil's grooves, derived at level 0 for a perspective camera (Phase 4 Task 28 part F3, `Material.derive`). A groove
 * heading is axial: the grating (glsl/grating.ts) reads it through dot(h, along) squared and abs(dot(across, w)), both
 * even in the heading, so a heading and its reverse are the same grooves. A footprint of mixed headings must not average
 * them as vectors: 0 and 90 degrees cancel to a short vector, which dimmed the grating by its length (part E: -11 to -13%
 * far). So the grade (the direction's length, the grating's share of the highlight) is stored as a share, and the
 * heading in its doubled-angle form, grade x (cos 2t, sin 2t), whose mean is the axial mean (encoded 0.5 + 0.5 v).
 * Without a written direction the ortho path's +x at grade 1. Read by pkDerivedRead over foil's own texels.
 */
export declare const FOIL_DERIVE = "\nvec4 derive_$(vec2 uv) {\n  vec2 d = uHasDir > 0.5 ? dirDecode(textureLod(uDirTex, uv, 0.0)) : vec2(1.0, 0.0);\n  float len = length(d);\n  float grade = min(len, 1.0);\n  vec2 h = len > 1e-6 ? d / len : vec2(1.0, 0.0);\n  vec2 dbl = grade * vec2(h.x * h.x - h.y * h.y, 2.0 * h.x * h.y);\n  return vec4(0.5 + 0.5 * dbl, grade, 1.0);\n}\n";
export type FoilOptions = ToneOptions & {
    /** Groove spacing in micrometres, 1.0 to 2.0 (the range holo film is sold at). */
    spacing: number;
    /** Diffraction orders summed, 1 to 7; default 2. */
    orders?: number;
    /** 0..1: how far the foil's colour is pulled toward the page's ramp (0 the raw spectrum). */
    pull: number;
    /** Where the pull goes: `"nearest"` ramp stop, or the `"ground"`'s hue (`pullToRamp`). */
    pullTarget: PullTarget;
    /** 0..1: the width of the highlight along the grooves (the grooves' wander); default 0.3 (builder). */
    roughness?: number;
};
export declare function foil(opts: FoilOptions): Material;
