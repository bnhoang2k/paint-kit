import type { Rgba } from "../harness.ts";
/** Pixel p's linear luminance (sRGB 8-bit decoded, Rec. 709 weights). */
export declare const yOf: (f: Rgba, p: number) => number;
/** A frame's linear luminance by byte offset. */
export declare const linLum: (f: Rgba) => (o: number) => number;
/** A frame's encoded luma, 0..1, by byte offset. */
export declare const encLum: (f: Rgba) => (o: number) => number;
/**
 * Whether a channel of pixel p is over the finish's shoulder (`SHOULDER_KNEE`; the knee's own code decodes to just under
 * it). There a frame is no longer light plus light, so a reading that takes one frame from another leaves the pixel out.
 */
export declare const overKnee: (f: Rgba, p: number) => boolean;
/** Whether a channel of pixel p has reached the knee's code: where a law that raises a light's level stops raising it. */
export declare const atKnee: (f: Rgba, p: number) => boolean;
