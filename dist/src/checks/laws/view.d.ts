import type { Vec3 } from "../../engine/palette.ts";
import type { Camera, Law } from "../../engine/types.ts";
import type { Ctx, LawResult } from "./ctx.ts";
/** The camera a law reads the page through: the page's `Camera`, or the host's refusal (its message). */
export type LawCamera = Camera | {
    kind: "host";
    why: string;
};
/**
 * The page's camera (`__paint.camera()`), read once per context. An engine copy from before the camera has no
 * `camera` member and draws ortho. In host mode the hook throws HOST_CAMERA_READ while a host camera is in force:
 * that is `host`. Any other throw is not the host's refusal, so it is thrown on.
 */
export declare function lawCamera(c: Pick<Ctx, "h" | "camera">): Promise<LawCamera>;
/** The camera named in a law's line: what draws the frame, so a partial says which camera it could not read through. */
export declare function cameraWhy(cam: Exclude<LawCamera, {
    kind: "ortho";
}>): string;
/**
 * The camera's verdict on a law that maps sheet points to frame pixels the ortho way (`maps` says what it maps): null
 * under the ortho camera (the law reads as it always has), else partial, naming the camera and what the law maps.
 */
export declare function cameraVerdict(law: Law, maps: string, cam: LawCamera): LawResult | null;
/**
 * The camera's verdict on a law that needs a perspective camera (`needs` says what for: the sky law's visible sky): null
 * under a perspective camera (the law reads), else partial, naming the camera and what the law needs. Under the ortho
 * camera every ray runs straight down and meets the plane, so nothing the law needs is drawn.
 */
export declare function needsVerdict(law: Law, needs: string, cam: LawCamera): LawResult | null;
/** The partial of a law that maps its points through the camera, under a host camera (which it cannot read). */
export declare function hostVerdict(law: Law, cam: LawCamera): LawResult | null;
/** The frame a law maps into: its camera and its size in px. */
export type LawView = {
    camera: Camera;
    w: number;
    h: number;
};
/** A page point (a point of the sheet, at height `z`) as the frame point that shows it; null behind the eye. Ortho: the point itself. */
export declare function pageToFrame(v: LawView, p: readonly [number, number], z?: number): [number, number] | null;
/** A frame point as the page point (on the sheet's plane) it shows; null when its ray misses the plane. Ortho: the point itself. */
export declare function frameToPage(v: LawView, f: readonly [number, number]): [number, number] | null;
/** The view ray through a frame point, in the sheet's frame (unit direction); null under the ortho camera, whose rays all run straight down. */
export declare function frameRay(v: LawView, f: readonly [number, number]): {
    origin: Vec3;
    dir: Vec3;
} | null;
/** True when a page point lies on the sheet (inside 0..1 on both axes): off it there is no sheet to light, under any camera. */
export declare const onSheet: (p: readonly [number, number] | null) => p is [number, number];
/**
 * The central difference's half step, short-side units (builder): small against anything the laws map (a texel is
 * 1/600 at 960 x 600, the shadow test card's lift 0.03), so the camera's map is linear over it, and large against
 * float64 rounding (about 1e-16 of a coordinate near 1, so the difference's error is about 1e-12 of the step).
 */
export declare const STEP = 0.0001;
/**
 * The screen vector, px (x right, y down), that a small move `d` across the plane at height `z` at page point `p`
 * makes: the camera's derivative there times `d` (`d` in the sheet's frame, x right, y up, short-side units), by a
 * central difference over STEP. Null when either side is behind the eye.
 */
export declare function frameStep(v: LawView, p: readonly [number, number], d: readonly [number, number], z?: number): [number, number] | null;
/**
 * A set of sheet texels (`hit`, indices into a `gw` x `gh` grid, rows top down, as `__paint.sheetRegion` reads it)
 * seen through a camera: the share of the frame's pixels whose ray meets the plane on one of them (each pixel's
 * centre, `frameToPage`, floored to its texel), and how many of the texels' centres the frame does not show (their
 * `pageToFrame` outside the frame, or behind the eye). The shadow law's predicted share under a camera. Not for the
 * ortho camera: there a texel is a pixel and the share is the texels' own.
 */
export declare function texelsInFrame(v: LawView, hit: readonly number[], gw: number, gh: number): {
    share: number;
    outside: number;
};
