// The air and its haze in the shade pass (Phase 4 Task 26). `PaintOptions.air` says how much the air scatters:
// `density` per metre and `metres` per short side. Two things read it and neither can read the other (no light can
// read another): the haze here, and the lamp's halo (Task 27). So it is an engine setting, as `up` and the camera are.
//
// The haze is air between the eye and a surface (spec, "Haze"). Over a distance d (short-side units) light keeps
//   keep(d) = exp(-density x d x metres),
// Beer-Lambert's law with a uniform extinction density x metres per short side. The light the air scatters toward the
// eye over the same path is the sky's own radiance toward the horizon in that direction, so the hazed colour is
//   col x keep + L_sky(horizonDirOf(dir)) x (1 - keep).
// The source is the teardown's first rule: fog and haze are never free constants; they come from the same sky function
// the camera sees (`pkSurround`, lights/sky.ts). With no surround on the paint the added light is 0: the haze only dims.
//
// Stitched into the shade source only on a paint with air (`shadeSource`'s `air`, which defines PK_AIR). `uAir` and
// `pkAirKeep` compile under PK_AIR alone (the halo reads them too); the haze compiles only under PK_CAMERA as well:
// `s.dist` exists only under a perspective camera, and under the ortho camera every pixel is the same distance away,
// so there is nothing to fade. main() applies the haze as the last step before the finish (shade.ts DISPLAY_HAZE and
// LINEAR_HAZE): after the coverage mix, the light added after it (pkEmit) and the halftone screen, so the bare ground
// and a surface's emitted light are hazed with the surface. Only where the ray meets the plane: a sky pixel's distance
// is infinite, and keep 0 there would flatten the whole dome to its horizon colour. Needs uUp (shade.ts GLSL_SURF); the faults read uGround (palette.ts), pkFrag(),
// uView and PK_RAY_EPS (glsl/camera.ts).
import type { Vec3 } from "../palette.ts";
import type { AirOptions } from "../types.ts";

/**
 * Below this length the view's projection onto the plane across up counts as zero (a view straight along up), and
 * `horizonDirOf` returns its fixed direction (`horizonFallback`). Builder: float32's epsilon is 1.2e-7, and a unit
 * vector's projection rounds to about that, so 1e-6 is the smallest length that is surely a direction and not rounding.
 */
export const HORIZON_EPS = 1e-6;

/**
 * How far above the horizon the haze reads the sky, as the sine of the angle. `pkSurround` (lights/sky.ts) gives
 * nothing at or below the horizon (`u <= 0`), and a direction in the plane across up has u 0 up to rounding, so it
 * would read 0 or the horizon's colour by the sign of a rounding error. The haze reads the sky this hair above it, the
 * limit from above: the horizon's colour plus 1e-4 of the zenith's difference, under a quarter of one 8-bit step.
 * Builder: 1e-4 is about 800 times float32's rounding of a unit dot product (about 1.2e-7), so u stays positive.
 */
export const HORIZON_LIFT = 1e-4;

/**
 * `PaintOptions.air` checked: unset or null is no air (null); otherwise `density` and `metres` must each be a finite
 * number at or above 0. Throws a RangeError naming the member otherwise. The two numbers are copied, so a later change
 * to the caller's object does not reach the painter.
 */
export function checkAir(air: unknown): AirOptions | null {
  if (air === undefined || air === null) return null;
  if (typeof air !== "object" || Array.isArray(air)) throw new RangeError(`paint-kit: air must be { density, metres } or null, got ${JSON.stringify(air)}`);
  const a = air as Record<string, unknown>;
  for (const k of ["density", "metres"] as const) {
    const v = a[k];
    if (!(typeof v === "number" && Number.isFinite(v) && v >= 0)) throw new RangeError(`paint-kit: air's ${k} must be a finite number at or above 0, got ${String(v)}`);
  }
  return { density: a["density"] as number, metres: a["metres"] as number };
}

/** The share of light kept over `dist` short sides of this air: exp(-density x dist x metres). The twin of GLSL `pkAirKeep`. */
export function airKeep(air: AirOptions, dist: number): number {
  return Math.exp(-air.density * dist * air.metres);
}

/**
 * The fixed direction in the plane across `up` that `horizonDirOf` returns for a view straight along up: up crossed
 * with the x axis (or with the y axis when up lies within about 26 degrees of x, |up.x| at or above 0.9), normalised.
 * For the default up, +z, it is cross(+z, +x) = +y. Unit length and across up for every unit up.
 */
export function horizonFallback(up: Vec3): Vec3 {
  const axis: Vec3 = Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const c: Vec3 = [up[1] * axis[2] - up[2] * axis[1], up[2] * axis[0] - up[0] * axis[2], up[0] * axis[1] - up[1] * axis[0]];
  const l = Math.hypot(c[0], c[1], c[2]);
  return [c[0] / l, c[1] / l, c[2] / l];
}

/**
 * The view direction `dir` projected onto the plane across `up` (unit), normalised: the direction of the horizon the
 * ray looks toward. At a view straight along up (the projection shorter than HORIZON_EPS) it returns
 * `horizonFallback(up)`, with no divide by zero. The twin of GLSL `horizonDirOf`.
 */
export function horizonDirOf(dir: Vec3, up: Vec3): Vec3 {
  const u = dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2];
  const p: Vec3 = [dir[0] - u * up[0], dir[1] - u * up[1], dir[2] - u * up[2]];
  const l = Math.hypot(p[0], p[1], p[2]);
  return l < HORIZON_EPS ? horizonFallback(up) : [p[0] / l, p[1] / l, p[2] / l];
}

/**
 * The display output's haze on a pixel whose ray meets the plane, the twin of shade.ts DISPLAY_HAZE's line:
 * `col x keep + H x (1 - keep)` on the composited colour (surface, bare ground, emitted light), with H the haze's light
 * (`pkHazeLight`: the sky a hair above the horizon, 0 with no surround).
 */
export function hazeDisplay(col: Vec3, keep: number, H: Vec3): Vec3 {
  return [col[0] * keep + H[0] * (1 - keep), col[1] * keep + H[1] * (1 - keep), col[2] * keep + H[2] * (1 - keep)];
}

/**
 * The linear output's haze on a premultiplied pixel whose ray meets the plane, the twin of shade.ts LINEAR_HAZE: the air
 * as an "over" layer, `rgb' = keep x rgb + (1 - keep) x H` and `a' = keep x a + (1 - keep)`. Laid over a scene B this
 * gives `keep x (rgb + (1 - a) x B) + (1 - keep) x H`, the display's haze of the whole composite.
 */
export function hazeOver(rgb: Vec3, a: number, keep: number, H: Vec3): { rgb: Vec3; a: number } {
  return { rgb: hazeDisplay(rgb, keep, H), a: keep * a + (1 - keep) };
}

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
export const GLSL_AIR = /* glsl */ `
uniform vec2 uAir;
float pkAirKeep(float dist) { return exp(-uAir.x * dist * uAir.y); }
#ifdef PK_CAMERA
const float PK_HORIZON_EPS = ${HORIZON_EPS.toExponential(7)};
const float PK_HORIZON_LIFT = ${HORIZON_LIFT.toExponential(7)};
// The view projected onto the plane across up, normalised. At a view straight along up the projection is zero, and it
// returns a fixed direction in that plane: up crossed with +x (with +y when up lies near x), as glsl/air.ts
// horizonFallback does.
vec3 horizonDirOf(vec3 dir) {
  vec3 p = dir - dot(dir, uUp) * uUp;
  float l = length(p);
  if (l >= PK_HORIZON_EPS) return p / l;
  vec3 axis = abs(uUp.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0); // not-colour: an axis to cross up with
  return normalize(cross(uUp, axis));
}
vec3 pkHazeLight(vec3 dir) {
#if defined(PK_FAULT_FOG_CONSTANT_GREY)
  // The test fault 'fog-constant-grey': a fixed grey in place of the sky's light, the blind page's fog. It is a colour
  // from a page token (the ground's luminance in every channel, through fromPage as uGround is), but fixed: it does not
  // follow the sky's tokens, and it adds light with the sky at level 0 or with no sky at all (the haze law's (b)).
  return vec3(dot(uGround, vec3(0.2126, 0.7152, 0.0722))); // not-colour: Rec. 709 weights; the result is the ground's grey
#elif defined(PK_SURROUND)
  return pkSurround(normalize(horizonDirOf(dir) + PK_HORIZON_LIFT * uUp));
#else
  return vec3(0.0); // not-colour: no surround, so the air adds no light
#endif
}
#ifdef PK_FAULT_HAZE_SCREEN_GRADIENT
uniform vec3 uFaultEye; // not-colour: the fault's kept eye, in the sheet's frame
uniform mat4 uFaultInvViewProj; // not-colour: the fault's kept clip space to the sheet's frame
#endif
float pkHazeKeep(float dist) {
#if defined(PK_FAULT_HAZE_SCREEN_GRADIENT)
  // The test fault 'haze-screen-gradient': the haze reads distance through the camera it was painted with (paint.ts
  // keeps it at paint and at a page's own set, not at the hook's setCamera), not the camera in force. The pixel's ray
  // through that kept camera meets the plane as pkCameraHit's does (glsl/camera.ts), and its distance sets the share
  // kept. Under the paint-time camera that is the honest haze exactly; after setCamera tips the view, the haze stays
  // where it was on the screen (the haze law's (c)). A kept ray that misses the plane keeps nothing.
  vec2 fndc = pkFrag() / uView * 2.0 - 1.0;
  vec4 fa = uFaultInvViewProj * vec4(fndc, -1.0, 1.0);
  vec4 fb = uFaultInvViewProj * vec4(fndc, 1.0, 1.0);
  vec3 fdir = normalize(fb.xyz / fb.w - fa.xyz / fa.w);
  if (uFaultEye.z <= 0.0 || fdir.z >= -PK_RAY_EPS) return 0.0;
  return pkAirKeep(-uFaultEye.z / fdir.z);
#elif defined(PK_FAULT_HAZE_SCREEN_ROW)
  // The test fault 'haze-screen-row': the share kept is read from the pixel's screen row, a gradient tied to the
  // screen's height: the row's share of the height times twice the eye's distance from the sheet's centre, so on a page
  // aimed at the centre the middle row reads about its own distance. It stays with the screen when the camera tips,
  // and its fit against the screen row holds (the haze law's (c), its row half).
  return pkAirKeep(pkFrag().y / uView.y * 2.0 * length(uEye));
#else
  return pkAirKeep(dist);
#endif
}
vec3 pkHaze(vec3 col, float keep, vec3 dir) { return col * keep + pkHazeLight(dir) * (1.0 - keep); }
#endif
`;
