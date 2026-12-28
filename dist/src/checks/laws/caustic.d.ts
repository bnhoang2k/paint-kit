import type { PageHandle, Rgba } from "../harness.ts";
import { type Ctx, type LawResult, type LightInfo } from "./ctx.ts";
/** The caustic alone per pixel: linear luminance on over off, minus 1; NaN where off is under CAUSTIC_DARK. */
export declare function causticAlone(on: Rgba, off: Rgba): Float32Array;
/** The brightest `share` of the pixels `keep` marks (finite values only), ties included, as a 0/1 mask, and its cut. */
export declare function brightMask(v: Float32Array, keep: Uint8Array, share?: number): {
    mask: Uint8Array;
    cut: number;
};
/** What the caustic law read: the brightest 5%'s overlap across the two times, each time's concentration, and how many water pixels it read them on. */
export type CausticReading = {
    overlap: number;
    concentration: [number, number];
    px: number;
};
/** The caustic law's verdict: both conditions must pass; each failing one is named. Under MIN_SET_PX pixels it is partial. */
export declare function causticVerdict(r: CausticReading, minConcentration: number, maxOverlap: number, level?: number): LawResult;
/**
 * True when the finish's knee can change what the caustic law reads (header, caustic; Phase 2 Task 4). Only the
 * pixels the law reads count (`keep`: water, readable in both caustic-off frames). One of them biases the read when it
 * reaches the knee in its caustic-off frame (its ratio is then raised, unbounded), or in a caustic-on frame with its
 * c - 1 at or under that frame's cut. The knee only lowers an on frame, so a pixel clipped above the cut would read
 * above it unclipped too: the cut and the brightest 5% (concentration and overlap) are exact. A clipped pixel the law
 * leaves out changes nothing.
 */
export declare function kneeBiases(on: [Rgba, Rgba], off: [Rgba, Rgba], v: [Float32Array, Float32Array], keep: Uint8Array): boolean;
/** What `readCaustic` took: the caustic alone at the two times, the water's readable pixels, and the light's level. */
export type CausticFrames = {
    v: [Float32Array, Float32Array];
    w: number;
    h: number;
    keep: Uint8Array;
    level: number;
    clear: boolean;
};
/**
 * The caustic law's exposure (header, caustic): every light but light `i` off, grain 0, light `i` at `level` x its
 * declared level, or, when `level` is not given, halved from 1 until the knee cannot change what the law reads
 * (`kneeBiases`; `clear` false when it still can at the last level), with every absorbing water slot's `absorb` off.
 * Puts the lights, the grain and those materials back before it returns.
 */
export declare function readCaustic(h: PageHandle, lights: LightInfo[], i: number, level?: number): Promise<CausticFrames>;
export declare function caustic(c: Ctx): Promise<LawResult>;
