// The laws under a camera (Phase 4 Task 23; spec Behavior 45, "Under a perspective camera, an existing law whose oracle
// cannot map the sheet to pixels reads partial and says why; it never passes unread"). The one shared helper the laws
// map sheet points to frame pixels through, and the camera's partial for a law that does not.
//
// Two frames, both as fractions (x right, y down, 0..1): a page point is a point of the sheet (the page frame the
// lights' `at` and `aim` use, lamp.ts `pageToSheet`), a frame point is where the frame shows it. Under the ortho camera
// the two are one point, so every map here returns its input unchanged (the laws' readings on ortho pages are the ones
// they read before the camera). Under a perspective camera a page point goes to the sheet's frame and through
// camera.ts `sheetToPixel`; a frame point goes back through `rayThrough` and `hitPlane` (the shade pass's own rays).
// A host camera (HostDraw.camera) is not a `Camera`: the hook refuses `camera()` while one is in force, and a law that
// needs the camera reads partial and names it.
import { cameraMatrices, HOST_CAMERA_READ, hitPlane, rayThrough, sheetToPixel } from "../../engine/camera.ts";
import { pageToSheet, sheetToPage } from "../../engine/lights/lamp.ts";
import type { Vec3 } from "../../engine/palette.ts";
import type { Camera, Law } from "../../engine/types.ts";
import type { Ctx, LawResult } from "./ctx.ts";

/** The camera a law reads the page through: the page's `Camera`, or the host's refusal (its message). */
export type LawCamera = Camera | { kind: "host"; why: string };

/**
 * The page's camera (`__paint.camera()`), read once per context. An engine copy from before the camera has no
 * `camera` member and draws ortho. In host mode the hook throws HOST_CAMERA_READ while a host camera is in force:
 * that is `host`. Any other throw is not the host's refusal, so it is thrown on.
 */
export async function lawCamera(c: Pick<Ctx, "h" | "camera">): Promise<LawCamera> {
  if (c.camera) return c.camera;
  const r = await c.h.hook<{ camera: Camera } | { why: string }>(
    `(() => { if (!__paint.camera) return { camera: { kind: "ortho" } }; try { return { camera: __paint.camera() }; } catch (e) { return { why: String((e && e.message) || e) }; } })()`,
  );
  if (!("camera" in r) && r.why !== HOST_CAMERA_READ) throw new Error(`__paint.camera() threw: ${r.why}`);
  c.camera = "camera" in r ? r.camera : { kind: "host", why: r.why };
  return c.camera;
}

const vec = (v: readonly number[]) => `[${v.map((x) => Math.round(x * 1000) / 1000).join(", ")}]`;

/** The camera named in a law's line: what draws the frame, so a partial says which camera it could not read through. */
export function cameraWhy(cam: Exclude<LawCamera, { kind: "ortho" }>): string {
  if (cam.kind === "host") return `the host draws through its own camera (HostDraw.camera), whose matrices are not a Camera the law can map the sheet through (${cam.why})`;
  return `the page draws through a perspective camera (PaintOptions.camera: eye ${vec(cam.eye)}, target ${vec(cam.target)}, fovY ${cam.fovY})`;
}

/**
 * The camera's verdict on a law that maps sheet points to frame pixels the ortho way (`maps` says what it maps): null
 * under the ortho camera (the law reads as it always has), else partial, naming the camera and what the law maps.
 */
export function cameraVerdict(law: Law, maps: string, cam: LawCamera): LawResult | null {
  if (cam.kind === "ortho") return null;
  return { status: "partial", line: `${law} PARTIAL (${cameraWhy(cam)}; this law maps ${maps} one to one, as the ortho camera draws them, and its reading through a camera is not built)`, measured: {} };
}

/**
 * The camera's verdict on a law that needs a perspective camera (`needs` says what for: the sky law's visible sky): null
 * under a perspective camera (the law reads), else partial, naming the camera and what the law needs. Under the ortho
 * camera every ray runs straight down and meets the plane, so nothing the law needs is drawn.
 */
export function needsVerdict(law: Law, needs: string, cam: LawCamera): LawResult | null {
  if (cam.kind === "perspective") return null;
  const why = cam.kind === "ortho" ? "the page draws through the ortho camera (PaintOptions.camera unset or ortho), where every ray runs straight down and meets the sheet's plane" : cameraWhy(cam);
  return { status: "partial", line: `${law} PARTIAL (${why}; this law needs ${needs}, which only a perspective camera draws, so it is not read)`, measured: {} };
}

/** The partial of a law that maps its points through the camera, under a host camera (which it cannot read). */
export function hostVerdict(law: Law, cam: LawCamera): LawResult | null {
  return cam.kind === "host" ? { status: "partial", line: `${law} PARTIAL (${cameraWhy(cam)})`, measured: {} } : null;
}

/** The frame a law maps into: its camera and its size in px. */
export type LawView = { camera: Camera; w: number; h: number };

/** The view's shade-pass uniforms, made once per view (a perspective camera's only). */
const matrices = new WeakMap<LawView, { eye: Vec3; invViewProj: number[] }>();
const uniforms = (v: LawView & { camera: Extract<Camera, { kind: "perspective" }> }) => {
  let m = matrices.get(v);
  if (!m) matrices.set(v, (m = cameraMatrices(v.camera, v.w / v.h)));
  return m;
};

/** A page point (a point of the sheet, at height `z`) as the frame point that shows it; null behind the eye. Ortho: the point itself. */
export function pageToFrame(v: LawView, p: readonly [number, number], z = 0): [number, number] | null {
  if (v.camera.kind === "ortho") return p as [number, number];
  const q = sheetToPixel(v.camera, pageToSheet([p[0], p[1], z], v.w / v.h), v);
  return q ? [q[0] / v.w, q[1] / v.h] : null;
}

/** A frame point as the page point (on the sheet's plane) it shows; null when its ray misses the plane. Ortho: the point itself. */
export function frameToPage(v: LawView, f: readonly [number, number]): [number, number] | null {
  if (v.camera.kind === "ortho") return f as [number, number];
  const ray = rayThrough(uniforms(v as LawView & { camera: Extract<Camera, { kind: "perspective" }> }), [2 * f[0] - 1, 1 - 2 * f[1]]);
  const hit = hitPlane(ray.origin, ray.dir);
  if (!hit) return null;
  const p = sheetToPage([hit.q[0], hit.q[1], 0], v.w / v.h);
  return [p[0], p[1]];
}

/** The view ray through a frame point, in the sheet's frame (unit direction); null under the ortho camera, whose rays all run straight down. */
export function frameRay(v: LawView, f: readonly [number, number]): { origin: Vec3; dir: Vec3 } | null {
  if (v.camera.kind === "ortho") return null;
  return rayThrough(uniforms(v as LawView & { camera: Extract<Camera, { kind: "perspective" }> }), [2 * f[0] - 1, 1 - 2 * f[1]]);
}

/** True when a page point lies on the sheet (inside 0..1 on both axes): off it there is no sheet to light, under any camera. */
export const onSheet = (p: readonly [number, number] | null): p is [number, number] => p !== null && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1;

/**
 * The central difference's half step, short-side units (builder): small against anything the laws map (a texel is
 * 1/600 at 960 x 600, the shadow test card's lift 0.03), so the camera's map is linear over it, and large against
 * float64 rounding (about 1e-16 of a coordinate near 1, so the difference's error is about 1e-12 of the step).
 */
export const STEP = 1e-4;

/**
 * The screen vector, px (x right, y down), that a small move `d` across the plane at height `z` at page point `p`
 * makes: the camera's derivative there times `d` (`d` in the sheet's frame, x right, y up, short-side units), by a
 * central difference over STEP. Null when either side is behind the eye.
 */
export function frameStep(v: LawView, p: readonly [number, number], d: readonly [number, number], z = 0): [number, number] | null {
  const s = pageToSheet([p[0], p[1], z], v.w / v.h);
  const e = STEP;
  const at = (k: number) => {
    const q = sheetToPage([s[0] + k * e * d[0], s[1] + k * e * d[1], z], v.w / v.h);
    return pageToFrame(v, [q[0], q[1]], z);
  };
  const a = at(-1);
  const b = at(1);
  if (!a || !b) return null;
  return [((b[0] - a[0]) * v.w) / (2 * e), ((b[1] - a[1]) * v.h) / (2 * e)];
}

/**
 * A set of sheet texels (`hit`, indices into a `gw` x `gh` grid, rows top down, as `__paint.sheetRegion` reads it)
 * seen through a camera: the share of the frame's pixels whose ray meets the plane on one of them (each pixel's
 * centre, `frameToPage`, floored to its texel), and how many of the texels' centres the frame does not show (their
 * `pageToFrame` outside the frame, or behind the eye). The shadow law's predicted share under a camera. Not for the
 * ortho camera: there a texel is a pixel and the share is the texels' own.
 */
export function texelsInFrame(v: LawView, hit: readonly number[], gw: number, gh: number): { share: number; outside: number } {
  const mask = new Uint8Array(gw * gh);
  for (const t of hit) mask[t] = 1;
  let n = 0;
  for (let y = 0; y < v.h; y++)
    for (let x = 0; x < v.w; x++) {
      const q = frameToPage(v, [(x + 0.5) / v.w, (y + 0.5) / v.h]);
      if (!q) continue;
      const tx = Math.floor(q[0] * gw);
      const ty = Math.floor(q[1] * gh);
      if (tx >= 0 && ty >= 0 && tx < gw && ty < gh && mask[ty * gw + tx]) n++;
    }
  let outside = 0;
  for (const t of hit) {
    const f = pageToFrame(v, [((t % gw) + 0.5) / gw, (Math.floor(t / gw) + 0.5) / gh]);
    if (!f || !(f[0] >= 0 && f[0] <= 1 && f[1] >= 0 && f[1] <= 1)) outside++;
  }
  return { share: n / (v.w * v.h), outside };
}
