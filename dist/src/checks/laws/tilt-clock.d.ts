import { type Ctx } from "./ctx.ts";
/**
 * Runs `f` with the surface held at tilt [0, 0], then hands the tilt back to the pointer. `max` is the page's largest
 * tilt in degrees (`__paint.tiltOptions()`), 0 on a page that does not tilt, which is left alone.
 */
export declare function heldFlat<T>(c: Ctx, f: (max: number) => Promise<T>): Promise<T>;
/** The colour change per point (`pointChromaShift`, over `keep`) between tilt [0, 0] and half of `max` about the vertical axis, nothing else moved; null when the page does not tilt. */
export declare function tiltShift(c: Ctx, max: number, keep: (p: number) => boolean): Promise<number | null>;
/**
 * The clock: one second on, nothing moved. The lights are held at their place at t (`restore` sets the props
 * `__paint.lights()` read at t, so a light whose place is a function of time stands still); a light through water draws
 * its caustic from the clock in its own shader, so it is read through still water (caustic 0). The sheet is read at t and
 * again at t + 1, and only the pixels of `keep` where it held are compared: `time` is their mean change (null when fewer
 * than MIN_SET_PX held), `still` their share of `keep`, `stillPx` their count. `tex` is the sheet's size in texels, as the law read it.
 */
export declare function clockChange(c: Ctx, tex: {
    w: number;
    h: number;
}, keep: (p: number) => boolean): Promise<{
    time: number | null;
    still: number;
    stillPx: number;
}>;
