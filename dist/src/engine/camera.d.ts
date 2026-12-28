import type { Vec3 } from "./palette.ts";
import type { Camera, Field, HostCamera, Light, TiltOptions } from "./types.ts";
export declare const TEXT_NEEDS_ORTHO = "paint-kit: fields.text needs the ortho camera";
export declare const POINTER_LIGHT_NEEDS_ORTHO = "paint-kit: a pointer-following light needs the ortho camera";
export declare const POINTER_TILT_NEEDS_ORTHO = "paint-kit: pointer-driven tilt needs the ortho camera";
export declare const CAMERA_EYE_IS_TARGET = "paint-kit: camera eye and target are the same point, so the view has no direction";
export declare const CAMERA_UP_PARALLEL = "paint-kit: camera up is zero or parallel to the view (eye to target), so the screen has no up";
export declare const HOST_CAMERA_READ = "paint-kit: camera() in host mode: the host owns the camera and passes it with each draw (HostDraw.camera)";
export declare const HOST_CAMERA_SET = "paint-kit: camera is not set through the hook in host mode: the host owns the camera and passes it with each draw (HostDraw.camera)";
export declare const HOST_CAMERA_OPTION = "paint-kit: camera in host mode is the host's (HostDraw.camera), so PaintOptions.camera may only be { kind: \"ortho\" }";
export declare const HOST_MODEL_NOT_AFFINE = "paint-kit: camera (HostDraw.camera) model must be affine: its last row 0, 0, 0, 1";
export declare const HOST_MODEL_SINGULAR = "paint-kit: camera (HostDraw.camera) model is singular, so the surface has no frame to take the camera into";
export declare const HOST_CAMERA_NOT_PINHOLE = "paint-kit: camera (HostDraw.camera) is not a pinhole camera: its rays do not meet at one point (an orthographic projection), and the shade pass casts every ray from the eye";
export declare const HOST_CAMERA_NOT_FLOAT32 = "paint-kit: camera (HostDraw.camera) does not unproject to finite points in float32, as the shade pass casts its rays (a near-singular model, or an infinite far plane)";
/**
 * float32's machine epsilon, 2^-23: the gap between 1 and the next float32. A unit vector's component smaller than it is
 * under the rounding of the vector the GPU holds, so its sign is not known. A ray whose z is not below -RAY_EPS does not
 * go down toward the plane (a miss), and an up whose sine to the view is not above it is parallel to the view.
 */
export declare const RAY_EPS: number;
type Perspective = Extract<Camera, {
    kind: "perspective";
}>;
/**
 * A perspective camera as the shade pass's uniforms: the eye and the inverse view-projection (clip space to the sheet's
 * frame), 16 numbers in column order, for a drawn rect of this aspect (width over height). Built in closed form, not by
 * a numeric inverse: the camera's frame (its axes and the eye as columns) times the projection's inverse.
 */
export declare function cameraMatrices(c: Perspective, aspect: number): {
    eye: Vec3;
    invViewProj: number[];
};
/**
 * The view ray through a point of the drawn rect, `ndc` in -1..1 (x right, y up; a pixel's centre is
 * `2 (px + 0.5) / size - 1`), for a rect of this aspect: its origin and unit direction in the sheet's frame. Perspective:
 * from the eye, the difference of the point's near and far unprojections, as the shade pass's `pkRayAt`. Ortho: straight
 * down (-z) from one short-side unit above the sheet point under it (any height gives the same hit).
 */
export declare function cameraRay(c: Camera, ndc: [number, number], aspect: number): {
    origin: Vec3;
    dir: Vec3;
};
/**
 * The ray the shade pass casts through `ndc` from its two uniforms (`cameraMatrices`, or `sheetCamera` for a host's
 * camera): from `eye`, the unit difference of the point's near and far unprojections through `invViewProj`, as the
 * shade pass's `pkRayAt`.
 */
export declare function rayThrough(m: {
    eye: Vec3;
    invViewProj: number[];
}, ndc: [number, number]): {
    origin: Vec3;
    dir: Vec3;
};
/**
 * Where a ray meets the sheet's plane (z = 0): the point `q` (x, y) and the distance along the ray, or null for a miss:
 * a ray that starts at or below the plane, or whose direction does not go down by more than `RAY_EPS` of its length.
 * The shade pass's `pkCameraHit` makes the same test.
 */
export declare function hitPlane(origin: Vec3, dir: Vec3): {
    q: [number, number];
    dist: number;
} | null;
/**
 * The sheet point (short-side units about its centre, x right, y up) drawn at a point of the canvas: `at` in px from its top
 * left, in a drawn rect of `size` px (CSS px or drawing-buffer px, the same for both). `camera` is the page's camera, or in
 * host mode the draw's `HostDraw.camera`; unset, the ortho view. null where the ray misses the plane (the sky). The plane is
 * the still sheet: a surface's own height is not followed. The inverse of `sheetToPixel` for a point on the plane.
 */
export declare function canvasToSheet(camera: Camera | HostCamera | null | undefined, at: readonly [number, number], size: {
    w: number;
    h: number;
}): [number, number] | null;
/**
 * A point in the sheet's frame as a pixel of a view `w` x `h` px: [x from the left, y from the top], pixel k's centre at
 * k + 0.5; null when the point is at or behind the eye's plane. Ortho: the point straight under it (its z is dropped).
 */
export declare function sheetToPixel(c: Camera, p: Vec3, view: {
    w: number;
    h: number;
}): [number, number] | null;
/**
 * Where a direction (a point at infinity, such as the sun's: `lights.sun`'s disc) lands as a pixel of a view `w` x `h`
 * px, [x from the left, y from the top], as `sheetToPixel` places a point: the view-projection applied to (dir, 0), so
 * the eye's position drops out. Null under the ortho camera (it draws no direction: no ray misses the plane) and for a
 * direction at or behind the eye's plane.
 */
export declare function sunDiscPixel(c: Camera, dir: Vec3, view: {
    w: number;
    h: number;
}): [number, number] | null;
/**
 * `PaintOptions.camera` resolved: unset is ortho; a perspective camera is checked and copied. Throws a named error
 * (each starting "paint-kit: camera") on anything else, on a vector that is not three finite numbers, a `fovY` outside
 * the open range (0, 180), an eye equal to the target, an up that is zero or parallel to the view (its sine to the view
 * not above `RAY_EPS`), or an eye at or below the plane. A degenerate camera is an input error, not a picture.
 */
export declare function checkCamera(c: unknown): Camera;
/**
 * A host's world camera (`HostDraw.camera`) in the surface's sheet frame: the shade pass's two uniforms, as
 * `cameraMatrices` gives them for a standalone camera. The model matrix takes the sheet's frame to the world, so its
 * inverse takes the world's unprojected points back to the sheet's frame: the inverse view-projection is
 * model^-1 x invViewProj (clip space to the world, then to the sheet). The eye is that matrix's own centre of projection
 * (`checkFloat32Pinhole`). `h.eye` says the same point, so a host that moves one of the two a frame late still draws one
 * camera's picture: the rays' directions are the matrix's, and rays from another point would slide it over the sheet.
 * With the identity model they come back unchanged, so a world camera with the identity model draws the frame the same
 * camera draws standalone. Throws a named error (each starting "paint-kit: camera") on an eye that is not three finite
 * numbers, a matrix that is not 16 finite numbers, a model that is not affine or is singular, and on uniforms the shade
 * pass cannot cast in float32 or that are not a pinhole camera's (`checkFloat32Pinhole`: a near-singular model, an
 * infinite far plane, an orthographic projection). An eye at or below the surface's plane is not an error (a host's
 * camera moves): every ray then misses (`hitPlane`).
 */
export declare function sheetCamera(h: HostCamera): {
    eye: Vec3;
    invViewProj: number[];
};
/**
 * The parts a perspective camera cannot draw, each a named error: `fields.text` (its ink is laid out at screen positions),
 * a light that follows the pointer, and a tilt driven by the pointer (both map the pointer through the ortho view). A
 * light follows the pointer by surface.ts `followsPointer` (a `pointer` hook, or a `follow` that is not 0), the test
 * host mode's pointer refusal uses. The ortho camera passes everything.
 */
export declare function checkCameraUse(c: Camera, fields: readonly Field[], lights: readonly Light[], tilt: TiltOptions | null): void;
/** `checkCameraUse` for a perspective camera, standalone's or a host draw's (`HostDraw.camera`). */
export declare function checkPerspectiveUse(fields: readonly Field[], lights: readonly Light[], tilt: TiltOptions | null): void;
export {};
