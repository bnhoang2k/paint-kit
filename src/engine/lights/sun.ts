// `sun`: a directional light of the key's kind with a disc (Phase 4 Task 25; spec, "The sun is a light of its own").
// It is `lights.key` (the same GLSL, props and test positions: `directional` in basic.ts) under its own id, plus three
// things the key does not have:
// - Below the horizon it gives nothing. Where its direction is at or below the horizon of the world's up
//   (`dot(l, up) <= 0`, `PaintOptions.up`, the uniform `uUp`; +z by default, so `dir` z <= 0), its diffuse and its
//   highlight are 0, and so its shadow, gobo and bounce add nothing (each scales its light, or `max(dot(l, up), 0)`).
// - Its disc: under a perspective camera, a ray that misses the sheet's plane and runs within `disc` degrees of the sun's
//   direction sees the disc (`dome_$`, through the emit path: Light.dome). Its radiance, per channel, is
//     D = SUN_DISC_GAIN * S,   S = colour / max(l.z, 0.2),
//   where `colour` is the sun's colour uniform (kelvin tinted toward the palette, times the level, as the key's; with a `hue` token, that token's hue at the same luminance) and S the
//   light a white face turned square to the sun gets (the key's `lit / ref` at lit 1 and wrap 0). A real sun's disc is
//   pi / Omega times that (Omega = 2 pi (1 - cos r), the disc's solid angle: about 45 000 at the real 0.27 degrees),
//   which a half-float target cannot hold (binary16's largest finite value is 65504), so the gain is fixed below it
//   (SUN_DISC_GAIN's derivation). D does not depend on `disc`: a wider disc carries more light.
// - The glow of low air round the disc, the aureole (builder, a stated closed form; spec Lesson 7, "glows that keep
//   their total light as they spread"): on a cap of radius R = SUN_GLOW.radius degrees about the sun, with
//   c = cos(angle to the sun) and C = cos R,
//     G(c) = A S ((c - C) / (1 - C))^2  for c > C, and 0 outside the cap,   A = 3 k / (2 (1 - C)),
//   so the glow's light over the sphere, integral of G dw = A S 2 pi (1 - C) / 3 = k pi S, is the share k =
//   SUN_GLOW.share of the light the sun puts on a white face square to it (pi S, the irradiance in these units), whatever
//   R is. It does not depend on `air` (Phase 4 Task 26 is not built; it may tie the two later). Nothing of it shows
//   below the horizon, as the disc.
// The sky light holds no sun: no light reads another. The sun's disc is added after the visible sky's radiance, so where
// both are on a ray that misses the plane sees the sky plus the sun's glow and disc (shade.ts main()).
import { luminance, namedColour, type Ramp, type Vec3 } from "../palette.ts";
import { lightOn, type Light, type SkyData, type Uniforms } from "../types.ts";
import { dot, rad, unit } from "../vec.ts";
import { D65, KEY_DEFAULT_TINT, directional, paletteLight, type KeyOptions } from "./basic.ts";

export type SunOptions = KeyOptions & {
  /** The disc's radius in degrees, in the open range (0, 90). Default 0.27, the real sun's. */
  disc?: number;
  /**
   * The key of a named page token (`fromPage({ named })`): the sun takes that token's hue, set to Rec. 709 luminance 1,
   * times the luminance kelvin x tint x level gives, so only the hue changes. Read from the palette on every resolve.
   * A page without that token gets an Error naming the key, at paint time.
   */
  hue?: string;
  /** Whether the glow round the disc is drawn (default true). False sets the glow's peak to 0, for a sky that carries its own circumsolar light. */
  glow?: boolean;
};

/** The real sun's disc radius in degrees (the spec: "about 0.27 degrees"; the solar half-angle, 0.2666 degrees at 1 au). */
export const SUN_DISC = 0.27;

/**
 * The disc's radiance over S, the light a white face square to the sun gets (header). Derivation (stated before any
 * reading): the largest power of two that keeps a level-4 sun (test/pages/headroom's key, the highest level a kit page
 * declares) at the key's lowest reference, 0.2, finite in the half-float linear target at twice its level, as the
 * headroom law draws it: 1024 x (4 / 0.2) x 2 = 40960, under binary16's 65504; 2048 gives 81920, over it. A real
 * disc's ratio (pi / Omega, about 45 000 at 0.27 degrees) does not fit. Far above white either way (spec).
 */
export const SUN_DISC_GAIN = 1024;

/**
 * The glow round the disc (header): `share` k of the sun's light (pi S) spread over a cap of `radius` degrees. Builder,
 * set before any reading: k 0.1, the order of a clear sky's aerosol optical depth at 550 nm (the share of a sunbeam the
 * low air scatters); radius 10 degrees, about where the aureole round a low sun fades into the sky to the eye. The
 * sky law's part (b) keeps its patch outside this radius (Task 25 part B).
 */
export const SUN_GLOW = { share: 0.1, radius: 10 } as const;


/** The glow's peak over S, A = 3 k / (2 (1 - cos R)) (header). */
export const glowPeak = (g: { share: number; radius: number } = SUN_GLOW): number => (3 * g.share) / (2 * (1 - Math.cos(rad(g.radius))));

/**
 * What the sun adds along a ray of unit direction `w` that misses the plane (header: the disc and the glow): the twin
 * of GLSL `dome_$`. `colour` is the sun's colour as drawn, `dir` its direction (any length above 0), `up` the world's up
 * (unit), `disc` the radius in degrees. [0, 0, 0] at or below the horizon.
 */
export function sunDome(colour: Vec3, dir: Vec3, w: Vec3, up: Vec3, disc = SUN_DISC, glow = true): Vec3 {
  const l = unit(dir);
  if (!(dot(l, up) > 0)) return [0, 0, 0];
  const c = dot(w, l);
  const C = Math.cos(rad(SUN_GLOW.radius));
  const g = Math.max((c - C) / (1 - C), 0);
  const k = (c >= Math.cos(rad(disc)) ? SUN_DISC_GAIN : 0) + (glow ? glowPeak() : 0) * g * g;
  const ref = Math.max(l[2], 0.2);
  return [0, 1, 2].map((i) => (colour[i]! / ref) * k) as Vec3;
}

function checkSun(opts: SunOptions): number {
  const d = opts.dir;
  if (!(Array.isArray(d) && d.length === 3 && d.every(Number.isFinite) && Math.hypot(d[0], d[1], d[2]) > 0))
    throw new RangeError(`paint-kit: lights.sun's dir must be [x, y, z], three finite numbers not all 0, got ${JSON.stringify(d)}`);
  if (opts.behind) throw new RangeError("paint-kit: lights.sun takes no behind: below the horizon the sun gives no light");
  const disc = opts.disc ?? SUN_DISC;
  if (!(Number.isFinite(disc) && disc > 0 && disc < 90)) throw new RangeError(`paint-kit: lights.sun's disc is a radius in degrees in the open range (0, 90), got ${String(opts.disc)}`);
  if (opts.hue !== undefined && !(typeof opts.hue === "string" && opts.hue !== "")) throw new RangeError(`paint-kit: lights.sun's hue is the key of a named page token (a non-empty string), got ${JSON.stringify(opts.hue)}`);
  if (opts.glow !== undefined && typeof opts.glow !== "boolean") throw new RangeError(`paint-kit: lights.sun's glow is true or false, got ${JSON.stringify(opts.glow)}`);
  return disc;
}

/**
 * The sun at or below the horizon gives no direct light: its diffuse and its highlight go to 0 before the key's light
 * returns (its shadow, gobo and bounce scale from them or from `max(dot(l, up), 0)`).
 */
const SUN_GATE = /* glsl */ `  if (dot(l, uUp) <= 0.0) {
    r.diffuse = vec3(0.0); // not-colour: no light from a sun at or below the horizon
    r.spec = vec3(0.0); // not-colour: no light from a sun at or below the horizon
  }
`;

/**
 * The declared direction, read by the two planted faults below alone. A uniform, so the text holds no number of the page's
 * and a sun made fresh at a new `dir` (a moving sun) keeps its program.
 */
const SUN_DECLARED = /* glsl */ `#if defined(PK_FAULT_SUN_SHEET_FIXED) || defined(PK_FAULT_SUN_FIXED)
uniform vec3 u_$_declared; // not-colour: the planted faults' direction
#endif
`;

/**
 * The planted fault sun-sheet-fixed (Task 25 part B round 2): the sun's light on the sheet (its diffuse, its highlight,
 * its shadow's march and its bounce) reads the declared direction, while the disc and the glow (`dome_$`, which
 * has no head) still follow the light. The head's locals hide the uniforms of the same names in each function that
 * lights the sheet (basic.ts DirectionalExtra `head`), so the key's own text is untouched. The relief law reads the
 * sheet's pixels under a perspective camera and fails it; read over the whole frame, the moving disc and glow pass it.
 */
const SUN_HEAD = /* glsl */ `#ifdef PK_FAULT_SUN_SHEET_FIXED
  vec3 u_$_dir = u_$_declared; // not-colour: the planted fault's fixed direction
  vec3 u_$_specDir = u_$_dir; // not-colour: the planted fault's fixed direction
  vec3 u_$_rayDir = u_$_dir; // not-colour: the planted fault's fixed direction
#endif
`;

/**
 * The disc and the glow (header), compiled only where a ray can miss the plane (PK_DOME: a perspective camera). The
 * planted fault sun-fixed draws the disc and the glow at the declared direction (they do not follow the light: the sky law's part (c) fails it at the swung test position). The planted fault sun-in-sky
 * adds the sun's light to the visible sky outside the disc and glow's cap ("the sky light holds no sun, because no light
 * can read another", spec): the sky law's (a) reads the dome outside the cap and fails it, as that light does not double
 * with the sky. It sits here, not in lights/sky.ts, because the sky's GLSL is stitched in before every light's
 * (shade.ts `shadeSource`) and cannot name the sun's uniforms; the eye's ray sees the same sum (pkSkySeen + pkDome).
 */
const SUN_DOME = /* glsl */ `#ifdef PK_DOME
uniform float u_$_discCos; // not-colour: the cosine of the disc's radius
uniform float u_$_discGain; // not-colour: the disc's radiance over the light on a face square to the sun
uniform float u_$_glowCos; // not-colour: the cosine of the glow's radius
uniform float u_$_glowPeak; // not-colour: the glow's peak over the light on a face square to the sun
vec3 dome_$(Surf s) {
#ifdef PK_FAULT_SUN_FIXED
  vec3 l = normalize(u_$_declared);
#else
  vec3 l = normalize(u_$_dir);
#endif
  if (dot(l, uUp) <= 0.0) return vec3(0.0); // not-colour: no disc and no glow at or below the horizon
  float c = dot(-s.view, l);
  float g = max((c - u_$_glowCos) / (1.0 - u_$_glowCos), 0.0);
  float k = (c >= u_$_discCos ? u_$_discGain : 0.0) + u_$_glowPeak * g * g;
#ifdef PK_FAULT_SUN_IN_SKY
  // The planted fault sun-in-sky (Task 25 part B round 2): the sky's radiance carries the sun's light outside the cap,
  // the glow's own light (k pi S) spread evenly over the upper half of the sphere (2 pi sr), k / 2 = 0.05 of S per sr.
  if (c <= u_$_glowCos) k += ${(SUN_GLOW.share / 2).toFixed(6)};
#endif
  return u_$_colour / max(l.z, 0.2) * k;
}
#endif
`;

/**
 * The sun: a key (`lights.key`'s options and test positions) that gives nothing below the horizon, with a disc of
 * `disc` degrees and a glow round it in the visible sky (header). `laws`: the key's, plus `headroom` (its disc is above
 * white by its nature). A sun behind the sheet, or a `dir` that is not three finite numbers not all 0, or a `disc`
 * outside (0, 90) degrees, is a RangeError; so is a `hue` that is not a non-empty string or a `glow` that is not a boolean.
 */
export function sun(opts: SunOptions, declared: SunOptions = opts): Light {
  const disc = checkSun(opts);
  const uniforms: Uniforms = {
    discCos: Math.cos(rad(disc)),
    discGain: SUN_DISC_GAIN,
    glowCos: Math.cos(rad(SUN_GLOW.radius)),
    glowPeak: opts.glow === false ? 0 : glowPeak(),
    declared: [...declared.dir],
  };
  const hue = opts.hue;
  return directional(opts, declared, {
    id: "sun",
    laws: ["headroom"],
    with: (p) => sun({ ...opts, ...p } as SunOptions, declared),
    uniforms,
    decls: SUN_DECLARED,
    head: SUN_HEAD,
    gate: SUN_GATE,
    tail: SUN_DOME,
    flags: { emits: true, dome: true },
    ...(hue === undefined
      ? {}
      : {
          // The token's hue at luminance 1, times the luminance the sun's kelvin x tint x level gives. Read on every resolve.
          colour: (ramp: Ramp): number[] => {
            const c = namedColour(ramp, hue);
            const y = luminance(c);
            if (!(y > 0)) throw new Error(`paint-kit: lights.sun's hue token "${hue}" has luminance ${y} (0 or less), so it cannot be set to luminance 1; give it a colour that is not black`);
            const target = luminance(paletteLight(opts.kelvin ?? D65, opts.tint ?? KEY_DEFAULT_TINT, ramp)) * opts.level;
            return c.map((v) => (v / y) * target);
          },
        }),
  });
}

/**
 * The sky's resolved data (`SkyData`, `__paint.sky()`) from the paint's lights and their uniforms as drawn, and the
 * world's up (unit): the first sun that is on (its level not 0) and above the horizon, and the surround's two colours.
 * A studio (lights/studio.ts) reports its walls' radiance as both: the room's even wall, the light a grade sees from
 * most of the room (its panels are not a two-colour sky). Null when the paint has neither a sun nor a surround.
 */
export function skyData(lights: readonly Light[], uniforms: readonly Uniforms[], up: Vec3): SkyData | null {
  const v3 = (v: unknown): [number, number, number] => {
    const a = v as number[];
    return [a[0]!, a[1]!, a[2]!];
  };
  const s = lights.findIndex((l) => l.surround);
  const suns = lights.flatMap((l, i) => (l.id === "sun" && l.dome ? [i] : []));
  if (s < 0 && suns.length === 0) return null;
  const lit = suns.find((i) => {
    const u = uniforms[i] ?? lights[i]!.uniforms;
    return lightOn(lights[i]!) && dot(unit(v3(u["dir"])), up) > 0;
  });
  const u = lit === undefined ? null : (uniforms[lit] ?? lights[lit]!.uniforms);
  const su = s < 0 ? null : (uniforms[s] ?? lights[s]!.uniforms);
  const studio = s >= 0 && lights[s]!.id === "studio";
  return {
    sun: u ? { dir: unit(v3(u["dir"])), colour: v3(u["colour"]) } : null,
    zenith: su ? v3(su[studio ? "walls" : "zenith"]) : [0, 0, 0],
    horizon: su ? v3(su[studio ? "walls" : "horizon"]) : [0, 0, 0],
  };
}
