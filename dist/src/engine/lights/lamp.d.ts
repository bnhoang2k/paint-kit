import { type Vec3 } from "../palette.ts";
import type { AirOptions, Light } from "../types.ts";
import { type ShadowOptions } from "./basic.ts";
export type LampOptions = {
    at: Vec3;
    aim: Vec3;
    /** Half angle of the cone, in degrees. */
    cone: number;
    /** Width of the cone's soft edge, in degrees, inside `cone`: full light at `cone - soft`, none at `cone`. */
    soft: number;
    /** How bright a flat sheet is at the aim point. Nearer the bulb it is brighter, farther it is dimmer. */
    level: number;
    kelvin: number;
    /** 0..1, how far the kelvin colour is tinted toward the ground's hue (default 0.15, as the key light). */
    tint?: number;
    /** 0..1, how much of its specular term the lamp gives (default 1); as the key light's `specular`. */
    specular?: number;
    /** The lamp casts a shadow from the sheet's height, away from its bulb; as the key light's `shadow`. */
    shadow?: ShadowOptions | null;
    /**
     * The lamp sits behind the sheet (Phase 4 Task 9), as the key's `behind`: its bulb `at` has z below 0, its light
     * reaches the sheet's back (cone, inverse square, lambert on the back's normal -n) and shows only through a material
     * that passes it. It gives no highlight, takes no `shadow` (a RangeError), and declares the transmit law in place of
     * falloff. Unset: a lamp on the front, as before. Structural: changing it recompiles.
     */
    behind?: boolean;
    /**
     * 0..1, the share of the air's scatter this lamp shows as a halo round its bulb (Phase 4 Task 27; header, "The halo").
     * Unset or null: no halo, and the lamp's shade text is as before. Set, it needs `PaintOptions.air` (`SCATTER_NEEDS_AIR`
     * at `paint` and `Painter.set`). Outside 0..1, not a finite number, or on a lamp `behind` the sheet (its light lights
     * no air in front), a RangeError. Structural: setting or clearing it recompiles.
     */
    scatter?: number | null;
};
/**
 * The light gathered along a ray from the inverse square of a point (header, "The halo"): the integral from 0 to `t` of
 * ds / (h^2 + (s + b)^2), (atan((t + b) / h) - atan(b / h)) / h. `h` (above 0) is the ray's closest distance to the
 * bulb, `b` the signed offset (d . (P - L)) so the closest point sits at s = -b, `t` the ray's length; `t` Infinity is the
 * ortho camera's ray and a camera's ray that misses the plane, (pi / 2 - atan(b / h)) / h (Math.atan(Infinity) is
 * pi / 2). The twin of the halo's GLSL.
 */
export declare function haloIntegral(h: number, b: number, t: number): number;
/**
 * The bulb's radius in metres, which softens the halo at its centre (header, "The bulb"): 0.03, half an A19 bulb's 60 mm
 * (the A-series name is the bulb's diameter in eighths of an inch: 19 / 8 inch is 60.3 mm), the common household bulb.
 * In short sides it is HALO_BULB / air.metres; a floor of 1e-6 metres guards metres 0 (no scatter then). Builder: the floor
 * only keeps the divide finite, since at metres 0 the scatter is 0 whatever the radius.
 */
export declare const HALO_BULB = 0.03;
/**
 * The phase function of air that scatters the same share of light every way: 1 / (4 pi) per steradian (isotropic
 * scattering; the phase function integrates to 1 over the sphere). The closed form needs it constant along the ray.
 */
export declare const HALO_PHASE: number;
/** The error a lamp with `scatter` and a paint with no `air` throws at `paint` and `Painter.set` (`checkScatterAir`). */
export declare const SCATTER_NEEDS_AIR = "paint-kit: lights.lamp's scatter needs air: set PaintOptions.air, or set the lamp's scatter to null";
/** Throws SCATTER_NEEDS_AIR when a light sets `scatter` (its props carry one that is not null) on a paint with no air. */
export declare function checkScatterAir(air: AirOptions | null, lights: readonly Light[]): void;
/**
 * The halo's light at one pixel (header, "The halo"): the twin of GLSL `halo_$`. `colour` is the lamp's colour as drawn
 * (its `colour` uniform: the kelvin tinted toward the palette, times the level), `aspect` the canvas's width / height,
 * `point` the surface point in sheet space ([s.q, s.height]), `view` the unit direction from it toward the eye (+z under
 * the ortho camera) and `t` the ray's length (Infinity under the ortho camera, else the distance to the eye). A camera's
 * ray that misses the plane (the sky): `point` the eye, `view` the ray's unit direction away from it, `t` Infinity.
 */
export declare function haloLight(lamp: Pick<LampOptions, "at" | "aim" | "scatter">, colour: Vec3, air: AirOptions, aspect: number, point: Vec3, view?: Vec3, t?: number): Vec3;
/** Page frame to sheet space: x right, y up, z toward the viewer, in short-side units, centred. */
export declare function pageToSheet([x, y, z]: Vec3, aspect: number): Vec3;
/** Sheet space back to the page frame. */
export declare function sheetToPage([x, y, z]: Vec3, aspect: number): Vec3;
/**
 * Where a ray from the lamp meets the sheet (z 0), as a page-frame point [x, y], or null if the ray misses it.
 * The ray is the lamp's aim turned by `offDeg` degrees. Along the aim (default), positive turns it farther from
 * the lamp's foot (the point on the sheet under the bulb), so `-k, 0, k` give three points at growing distance.
 * `across` turns it sideways instead; positive turns toward screen right when the lamp aims down the page.
 * `aspect` is the canvas width / height. The sheet's own height is ignored (it is a few thousandths).
 */
export declare function lampSheetPoint(lamp: Pick<LampOptions, "at" | "aim">, aspect: number, offDeg?: number, across?: boolean): [number, number] | null;
/**
 * The point on the ring `offDeg` degrees off the lamp's aim, at azimuth `azimuthDeg` around the aim, where it meets
 * the sheet (or null). Azimuth 0 turns along the aim away from the foot, 90 across toward screen right (as
 * `lampSheetPoint`'s `across`), 180 along toward the foot and 270 across toward screen left. At the four quarter
 * turns the point is exactly `lampSheetPoint`'s: 0 is `(offDeg)`, 180 `(-offDeg)`, 90 `(offDeg, true)` and 270
 * `(-offDeg, true)`, since the turn's cosine and sine are taken exact there (Phase 2 Task 2d: the falloff law's
 * outside probe sweeps this ring, and a page the old four-turn probe read keeps its point).
 */
export declare function lampRingPoint(lamp: Pick<LampOptions, "at" | "aim">, aspect: number, offDeg: number, azimuthDeg: number): [number, number] | null;
/**
 * A spot light; see the file header for the frame of `at` and `aim`. Test positions: the declared lamp, and the
 * lamp slid a quarter of the view along x toward the middle, its aim sliding with it (a lamp moving on a rail;
 * ruled by the Task 5 driver over the plan's "slides its `at`", so the pool of light moves rather than pivots).
 */
export declare function lamp(opts: LampOptions, declared?: LampOptions): Light;
