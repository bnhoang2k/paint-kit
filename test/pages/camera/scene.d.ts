// Types for scene.js (the camera test page's scene), so the TypeScript rows can read its sizes.
import type { Vec3 } from "../../../src/engine/palette.ts";
import type { Camera, PaintOptions } from "../../../src/engine/types.ts";

export declare const CARD: { half: readonly [number, number]; corner: number; lift: number; bevel: number; strip: readonly [number, number] };
export declare const KEY: { dir: Vec3; level: number; kelvin: number };
export declare const SHEEN: { tone: number; roughness: number; anisotropy: number };
export declare const PERSPECTIVE: Extract<Camera, { kind: "perspective" }>;
export declare const MILD: Extract<Camera, { kind: "perspective" }>;
export declare const STEEP: Extract<Camera, { kind: "perspective" }>;
export declare function cameraScene(kit: unknown, o?: { plane?: boolean; key?: Record<string, unknown> }): PaintOptions;
