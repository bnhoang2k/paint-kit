import { type Ctx, type LawResult, type LightInfo } from "./ctx.ts";
import { type LawView } from "./view.ts";
export declare const hueDistance: (p: number, q: number) => number;
/** The CPU twin of the GLSL `ramp(t)`: t 0..1 walks the 5 stops, mixed in OKLab. */
/**
 * A tinting light's own hue as an OKLab (a, b) direction: the mean of its colours, a glow's ramp positions or an ember's
 * heat colours (edge and core) pulled to the ramp, built from the page's palette tokens. `unset` names tokens the page
 * leaves unset (the hue is then unknown). Shared by the tint law and the burn law's (c).
 */
export declare function lightAb(c: Ctx, info: LightInfo): Promise<{
    ab: [number, number];
} | {
    unset: string[];
}>;
/**
 * Under a camera, each frame pixel's distance on the sheet's plane from the page point `at`, short-side units (the
 * tint law's region): the page point the pixel's centre shows (view.ts `frameToPage`), both taken to the sheet's frame.
 * NaN where the pixel's ray misses the plane.
 */
export declare function tintDistances(v: LawView, at: [number, number]): Float32Array;
export declare function tint(c: Ctx): Promise<LawResult>;
