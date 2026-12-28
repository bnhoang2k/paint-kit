import type { Vec3 } from "../palette.ts";
import type { AirOptions } from "../types.ts";
/**
 * Below this length the view's projection onto the plane across up counts as zero (a view straight along up), and
 * `horizonDirOf` returns its fixed direction (`horizonFallback`). Builder: float32's epsilon is 1.2e-7, and a unit
 * vector's projection rounds to about that, so 1e-6 is the smallest length that is surely a direction and not rounding.
 */
export declare const HORIZON_EPS = 0.000001;
/**
 * How far above the horizon the haze reads the sky, as the sine of the angle. `pkSurround` (lights/sky.ts) gives
 * nothing at or below the horizon (`u <= 0`), and a direction in the plane across up has u 0 up to rounding, so it
 * would read 0 or the horizon's colour by the sign of a rounding error. The haze reads the sky this hair above it, the
 * limit from above: the horizon's colour plus 1e-4 of the zenith's difference, under a quarter of one 8-bit step.
 * Builder: 1e-4 is about 800 times float32's rounding of a unit dot product (about 1.2e-7), so u stays positive.
 */
export declare const HORIZON_LIFT = 0.0001;
/**
 * `PaintOptions.air` checked: unset or null is no air (null); otherwise `density` and `metres` must each be a finite
 * number at or above 0. Throws a RangeError naming the member otherwise. The two numbers are copied, so a later change
 * to the caller's object does not reach the painter.
 */
export declare function checkAir(air: unknown): AirOptions | null;
/** The share of light kept over `dist` short sides of this air: exp(-density x dist x metres). The twin of GLSL `pkAirKeep`. */
export declare function airKeep(air: AirOptions, dist: number): number;
/**
 * The fixed direction in the plane across `up` that `horizonDirOf` returns for a view straight along up: up crossed
 * with the x axis (or with the y axis when up lies within about 26 degrees of x, |up.x| at or above 0.9), normalised.
 * For the default up, +z, it is cross(+z, +x) = +y. Unit length and across up for every unit up.
 */
export declare function horizonFallback(up: Vec3): Vec3;
/**
 * The view direction `dir` projected onto the plane across `up` (unit), normalised: the direction of the horizon the
 * ray looks toward. At a view straight along up (the projection shorter than HORIZON_EPS) it returns
 * `horizonFallback(up)`, with no divide by zero. The twin of GLSL `horizonDirOf`.
 */
export declare function horizonDirOf(dir: Vec3, up: Vec3): Vec3;
/**
 * The display output's haze on a pixel whose ray meets the plane, the twin of shade.ts DISPLAY_HAZE's line:
 * `col x keep + H x (1 - keep)` on the composited colour (surface, bare ground, emitted light), with H the haze's light
 * (`pkHazeLight`: the sky a hair above the horizon, 0 with no surround).
 */
export declare function hazeDisplay(col: Vec3, keep: number, H: Vec3): Vec3;
/**
 * The linear output's haze on a premultiplied pixel whose ray meets the plane, the twin of shade.ts LINEAR_HAZE: the air
 * as an "over" layer, `rgb' = keep x rgb + (1 - keep) x H` and `a' = keep x a + (1 - keep)`. Laid over a scene B this
 * gives `keep x (rgb + (1 - a) x B) + (1 - keep) x H`, the display's haze of the whole composite.
 */
export declare function hazeOver(rgb: Vec3, a: number, keep: number, H: Vec3): {
    rgb: Vec3;
    a: number;
};
/**
 * GLSL. `uAir`: x the density per metre, y the metres per short side (`PaintOptions.air`), set every draw on a paint
 * with air. `pkAirKeep(dist)`: the share of light kept over `dist` short sides. Under PK_CAMERA as well:
 * `horizonDirOf(dir)`, `pkHazeLight(dir)` (the light the air adds: the sky's radiance a hair above the horizon in the
 * ray's direction, 0 with no surround), `pkHazeKeep(dist)` (the share kept, as the haze reads it) and
 * `pkHaze(col, keep, dir)` (the hazed colour).
 * The test faults: 'fog-constant-grey' adds a fixed grey in place of the sky's light; 'haze-screen-gradient' takes the
 * share kept from the distance through the camera kept at paint (`uFaultEye`, `uFaultInvViewProj`, declared only under
 * its define), not the camera in force; 'haze-screen-row' takes it from the pixel's screen row.
 */
export declare const GLSL_AIR: string;
