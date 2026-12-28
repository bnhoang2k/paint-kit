// The camera's maths and checks (Phase 4 Task 22, src/engine/camera.ts) and the camera in the shade source. The pixels
// are test/pages/camera/camera.test.ts's.
//   - a ray through the centre points at the target; a ray that does not go down meets no plane;
//   - sheetToPixel of a ray's hit point is the pixel the ray went through, within 0.01 px;
//   - the camera checks (ruling 3) and the parts a perspective camera refuses, each by its message;
//   - PK_FIELD_UNBOUNDED (ruling 6): a field's shade chunk that defines it compiles the unbounded coverage branch;
//   - an explicit ortho camera's source is the source with no camera, and holds no camera code;
//   - the footprint (ruling 7): a JS port of the shade pass's ray differential (glsl/camera.ts pkFootAlong) against
//     the hit points of neighbouring rays (cameraRay, hitPlane).
//   - the host camera (part B): sheetCamera of a world camera with the identity model is the standalone camera's own
//     matrices and rays, exactly; with a moved, turned and scaled model its rays and hits, taken back to the world by
//     the model, are the world camera's rays and their hits on the surface's plane; its checks and host mode's camera
//     errors, each by its message.
import { describe, expect, it } from "vitest";
import { CAMERA_EYE_IS_TARGET, CAMERA_UP_PARALLEL, HOST_CAMERA_NOT_FLOAT32, HOST_CAMERA_NOT_PINHOLE, HOST_CAMERA_OPTION, HOST_CAMERA_READ, HOST_CAMERA_SET, HOST_MODEL_NOT_AFFINE, HOST_MODEL_SINGULAR, POINTER_LIGHT_NEEDS_ORTHO, POINTER_TILT_NEEDS_ORTHO, RAY_EPS, TEXT_NEEDS_ORTHO, cameraMatrices, cameraRay, checkCamera, checkCameraUse, checkPerspectiveUse, hitPlane, rayThrough, sheetCamera, sheetToPixel } from "../../src/engine/camera.ts";
import { text } from "../../src/engine/fields/text.ts";
import { ambient, key } from "../../src/engine/lights/basic.ts";
import { glow } from "../../src/engine/lights/glow.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { paper } from "../../src/engine/materials/paper.ts";
import type { Vec3 } from "../../src/engine/palette.ts";
import { shadeSource } from "../../src/engine/shade.ts";
import type { Camera } from "../../src/engine/types.ts";
import { preprocess } from "./glsl-preprocess.ts";

type Perspective = Extract<Camera, { kind: "perspective" }>;
// test/pages/camera's default camera, a camera that sees the horizon, and one rolled and off to the side.
const CAMERAS: Perspective[] = [
  { kind: "perspective", eye: [0, -1, 0.6], target: [0, 0, 0], up: [0, 0, 1], fovY: 50 },
  { kind: "perspective", eye: [0, -1.2, 0.3], target: [0, 0.3, 0], up: [0, 0, 1], fovY: 45 },
  { kind: "perspective", eye: [0.7, -0.4, 0.9], target: [-0.1, 0.2, 0], up: [0.3, 0.2, 1], fovY: 70 },
];
const VIEWS = [
  { w: 960, h: 600 },
  { w: 600, h: 900 },
];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(...a);
const unit = (a: Vec3): Vec3 => a.map((v) => v / len(a)) as Vec3;
/** A pixel centre (x from the left, y from the top) as ndc. */
const ndcOf = (x: number, y: number, v: { w: number; h: number }): [number, number] => [(2 * x) / v.w - 1, 1 - (2 * y) / v.h];

describe("camera maths", () => {
  it.each(CAMERAS.flatMap((c) => VIEWS.map((v) => ({ c, v }))))("a ray through the centre points at the target ($c.eye, $v.w x $v.h)", ({ c, v }) => {
    const r = cameraRay(c, [0, 0], v.w / v.h);
    expect(r.origin).toEqual(c.eye);
    const want = unit(sub(c.target, c.eye));
    r.dir.forEach((d, k) => expect(d).toBeCloseTo(want[k]!, 12));
  });

  it("the shade pass's matrices are the inverse of sheetToPixel's: a sheet point unprojects to itself", () => {
    // Through cameraMatrices' inverse view-projection, the ndc of sheetToPixel's pixel at the point's own depth.
    for (const c of CAMERAS)
      for (const v of VIEWS) {
        const p: Vec3 = [0.2, -0.1, 0.05];
        const [x, y] = sheetToPixel(c, p, v)!;
        const r = cameraRay(c, ndcOf(x, y, v), v.w / v.h);
        const along = unit(sub(p, c.eye));
        r.dir.forEach((d, k) => expect(d).toBeCloseTo(along[k]!, 12));
        expect(cameraMatrices(c, v.w / v.h).invViewProj).toHaveLength(16);
      }
  });

  it("hitPlane: a ray going up, along the plane, or from at or below it meets no plane; a ray going down meets it", () => {
    expect(hitPlane([0, 0, 1], [0, 0.6, 0.8])).toBeNull();
    expect(hitPlane([0, 0, 1], [0, 1, 0])).toBeNull();
    // Down by no more than RAY_EPS of its length (float32's epsilon) is along the plane.
    expect(hitPlane([0, 0, 1], [0, 1, -RAY_EPS])).toBeNull();
    expect(hitPlane([0, 0, 0], [0, 0, -1])).toBeNull();
    expect(hitPlane([0, 0, -0.5], [0, 0, -1])).toBeNull();
    const h = hitPlane([0.1, -1, 0.6], unit([0, 1, -0.6]))!;
    expect(h.q[0]).toBeCloseTo(0.1, 12);
    expect(h.q[1]).toBeCloseTo(0, 12);
    expect(h.dist).toBeCloseTo(Math.hypot(1, 0.6), 12);
  });

  it("sheetToPixel of a ray's hit point is the pixel the ray went through, within 0.01 px (perspective and ortho)", () => {
    let n = 0;
    let worst = 0;
    for (const c of [...CAMERAS, { kind: "ortho" } as Camera])
      for (const v of VIEWS)
        for (let y = 0.5; y < v.h; y += 37)
          for (let x = 0.5; x < v.w; x += 41) {
            const r = cameraRay(c, ndcOf(x, y, v), v.w / v.h);
            const hit = hitPlane(r.origin, r.dir);
            if (!hit) continue;
            const px = sheetToPixel(c, [hit.q[0], hit.q[1], 0], v)!;
            worst = Math.max(worst, Math.abs(px[0] - x), Math.abs(px[1] - y));
            n++;
          }
    console.log(`camera round trip: ${n} pixel centres that hit, worst error ${worst.toExponential(2)} px`);
    expect(n).toBeGreaterThan(1000);
    expect(worst).toBeLessThan(0.01);
  });

  it("sheetToPixel: a point at or behind the eye's plane has no pixel", () => {
    const c = CAMERAS[0]!;
    expect(sheetToPixel(c, [0, -1.5, 0.6], { w: 960, h: 600 })).toBeNull();
    expect(sheetToPixel(c, c.eye, { w: 960, h: 600 })).toBeNull();
  });
});

describe("camera checks (ruling 3) and the parts a perspective camera refuses", () => {
  const P = CAMERAS[0]!;
  it("unset and ortho resolve to ortho; a perspective camera is copied", () => {
    expect(checkCamera(undefined)).toEqual({ kind: "ortho" });
    expect(checkCamera({ kind: "ortho" })).toEqual({ kind: "ortho" });
    const c = checkCamera(P) as Perspective;
    expect(c).toEqual(P);
    expect(c.eye).not.toBe(P.eye);
  });

  it.each([
    ["an unknown kind", { kind: "fisheye" }, /^paint-kit: camera is \{ kind: "ortho" \}/],
    ["a vector that is not three numbers", { ...P, eye: [0, 1] }, /^paint-kit: camera eye must be \[x, y, z\], three finite numbers/],
    ["a non-finite number", { ...P, target: [0, Infinity, 0] }, /^paint-kit: camera target must be \[x, y, z\], three finite numbers/],
    ["a NaN up", { ...P, up: [0, NaN, 1] }, /^paint-kit: camera up must be \[x, y, z\], three finite numbers/],
    ["fovY 0", { ...P, fovY: 0 }, /^paint-kit: camera fovY is degrees in the open range \(0, 180\), got 0$/],
    ["fovY 180", { ...P, fovY: 180 }, /^paint-kit: camera fovY is degrees in the open range \(0, 180\), got 180$/],
    ["fovY NaN", { ...P, fovY: NaN }, /^paint-kit: camera fovY is degrees in the open range/],
    ["eye equal to target", { ...P, target: [...P.eye] }, CAMERA_EYE_IS_TARGET],
    ["a zero up", { ...P, up: [0, 0, 0] }, CAMERA_UP_PARALLEL],
    ["an up parallel to the view", { ...P, up: [0, 1, -0.6] }, CAMERA_UP_PARALLEL],
    ["an up opposite the view", { ...P, up: [0, -2, 1.2] }, CAMERA_UP_PARALLEL],
    ["an eye on the plane", { ...P, eye: [0, -1, 0] }, "paint-kit: camera eye must be above the sheet's plane (eye z > 0), got z = 0"],
    ["an eye below the plane", { ...P, eye: [0, -1, -0.2], target: [0, 0, -1] }, "paint-kit: camera eye must be above the sheet's plane (eye z > 0), got z = -0.2"],
  ])("throws on %s", (_name, c, msg) => {
    expect(() => checkCamera(c)).toThrow(msg);
  });

  it("a perspective camera refuses fields.text, a pointer-following light and a pointer-driven tilt, each by its message", () => {
    const fields = [text()];
    expect(() => checkCameraUse(P, fields, [], null)).toThrow(TEXT_NEEDS_ORTHO);
    expect(TEXT_NEEDS_ORTHO).toBe("paint-kit: fields.text needs the ortho camera");
    expect(() => checkCameraUse(P, [], [key({ dir: [0, 1, 0.6], level: 1, follow: 0.3 })], null)).toThrow(POINTER_LIGHT_NEEDS_ORTHO);
    expect(() => checkCameraUse(P, [], [glow({ at: [0.5, 0.5], radius: 0.3, level: 1, hues: "accents", follow: 1 })], null)).toThrow(POINTER_LIGHT_NEEDS_ORTHO);
    expect(POINTER_LIGHT_NEEDS_ORTHO).toBe("paint-kit: a pointer-following light needs the ortho camera");
    expect(() => checkCameraUse(P, [], [], { max: 20, drive: "pointer" })).toThrow(POINTER_TILT_NEEDS_ORTHO);
    expect(POINTER_TILT_NEEDS_ORTHO).toBe("paint-kit: pointer-driven tilt needs the ortho camera");
  });

  it("the ortho camera passes all three; a perspective camera passes a still key, a glow that moves by the clock only, and a tilt the pointer does not drive", () => {
    const parts = { fields: [text()], lights: [key({ dir: [0, 1, 0.6], level: 1, follow: 0.3 })], tilt: { max: 20, drive: "pointer" as const } };
    expect(() => checkCameraUse({ kind: "ortho" }, parts.fields, parts.lights, parts.tilt)).not.toThrow();
    const moving = glow({ at: (t: number) => [0.5 + 0.1 * Math.sin(t), 0.5], radius: 0.3, level: 1, hues: "accents" });
    expect(moving.frame).toBeDefined();
    expect(() => checkCameraUse(P, [], [key({ dir: [0, 1, 0.6], level: 1 }), key({ dir: [0, 1, 0.6], level: 1, follow: 0 }), moving, ambient(0.2)], { max: 20, drive: "none" })).not.toThrow();
  });
});

describe("the camera in the shade source", () => {
  const m = [matte({ tone: 0 }), paper({ tone: 0.5 })];
  const l = [key({ dir: [-0.6, 0.55, 0.65], level: 0.85, shadow: { soft: 0.8, ground: true } }), ambient(0.2)];
  const UNBOUNDED = "#define PK_FIELD_UNBOUNDED\n";
  const BOUNDED_LINE = "  if (s.sky > 0.5 || any(lessThan(sheetUv, vec2(0.0))) || any(greaterThan(sheetUv, vec2(1.0)))) s.coverage = 0.0;";
  const UNBOUNDED_LINE = "  if (s.sky > 0.5) s.coverage = 0.0;";
  const src = (chunks: string[], camera: "ortho" | "perspective") => preprocess(shadeSource(m, l, { chunks, camera }));

  it("preprocess resolves #ifdef, #ifndef, #if defined, #elif and #else, nested", () => {
    const s = ["#define A", "#ifdef A", "a", "#ifndef B", "nb", "#else", "b", "#endif", "#elif defined(C)", "c", "#endif", "#if defined(A) && !defined(B)", "ab", "#endif", ""].join("\n");
    expect(preprocess(s)).toBe(["a", "nb", "ab", ""].join("\n"));
  });

  it("ruling 6: a field's shade chunk that defines PK_FIELD_UNBOUNDED compiles the unbounded coverage branch; without it, the bounded one", () => {
    const bounded = src(["// a field's chunk without the define\n"], "perspective");
    const unbounded = src([UNBOUNDED], "perspective");
    expect(bounded).toContain(BOUNDED_LINE);
    expect(bounded).not.toContain(UNBOUNDED_LINE);
    expect(unbounded).toContain(UNBOUNDED_LINE);
    expect(unbounded).not.toContain(BOUNDED_LINE);
    // Under the ortho camera the define changes nothing: no coverage rule compiles either way.
    expect(src([UNBOUNDED], "ortho")).not.toContain(UNBOUNDED_LINE);
    expect(src([UNBOUNDED], "ortho")).not.toContain(BOUNDED_LINE);
  });

  it("an explicit ortho camera's source is the source with no camera, and compiles no camera code", () => {
    for (const [float, rest, screen, tilt] of [
      [true, false, false, false],
      [false, true, true, true],
    ] as const) {
      const none = shadeSource(m, l, { float, rest, screen, tilt });
      expect(shadeSource(m, l, { float, rest, screen, tilt, camera: "ortho" })).toBe(none);
      expect(shadeSource(m, l, { float, rest, screen, tilt, output: "linear", camera: "ortho" })).toBe(shadeSource(m, l, { float, rest, screen, tilt, output: "linear" }));
      expect(none).not.toContain("#define PK_CAMERA");
      const kept = preprocess(none);
      for (const t of ["pkCameraHit", "uEye", "uInvViewProj", "s.dist", "s.foot", "s.sky", "float dist; vec2 foot; float sky;"]) expect(kept).not.toContain(t);
    }
  });

  it("a perspective camera's source defines PK_CAMERA and compiles the ray, the hit, the view and Surf's three members", () => {
    const s = shadeSource(m, l, { camera: "perspective" });
    expect(s.split("#define PK_CAMERA\n").length).toBe(2);
    const kept = preprocess(s);
    for (const t of ["PkHit hit = pkCameraHit();", "s.view = -hit.dir;", "float dist; vec2 foot; float sky;", "uniform mat4 uInvViewProj;", "if (s.sky > 0.5) pkShadowLost = vec3(0.0);"]) expect(kept).toContain(t);
    // The test faults' lines compile only under their defines.
    const fixed = preprocess(shadeSource(m, l, { defines: "#define PK_FAULT_CAMERA_VIEW_FIXED\n", camera: "perspective" }));
    expect(fixed).not.toContain("s.view = -hit.dir;");
    const noPlane = preprocess(shadeSource(m, l, { defines: "#define PK_FAULT_CAMERA_NO_PLANE\n", camera: "perspective" }));
    expect(noPlane).not.toContain("if (hit.sky < 0.5) sheetUv = hit.q * side / uSheetSize + 0.5;");
    expect(kept).toContain("if (hit.sky < 0.5) sheetUv = hit.q * side / uSheetSize + 0.5;");
  });
});

describe("the footprint (ruling 7): the shade pass's ray differential, ported", () => {
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** glsl/camera.ts pkFootAlong: the hit point's first-order change from ray `d` (hit at distance t) to ray `next`. */
  const footAlong = (d: Vec3, t: number, next: Vec3): [number, number] => {
    const dd = sub(next, d);
    return [t * (dd[0] - d[0] * (dd[2] / d[2])), t * (dd[1] - d[1] * (dd[2] / d[2]))];
  };
  it("matches the change of the hit point between neighbouring rays (cameraRay, hitPlane) as the step shrinks", () => {
    const v = VIEWS[0]!;
    const aspect = v.w / v.h;
    let worstSmall = 0;
    let worstPixel = 0;
    for (const c of CAMERAS)
      for (const [x, y] of [
        [480.5, 500.5],
        [100.5, 590.5],
        [900.5, 420.5],
      ] as const) {
        const ndc = ndcOf(x, y, v);
        const r = cameraRay(c, ndc, aspect);
        const hit = hitPlane(r.origin, r.dir);
        if (!hit) continue;
        expect(dot(r.dir, r.dir)).toBeCloseTo(1, 12);
        for (const [axis, step] of [
          [0, 2 / v.w],
          [1, 2 / v.h],
        ] as const)
          for (const scale of [1e-4, 1]) {
            const s = step * scale;
            const n: [number, number] = axis === 0 ? [ndc[0] + s, ndc[1]] : [ndc[0], ndc[1] + s];
            const next = cameraRay(c, n, aspect);
            const nh = hitPlane(next.origin, next.dir)!;
            const exact = Math.hypot(nh.q[0] - hit.q[0], nh.q[1] - hit.q[1]);
            const port = Math.hypot(...footAlong(r.dir, hit.dist, next.dir));
            const rel = Math.abs(port - exact) / exact;
            if (scale === 1) worstPixel = Math.max(worstPixel, rel);
            else worstSmall = Math.max(worstSmall, rel);
          }
      }
    // A correct first-order differential differs from the exact difference by a term in the step's square, so its
    // relative difference falls with the step: 10^4 times smaller here. A wrong derivative keeps its relative difference
    // as the step shrinks. The test asks for at least 10^2 (the square root of the step's ratio), and logs both.
    console.log(`camera foot: worst relative difference ${worstSmall.toExponential(2)} at 1e-4 px, ${worstPixel.toExponential(2)} at 1 px`);
    expect(worstSmall).toBeLessThan(worstPixel / 1e2);
  });
});

describe("the host camera (sheetCamera)", () => {
  const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const world = (c: Perspective, aspect: number, model: number[]) => ({ eye: [...c.eye] as Vec3, invViewProj: cameraMatrices(c, aspect).invViewProj, model });
  const ndcs: [number, number][] = [-1, -0.37, 0, 0.5, 1].flatMap((x) => [-1, -0.2, 0, 0.8, 1].map((y) => [x, y] as [number, number]));

  it.each(CAMERAS.flatMap((c) => VIEWS.map((v) => ({ c, v }))))("with the identity model it is the perspective camera's own maths, exactly ($c.eye, $v.w x $v.h)", ({ c, v }) => {
    const aspect = v.w / v.h;
    const s = sheetCamera(world(c, aspect, IDENTITY));
    expect(s).toEqual(cameraMatrices(c, aspect));
    for (const n of ndcs) expect(rayThrough(s, n)).toEqual(cameraRay(c, n, aspect));
  });

  it.each([[1, 0, 0], [0, 0, 3], [0.001, 0, 0]])("an eye %d, %d, %d off the matrix's own centre is not read: the rays and their start are one camera's", (...off) => {
    const c = CAMERAS[0]!;
    const right = world(c, 1.6, IDENTITY);
    const s = sheetCamera({ ...right, eye: c.eye.map((v, k) => v + off[k]!) as Vec3 });
    s.eye.forEach((v, k) => expect(v).toBeCloseTo(c.eye[k]!, 12));
    expect(s.invViewProj).toEqual(right.invViewProj);
  });

  it("with a moved, turned and scaled model, its rays and hits are the world camera's, taken back by the model", () => {
    // The model (builder values: any invertible affine map that moves, turns and scales would do): turned 35 degrees
    // about z and 25 about x, scaled 1.5 along the sheet's x and 0.8 along its y, moved to (0.4, -0.3, 0.2).
    const [cz, sz] = [Math.cos((35 * Math.PI) / 180), Math.sin((35 * Math.PI) / 180)];
    const [cx, sx] = [Math.cos((25 * Math.PI) / 180), Math.sin((25 * Math.PI) / 180)];
    // Columns: the sheet's x, y and z axes in the world, then the origin.
    const rot = (v: Vec3): Vec3 => {
      const a: Vec3 = [v[0], cx * v[1] - sx * v[2], sx * v[1] + cx * v[2]];
      return [cz * a[0] - sz * a[1], sz * a[0] + cz * a[1], a[2]];
    };
    const ax = rot([1.5, 0, 0]);
    const ay = rot([0, 0.8, 0]);
    const az = rot([0, 0, 1]);
    const t: Vec3 = [0.4, -0.3, 0.2];
    const model = [...ax, 0, ...ay, 0, ...az, 0, ...t, 1];
    const toWorld = (p: Vec3): Vec3 => [0, 1, 2].map((i) => ax[i]! * p[0] + ay[i]! * p[1] + az[i]! * p[2] + t[i]!) as Vec3;
    const turnToWorld = (d: Vec3): Vec3 => [0, 1, 2].map((i) => ax[i]! * d[0] + ay[i]! * d[1] + az[i]! * d[2]) as Vec3;
    // The surface's plane in the world: through t, its normal across the sheet's x and y axes.
    const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const normal = cross(ax, ay);
    let worst = 0;
    let hits = 0;
    const near = (a: number[], b: number[]) => a.forEach((x, k) => (worst = Math.max(worst, Math.abs(x - b[k]!))));
    for (const c of CAMERAS) {
      // The world camera: the sheet camera's eye and target taken out by the model, its up turned with it.
      const wc: Perspective = { ...c, eye: toWorld(c.eye), target: toWorld(c.target), up: turnToWorld(c.up) };
      const s = sheetCamera(world(wc, 1.6, model));
      near(toWorld(s.eye), wc.eye);
      for (const n of ndcs) {
        const wr = cameraRay(wc, n, 1.6);
        const sr = rayThrough(s, n);
        // The sheet ray, turned back into the world, runs along the world ray.
        near(unit(turnToWorld(sr.dir)), wr.dir);
        const sh = hitPlane(sr.origin, sr.dir);
        const along = dot(normal, wr.dir);
        const tw = dot(normal, sub(t, wr.origin)) / along;
        const wh = tw > 0 ? wr.origin.map((o, k) => o + tw * wr.dir[k]!) : null;
        expect(sh === null, `ndc ${n}: the sheet ray hits as the world ray meets the surface's plane`).toBe(wh === null);
        if (sh && wh) {
          hits++;
          near(toWorld([sh.q[0], sh.q[1], 0]), wh);
        }
      }
    }
    // Double rounding over the chain (a cofactor inverse, two matrix products, the unprojection): measured 2.67e-12
    // here. The bound, 1e-9, is far under a pixel (1/200 short-side units at 200 px) and over 300 times the rounding.
    console.log(`host camera: ${hits} hits, worst difference ${worst.toExponential(2)}`);
    expect(hits).toBeGreaterThan(0);
    expect(worst).toBeLessThan(1e-9);
  });

  it("an eye at or behind the surface's plane is not an error, and every ray misses", () => {
    const below: Perspective = { kind: "perspective", eye: [0, -1, -0.4], target: [0, 0, -1], up: [0, 0, 1], fovY: 50 };
    const s = sheetCamera(world(below, 1.6, IDENTITY));
    for (const n of ndcs) {
      const r = rayThrough(s, n);
      expect(hitPlane(r.origin, r.dir)).toBeNull();
      r.dir.forEach((d) => expect(Number.isFinite(d)).toBe(true));
    }
  });

  it("refuses a malformed host camera by name", () => {
    const ok = world(CAMERAS[0]!, 1.6, IDENTITY);
    const bad = (h: unknown) => () => sheetCamera(h as Parameters<typeof sheetCamera>[0]);
    expect(bad({ ...ok, eye: [0, Number.NaN, 1] })).toThrow(/^paint-kit: camera \(HostDraw\.camera\) eye must be \[x, y, z\]/);
    expect(bad({ ...ok, eye: [0, 1] })).toThrow(/^paint-kit: camera \(HostDraw\.camera\) eye/);
    expect(bad({ ...ok, invViewProj: ok.invViewProj.slice(1) })).toThrow(/^paint-kit: camera \(HostDraw\.camera\) invViewProj must be 16 finite numbers/);
    expect(bad({ ...ok, model: [...IDENTITY.slice(0, 15), Number.POSITIVE_INFINITY] })).toThrow(/^paint-kit: camera \(HostDraw\.camera\) model must be 16 finite numbers/);
    expect(bad({ ...ok, model: [1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] })).toThrow(HOST_MODEL_NOT_AFFINE);
    expect(bad({ ...ok, model: [1, 0, 0, 0, 2, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] })).toThrow(HOST_MODEL_SINGULAR);
    expect(bad(null)).toThrow(/^paint-kit: camera \(HostDraw\.camera\) eye/);
  });

  // The shade pass holds the uniforms in float32 and casts each ray from the eye (glsl/camera.ts pkRayAt): a host camera
  // that float64 holds but float32 does not, or whose rays do not meet at the eye, is refused at the draw.
  describe("cameras the shade pass cannot cast in float32, or that are not a pinhole", () => {
    const c = CAMERAS[0]!;
    const aspect = 1.6;
    /** a x b, both column order (written here apart from camera.ts's). */
    const mul4 = (a: number[], b: number[]) => Array.from({ length: 16 }, (_, k) => [0, 1, 2, 3].reduce((v, j) => v + a[j * 4 + (k % 4)]! * b[Math.floor(k / 4) * 4 + j]!, 0));
    // The camera's frame (its axes and the eye as columns), as camera.ts cameraMatrices builds it.
    const f = unit(sub(c.target, c.eye));
    const cr = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const r = unit(cr(f, c.up));
    const u = cr(r, f);
    const camToWorld = [...r, 0, ...u, 0, -f[0], -f[1], -f[2], 0, ...c.eye, 1];
    const ty = Math.tan((c.fovY * Math.PI) / 360);
    const tx = aspect * ty;
    const near = 0.1;

    it("a near-singular model (scale 1e-40): finite in float64, its inverse overflows float32", () => {
      const tiny = [1e-40, 0, 0, 0, 0, 1e-40, 0, 0, 0, 0, 1e-40, 0, 0, 0, 0, 1];
      expect(() => sheetCamera(world(c, aspect, tiny))).toThrow(HOST_CAMERA_NOT_FLOAT32);
    });

    it("an infinite far plane: the far point of every pixel is at infinity (w = 0)", () => {
      // The inverse of the infinite-far projection [[1/tx,0,0,0],[0,1/ty,0,0],[0,0,-1,-2n],[0,0,-1,0]], column order.
      const invProj = [tx, 0, 0, 0, 0, ty, 0, 0, 0, 0, 0, -1 / (2 * near), 0, 0, -1, 1 / (2 * near)];
      expect(() => sheetCamera({ eye: [...c.eye], invViewProj: mul4(camToWorld, invProj), model: IDENTITY })).toThrow(HOST_CAMERA_NOT_FLOAT32);
      // The same camera with a far plane (100) draws.
      const far = 100;
      const finite = [tx, 0, 0, 0, 0, ty, 0, 0, 0, 0, 0, (near - far) / (2 * far * near), 0, 0, -1, (far + near) / (2 * far * near)];
      expect(() => sheetCamera({ eye: [...c.eye], invViewProj: mul4(camToWorld, finite), model: IDENTITY })).not.toThrow();
    });

    it("an orthographic projection: its rays are parallel, so they do not meet at the eye", () => {
      // The inverse of the ortho projection over [-tx, tx] x [-ty, ty], near 0.1, far 100, column order.
      const far = 100;
      const invOrtho = [tx, 0, 0, 0, 0, ty, 0, 0, 0, 0, -(far - near) / 2, 0, 0, 0, -(far + near) / 2, 1];
      expect(() => sheetCamera({ eye: [...c.eye], invViewProj: mul4(camToWorld, invOrtho), model: IDENTITY })).toThrow(HOST_CAMERA_NOT_PINHOLE);
    });
  });

  it("host mode's camera errors each start 'paint-kit: camera', and a host draw's refusals are the perspective camera's", () => {
    for (const m of [HOST_CAMERA_READ, HOST_CAMERA_SET, HOST_CAMERA_OPTION, HOST_MODEL_NOT_AFFINE, HOST_MODEL_SINGULAR, HOST_CAMERA_NOT_PINHOLE, HOST_CAMERA_NOT_FLOAT32]) expect(m.startsWith("paint-kit: camera")).toBe(true);
    expect(() => checkPerspectiveUse([text()], [], null)).toThrow(TEXT_NEEDS_ORTHO);
    expect(() => checkPerspectiveUse([], [key({ dir: [0, 1, 0.6], level: 1, follow: 0.3 })], null)).toThrow(POINTER_LIGHT_NEEDS_ORTHO);
    expect(() => checkPerspectiveUse([], [], { max: 20, drive: "pointer" })).toThrow(POINTER_TILT_NEEDS_ORTHO);
    expect(() => checkPerspectiveUse([], [key({ dir: [0, 1, 0.6], level: 1 }), ambient(0.2)], { max: 20, drive: "none" })).not.toThrow();
  });
});
