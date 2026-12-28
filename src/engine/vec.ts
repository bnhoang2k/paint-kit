// Three-number vectors, once for the camera, the lights and the laws.
import type { Vec3 } from "./palette.ts";

type V = readonly number[];
export const sub = (a: V, b: V): Vec3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
export const scale = (a: V, k: number): Vec3 => [a[0]! * k, a[1]! * k, a[2]! * k];
export const dot = (a: V, b: V): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const cross = (a: V, b: V): Vec3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
export const len = (a: V): number => Math.hypot(a[0]!, a[1]!, a[2]!);
/** `a` at length 1; the zero vector stays zero. */
export const unit = (a: V): Vec3 => {
  const l = len(a) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
/** Degrees as radians. */
export const rad = (deg: number): number => (deg * Math.PI) / 180;
