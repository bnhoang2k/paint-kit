// What a law reads off one 8-bit pixel of a frame, once for every law: its luminance, its luma, and whether it is so
// bright that the finish has bent it. `p` is a pixel's index in the frame, `o` its first byte.
import { lumAt } from "../../engine/colour.js";
import { linLumAt } from "../image.js";
import { KNEE_8BIT } from "./ctx.js";
const peakAt = (d, o) => Math.max(d[o], d[o + 1], d[o + 2]);
/** Pixel p's linear luminance (sRGB 8-bit decoded, Rec. 709 weights). */
export const yOf = (f, p) => linLumAt(f.data, p * 4);
/** A frame's linear luminance by byte offset. */
export const linLum = (f) => (o) => linLumAt(f.data, o);
/** A frame's encoded luma, 0..1, by byte offset. */
export const encLum = (f) => (o) => lumAt(f.data, o) / 255;
/**
 * Whether a channel of pixel p is over the finish's shoulder (`SHOULDER_KNEE`; the knee's own code decodes to just under
 * it). There a frame is no longer light plus light, so a reading that takes one frame from another leaves the pixel out.
 */
export const overKnee = (f, p) => peakAt(f.data, p * 4) > KNEE_8BIT;
/** Whether a channel of pixel p has reached the knee's code: where a law that raises a light's level stops raising it. */
export const atKnee = (f, p) => peakAt(f.data, p * 4) >= KNEE_8BIT;
