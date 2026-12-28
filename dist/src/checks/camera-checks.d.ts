import type { Camera } from "../engine/types.ts";
import type { CheckOpts, Scheme, Target } from "./types.ts";
/** The page's ortho twin: the same call drawn through the ortho camera (`camera=ortho`). */
export declare const orthoTwin: (t: Target) => Target;
/** falloff's exponent under the camera and on the ortho twin, and their gap. */
export declare function falloffTwin(t: Target, opts: CheckOpts, scheme: Scheme): Promise<{
    camera: number;
    ortho: number;
    gap: number;
    lines: string[];
}>;
/** tint's inside chroma gain under the camera and on the ortho twin, and |ln| of their ratio. */
export declare function tintTwin(t: Target, opts: CheckOpts, scheme: Scheme): Promise<{
    camera: number;
    ortho: number;
    gap: number;
    lines: string[];
}>;
type Geo = {
    centroid: [number, number] | null;
    raised: [number, number] | null;
    raisedZ: number;
};
/**
 * The side the oracle predicts at one test position, px: its shadow centroid's step from its raised centroid (at the
 * raised region's mean height) along the screen direction a STEP away from the key across the plane makes there, all
 * through `sheetToPixel`. Null when a point is behind the eye.
 */
export declare function predictedSide(cam: Camera, view: {
    w: number;
    h: number;
}, geo: Geo, dir: readonly number[]): number | null;
/** The shadow checks on a camera page with a key: per test position, the side's error and the share's twin gap. */
export declare function shadowChecks(t: Target, opts: CheckOpts, scheme: Scheme): Promise<{
    positions: {
        side: number | undefined;
        predicted: number | null;
        sideError: number;
        shareGap: number;
        share: (number | undefined)[];
        dir: number[];
    }[];
    lines: string[];
}>;
/**
 * The camera checks of a camera page, by the law its bar.json declares first, as measured keys (scripts/measure.mjs
 * kind `camera`): camera.falloffGap, camera.tintGap, or camera.shadowSide.k and camera.shadowShareGap.k.
 */
export declare function cameraCheckReading(t: Target, opts: CheckOpts, scheme: Scheme): Promise<{
    status: "measured" | "partial";
    line: string;
    measured: Record<string, number>;
}>;
export {};
