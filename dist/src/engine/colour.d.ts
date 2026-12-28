/** The Rec. 709 luminance weights of linear red, green and blue. */
export declare const W709: readonly [0.2126, 0.7152, 0.0722];
/** The weighted sum of the three channels from `o` on: the luminance of linear values, the luma of encoded ones. */
export declare const lumAt: (d: ArrayLike<number>, o: number) => number;
/** Rec. 709 luminance of a linear colour. */
export declare const luminance: (c: readonly number[]) => number;
/** The sRGB transfer curve, linear 0..1 to encoded 0..1. */
export declare function linearToSrgb(c: number): number;
/** The sRGB transfer curve's inverse, encoded 0..1 to linear 0..1. */
export declare function srgbToLinear(v: number): number;
