// `sky`: the surround (Phase 4, wave 1). Light that arrives from every direction above the horizon, given as radiance by
// direction: a gradient from the horizon to the zenith about the world's up (`PaintOptions.up`, the uniform `uUp`). Its
// two colours are ramp positions, scaled by its level. It does two jobs: it lights every surface as a fill (its diffuse
// term, the sky's radiance gathered over the half of the sky the surface faces), and it is what a mirror surface reflects
// (its spec term, by Schlick's curve from the material's `f0` and `mirror`). At most one surround is on a paint
// (`assertOneSurround`, shade.ts).
//
// The radiance toward a unit direction w, with u = dot(w, up):
//   L(w) = H + (Z - H) u   for u > 0,   and 0 for u <= 0,
// where Z is the zenith's colour and H the horizon's (linear, times the level). Below the horizon the sky gives nothing:
// light from the ground is the bounce's (`lights.key`'s `bounce`, Phase 4 Task 7), not the sky's.
//
// The fill on a face with unit normal n, at angle theta from up (c = cos theta = dot(n, up)), is the radiance gathered
// over the half of the sky the face sees, cosine-weighted and over pi, so an even sky of radiance 1 all round gives 1:
//   E(n) = (1 / pi) * integral over the sphere of L(w) max(dot(w, n), 0) dw = H A(theta) + (Z - H) B(theta), with
//   A(theta) = (1 / pi) * integral over u > 0 of max(dot(w, n), 0) dw = (1 + c) / 2,
//     the sky view factor of a plane tilted theta from up (the isotropic sky's: a flat face sees all of the sky, a
//     wall half of it, a face turned down none);
//   B(theta) = (1 / pi) * integral of max(dot(w, up), 0) max(dot(w, n), 0) dw = (2 / (3 pi)) ((pi - theta) c + sin theta),
//     the overlap of two clamped cosines theta apart: with up as the pole, the integrand is nonzero on the lune where both
//     cosines are positive, and integrating over it gives the form above (2 / 3 at theta 0, the cosine-weighted mean of u
//     over the hemisphere; 2 / (3 pi) at 90 degrees; 0 at 180).
// So a face along up gathers H + (2 / 3)(Z - H). test/unit/fill.test.ts checks the closed form against a numeric
// integral of L over the sphere at nine tilts (`skyGather` against brute force), so a wrong form fails.
//
// The sky defines its radiance (`pkSurround`; `pkSurroundAt` is the same, the sky having no parallax) and its fill
// (`pkSurroundFill`); the light function, the reflection and the visible sky are the shared surround chunk's
// (lights/surround.ts). Under a perspective camera the reflection is averaged over the slope spread along the view
// (`pkSurroundSpread`, lights/surround.ts). That spread is diagonal only: the water keeps a variance per sheet axis (`Water.v`; glsl/water.ts
// `waterUndrawn` adds dir * dir), with no xy covariance, so the along-view variance is read as
// v.x vd.x^2 + v.y vd.y^2. For a wave at 45 degrees to the sheet's axes this is half the true variance when the view
// runs with the wave, and half the wave's variance, where the true value is 0, when the view runs across it: an error
// of up to half. The later ocean path carries its own slope moments.
//
// The blurred sky (Phase 4 Task 32 part C, ruling 2; lights/surround.ts, header): the ray as a Gaussian makes u a
// Gaussian, and the clamped gradient's mean over it is closed (`pkBlurGradient`: Phi and its density at the clamps u = 0
// and u = 1). Why the closed form, not taps: against 1024 taps it is within 5.4% for roughness up to 0.7 and views up to
// 40 degrees, where 8 taps (the ruling's cap) were up to 15%; 8 taps win only at roughness 1, which no page blurs at.
//
// The sky's brightest direction (Phase 4 Task 32, ruling 4; lights/surround.ts `pkSurroundBright`, read only by foil's
// grating share, under PK_GRATING): up, with the light pi E(up) = pi (H + (2 / 3)(Z - H)). Why up: the sky is symmetric
// about up, so the net flow of its light, the vector irradiance integral of L(w) w dw over the sky, points along up for
// any Z and H (its sideways parts cancel), and its length is pi (H + (2 / 3)(Z - H)) (the integrals of u and u^2 over
// the upper hemisphere are pi and 2 pi / 3): exactly pi times the fill on a face square to up (the gather above at c = 1),
// the irradiance the sky gives that face. In the GLSL, `pkSurroundBright` sits after `pkSurroundFill`, which it calls (GLSL
// needs a function declared before its use; test/pages/compile-matrix.test.ts compiles every pair). So the light is the matching gather, in the same units as a studio panel's
// radiance x solid angle (the irradiance a small panel gives a face square to it). A sky brighter at its horizon than
// its zenith has no single brightest point (a ring); its net flow still points up, and that is what is taken.
import { kelvinToLinear, rampAt, type Ramp, type Vec3 } from "../palette.ts";
import type { Light, Uniforms } from "../types.ts";
import { paletteLight } from "./basic.ts";
import { SURROUND_DIFFUSE, blurGradient, blurUp, surroundGlsl, type BlurRay } from "./surround.ts";

export type SkyOptions = {
  /** How bright the sky is: it scales both colours. At least 0. */
  level: number;
  /** The zenith's colour: a ramp position, 0 the ground to 1 the ink. */
  zenith: number;
  /** The horizon's colour: a ramp position. */
  horizon: number;
  /** 0..1, default 1: how much of its fill (the diffuse term) the sky gives. The fill law reads the frame at 0. */
  fill?: number;
  /** 0..1, default 1: how much of its reflection (the spec term) the sky gives. The fill law reads the frame at 0. */
  mirror?: number;
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const share = (v: number | undefined): number => clamp01(v ?? 1);
const D65 = 6504;

/** The sky's radiance toward a direction whose cosine to up is `u`: the twin of GLSL `pkSurround`. */
export function skyRadiance(zenith: Vec3, horizon: Vec3, u: number): Vec3 {
  if (!(u > 0)) return [0, 0, 0];
  const t = Math.min(1, u);
  return [0, 1, 2].map((k) => horizon[k]! + (zenith[k]! - horizon[k]!) * t) as Vec3;
}

/** The sky's light on a face whose normal is at cosine `c` to up (header: E = H A + (Z - H) B): the twin of GLSL `pkSurroundFill`. */
export function skyGather(zenith: Vec3, horizon: Vec3, c: number): Vec3 {
  const cc = Math.min(1, Math.max(-1, c));
  const th = Math.acos(cc);
  const a = (1 + cc) / 2;
  const b = (2 / (3 * Math.PI)) * ((Math.PI - th) * cc + Math.sqrt(Math.max(0, 1 - cc * cc)));
  return [0, 1, 2].map((k) => horizon[k]! * a + (zenith[k]! - horizon[k]!) * b) as Vec3;
}

/** The sky over a blurred ray (header: the clamped gradient's mean over the ray's cosine to up): the twin of GLSL `pkSurroundBlurAt`. */
export function skyBlur(zenith: Vec3, horizon: Vec3, up: Vec3, r: BlurRay): Vec3 {
  const u = blurUp(r, up);
  return blurGradient(u.mu, u.su, horizon, zenith);
}

/** The sky's brightest direction and its light (header): up, and pi times the gather on a face square to up. The twin of GLSL `pkSurroundBright`. */
export function skyBright(zenith: Vec3, horizon: Vec3, up: Vec3): { dir: Vec3; light: Vec3 } {
  return { dir: [...up] as Vec3, light: skyGather(zenith, horizon, 1).map((v) => Math.PI * v) as Vec3 };
}

/** The sky's two colours, resolved: each ramp position as a linear colour, times the level. */
export function skyColours(opts: Pick<SkyOptions, "level" | "zenith" | "horizon">, ramp: Ramp): { zenith: Vec3; horizon: Vec3 } {
  const at = (t: number) => rampAt(ramp, t).map((v) => v * opts.level) as Vec3;
  return { zenith: at(opts.zenith), horizon: at(opts.horizon) };
}

const W709 = [0.2126, 0.7152, 0.0722];
const lum = (c: number[]) => c[0]! * W709[0]! + c[1]! * W709[1]! + c[2]! * W709[2]!;

/**
 * The test fault 'fill-grey' (paint.ts): every sky's two colours take the first key's or lamp's hue (its kelvin tinted
 * toward the ground, as it resolves, whatever its level) at their own luminance, so the fill is the key's light made
 * dimmer: a fill in the key's hue. Returns the uniforms with that change; unchanged when the page has no key or lamp.
 * It keys on `lights.sky` (the zenith and horizon it recolours are the sky's): a studio is left as it is under the fault.
 */
export function fillGreyUniforms(lights: Light[], uniforms: Uniforms[], ramp: Ramp): Uniforms[] {
  const k = lights.find((l) => !l.surround && (l.id === "key" || l.id === "lamp"));
  if (!k) return uniforms;
  const hue = paletteLight(Number(k.props["kelvin"] ?? D65), Number(k.props["tint"] ?? 0.15), ramp);
  const unit = hue.map((v) => v / lum(hue));
  const recolour = (c: number[]) => unit.map((v) => v * lum(c));
  return uniforms.map((u, i) => (lights[i]!.id === "sky" ? { ...u, zenith: recolour(u["zenith"] as number[]), horizon: recolour(u["horizon"] as number[]) } : u));
}

function check(opts: SkyOptions): void {
  if (!(Number.isFinite(opts.level) && opts.level >= 0)) throw new RangeError(`paint-kit: lights.sky's level must be a number at or above 0, got ${opts.level}`);
  for (const k of ["zenith", "horizon"] as const)
    if (!Number.isFinite(opts[k])) throw new RangeError(`paint-kit: lights.sky's ${k} must be a ramp position 0..1, got ${opts[k]}`);
}

// The sky's diffuse in the shared light function (lights/surround.ts `surroundTerms`): the fill, or one of the two faults
// that read the sky's own colours ('fill-painted', 'sky-fill-unscaled'), so they compile only on a sky page.
// A function, not a constant, by habit: surround.ts imports neither this file nor studio.ts (the TS twin is
// surround-twin.ts), so a constant would be safe now; the function keeps this file's text built on use.
const skyDiffuse = (): string => /* glsl */ `#ifdef PK_FAULT_FILL_PAINTED
  vec3 w = vec3(0.2126, 0.7152, 0.0722); // not-colour: Rec. 709 luminance weights
  vec3 up = pkSurroundFill(uUp);
  pkFillLum = dot(pkSurroundFill(s.n), w);
  pkFillTint = up / max(dot(up, w), 1e-6);
  r.diffuse = vec3(pkFillLum); // not-colour: the fault's grey fill, a luminance in every channel
#elif defined(PK_FAULT_SKY_FILL_UNSCALED)
  // The test fault 'sky-fill-unscaled': the fill divided by the zenith's luminance, so it keeps one size whatever the
  // sky's level, while the dome and the reflection follow the level (the sky law's (a), in the matte's fill alone).
  vec3 w709 = vec3(0.2126, 0.7152, 0.0722); // not-colour: Rec. 709 luminance weights
  r.diffuse = u_$_fill * pkSurroundFill(s.n) / max(dot(u_$_zenith, w709), 1e-6);
#else
${SURROUND_DIFFUSE}#endif
`;

// The test fault 'fill-painted': the sky's fill is replaced by a grey light of the same luminance that ignores 'fill',
// and the shade pass multiplies the sky's colour (scaled to luminance 1) into every pixel whose light is under twice
// that grey fill (the key gives less there than the fill): a blue wash painted into the dark pixels, which stays with
// the sky's fill off.
const FILL_PAINTED = /* glsl */ `float pkFillLum = 0.0;
vec3 pkFillTint = vec3(1.0); // not-colour: no tint until the sky sets it
vec3 pkFillPainted(vec3 col, vec3 light) {
  vec3 w = vec3(0.2126, 0.7152, 0.0722); // not-colour: Rec. 709 luminance weights
  return dot(light, w) < 2.0 * pkFillLum ? col * pkFillTint : col;
}`;

/**
 * The sky: a surround, the fill on every surface and what a mirror reflects (header). `zenith` and `horizon` are ramp
 * positions; `level` scales them; `fill` and `mirror` (0..1, default 1) scale its two terms, so a law reads one term
 * alone. No law of its own: the fill law needs a shadow from another light, so a bar lists it.
 */
export function sky(opts: SkyOptions): Light {
  check(opts);
  const terms = { fill: share(opts.fill), mirror: share(opts.mirror) };
  const d65 = kelvinToLinear(D65).map((v) => v * opts.level);
  return {
    id: "sky",
    laws: [],
    props: { ...opts },
    surround: true,
    // The visible sky: under a perspective camera a ray that misses the plane sees the sky's own radiance (`pkSkySeen`
    // below). Under the ortho camera no ray misses, so none of it compiles there (shade.ts `shadeSource`).
    emits: true,
    // Before the palette is read: an even daylight sky (D65), as `lights.ambient`'s. `resolve` replaces it at start.
    uniforms: { zenith: d65, horizon: [...d65], ...terms },
    resolve: (ramp): Uniforms => {
      const c = skyColours(opts, ramp);
      return { zenith: c.zenith, horizon: c.horizon, ...terms };
    },
    with: (p) => sky({ ...opts, ...p } as SkyOptions),
    glsl: surroundGlsl({
      decls: /* glsl */ `uniform vec3 u_$_zenith;
uniform vec3 u_$_horizon;
uniform float u_$_fill, u_$_mirror;`,
      radiance: /* glsl */ `  // The gradient from the horizon to the zenith by the direction's cosine to up, and nothing below the horizon (header).
  float u = dot(normalize(dir), uUp);
  if (u <= 0.0) return vec3(0.0); // not-colour: no sky below the horizon
  return mix(u_$_horizon, u_$_zenith, min(u, 1.0));`,
      radianceAt: /* glsl */ `  return pkSurround(dir); // at infinity: no parallax`,
      blurAt: /* glsl */ `  // Closed form (header): the clamped gradient's mean over the ray's cosine to up as a Gaussian. No parallax.
  float mu, su;
  pkBlurUp(r0, g1, g2, mu, su);
  return pkBlurGradient(mu, su, u_$_horizon, u_$_zenith);`,
      fill: /* glsl */ `  // Closed form (header): E = H (1 + c) / 2 + (Z - H) (2 / (3 pi)) ((pi - theta) c + sin theta).
  float c = clamp(dot(n, uUp), -1.0, 1.0);
  float th = acos(c);
  float b = (2.0 / (3.0 * 3.14159265)) * ((3.14159265 - th) * c + sqrt(max(1.0 - c * c, 0.0)));
#ifdef PK_FAULT_SKY_FILL_HALVED
  // The test fault 'sky-fill-halved': the gather itself halved, so the probe pass (probe.ts) sees it too.
  return 0.5 * (u_$_horizon * (0.5 * (1.0 + c)) + (u_$_zenith - u_$_horizon) * b);
#endif
  return u_$_horizon * (0.5 * (1.0 + c)) + (u_$_zenith - u_$_horizon) * b;`,
      bright: /* glsl */ `  // Up, and pi times the gather on a face square to it.
  dir = uUp;
  return 3.14159265 * pkSurroundFill(uUp);`,
      diffuse: skyDiffuse(),
      fillPainted: FILL_PAINTED,
    }),
  };
}
