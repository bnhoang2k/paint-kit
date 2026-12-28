// What a law reads off one 8-bit pixel of a frame, once for every law: its luminance, its luma, and whether it is so
// bright that the finish has bent it. `p` is a pixel's index in the frame, `o` its first byte.
import { lumAt } from "../../engine/colour.ts";
import type { Rgba } from "../harness.ts";
import { linLumAt } from "../image.ts";
import { KNEE_8BIT } from "./ctx.ts";

const peakAt = (d: ArrayLike<number>, o: number): number => Math.max(d[o]!, d[o + 1]!, d[o + 2]!);

/** Pixel p's linear luminance (sRGB 8-bit decoded, Rec. 709 weights). */
export const yOf = (f: Rgba, p: number): number => linLumAt(f.data, p * 4);
/** A frame's linear luminance by byte offset. */
export const linLum = (f: Rgba) => (o: number) => linLumAt(f.data, o);
/** A frame's encoded luma, 0..1, by byte offset. */
export const encLum = (f: Rgba) => (o: number) => lumAt(f.data, o) / 255;

/**
 * Whether a channel of pixel p is over the finish's shoulder (`SHOULDER_KNEE`; the knee's own code decodes to just under
 * it). There a frame is no longer light plus light, so a reading that takes one frame from another leaves the pixel out.
 */
export const overKnee = (f: Rgba, p: number): boolean => peakAt(f.data, p * 4) > KNEE_8BIT;
/** Whether a channel of pixel p has reached the knee's code: where a law that raises a light's level stops raising it. */
export const atKnee = (f: Rgba, p: number): boolean => peakAt(f.data, p * 4) >= KNEE_8BIT;
