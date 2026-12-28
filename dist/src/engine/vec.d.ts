import type { Vec3 } from "./palette.ts";
type V = readonly number[];
export declare const sub: (a: V, b: V) => Vec3;
export declare const scale: (a: V, k: number) => Vec3;
export declare const dot: (a: V, b: V) => number;
export declare const cross: (a: V, b: V) => Vec3;
export declare const len: (a: V) => number;
/** `a` at length 1; the zero vector stays zero. */
export declare const unit: (a: V) => Vec3;
/** Degrees as radians. */
export declare const rad: (deg: number) => number;
export {};
