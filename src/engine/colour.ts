// The colour maths the engine and the checks share: the Rec. 709 luminance and the sRGB transfer curve, once.
// `linearToSrgb` is also written into page scripts by its own text (`toString`), so it names nothing outside itself.

/** The Rec. 709 luminance weights of linear red, green and blue. */
export const W709 = [0.2126, 0.7152, 0.0722] as const;

/** The weighted sum of the three channels from `o` on: the luminance of linear values, the luma of encoded ones. */
export const lumAt = (d: ArrayLike<number>, o: number): number => W709[0] * d[o]! + W709[1] * d[o + 1]! + W709[2] * d[o + 2]!;

/** Rec. 709 luminance of a linear colour. */
export const luminance = (c: readonly number[]): number => lumAt(c, 0);

/** The sRGB transfer curve, linear 0..1 to encoded 0..1. */
export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/** The sRGB transfer curve's inverse, encoded 0..1 to linear 0..1. */
export function srgbToLinear(v: number): number {
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}
