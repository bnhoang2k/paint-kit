// `foil`: holographic foil, a reflection grating. A metal film embossed with fine parallel grooves splits the light by
// angle, so its colour comes from where the light and the eye sit across the grooves and moves when either moves (a
// light, the page's tilt), never with the clock. The grooves run along the sheet's direction image: a field paints the
// pattern (sunburst, cracked ice, stripes) as a direction per point; where the direction has length 0 there are no
// grooves and the foil is a plain mirror-like metal (the round highlight alone). A direction under 1 (a graded one)
// gives the grating that share of the highlight and the plain lobe the rest.
//
// The colour is physics, computed per light by the shade pass (glsl/grating.ts): the grating equation across the
// grooves, each visible order a band of wavelengths through `pk_spectrum`, pulled toward the page's ramp by `pull`
// (`pk_pull`, keeping the band's own luminance) and coloured by the light. Its body is a dim metal, as `sheen`'s: a
// step from the darker of the ink and its tone toward the lighter, at 60%; its tone is a ramp position (default 0).
// Ink over foil: where the sheet's ink channel prints, the ink covers the foil by the ink amount (printInk takes the
// body to the ink token, and the grating's share of the highlight falls by the same amount, so ink is not
// iridescent). An opaque area (a white under-print) is another slot with its own material. Laws: iridescence,
// highlight.
import type { Material } from "../types.ts";
import type { PullTarget } from "../spectrum.ts";
import { METAL_BODY } from "../glsl/metal.ts";
import { TONE_GLSL, resolveTone, tonePosition, type ToneOptions } from "./tone.ts";

/** Groove spacing range in um: holo film is sold at 500 to 1000 lines per mm (bars/10-foil-card/study.md, "The grating mechanism"). */
export const FOIL_SPACING = { min: 1.0, max: 2.0 } as const;
/** Orders a foil may sum: 1 up to Stam's 7 (GPU Gems chapter 8). */
export const FOIL_ORDERS = { min: 1, max: 7, default: 2 } as const;
/**
 * The default `roughness`: how far the grooves wander from straight and the film from flat, as the width of the lobe
 * along the grooves. Builder: 0.3 is `sheen`'s satin end, wide enough that a key light off the grooves' square still
 * finds colour on a laid-on foil (an ideal grating shows colour only exactly square to the light); no source gives it.
 */
export const FOIL_ROUGHNESS = 0.3;
/**
 * The film's grain, the fine structure the detail dial draws: laminated holo film is not glass-flat. Up close it shows
 * an orange-peel waviness from the board under it, and that waviness breaks a band of colour into a fine sparkle. It is
 * drawn as a micro-slope on the foil's normal, two seeded noises (one per slope axis, zero-mean) at the rest position,
 * scaled by `uDetail`: none at detail 0, so a point's colour there is its groove's and its tilt's alone.
 * - `cycles`: noise cycles per sheet texel, 1 / 3. Builder: features about 3 texels across, the size film's orange peel
 *   shows at on a card drawn a few hundred px wide (a few tenths of a mm); finer than sheen's brushing along the grain
 *   (0.015 cycles per texel), coarser than its 0.9 across, as the grain is round, not streaked.
 * - `slope`: the micro-slope at detail 1, 0.025. Builder: tipping the normal by s moves X.(l + v) by up to about
 *   1.8 s, so 0.025 moves it by up to 0.045, within one band's spread (`GRATING_SPREAD`, 0.05, which already counts the
 *   film's waviness). The sparkle then stays inside each band's colour family; it never jumps a pixel to another hue.
 *   Sheen's brush is 0.12, but a metal's white highlight can take that; a grating's hue would scatter across the
 *   spectrum (hue soup).
 */
export const FOIL_GRAIN = { cycles: 1 / 3, slope: 0.025 } as const;

/**
 * The surround's reflection on foil (Phase 4 Task 32), as sheen's (sheen.ts `SHEEN_MIRROR`): `f0` the luminance of the
 * dim metal body; the mirror share 1 (builder: a metal film scatters nothing into a body). On grooved texels the plain
 * share (1 - diffract) and the zeroth order (diffract x FOIL_ZERO_ORDER, below) take it, and the grating share reads the
 * surround's brightest direction (lights/surround.ts).
 */
export const FOIL_MIRROR = 1;

/**
 * The grating's zeroth order (Phase 4 Task 32 part C, ruling 5; the owner's call of 2026-11-30): a grooved texel still
 * mirrors part of the surround, as a real grating does in its zeroth order. On foil the surround's mirror term is scaled
 * by (1 - diffract) + diffract x FOIL_ZERO_ORDER (lights/surround.ts, the light function's PK_GRATING block); the grating
 * share it takes from the surround is unchanged, and the key lights' grating mix is not touched (an open owner note).
 * Builder: 0.1, reasoned from a derivation that needs no source, not from a measured foil. A thin sinusoidal phase
 * grating of peak-to-peak phase excursion m multiplies the light by exp(i (m / 2) sin x). The Jacobi-Anger expansion is
 * exp(i (m / 2) sin x) = sum over q of J_q(m / 2) e^(i q x), so order q carries J_q(m / 2)^2 of the light and the zeroth
 * order's share is J_0(m / 2)^2. A foil embossed for the brightest first order sits at m / 2 = 1.841, where J_1^2 = 0.339
 * is largest; its zeroth order there is J_0(1.841)^2 = 0.0999. The value 0.1 is labelled builder for that depth choice:
 * no source gave the depth of a sold holographic foil's grooves, so the brightest-first-order foil stands in. Written
 * before any reading.
 */
export const FOIL_ZERO_ORDER = 0.1;

/**
 * Foil's grooves, derived at level 0 for a perspective camera (Phase 4 Task 28 part F3, `Material.derive`). A groove
 * heading is axial: the grating (glsl/grating.ts) reads it through dot(h, along) squared and abs(dot(across, w)), both
 * even in the heading, so a heading and its reverse are the same grooves. A footprint of mixed headings must not average
 * them as vectors: 0 and 90 degrees cancel to a short vector, which dimmed the grating by its length (part E: -11 to -13%
 * far). So the grade (the direction's length, the grating's share of the highlight) is stored as a share, and the
 * heading in its doubled-angle form, grade x (cos 2t, sin 2t), whose mean is the axial mean (encoded 0.5 + 0.5 v).
 * Without a written direction the ortho path's +x at grade 1. Read by pkDerivedRead over foil's own texels.
 */
export const FOIL_DERIVE = /* glsl */ `
vec4 derive_$(vec2 uv) {
  vec2 d = uHasDir > 0.5 ? dirDecode(textureLod(uDirTex, uv, 0.0)) : vec2(1.0, 0.0);
  float len = length(d);
  float grade = min(len, 1.0);
  vec2 h = len > 1e-6 ? d / len : vec2(1.0, 0.0);
  vec2 dbl = grade * vec2(h.x * h.x - h.y * h.y, 2.0 * h.x * h.y);
  return vec4(0.5 + 0.5 * dbl, grade, 1.0);
}
`;

export type FoilOptions = ToneOptions & {
  /** Groove spacing in micrometres, 1.0 to 2.0 (the range holo film is sold at). */
  spacing: number;
  /** Diffraction orders summed, 1 to 7; default 2. */
  orders?: number;
  /** 0..1: how far the foil's colour is pulled toward the page's ramp (0 the raw spectrum). */
  pull: number;
  /** Where the pull goes: `"nearest"` ramp stop, or the `"ground"`'s hue (`pullToRamp`). */
  pullTarget: PullTarget;
  /** 0..1: the width of the highlight along the grooves (the grooves' wander); default 0.3 (builder). */
  roughness?: number;
};

const bad = (what: string, v: unknown): never => {
  throw new RangeError(`paint-kit: materials.foil ${what}, got ${String(v)}`);
};

export function foil(opts: FoilOptions): Material {
  const spacing = opts.spacing;
  if (!(Number.isFinite(spacing) && spacing >= FOIL_SPACING.min && spacing <= FOIL_SPACING.max))
    bad(`spacing is the groove spacing in um, ${FOIL_SPACING.min} to ${FOIL_SPACING.max} (the range holo film is sold at)`, spacing);
  const orders = opts.orders ?? FOIL_ORDERS.default;
  if (!(Number.isInteger(orders) && orders >= FOIL_ORDERS.min && orders <= FOIL_ORDERS.max)) bad(`orders is a whole number ${FOIL_ORDERS.min} to ${FOIL_ORDERS.max}`, orders);
  if (!(Number.isFinite(opts.pull) && opts.pull >= 0 && opts.pull <= 1)) bad("pull is an amount 0..1", opts.pull);
  if (opts.pullTarget !== "nearest" && opts.pullTarget !== "ground") bad('pullTarget is "nearest" or "ground"', JSON.stringify(opts.pullTarget));
  const rough = opts.roughness ?? FOIL_ROUGHNESS;
  if (!(Number.isFinite(rough) && rough >= 0 && rough <= 1)) bad("roughness is 0..1", rough);
  return {
    id: "foil",
    props: { ...opts },
    with: (p) => foil({ ...opts, ...p } as FoilOptions),
    laws: ["iridescence", "highlight"],
    grating: true,
    uniforms: {
      // In nm, as the grating equation's wavelengths are.
      spacing: spacing * 1000,
      orders,
      pull: opts.pull,
      target: opts.pullTarget === "ground" ? 1 : 0,
      rough: Math.max(0.03, rough),
    },
    resolve: resolveTone(tonePosition(opts)),
    derive: FOIL_DERIVE,
    // The grating itself (and GLSL_SPECTRUM) is the shade pass's, compiled in because `grating` is set: the colour
    // depends on each light's direction, which a material does not see.
    glsl:
      TONE_GLSL +
      /* glsl */ `
uniform float u_$_spacing, u_$_orders, u_$_pull, u_$_target, u_$_rough;
#ifdef PK_CAMERA
// The derived (doubled-angle heading x grade, grade) image (FOIL_DERIVE), mipped, read over foil's own texels.
uniform sampler2D u_$_derived;
#endif
MatOut mat_$(Surf s) {
  MatOut m = matBase(s, u_$_tone);
  // The film's grain (FOIL_GRAIN), by detail, at the rest position (it moves with the surface). Off at detail 0: the
  // normal is then the sheet's exactly.
  if (uDetail > 0.0) {
    float side = min(uSheetSize.x, uSheetSize.y);
    vec2 p = s.rest * side * ${FOIL_GRAIN.cycles.toFixed(6)};
    vec2 grain = vec2(snoise(p + uSeed * 0.37), snoise(p.yx + vec2(17.3, -9.1) + uSeed * 0.53)); // not-colour: noise offsets
#ifdef PK_CAMERA
    // Under a perspective camera the grain is drawn as far as the pixel's footprint shows it (glsl/footprint.ts). What is
    // left out widens nothing: at the default roughness its slopes add under 2% to the
    // highlight's own spread.
    grain *= pkDrawnRound(${(1 / FOIL_GRAIN.cycles).toFixed(4)} / side, pkFootprint());
#endif
    m.n = normalize(s.n + vec3(grain * ${FOIL_GRAIN.slope.toFixed(4)} * uDetail, 0.0)); // not-colour: a normal vector
  }
  // A metal returns most of its light in its highlight: its body is dim, as sheen's.
${METAL_BODY}
  m.spec = 0.9;
  m.rough = u_$_rough;
  m.aniso = 0.0;
#ifdef PK_SURROUND_BLUR
  // The surround's reflection (FOIL_MIRROR): the dim body's reflectance, blurred by the foil's own lobe.
  m.f0 = dot(m.albedo, vec3(0.2126, 0.7152, 0.0722)); // not-colour: Rec. 709 luminance weights
  m.mirror = ${FOIL_MIRROR.toFixed(6)};
  m.blur = 1.0;
#endif
  // The grooves run along the direction image; its length is the grating's share of the highlight (0: no grooves).
  m.tdir = s.dir;
#ifdef PK_CAMERA
  // Under a perspective camera (part F3) the grating's share is the footprint's mean grade (below), and the grooves run
  // along the axial mean heading: half the angle of the mean doubled-angle vector. Where that mean cancels (headings
  // spread evenly) no heading holds, and the mean vector's heading stands in.
  vec3 fv = pkDerivedRead(u_$_derived, s.uv);
  vec2 dbl = fv.xy * 2.0 - 1.0; // not-colour: a doubled-angle heading
  float half_ = 0.5 * atan(dbl.y, dbl.x);
  if (length(dbl) > 1e-3) m.tdir = vec2(cos(half_), sin(half_)); // not-colour: a groove direction
#endif
#ifdef PK_FAULT_IRIDESCENCE_NO_GROOVE
  // The planted fault iridescence-no-groove (faults.ts TEST_FAULTS): the grooves ignore the direction image and all
  // run up the sheet, so every groove region shows one colour.
  m.tdir = vec2(0.0, 1.0); // not-colour: a groove direction
#endif
  m.grating = vec4(u_$_spacing, u_$_orders, u_$_pull, u_$_target); // not-colour: spacing nm, orders, pull, target
#ifdef PK_CAMERA
  m.diffract = fv.z;
#else
  m.diffract = s.dirLen;
#endif
  m = printInk(m, s, 0.0, s.dir);
  // Ink over foil: the ink covers the grating by its amount.
  m.diffract *= 1.0 - clamp(s.ink, 0.0, 1.0);
  return m;
}
`,
  };
}
