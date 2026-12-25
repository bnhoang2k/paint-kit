// Depth absorption in water (Beer-Lambert): light that crosses `d` metres of water keeps exp(-k d) of itself in each
// channel, and pure water takes red first. `materials.water` with `absorb` scales the floor it draws by it.
import { linearToOklab, type Ramp, type Vec3 } from "../palette.ts";
import type { PullTarget } from "../spectrum.ts";

/**
 * Pure water's absorption, per metre, for the three sRGB primaries (red, green, blue).
 *
 * Source: R. M. Pope and E. S. Fry, "Absorption spectrum (380-700 nm) of pure water. II. Integrating cavity
 * measurements", Applied Optics 36(33), 8710-8723 (1997). Read from the Oregon Medical Laser Center's copy of the
 * paper's table, https://omlc.org/spectra/water/data/pope97.txt (2026-11-26), which lists the absorption in 1/cm at
 * 2.5 nm steps from 380 to 727.5 nm. The rows used: 612.5 nm 0.002665 /cm, 550 nm 0.000565 /cm, 465 nm 0.0001011 /cm;
 * times 100 for per metre.
 *
 * How one wavelength stands for each primary (builder, chosen before any check reading): the table row nearest the
 * primary's dominant wavelength. The dominant wavelength is where the line from the sRGB white (D65, x 0.3127,
 * y 0.3290) through the primary (IEC 61966-2-1: red 0.64, 0.33; green 0.30, 0.60; blue 0.15, 0.06) meets the CIE 1931
 * 2-degree spectral locus (CVRL's ciexyz31_1.csv): red 611.3 nm, green 549.1 nm, blue 464.3 nm. A weighting over each
 * channel's whole response was not used: a band of wavelengths does not fall off by one exponential, and red's tail
 * (0.00624 /cm at 700 nm, 2.3 times the 612.5 nm row) would steepen red's slope with light the channel barely sees.
 * The deck's (0.30, 0.085, 0.10) differs most in blue, which pure water barely takes (spec, Pool water).
 */
export const WATER_ABSORB: Vec3 = [0.2665, 0.0565, 0.01011];

/** WATER_ABSORB's mean, 0.11104 per metre: the strength the pull keeps, and the absorb-grey fault's one coefficient. */
export const WATER_ABSORB_MEAN = (WATER_ABSORB[0] + WATER_ABSORB[1] + WATER_ABSORB[2]) / 3;
/** The floor of a target channel before -ln (builder): a channel at 0 would give an infinite coefficient. */
const DARKEST = 1e-3;
/** Below this mean -ln (a target pale in every channel), the target has no hue to give (builder): pure water's k stays. */
const NO_HUE = 1e-4;

/**
 * Coefficients with the target colour's hue and pure water's mean strength (builder, chosen before any check reading):
 * k_c proportional to -ln(target_c) (linear), scaled so their mean is WATER_ABSORB's mean. Why: Beer-Lambert water with
 * these coefficients keeps exactly the target's colour at the path where its mean -ln equals the target's, so the
 * water's tint is the target's hue, while it takes as much light overall as pure water. Guards: each channel is held
 * to DARKEST..1 before -ln (a channel at 1 is never taken; at 0 it would be infinite), and a target pale in every
 * channel (mean -ln under NO_HUE) gives pure water's own coefficients.
 */
export function absorbTarget(c: Vec3): Vec3 {
  const l = c.map((v) => -Math.log(Math.min(1, Math.max(DARKEST, v)))) as Vec3;
  const m = (l[0] + l[1] + l[2]) / 3;
  return m > NO_HUE ? (l.map((v) => (v * WATER_ABSORB_MEAN) / m) as Vec3) : [...WATER_ABSORB];
}

/**
 * The colour the pull goes to (builder): the ground for "ground"; for "nearest", the ramp stop nearest in OKLab to pure
 * water's own colour, exp(-WATER_ABSORB / mean), what it keeps over one mean absorption length (ties toward the ground).
 */
export function absorbGoal(ramp: Ramp, target: PullTarget): Vec3 {
  if (target === "ground") return [...ramp.ground];
  const own = linearToOklab(WATER_ABSORB.map((k) => Math.exp(-k / WATER_ABSORB_MEAN)) as Vec3);
  let best = ramp.stops[0]!;
  let dist = Infinity;
  for (const s of ramp.stops) {
    const q = linearToOklab(s);
    const e = Math.hypot(q[0] - own[0], q[1] - own[1], q[2] - own[2]);
    if (e < dist) [dist, best] = [e, s];
  }
  return [...best];
}

/** The coefficients after the pull: mix(WATER_ABSORB, absorbTarget(goal), pull), the pull held to 0..1. */
export function absorbCoefficients(pull = 0, goal: Vec3 | null = null): Vec3 {
  const a = Math.min(1, Math.max(0, pull));
  if (a === 0 || goal === null) return [...WATER_ABSORB];
  const t = absorbTarget(goal);
  return WATER_ABSORB.map((k, i) => k + (t[i]! - k) * a) as Vec3;
}

/**
 * Light kept after `metres` of water, per channel: exp(-k' x metres), with k' the pulled coefficients
 * (`absorbCoefficients`). The CPU twin of GLSL `pkAbsorb`. At 0 m it is 1 in every channel for any pull.
 */
export const absorbTransmit = (metres: number, pull = 0, goal: Vec3 | null = null): Vec3 =>
  absorbCoefficients(pull, goal).map((k) => Math.exp(-k * Math.max(metres, 0))) as Vec3;

const g = (v: number) => v.toFixed(5);

/**
 * GLSL for a page whose water absorbs (`PK_ABSORB`, which `shadeSource` defines when a material sets `absorb`). It
 * reads `_toOklab`, `uGround` and `uRamp` from `GLSL_OKLAB`.
 * - `vec3 pkAbsorbTarget(vec3 c)`: `absorbTarget` on the GPU.
 * - `vec3 pkAbsorb(float metresOfPath, float pull, int target)`: the light kept after that path, exp(-k' x path). The
 *   pull moves the absorption's colour, not the light that comes out: k' = mix(k, pkAbsorbTarget(goal), pull), with
 *   the goal as `absorbGoal` (`target` 1 the ground, 0 the nearest stop). So at path 0 the result is 1 in every
 *   channel for any pull, and the declared pull acts at every depth.
 * Test faults: `PK_FAULT_ABSORB_GREY` gives every channel the mean of the coefficients, after any pull (whose mean is
 * pure water's): equal loss per channel, WATER_ABSORB_MEAN per metre.
 */
export const GLSL_ABSORB = /* glsl */ `
#ifdef PK_ABSORB
const vec3 PK_WATER_ABSORB = vec3(${WATER_ABSORB.map(g).join(", ")}); // not-colour: pure water's absorption per metre at the sRGB primaries
vec3 pkAbsorbTarget(vec3 c) {
  vec3 l = -log(clamp(c, vec3(${DARKEST.toFixed(4)}), vec3(1.0))); // not-colour: -ln of each channel, held off 0
  float m = dot(l, vec3(1.0 / 3.0)); // not-colour: the mean
  float km = dot(PK_WATER_ABSORB, vec3(1.0 / 3.0)); // not-colour: the mean
  return m > ${NO_HUE.toFixed(6)} ? l * (km / m) : PK_WATER_ABSORB;
}
vec3 pkAbsorb(float metresOfPath, float pull, int target) {
  vec3 k = PK_WATER_ABSORB; // not-colour: per-metre coefficients
  float a = clamp(pull, 0.0, 1.0);
  if (a > 0.0) {
    vec3 goal = uGround;
    if (target != 1) {
      // The ramp stop nearest pure water's own colour over one mean absorption length (ties toward the ground).
      vec3 own = _toOklab(exp(-PK_WATER_ABSORB / dot(PK_WATER_ABSORB, vec3(1.0 / 3.0)))); // not-colour: OKLab of water's own colour
      goal = uRamp[0];
      float best = distance(own, _toOklab(uRamp[0]));
      for (int i = 1; i < 5; i++) {
        float d = distance(own, _toOklab(uRamp[i]));
        if (d < best) { best = d; goal = uRamp[i]; }
      }
    }
    k = mix(k, pkAbsorbTarget(goal), a);
  }
#ifdef PK_FAULT_ABSORB_GREY
  // The test fault absorb-grey: the mean coefficient in every channel.
  k = vec3(dot(k, vec3(1.0 / 3.0))); // not-colour: one coefficient per channel
#endif
  return exp(-k * max(metresOfPath, 0.0));
}
#endif
`;
