// `sheen`: an anisotropic gloss for metal (zipper teeth) and satin. A stiff surface: its normal is a plane fitted
// to the sheet's height over a 0.024 short-side-unit square, so it follows the relief its own field draws (a
// bowed band, teeth) and bridges finer relief beneath it (the cloth's threads). Its highlight is a Ward lobe
// streaked along the direction image, `roughness` wide and `anisotropy` stretched; it moves toward the light as
// the light moves. At detail, fine brushing lines along the grain break the highlight. Its diffuse colour is dim
// (a step from the darker of the ink and its tone toward the lighter, at 60%), so the highlight carries it;
// the highlight's colour is the light's. Under a perspective camera lines finer than a pixel are left out and widen it. Its tone is a ramp position (default 0, the ground). Law: highlight.
import type { Material } from "../types.ts";
import { METAL_BODY } from "../glsl/metal.ts";
import { SNOISE_VAR } from "../glsl/noise.ts";
import { ANISO_ROUND } from "../shade.ts";
import { TONE_GLSL, resolveTone, tonePosition, type ToneOptions } from "./tone.ts";

export type SheenOptions = ToneOptions & {
  /** 0..1: the highlight's width (0.1 polished, 0.5 satin). */
  roughness: number;
  /** 0..1: how far the highlight streaks along the grain (0 round, the default). `roughness` means the same width at every value. */
  anisotropy?: number;
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The brushing lines' slope across the grain at detail 1 (builder). */
export const SHEEN_BRUSH = 0.12;

/**
 * The surround's reflection on sheen (Phase 4 Task 32). `f0`: a metal takes its dim body's reflectance, read as the
 * Rec. 709 luminance of the body colour the shader sets (m.albedo, linear, before ink): the plan's "metals take their
 * dim body's reflectance", one number because MatOut.f0 is one channel, so a darker metal mirrors less and a token
 * change reaches it; the reflection is not tinted by the body (a limit). `SHEEN_MIRROR`: 1, a metal's whole surface
 * reflectance is specular (it has no body under it to scatter into); its width is the highlight's own lobe (the blur,
 * lights/surround.ts). Builder.
 */
export const SHEEN_MIRROR = 1;

/**
 * MatOut's `aniso` 0 picks specLobe's other lobe, the round one that paper and ink take, whose width reads `rough` on
 * another scale (exponent 8 to 128). A sheen that went through it at `anisotropy` 0 drew its highlight 2.9 times narrower
 * than at 0.01 (roughness 0.5), and could never be polished. So a sheen with no streak takes ANISO_ROUND, never 0.
 */
export function sheen(opts: SheenOptions): Material {
  return {
    id: "sheen",
    props: { ...opts },
    with: (p) => sheen({ ...opts, ...p } as SheenOptions),
    laws: ["highlight"],
    uniforms: { rough: Math.max(0.03, clamp01(opts.roughness)), aniso: Math.max(ANISO_ROUND, clamp01(opts.anisotropy ?? 0)) },
    resolve: resolveTone(tonePosition(opts)),
    glsl:
      TONE_GLSL +
      /* glsl */ `
uniform float u_$_rough, u_$_aniso;
#ifdef PK_CAMERA
// Under a perspective camera the sheet has mips: its heights are read by the footprint (glsl/sample.ts).
float $_h(vec2 uv) { return sheetDecode(pkSheetRead(uSheet, uv)).x; }
#else
float $_h(vec2 uv) { return sheetDecode(texture(uSheet, uv)).x; }
#endif
MatOut mat_$(Surf s) {
  MatOut m = matBase(s, u_$_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  // Least-squares plane over a 5 x 5 grid, 0.006 short-side units apart: slope = sum(h x) / sum(x^2).
  const float SP = 0.006;
  vec2 e = vec2(SP * side) / uSheetSize;
  vec2 g = vec2(0.0);
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      float h = $_h(s.uv + vec2(float(i), float(j)) * e);
      g += h * vec2(float(i), float(j));
    }
  }
  g /= 50.0 * SP;
  vec2 across = vec2(-s.dir.y, s.dir.x);
  // Brushing: fine lines along the grain, by detail, at the rest position (they move with the surface).
  float drawn = 1.0;
#ifdef PK_CAMERA
  // Under a perspective camera the lines are drawn as far as the pixel's footprint shows them (glsl/footprint.ts), across
  // the grain and along it. What it does not show it keeps as width, below.
  mat2 foot = pkFootprint();
  drawn = min(pkDrawnOn(1.0 / (0.9 * side), foot, across), pkDrawnOn(1.0 / (0.015 * side), foot, s.dir));
#endif
  float brush = drawn * snoise(vec2(dot(s.rest, s.dir) * side * 0.015, dot(s.rest, across) * side * 0.9) + uSeed * 0.29);
  vec3 n = vec3(-g + across * brush * ${SHEEN_BRUSH.toFixed(2)} * uDetail, 1.0); // not-colour: a normal vector
  m.n = normalize(n);
  // Most of the light a metal or satin returns is in its highlight: its diffuse colour is dim, a step from the
  // darker of the ink token and the tone toward the lighter, at 60% strength.
${METAL_BODY}
  m.wrap = 0.0;
  m.spec = 0.9;
  m.rough = u_$_rough;
  m.aniso = u_$_aniso;
#ifdef PK_CAMERA
  // The slopes of the lines not drawn, across the grain: they join the lobe's own spread there (its slope variance is half
  // its width squared), and the highlight's strength falls by as much as its area grows, so far brushed metal is as bright
  // as near. The lobe can be no wider across the grain than along it (MatOut's aniso, 0 to 1): past that it goes round.
  if (drawn < 1.0) {
    vec2 w = m.rough * vec2(1.0 + m.aniso, 1.0 - 0.9 * m.aniso);
    float slope = ${SHEEN_BRUSH.toFixed(2)} * uDetail;
    float wide = sqrt(w.y * w.y + 2.0 * ${SNOISE_VAR.toFixed(3)} * slope * slope * (1.0 - drawn * drawn));
    m.spec *= w.y / wide;
    if (wide < w.x) {
      m.rough = (0.9 * w.x + wide) / 1.9;
      m.aniso = max((w.x - wide) / (0.9 * w.x + wide), ${ANISO_ROUND.toFixed(4)});
    } else {
      m.rough = sqrt(w.x * wide);
      m.aniso = ${ANISO_ROUND.toFixed(4)};
    }
  }
#endif
#ifdef PK_SURROUND_BLUR
  // The surround's reflection (SHEEN_MIRROR): a metal takes its dim body's reflectance, blurred by its own lobe.
  m.f0 = dot(m.albedo, vec3(0.2126, 0.7152, 0.0722)); // not-colour: Rec. 709 luminance weights
  m.mirror = ${SHEEN_MIRROR.toFixed(6)};
  m.blur = 1.0;
#endif
  return printInk(m, s, 0.0, s.dir);
}
`,
  };
}
