// The camera (Phase 4 Task 22): the eye as plain data (`Camera`, types.ts), its maths on the CPU, and the checks `paint`
// and the hook's `setCamera` run. The shade pass casts the same rays on the GPU (glsl/camera.ts) from the uniforms
// `cameraMatrices` builds here, so a ray, a hit point and a pixel computed here are the ones the pass draws.
// Frame: the sheet's (x right, y up, z toward the viewer), short-side units, the sheet's plane at z = 0.
import type { Vec3 } from "./palette.ts";
import { followsPointer } from "./surface.ts";
import type { Camera, Field, HostCamera, Light, TiltOptions } from "./types.ts";
import { cross, dot, len, sub, unit } from "./vec.ts";

export const TEXT_NEEDS_ORTHO = "paint-kit: fields.text needs the ortho camera";
export const POINTER_LIGHT_NEEDS_ORTHO = "paint-kit: a pointer-following light needs the ortho camera";
export const POINTER_TILT_NEEDS_ORTHO = "paint-kit: pointer-driven tilt needs the ortho camera";
export const CAMERA_EYE_IS_TARGET = "paint-kit: camera eye and target are the same point, so the view has no direction";
export const CAMERA_UP_PARALLEL = "paint-kit: camera up is zero or parallel to the view (eye to target), so the screen has no up";
// Host mode (Task 22 part B): the host owns the camera and passes it with each draw (`HostDraw.camera`).
export const HOST_CAMERA_READ = "paint-kit: camera() in host mode: the host owns the camera and passes it with each draw (HostDraw.camera)";
export const HOST_CAMERA_SET = "paint-kit: camera is not set through the hook in host mode: the host owns the camera and passes it with each draw (HostDraw.camera)";
export const HOST_CAMERA_OPTION = `paint-kit: camera in host mode is the host's (HostDraw.camera), so PaintOptions.camera may only be { kind: "ortho" }`;
export const HOST_MODEL_NOT_AFFINE = "paint-kit: camera (HostDraw.camera) model must be affine: its last row 0, 0, 0, 1";
export const HOST_MODEL_SINGULAR = "paint-kit: camera (HostDraw.camera) model is singular, so the surface has no frame to take the camera into";
export const HOST_CAMERA_NOT_PINHOLE = "paint-kit: camera (HostDraw.camera) is not a pinhole camera: its rays do not meet at one point (an orthographic projection), and the shade pass casts every ray from the eye";
export const HOST_CAMERA_NOT_FLOAT32 = "paint-kit: camera (HostDraw.camera) does not unproject to finite points in float32, as the shade pass casts its rays (a near-singular model, or an infinite far plane)";

/**
 * float32's machine epsilon, 2^-23: the gap between 1 and the next float32. A unit vector's component smaller than it is
 * under the rounding of the vector the GPU holds, so its sign is not known. A ray whose z is not below -RAY_EPS does not
 * go down toward the plane (a miss), and an up whose sine to the view is not above it is parallel to the view.
 */
export const RAY_EPS = 2 ** -23;

/**
 * The near and far planes of the standalone camera's projection, short-side units from the eye. A ray is read as the
 * difference of its near and far points (both on the ray), so its direction does not depend on them; 1 and 2 keep both
 * points near the eye, where a float32 difference keeps its precision. Nothing is clipped by them: the pass draws a
 * full-screen quad and casts its own rays.
 */
const NEAR = 1;
const FAR = 2;

type M4 = number[]; // 16 numbers, column order (GL's)
/** a x b, both column order. */
const mul = (a: M4, b: M4): M4 => {
  const o: number[] = [];
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let v = 0;
      for (let k = 0; k < 4; k++) v += a[k * 4 + r]! * b[c * 4 + k]!;
      o.push(v);
    }
  return o;
};
/** m x (v, w), m in column order. */
const apply = (m: M4, v: [number, number, number, number]): [number, number, number, number] => {
  const row = (r: number) => m[r]! * v[0] + m[4 + r]! * v[1] + m[8 + r]! * v[2] + m[12 + r]! * v[3];
  return [row(0), row(1), row(2), row(3)];
};

type Perspective = Extract<Camera, { kind: "perspective" }>;

/** The camera's axes in the sheet's frame: right, screen up, and forward (eye to target), each unit length. */
function basis(c: Perspective): { r: Vec3; u: Vec3; f: Vec3 } {
  const f = unit(sub(c.target, c.eye));
  const r = unit(cross(f, c.up));
  return { r, u: cross(r, f), f };
}

/**
 * A perspective camera as the shade pass's uniforms: the eye and the inverse view-projection (clip space to the sheet's
 * frame), 16 numbers in column order, for a drawn rect of this aspect (width over height). Built in closed form, not by
 * a numeric inverse: the camera's frame (its axes and the eye as columns) times the projection's inverse.
 */
export function cameraMatrices(c: Perspective, aspect: number): { eye: Vec3; invViewProj: number[] } {
  const { r, u, f } = basis(c);
  const ty = Math.tan((c.fovY * Math.PI) / 360);
  const tx = aspect * ty;
  const camToSheet: M4 = [...r, 0, ...u, 0, -f[0], -f[1], -f[2], 0, ...c.eye, 1];
  const invProj: M4 = [tx, 0, 0, 0, 0, ty, 0, 0, 0, 0, 0, (NEAR - FAR) / (2 * FAR * NEAR), 0, 0, -1, (FAR + NEAR) / (2 * FAR * NEAR)];
  return { eye: [...c.eye], invViewProj: mul(camToSheet, invProj) };
}

/** The view-projection (the sheet's frame to clip space), column order: the forward map of `cameraMatrices`. */
function viewProj(c: Perspective, aspect: number): M4 {
  const { r, u, f } = basis(c);
  const ty = Math.tan((c.fovY * Math.PI) / 360);
  const tx = aspect * ty;
  const view: M4 = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, c.eye), -dot(u, c.eye), dot(f, c.eye), 1];
  const proj: M4 = [1 / tx, 0, 0, 0, 0, 1 / ty, 0, 0, 0, 0, (FAR + NEAR) / (NEAR - FAR), -1, 0, 0, (2 * FAR * NEAR) / (NEAR - FAR), 0];
  return mul(proj, view);
}

/** The ortho view's half extents in short-side units: the sheet fills the rect, its short side 1. */
const orthoHalf = (aspect: number): [number, number] => (aspect >= 1 ? [aspect / 2, 0.5] : [0.5, 0.5 / aspect]);

/**
 * The view ray through a point of the drawn rect, `ndc` in -1..1 (x right, y up; a pixel's centre is
 * `2 (px + 0.5) / size - 1`), for a rect of this aspect: its origin and unit direction in the sheet's frame. Perspective:
 * from the eye, the difference of the point's near and far unprojections, as the shade pass's `pkRayAt`. Ortho: straight
 * down (-z) from one short-side unit above the sheet point under it (any height gives the same hit).
 */
export function cameraRay(c: Camera, ndc: [number, number], aspect: number): { origin: Vec3; dir: Vec3 } {
  if (c.kind === "ortho") {
    const [hx, hy] = orthoHalf(aspect);
    return { origin: [ndc[0] * hx, ndc[1] * hy, 1], dir: [0, 0, -1] };
  }
  return rayThrough(cameraMatrices(c, aspect), ndc);
}

/**
 * The ray the shade pass casts through `ndc` from its two uniforms (`cameraMatrices`, or `sheetCamera` for a host's
 * camera): from `eye`, the unit difference of the point's near and far unprojections through `invViewProj`, as the
 * shade pass's `pkRayAt`.
 */
export function rayThrough(m: { eye: Vec3; invViewProj: number[] }, ndc: [number, number]): { origin: Vec3; dir: Vec3 } {
  const a = apply(m.invViewProj, [ndc[0], ndc[1], -1, 1]);
  const b = apply(m.invViewProj, [ndc[0], ndc[1], 1, 1]);
  return { origin: [...m.eye], dir: unit([b[0] / b[3] - a[0] / a[3], b[1] / b[3] - a[1] / a[3], b[2] / b[3] - a[2] / a[3]]) };
}

/**
 * Where a ray meets the sheet's plane (z = 0): the point `q` (x, y) and the distance along the ray, or null for a miss:
 * a ray that starts at or below the plane, or whose direction does not go down by more than `RAY_EPS` of its length.
 * The shade pass's `pkCameraHit` makes the same test.
 */
export function hitPlane(origin: Vec3, dir: Vec3): { q: [number, number]; dist: number } | null {
  const l = len(dir);
  if (!(origin[2] > 0) || !(dir[2] < -RAY_EPS * l)) return null;
  const t = -origin[2] / dir[2];
  return { q: [origin[0] + t * dir[0], origin[1] + t * dir[1]], dist: t * l };
}

/**
 * The sheet point (short-side units about its centre, x right, y up) drawn at a point of the canvas: `at` in px from its top
 * left, in a drawn rect of `size` px (CSS px or drawing-buffer px, the same for both). `camera` is the page's camera, or in
 * host mode the draw's `HostDraw.camera`; unset, the ortho view. null where the ray misses the plane (the sky). The plane is
 * the still sheet: a surface's own height is not followed. The inverse of `sheetToPixel` for a point on the plane.
 */
export function canvasToSheet(camera: Camera | HostCamera | null | undefined, at: readonly [number, number], size: { w: number; h: number }): [number, number] | null {
  const ndc: [number, number] = [(2 * at[0]) / size.w - 1, 1 - (2 * at[1]) / size.h];
  const ray = camera && !("kind" in camera) ? rayThrough(sheetCamera(camera), ndc) : cameraRay(camera ?? { kind: "ortho" }, ndc, size.w / size.h);
  return hitPlane(ray.origin, ray.dir)?.q ?? null;
}

/**
 * A point in the sheet's frame as a pixel of a view `w` x `h` px: [x from the left, y from the top], pixel k's centre at
 * k + 0.5; null when the point is at or behind the eye's plane. Ortho: the point straight under it (its z is dropped).
 */
export function sheetToPixel(c: Camera, p: Vec3, view: { w: number; h: number }): [number, number] | null {
  if (c.kind === "ortho") {
    const side = Math.min(view.w, view.h);
    return [view.w / 2 + p[0] * side, view.h / 2 - p[1] * side];
  }
  const clip = apply(viewProj(c, view.w / view.h), [p[0], p[1], p[2], 1]);
  if (!(clip[3] > 0)) return null;
  return [((clip[0] / clip[3] + 1) / 2) * view.w, ((1 - clip[1] / clip[3]) / 2) * view.h];
}

/**
 * Where a direction (a point at infinity, such as the sun's: `lights.sun`'s disc) lands as a pixel of a view `w` x `h`
 * px, [x from the left, y from the top], as `sheetToPixel` places a point: the view-projection applied to (dir, 0), so
 * the eye's position drops out. Null under the ortho camera (it draws no direction: no ray misses the plane) and for a
 * direction at or behind the eye's plane.
 */
export function sunDiscPixel(c: Camera, dir: Vec3, view: { w: number; h: number }): [number, number] | null {
  if (c.kind === "ortho") return null;
  const clip = apply(viewProj(c, view.w / view.h), [dir[0], dir[1], dir[2], 0]);
  if (!(clip[3] > 0)) return null;
  return [((clip[0] / clip[3] + 1) / 2) * view.w, ((1 - clip[1] / clip[3]) / 2) * view.h];
}

const isVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x));

/**
 * `PaintOptions.camera` resolved: unset is ortho; a perspective camera is checked and copied. Throws a named error
 * (each starting "paint-kit: camera") on anything else, on a vector that is not three finite numbers, a `fovY` outside
 * the open range (0, 180), an eye equal to the target, an up that is zero or parallel to the view (its sine to the view
 * not above `RAY_EPS`), or an eye at or below the plane. A degenerate camera is an input error, not a picture.
 */
export function checkCamera(c: unknown): Camera {
  if (c === undefined) return { kind: "ortho" };
  const o = c as Record<string, unknown> | null;
  if (o?.["kind"] === "ortho") return { kind: "ortho" };
  if (o?.["kind"] !== "perspective")
    throw new TypeError(`paint-kit: camera is { kind: "ortho" } or { kind: "perspective", eye, target, up, fovY }, got ${JSON.stringify(c)}`);
  for (const k of ["eye", "target", "up"] as const)
    if (!isVec3(o[k])) throw new RangeError(`paint-kit: camera ${k} must be [x, y, z], three finite numbers, got ${JSON.stringify(o[k])}`);
  const fovY = o["fovY"];
  if (typeof fovY !== "number" || !Number.isFinite(fovY) || !(fovY > 0 && fovY < 180))
    throw new RangeError(`paint-kit: camera fovY is degrees in the open range (0, 180), got ${JSON.stringify(fovY)}`);
  const [eye, target, up] = [o["eye"], o["target"], o["up"]] as Vec3[];
  const view = sub(target!, eye!);
  if (len(view) === 0) throw new RangeError(CAMERA_EYE_IS_TARGET);
  const upLen = len(up!);
  if (upLen === 0 || len(cross(unit(view), unit(up!))) <= RAY_EPS) throw new RangeError(CAMERA_UP_PARALLEL);
  if (!(eye![2] > 0)) throw new RangeError(`paint-kit: camera eye must be above the sheet's plane (eye z > 0), got z = ${eye![2]}`);
  return { kind: "perspective", eye: [...eye!], target: [...target!], up: [...up!], fovY };
}

const isM4 = (v: unknown): v is number[] => Array.isArray(v) && v.length === 16 && v.every((x) => typeof x === "number" && Number.isFinite(x));

/**
 * The inverse of an affine `m` (column order, last row 0, 0, 0, 1): the inverse of its 3 x 3 part by cofactors, and the
 * translation taken back through it. Null when the 3 x 3 part's determinant is 0 or the inverse is not finite.
 */
function affineInverse(m: M4): M4 | null {
  const a = (r: number, c: number) => m[c * 4 + r]!;
  const cof = (r: number, c: number) => {
    const rs = [0, 1, 2].filter((k) => k !== r);
    const cs = [0, 1, 2].filter((k) => k !== c);
    const minor = a(rs[0]!, cs[0]!) * a(rs[1]!, cs[1]!) - a(rs[0]!, cs[1]!) * a(rs[1]!, cs[0]!);
    return (r + c) % 2 === 0 ? minor : -minor;
  };
  const det = a(0, 0) * cof(0, 0) + a(0, 1) * cof(0, 1) + a(0, 2) * cof(0, 2);
  if (det === 0) return null;
  // inv[r][c] = cof(c, r) / det (the adjugate is the cofactors' transpose).
  const inv = (r: number, c: number) => cof(c, r) / det;
  const t: Vec3 = [a(0, 3), a(1, 3), a(2, 3)];
  const out: M4 = [];
  for (let c = 0; c < 3; c++) out.push(inv(0, c), inv(1, c), inv(2, c), 0);
  const back = (r: number) => -(inv(r, 0) * t[0] + inv(r, 1) * t[1] + inv(r, 2) * t[2]);
  out.push(back(0), back(1), back(2), 1);
  return out.every(Number.isFinite) ? out : null;
}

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
export function sheetCamera(h: HostCamera): { eye: Vec3; invViewProj: number[] } {
  const o = h as Record<string, unknown> | null;
  if (!isVec3(o?.["eye"])) throw new RangeError(`paint-kit: camera (HostDraw.camera) eye must be [x, y, z], three finite numbers, got ${JSON.stringify(o?.["eye"])}`);
  for (const k of ["invViewProj", "model"] as const)
    if (!isM4(o![k])) throw new RangeError(`paint-kit: camera (HostDraw.camera) ${k} must be 16 finite numbers in column order, got ${JSON.stringify(o![k])}`);
  const model = h.model;
  if (model[3] !== 0 || model[7] !== 0 || model[11] !== 0 || model[15] !== 1) throw new RangeError(HOST_MODEL_NOT_AFFINE);
  const inv = affineInverse(model);
  if (!inv) throw new RangeError(HOST_MODEL_SINGULAR);
  const invViewProj = mul(inv, h.invViewProj);
  checkFloat32Pinhole(invViewProj);
  const [x, y, z] = apply(inv, [h.eye[0], h.eye[1], h.eye[2], 1]);
  const w = invViewProj[11]!;
  const centre: Vec3 = [invViewProj[8]! / w, invViewProj[9]! / w, invViewProj[10]! / w];
  // One point but for rounding: the host's own number holds less of it.
  const same = len(sub([x, y, z], centre)) <= RAY_EPS * len(centre);
  return { eye: same ? [x, y, z] : centre, invViewProj };
}

const f32 = Math.fround;
/** m x (v, w) in float32 (m column order): each product and each sum rounded to float32, as the shade pass's mat4 x vec4. */
const apply32 = (m: M4, v: [number, number, number, number]): [number, number, number, number] => {
  const row = (r: number) => [0, 1, 2, 3].reduce((acc, k) => f32(acc + f32(m[k * 4 + r]! * v[k]!)), 0);
  return [row(0), row(1), row(2), row(3)];
};
/**
 * The shade pass's two uniforms as the GPU holds and uses them, in float32 (glsl/camera.ts `pkRayAt`: each pixel's ray is
 * the unit difference of its near and far unprojections, cast from `uEye`). Throws `HOST_CAMERA_NOT_FLOAT32` when an
 * entry is not finite in float32, when the unprojection's w at a depth (ndc z = -1, then 1) is 0 or changes
 * sign over the rect's four corners (ndc x, y = +-1), or when a corner's near and far points, their difference or its
 * squared length is not finite in float32, or that length is 0. w is affine in ndc x and y at one depth, so a w of one
 * sign at the four corners is that sign at every pixel between them. A near-singular model (its inverse overflows
 * float32) or an infinite far plane (every far point is at infinity, w = 0) is refused there. Throws
 * `HOST_CAMERA_NOT_PINHOLE` when the rays do not meet at one point. The test: every ray through ndc (x, y) runs through
 * the clip-space points (x, y, -1, 1) and (x, y, 1, 1), whose span holds their difference (0, 0, 1, 0) for every x and
 * y, so every ray meets the one point invViewProj x (0, 0, 1, 0), the third column: the centre of projection. A pinhole
 * camera's centre is a point (its w is not 0, and float32 holds it); an orthographic one's w is 0 (its rays are parallel,
 * meeting at infinity), so casting them all from one eye draws one point of the plane at every pixel.
 */
function checkFloat32Pinhole(invViewProj: number[]): void {
  const M = invViewProj.map(f32);
  if (!M.every(Number.isFinite)) throw new RangeError(HOST_CAMERA_NOT_FLOAT32);
  const w = M[11]!;
  if (w === 0 || ![M[8]!, M[9]!, M[10]!].every((x) => Number.isFinite(f32(x / w)))) throw new RangeError(HOST_CAMERA_NOT_PINHOLE);
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((y) => ({ a: apply32(M, [x, y, -1, 1]), b: apply32(M, [x, y, 1, 1]) })));
  for (const k of ["a", "b"] as const) {
    const ws = corners.map((c) => c[k][3]);
    if (!(ws.every((v) => v > 0) || ws.every((v) => v < 0))) throw new RangeError(HOST_CAMERA_NOT_FLOAT32);
  }
  for (const { a, b } of corners) {
    const pa = [0, 1, 2].map((k) => f32(a[k]! / a[3]));
    const pb = [0, 1, 2].map((k) => f32(b[k]! / b[3]));
    const d = [0, 1, 2].map((k) => f32(pb[k]! - pa[k]!));
    const sq = d.reduce((acc, v) => f32(acc + f32(v * v)), 0);
    if (![...pa, ...pb, ...d, sq].every(Number.isFinite) || !(sq > 0)) throw new RangeError(HOST_CAMERA_NOT_FLOAT32);
  }
}

/**
 * The parts a perspective camera cannot draw, each a named error: `fields.text` (its ink is laid out at screen positions),
 * a light that follows the pointer, and a tilt driven by the pointer (both map the pointer through the ortho view). A
 * light follows the pointer by surface.ts `followsPointer` (a `pointer` hook, or a `follow` that is not 0), the test
 * host mode's pointer refusal uses. The ortho camera passes everything.
 */
export function checkCameraUse(c: Camera, fields: readonly Field[], lights: readonly Light[], tilt: TiltOptions | null): void {
  if (c.kind === "perspective") checkPerspectiveUse(fields, lights, tilt);
}

/** `checkCameraUse` for a perspective camera, standalone's or a host draw's (`HostDraw.camera`). */
export function checkPerspectiveUse(fields: readonly Field[], lights: readonly Light[], tilt: TiltOptions | null): void {
  if (fields.some((f) => f.kind === "ink")) throw new Error(TEXT_NEEDS_ORTHO);
  if (lights.some(followsPointer)) throw new Error(POINTER_LIGHT_NEEDS_ORTHO);
  if (tilt?.drive === "pointer") throw new Error(POINTER_TILT_NEEDS_ORTHO);
}
