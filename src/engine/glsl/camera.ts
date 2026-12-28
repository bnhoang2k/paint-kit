// The perspective camera in the shade pass (Phase 4 Task 22): one ray per pixel, cast from the eye and the inverse
// view-projection in the sheet's frame (camera.ts `cameraMatrices` builds both on the CPU), and where it meets the
// sheet's plane (z = 0). Stitched into the shade source only on a page with a perspective camera (`shadeSource`'s
// `camera`, which also defines PK_CAMERA); the ortho camera compiles none of it. Needs pkFrag() and uView (shade.ts glslSurf).
import { RAY_EPS } from "../camera.ts";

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
export const GLSL_CAMERA = /* glsl */ `
uniform vec3 uEye; // not-colour: the eye's position in the sheet's frame
uniform mat4 uInvViewProj; // not-colour: clip space to the sheet's frame
const float PK_RAY_EPS = ${RAY_EPS.toExponential(7)};
vec3 pkRayAt(vec2 ndc) {
  vec4 a = uInvViewProj * vec4(ndc, -1.0, 1.0);
  vec4 b = uInvViewProj * vec4(ndc, 1.0, 1.0);
  return normalize(b.xyz / b.w - a.xyz / a.w);
}
struct PkHit { vec3 dir; vec2 q; float dist; vec2 foot; float sky; };
vec2 pkFootAlong(PkHit h, vec3 next) {
  vec3 dd = next - h.dir;
  return h.dist * (dd.xy - h.dir.xy * (dd.z / h.dir.z));
}
mat2 pkFootAxes(PkHit h) {
  vec2 ndc = pkFrag() / uView * 2.0 - 1.0;
  vec2 pxStep = 2.0 / uView;
  return mat2(pkFootAlong(h, pkRayAt(ndc + vec2(pxStep.x, 0.0))), pkFootAlong(h, pkRayAt(ndc + vec2(0.0, pxStep.y))));
}
mat2 pkFootNow = mat2(0.0);
PkHit pkCameraHit() {
  vec2 ndc = pkFrag() / uView * 2.0 - 1.0;
  PkHit h;
  h.dir = pkRayAt(ndc);
  h.q = vec2(0.0);
  h.dist = 0.0;
  h.foot = vec2(0.0);
  h.sky = 1.0;
  if (uEye.z <= 0.0 || h.dir.z >= -PK_RAY_EPS) return h;
  h.dist = -uEye.z / h.dir.z;
  h.q = uEye.xy + h.dist * h.dir.xy;
  h.sky = 0.0;
  pkFootNow = pkFootAxes(h);
  h.foot = vec2(length(pkFootNow[0]), length(pkFootNow[1]));
  return h;
}
`;
