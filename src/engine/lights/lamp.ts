// `lamp`: a spot light. It sits at a point, points at another, and lights a cone with a soft edge. Its light
// dims with the square of the distance from the bulb and falls on each slope by lambert on the sheet normal.
// Outside the cone it adds nothing, so the surface drops to the other lights there.
//
// Coordinate frame for `at` and `aim` (the "page frame"): [x, y, z].
// - x and y are fractions of the canvas: x 0 is the left edge and 1 the right edge; y 0 is the top edge and 1 the
//   bottom edge, as in CSS. A pointer maps straight in (clientX / width, clientY / height). Values outside 0..1
//   are off the page: a lamp hung above the top edge has y < 0.
// - z is the height above the sheet, in short-side units (1 is the canvas's shorter side).
// - `aim` is the point the lamp points at, usually on the sheet (z 0).
// Distances (the falloff) and angles (the cone) are measured in short-side units, so the cone stays round at any
// aspect. `pageToSheet` and `sheetToPage` convert between the page frame and that space; `lampSheetPoint` finds
// where a ray from the lamp at a given angle off its aim meets the sheet, for checks that sample along the aim.
//
// The halo (`scatter`, Phase 4 Task 27; spec, "The lamp halo"): the lamp's light scattered toward the eye by the air
// (`PaintOptions.air`) along the pixel's view ray. Derivation (Task 27 Step 1; the teardown's form, "Height fog has an
// exact integral", was unverified, and this derivation confirms it):
// - The ray. P is the pixel's surface point (s.q, s.height) and d the unit direction from it toward the eye, `s.view`.
//   Under the ortho camera d is +z and the ray runs from P to infinity (t = infinity). Under a perspective camera the
//   ray runs from the hit point P back to the eye, t = s.dist (the same segment as eye to hit point, walked the other
//   way; the integral does not care which way). A ray that misses the plane (the sky, `s.sky`) has no hit point: it
//   runs from the eye P = uEye outward, d = -s.view, to infinity (t = infinity), so its form is the ortho one's limit.
// - The geometry. With p = P - L (L the bulb, sheet space), a point s along the ray is p + s d from the bulb, and
//     |p + s d|^2 = |p|^2 + 2 s (d . p) + s^2 = (s + b)^2 + h^2,   b = d . p,   h^2 = |p|^2 - b^2.
//   h is the ray's closest distance to the bulb, and the closest point is at s = -b (b < 0 when the ray passes the
//   bulb ahead of P; under the ortho camera b = height - L.z and h is P's distance to the bulb's foot in the sheet's
//   plane).
// - The integral. The light reaching each point falls as the inverse square, so the light gathered along the ray is
//     integral from 0 to t of ds / (h^2 + (s + b)^2) = [atan((s + b) / h) / h] from 0 to t
//                                                   = (atan((t + b) / h) - atan(b / h)) / h        (`haloIntegral`),
//   since d/ds atan((s + b) / h) = h / (h^2 + (s + b)^2). As t goes to infinity atan((t + b) / h) goes to pi / 2, so
//   the ortho form (and a camera's sky ray's) is (pi / 2 - atan(b / h)) / h. test/unit/halo.test.ts checks both
//   against a 10 000-step sum, and the sky ray's against a sum to infinity from the eye.
// - The bulb. At h 0 a ray through the bulb gathers infinite light. The bulb is a ball of radius r, not a point: the
//   integrand is 1 / (h^2 + r^2 + (s + b)^2) (the light at a distance from a softened point, finite at its centre),
//   which is the same integral with h replaced by sqrt(h^2 + r^2). r = HALO_BULB metres over `air.metres` (cited below).
// - The strength. Single scattering in thin air (the extinction of the lamp's light on its way out is left out, as
//   the closed form needs): the radiance gathered is sigma x phase x I x integral, with
//     sigma = air.density x air.metres, the air's scatter per short side (as the haze's extinction, glsl/air.ts);
//     phase = HALO_PHASE = 1 / (4 pi), air that scatters the same share every way (the isotropic phase function:
//       Pharr, Jakob and Humphreys, Physically Based Rendering, 3rd ed., chapter 11 "Volume Scattering");
//     I = colour x ref^2 / max(cos a, 0.2), the bulb's intensity: `level` is the light on a flat sheet at the aim
//       point, ref the bulb's distance to it and a the aim's angle from straight down, the same inverse square and
//       lambert at wrap 0 that `light_$` scales by (its `ref2 / dist2` and `refLit`): a point light of intensity I
//       gives E = I cos a / ref^2 on a face (the same book, chapter 12 "Light Sources", point lights), so
//       I = E ref^2 / cos a with E the level;
//   times `scatter`, the share of that scatter this lamp shows. The colour is the lamp's own (`u_$_colour`: the kelvin
//   tinted toward the palette, times the level), so the halo needs no colour of its own. The bulb shines every way for
//   the halo: the closed form is a point lamp's, so the cone does not cut it.
// - Where it goes. It is light in the air (`Light.inAir`), so it goes to its own sum, `pkAirLight` (shade.ts
//   GLSL_AIR_LIGHT), not to `pkEmit`: main() clears `pkEmit` on a ray that misses the plane, and the halo must stay
//   there. On a ray that meets the plane it joins where the emitted light does, after the coverage mix, over the sheet
//   and the bare ground alike, and leaves alpha alone in the linear output (AIR_ON_PLANE); under a perspective camera
//   with air the haze then dims it with the surface, by the share kept over the whole ray (shade.ts DISPLAY_HAZE):
//   light scattered near the eye is dimmed as much as light scattered near the surface, so the halo there is too dim
//   by at most a share 1 - keep(dist) of it. On a ray that misses the plane it is added after the visible sky and the
//   haze, unhazed, as the sky is (AIR_ON_SKY).
import { kelvinToLinear, type Ramp, type Vec3 } from "../palette.ts";
import type { AirOptions, Light, Uniforms } from "../types.ts";
import { behindOf, lambert, NO_SPEC, paletteLight, shadowOf, specularOf, type ShadowOptions } from "./basic.ts";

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
export function haloIntegral(h: number, b: number, t: number): number {
  return (Math.atan((t + b) / h) - Math.atan(b / h)) / h;
}

/**
 * The bulb's radius in metres, which softens the halo at its centre (header, "The bulb"): 0.03, half an A19 bulb's 60 mm
 * (the A-series name is the bulb's diameter in eighths of an inch: 19 / 8 inch is 60.3 mm), the common household bulb.
 * In short sides it is HALO_BULB / air.metres; a floor of 1e-6 metres guards metres 0 (no scatter then). Builder: the floor
 * only keeps the divide finite, since at metres 0 the scatter is 0 whatever the radius.
 */
export const HALO_BULB = 0.03;

/**
 * The phase function of air that scatters the same share of light every way: 1 / (4 pi) per steradian (isotropic
 * scattering; the phase function integrates to 1 over the sphere). The closed form needs it constant along the ray.
 */
export const HALO_PHASE = 1 / (4 * Math.PI);

/** A lamp's `scatter` checked: null for none, else a finite number in 0..1 on a lamp in front of the sheet. */
function checkScatter(v: unknown, behind: boolean): number | null {
  if (v === undefined || v === null) return null;
  if (!(typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1)) throw new RangeError(`paint-kit: lights.lamp's scatter must be a finite number in 0..1 or null, got ${String(v)}`);
  if (behind) throw new RangeError("paint-kit: lights.lamp's scatter needs a lamp in front of the sheet: a lamp behind it lights no air the eye looks through");
  return v;
}

/** The error a lamp with `scatter` and a paint with no `air` throws at `paint` and `Painter.set` (`checkScatterAir`). */
export const SCATTER_NEEDS_AIR = "paint-kit: lights.lamp's scatter needs air: set PaintOptions.air, or set the lamp's scatter to null";

/** Throws SCATTER_NEEDS_AIR when a light sets `scatter` (its props carry one that is not null) on a paint with no air. */
export function checkScatterAir(air: AirOptions | null, lights: readonly Light[]): void {
  if (air === null && lights.some((l) => l.props["scatter"] !== undefined && l.props["scatter"] !== null)) throw new Error(SCATTER_NEEDS_AIR);
}

/**
 * The halo's light at one pixel (header, "The halo"): the twin of GLSL `halo_$`. `colour` is the lamp's colour as drawn
 * (its `colour` uniform: the kelvin tinted toward the palette, times the level), `aspect` the canvas's width / height,
 * `point` the surface point in sheet space ([s.q, s.height]), `view` the unit direction from it toward the eye (+z under
 * the ortho camera) and `t` the ray's length (Infinity under the ortho camera, else the distance to the eye). A camera's
 * ray that misses the plane (the sky): `point` the eye, `view` the ray's unit direction away from it, `t` Infinity.
 */
export function haloLight(lamp: Pick<LampOptions, "at" | "aim" | "scatter">, colour: Vec3, air: AirOptions, aspect: number, point: Vec3, view: Vec3 = [0, 0, 1], t = Infinity): Vec3 {
  const L = pageToSheet(lamp.at, aspect);
  const da = sub(L, pageToSheet(lamp.aim, aspect));
  const ref2 = Math.max(da[0] ** 2 + da[1] ** 2 + da[2] ** 2, 1e-4);
  const intensity = ref2 / Math.max(norm(da)[2], 0.2);
  const p = sub(point, L);
  const b = p[0] * view[0] + p[1] * view[1] + p[2] * view[2];
  const r = HALO_BULB / Math.max(air.metres, 1e-6);
  const h = Math.sqrt(Math.max(p[0] ** 2 + p[1] ** 2 + p[2] ** 2 - b * b, 0) + r * r);
  const k = (lamp.scatter ?? 0) * air.density * air.metres * HALO_PHASE * intensity * haloIntegral(h, b, t);
  return [colour[0] * k, colour[1] * k, colour[2] * k];
}

/** Short-side units per page fraction, for a canvas of this aspect (width / height). */
const scaleOf = (aspect: number): [number, number] => (aspect >= 1 ? [aspect, 1] : [1, 1 / aspect]);

/** Page frame to sheet space: x right, y up, z toward the viewer, in short-side units, centred. */
export function pageToSheet([x, y, z]: Vec3, aspect: number): Vec3 {
  const [sx, sy] = scaleOf(aspect);
  return [(x - 0.5) * sx, (0.5 - y) * sy, z];
}

/** Sheet space back to the page frame. */
export function sheetToPage([x, y, z]: Vec3, aspect: number): Vec3 {
  const [sx, sy] = scaleOf(aspect);
  return [x / sx + 0.5, 0.5 - y / sy, z];
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Where a ray from the lamp meets the sheet (z 0), as a page-frame point [x, y], or null if the ray misses it.
 * The ray is the lamp's aim turned by `offDeg` degrees. Along the aim (default), positive turns it farther from
 * the lamp's foot (the point on the sheet under the bulb), so `-k, 0, k` give three points at growing distance.
 * `across` turns it sideways instead; positive turns toward screen right when the lamp aims down the page.
 * `aspect` is the canvas width / height. The sheet's own height is ignored (it is a few thousandths).
 */
export function lampSheetPoint(lamp: Pick<LampOptions, "at" | "aim">, aspect: number, offDeg = 0, across = false): [number, number] | null {
  return turnToSheet(lamp, aspect, offDeg, across ? 0 : 1, across ? 1 : 0);
}

/**
 * The point on the ring `offDeg` degrees off the lamp's aim, at azimuth `azimuthDeg` around the aim, where it meets
 * the sheet (or null). Azimuth 0 turns along the aim away from the foot, 90 across toward screen right (as
 * `lampSheetPoint`'s `across`), 180 along toward the foot and 270 across toward screen left. At the four quarter
 * turns the point is exactly `lampSheetPoint`'s: 0 is `(offDeg)`, 180 `(-offDeg)`, 90 `(offDeg, true)` and 270
 * `(-offDeg, true)`, since the turn's cosine and sine are taken exact there (Phase 2 Task 2d: the falloff law's
 * outside probe sweeps this ring, and a page the old four-turn probe read keeps its point).
 */
export function lampRingPoint(lamp: Pick<LampOptions, "at" | "aim">, aspect: number, offDeg: number, azimuthDeg: number): [number, number] | null {
  const q = (((azimuthDeg % 360) + 360) % 360) / 90;
  const quarter: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  if (Number.isInteger(q)) {
    const [ca, sa] = quarter[q]!;
    return turnToSheet(lamp, aspect, offDeg, ca, sa);
  }
  const ph = (azimuthDeg * Math.PI) / 180;
  return turnToSheet(lamp, aspect, offDeg, Math.cos(ph), Math.sin(ph));
}

/** The ray turned `offDeg` off the aim toward `along * e_along + across * e_across`, met with the sheet. */
function turnToSheet(lamp: Pick<LampOptions, "at" | "aim">, aspect: number, offDeg: number, along: number, across: number): [number, number] | null {
  const L = pageToSheet(lamp.at, aspect);
  const a = norm(sub(pageToSheet(lamp.aim, aspect), L));
  const flat = Math.hypot(a[0], a[1]);
  // The two directions of the turn: in the aim's vertical plane, away from the foot; and sideways.
  const eAlong: Vec3 = flat > 1e-6 ? norm([-a[0] * a[2], -a[1] * a[2], flat * flat]) : [0, -1, 0];
  const eAcross: Vec3 = flat > 1e-6 ? [-a[1] / flat, a[0] / flat, 0] : [1, 0, 0];
  // With (along, across) one of (1, 0), (0, 1), (-1, 0), (0, -1) each product is exact, so a quarter turn gives
  // the same direction as turning by -offDeg or offDeg along one axis.
  const e: Vec3 = [0, 1, 2].map((i) => along * eAlong[i]! + across * eAcross[i]!) as Vec3;
  const th = (offDeg * Math.PI) / 180;
  const d: Vec3 = [0, 1, 2].map((i) => Math.cos(th) * a[i]! + Math.sin(th) * e[i]!) as Vec3;
  if (d[2] >= -1e-6) return null;
  const t = -L[2] / d[2];
  const p = sheetToPage([L[0] + t * d[0], L[1] + t * d[1], 0], aspect);
  return [p[0], p[1]];
}

const scale = (c: Vec3, k: number): number[] => c.map((v) => v * k);
const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * A spot light; see the file header for the frame of `at` and `aim`. Test positions: the declared lamp, and the
 * lamp slid a quarter of the view along x toward the middle, its aim sliding with it (a lamp moving on a rail;
 * ruled by the Task 5 driver over the plan's "slides its `at`", so the pool of light moves rather than pivots).
 */
export function lamp(opts: LampOptions, declared: LampOptions = opts): Light {
  const tint = opts.tint ?? 0.15;
  const outer = Math.max(opts.cone, 0.1);
  const inner = Math.max(outer - Math.max(opts.soft, 0.1), 0);
  const behind = behindOf("lamp", opts.behind, opts.at[2], "at z", opts.shadow ? ["shadow"] : []);
  const { shadow, soft } = shadowOf(opts.shadow);
  const halo = checkScatter(opts.scatter, behind);
  // `rayAt` is the bulb the shadow march runs toward: always `at`, except under the "shadow-baked" test fault.
  // `haloAt` is the declared bulb, read only by the planted fault halo-fixed: a uniform, so the GLSL text does not
  // hold `at` and a lamp made fresh at a new `at` (bar 01's frame loop) keeps its program.
  const base = (colour: number[]): Uniforms => ({
    at: [...opts.at],
    aim: [...opts.aim],
    edge: [Math.cos(rad(outer)), Math.cos(rad(inner))],
    colour,
    specular: specularOf(opts.specular),
    ...(shadow ? { rayAt: [...opts.at], soft: soft! } : {}),
    ...(halo !== null ? { scatter: halo, haloAt: [...declared.at] } : {}),
  });
  return {
    id: "lamp",
    laws: behind ? ["transmit"] : [...(shadow ? (["falloff", "shadow"] as const) : (["falloff"] as const)), ...(halo !== null ? (["halo"] as const) : [])],
    props: { ...opts },
    ...(behind ? { behind: true } : {}),
    ...(shadow ? { shadow } : {}),
    ...(halo !== null ? { inAir: true as const } : {}),
    uniforms: base(scale(kelvinToLinear(opts.kelvin), opts.level)),
    resolve: (ramp: Ramp) => base(scale(paletteLight(opts.kelvin, tint, ramp), opts.level)),
    with: (p) => lamp({ ...opts, ...p } as LampOptions, declared),
    testPositions: (step) => {
      const dx = step === 0 ? 0 : declared.at[0] > 0.5 ? -0.25 : 0.25;
      const slide = (v: Vec3): Vec3 => [v[0] + dx, v[1], v[2]];
      return { at: slide(declared.at), aim: slide(declared.aim) };
    },
    glsl: /* glsl */ `
uniform vec3 u_$_at;
uniform vec3 u_$_aim;
uniform vec2 u_$_edge;
uniform vec3 u_$_colour;
uniform float u_$_specular;
vec3 $_toSheet(vec3 p) {
  vec2 sc = uSheetSize / min(uSheetSize.x, uSheetSize.y);
  return vec3((p.x - 0.5) * sc.x, (0.5 - p.y) * sc.y, p.z); // not-colour: page frame to sheet space
}
` + (halo !== null ? HALO : "") + /* glsl */ `LightSum light_$(Surf s, MatOut m) {
  vec3 lp = $_toSheet(u_$_at);
  vec3 ap = $_toSheet(u_$_aim);
  vec3 d = lp - vec3(s.q, s.height); // not-colour: surface point
  float dist2 = max(dot(d, d), 1e-4);
  vec3 l = d * inversesqrt(dist2);
  vec3 axis = normalize(ap - lp - vec3(0.0, 0.0, 1e-6)); // not-colour: keeps the axis defined when aim is at
  // Cone: full inside the soft edge, exactly none at and beyond the cone angle.
  float cone = smoothstep(u_$_edge.x, u_$_edge.y, dot(-l, axis));
  // Inverse square, scaled so a flat sheet at the aim point gets the light's level.
  vec3 da = lp - ap;
  float ref2 = max(dot(da, da), 1e-4);
` + (behind
      ? lambert(true, "normalize(da).z", (z) => `  float refLit = max((${z} + m.wrap) / (1.0 + m.wrap), 0.2);\n`)
      : /* glsl */ `  float refLit = max((normalize(da).z + m.wrap) / (1.0 + m.wrap), 0.2);
  float lit = max((dot(s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);
`) + /* glsl */ `  float k = cone * ref2 / dist2;
  LightSum r;
  r.diffuse = u_$_colour * (k * lit / refLit);
` + (behind ? NO_SPEC : /* glsl */ `  r.spec = u_$_colour * (k * specColour(m, s.n, l, s.view, u_$_specular));
`) + (halo !== null ? HALO_EMIT : "") + /* glsl */ `  return r;
}
` + (shadow ? LAMP_RAY : ""),
  };
}

/** A casting lamp's ray: toward the bulb, running no farther across the sheet than the bulb's foot. */
const LAMP_RAY = /* glsl */ `uniform vec3 u_$_rayAt;
uniform float u_$_soft;
vec4 ray_$(Surf s) {
  vec3 d = $_toSheet(u_$_rayAt) - vec3(s.q, s.height); // not-colour: surface point to bulb
  return vec4(normalize(d), length(d.xy));
}
`;

/** The halo goes to the light in the air, its own sum (header, "Where it goes"). */
const HALO_EMIT = /* glsl */ `  pkAirLight += halo_$(s);
`;

/**
 * The halo's GLSL (header, "The halo"): `halo_$(Surf s)`, the light the air scatters toward the eye along the pixel's
 * ray, the twin of `haloLight`. Needs uAir and pkAirLight (PK_AIR and PK_AIR_LIGHT: a lamp with scatter is `inAir`, and
 * paint refuses it with no air). Under a camera a ray that misses the plane runs from the eye outward to infinity. `u_$_haloAt` is the declared bulb, read only by the planted fault halo-fixed (the halo drawn round the
 * declared bulb, so it does not move with the lamp: the halo law's (a)). The planted fault scatter-march-no-jitter
 * gathers the light by an eight-step march at fixed midpoints in place of the closed form (the halo law's (d)): over
 * the segment to the eye under a perspective camera, and on a ray with no end (the ortho camera's, a camera's sky ray) out
 * to twice the closest point's distance (the march's samples straddle the bulb evenly).
 */
const HALO = /* glsl */ `uniform float u_$_scatter; // not-colour: the share of the air's scatter this lamp shows
#ifdef PK_FAULT_HALO_FIXED
uniform vec3 u_$_haloAt; // not-colour: the planted fault's declared bulb
#endif
vec3 halo_$(Surf s) {
#ifdef PK_FAULT_HALO_FIXED
  vec3 lp = $_toSheet(u_$_haloAt);
#else
  vec3 lp = $_toSheet(u_$_at);
#endif
  vec3 da = lp - $_toSheet(u_$_aim);
  float ref2 = max(dot(da, da), 1e-4);
  float intensity = ref2 / max(normalize(da).z, 0.2);
#ifdef PK_CAMERA
  // A ray that misses the plane has no hit point: it runs from the eye outward, to infinity (header, "The ray").
  bool miss = s.sky > 0.5;
  vec3 p = (miss ? uEye : vec3(s.q, s.height)) - lp; // not-colour: the bulb to the ray's start
  float b = dot(miss ? -s.view : s.view, p);
#else
  vec3 p = vec3(s.q, s.height) - lp; // not-colour: the bulb to the surface point
  float b = dot(s.view, p);
#endif
  float r = ${HALO_BULB.toFixed(6)} / max(uAir.y, 1e-6);
  float h = sqrt(max(dot(p, p) - b * b, 0.0) + r * r);
#ifdef PK_FAULT_SCATTER_MARCH_NO_JITTER
#ifdef PK_CAMERA
  float reach = miss ? 2.0 * max(-b, 0.0) : s.dist;
#else
  float reach = 2.0 * max(-b, 0.0);
#endif
  float ds = reach / 8.0;
  float g = 0.0;
  for (int i = 0; i < 8; i++) {
    float u = (float(i) + 0.5) * ds + b;
    g += ds / (h * h + u * u);
  }
#else
#ifdef PK_CAMERA
  // On the plane the ray ends at the eye (t = s.dist); off it, atan((t + b) / h) goes to pi / 2 as t goes to infinity.
  float g = ((miss ? ${(Math.PI / 2).toFixed(7)} : atan((s.dist + b) / h)) - atan(b / h)) / h;
#else
  float g = (${(Math.PI / 2).toFixed(7)} - atan(b / h)) / h;
#endif
#endif
  return u_$_colour * (u_$_scatter * uAir.x * uAir.y * ${HALO_PHASE.toFixed(9)} * intensity * g);
}
`;
