import type { PaletteSource, Vec3 } from "./palette.ts";
import { type AirOptions, type Camera, type Field, type Law, type Light, type Material, type TiltOptions } from "./types.ts";
export type FallbackInput = {
    palette: PaletteSource;
    fields: Field[];
    materials: Material[];
    lights: Light[];
    /** The world's up as resolved (`PaintOptions.up`), for `__paint.up()`. */
    up: Vec3;
    /** The air as resolved (`PaintOptions.air`), for `__paint.air()`. */
    air: AirOptions | null;
    /** The camera as resolved (`PaintOptions.camera`), for `__paint.camera()`, and the tilt, for `setCamera`'s check. */
    camera: Camera;
    tilt: TiltOptions | null;
    /** The pixel ratio the engine would have used, for `stats().dpr`. */
    dpr: number;
};
export type Fallback = {
    dispose(): void;
};
/** The laws the page's materials and lights declare now. A light whose `level` prop, as drawn at time `t`, is exactly 0 declares none. */
export declare const lawsOf: (materials: Material[], lights: Light[], t?: number) => Law[];
export declare function enterFallback(canvas: HTMLCanvasElement, input: FallbackInput): Fallback;
