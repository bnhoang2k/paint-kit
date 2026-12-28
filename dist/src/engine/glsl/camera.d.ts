/**
 * `pkRayAt(ndc)`: the unit ray direction through `ndc` (-1..1 over the drawn rect), the difference of its near and far
 * unprojections (camera.ts `cameraRay`, the same maths). `pkCameraHit()`: this pixel's ray and its hit on the plane:
 * - `dir`, the ray's unit direction; the pass's `s.view` is `-dir`.
 * - `sky` 1 where the ray misses (it starts at or below the plane, or does not go down by more than RAY_EPS, camera.ts):
 *   then `q`, `dist` and `foot` are 0, so nothing downstream reads an infinite point.
 * - `q`, the hit point (short-side units); `dist`, the distance from the eye to it.
 * - `foot`, the pixel's footprint on the plane along the screen's x and y (short-side units): a ray differential, the
 *   first-order change of the hit point from this pixel's ray to the next pixel's along x and along y. For a pinhole
 *   at o and a direction change dd from direction d, the hit q = o.xy - o.z d.xy / d.z changes by
 *   t (dd.xy - d.xy dd.z / d.z), t the distance to the hit. It is finite wherever the ray hits, even where the
 *   neighbour's ray misses (at the horizon), where a difference of the two hit points, or dFdx of one, would jump.
 *   `pkFootAxes(h)` gives the two steps as vectors on the plane (the columns of a mat2), for a hit `h` of this pixel's
 *   ray; `foot` is their lengths. `pkFootNow` keeps the vectors for the pixel (0 on a miss), so the sheet's read and every
 *   material that sizes its detail (glsl/footprint.ts `pkFootprint`) take them without casting the rays again.
 */
export declare const GLSL_CAMERA: string;
