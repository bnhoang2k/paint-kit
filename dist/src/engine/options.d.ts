import { type TestFault } from "./faults.ts";
import type { PaletteSource, Vec3 } from "./palette.ts";
import type { AirOptions, Camera, Field, HalftoneFinish, Light, Material, PaintOptions, TiltOptions } from "./types.ts";
/** Every option resolved: the one place `paint` reads options, URL overrides and the test seam. */
export type Resolved = {
    seed: number;
    detail: number;
    palette: PaletteSource;
    fields: Field[];
    materials: Material[];
    lights: Light[];
    grain: number;
    /** The halftone screen after light (`finish.halftone`), or null for none. */
    halftone: HalftoneFinish | null;
    sheetScale: number;
    /** The pointer tips the surface (`tilt`), or null for no tilt. */
    tilt: TiltOptions | null;
    /** The sky's direction in the sheet's frame (`up`), unit length. */
    up: Vec3;
    /** The eye (`camera`, camera.ts `checkCamera`): ortho unless the page declares a perspective camera. */
    camera: Camera;
    /** The air (`air`, glsl/air.ts `checkAir`): its density and metres, or null for none. */
    air: AirOptions | null;
    /** `PaintOptions.exportRepeat`, default true. */
    exportRepeat: boolean;
    /** `PaintOptions.metres`: the sheet's short side in metres, or undefined for a sheet with no real size. Same key as the option, so `set` keeps it. */
    metres: number | undefined;
};
export type Settings = {
    /** `?t=`: start frozen at this time. */
    startT: number | null;
    /**
     * `?nofloat=1`: act as a device without float render targets: an RGBA8 sheet, and `ctx.float` false, so fields
     * that need float targets (grown) draw nothing.
     */
    noFloat: boolean;
    /** `globalThis.__PAINT_TEST_FAULT`, read once. Only pages under test/faults set it. */
    fault: TestFault | "";
};
export declare const clamp01: (v: number) => number;
/**
 * A host draw's quality (`HostDraw.quality`): unset is 1; a number is clamped to 0..1 (so -1 draws as 0 and 2 as 1);
 * NaN, or anything not a number, throws, since no quality could be meant by it.
 */
export declare const qualityOf: (q: unknown) => number;
/** The screen's per-slot weights for the shade pass: 1 for each listed slot, 0 for the rest; every slot when unset. */
export declare const slotWeights: (slots: number[] | undefined) => [number, number, number, number];
/**
 * `PaintOptions.up` resolved: unset is +z (the sheet lying flat under the sky); any other vector is scaled to unit
 * length. Throws a RangeError on a vector that is not three finite numbers, or on the zero vector, which has no direction.
 */
export declare function worldUp(up: Vec3 | undefined): Vec3;
/** `ease`: the pointer ease in force (paint's `pointer.ease`, fixed at start), which a tilt driven by the pointer needs. `given`: as `check`. */
export declare function resolve(o: PaintOptions, url: URLSearchParams | undefined, ease: number | undefined, given?: Partial<PaintOptions>): Resolved;
export declare function settings(url: URLSearchParams): Settings;
