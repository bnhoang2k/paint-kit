import type { Rgba } from "../harness.ts";
import { type LawResult } from "./ctx.ts";
/** A frame's linear luminance at byte offset o (sRGB 8-bit decoded, Rec. 709 weights). */
export declare const linLum: (fr: Rgba) => (o: number) => number;
/**
 * The highlight's centroid [x, y] in px: the centroid of `on` minus `off` (linear luminance, positive part, as
 * weights), where the two frames differ only by a light's specular term. Null when the light adds no highlight.
 * `keep(pixel index)` limits it to some pixels (one material's slot).
 */
export declare function specularCentroid(on: Rgba, off: Rgba, keep?: (pixel: number) => boolean): [number, number] | null;
/**
 * Centroid [x, y] in px of the brightest `share` of the kept pixels (by luminance), ties included; all pixels when
 * `keep` is not given. The 1% default is the spec's (header, highlight (b)). Null when no pixel is kept.
 */
export declare function brightCentroid(lum: ArrayLike<number>, w: number, h: number, share?: number, keep?: (pixel: number) => boolean): [number, number] | null;
/** What the highlight law read at the key's two test positions (`dir`: the key's direction there). */
export type HighlightReading = {
    /** The specular difference's centroid at each position, null where the key adds no highlight. */
    specular: [[number, number] | null, [number, number] | null];
    /** The brightest-1% centroid of the key-only frame's fully covered pixels at each position, null with none. */
    bright: [[number, number] | null, [number, number] | null];
    /** How many frame pixels (b) reads: those whose sheet coverage is at least `relight.fullCoverage`. */
    read: number;
    dir: [number[], number[]];
    /** Declaring materials ("id (slot k)") whose slot has pixels on the frame but no specular difference there. */
    dull: string[];
    /** Declaring materials whose slot has no pixels on the frame. */
    offFrame: string[];
    /** Per declaring material on the frame: its own slot's specular and brightest-1% centroids at each position. */
    slots: {
        name: string;
        slot: number;
        specular: [[number, number] | null, [number, number] | null];
        bright: [[number, number] | null, [number, number] | null];
    }[];
};
/** Shift of centroid `a` to `b` along the light's screen motion (its direction's x right, y up; screen y runs down). */
export declare function shiftAlong(a: [number, number], b: [number, number], d0: number[], d1: number[]): number;
/** The highlight law's verdict: both conditions must pass; each failing one is named. */
export declare function highlightVerdict(r: HighlightReading, minShift: number, minBright: number): LawResult;
