// `paper`: a sheet of paper. Fibre micro relief (short strands at seeded angles) tilts the normal, scaled by the
// detail dial; the macro relief is the field's and is already in the sheet's normal, so it stays at detail 0.
// Paper is a soft diffuser and lets a little light through, so its lambert wraps round slopes (translucency adds
// wrap). Ink is printed on it by the shared `printInk`, which at high detail lets the ink follow the fibres.
// Its colour is its tone, a ramp position (default 0, the ground). Its only law is relief.
// `scorch`: the sheet's param is time since a burn front passed (fields.burn), 0 to 1. Where it is above 0 the paper
// loses reflectance: the tone's OKLab lightness is scaled down by the scorch curve toward 0 (char), in either scheme,
// at every detail level (`SCORCH_GLSL`). It never moves toward a ramp stop: in a dark scheme the ink is light, and the
// paper's tone may already be the darkest stop. Any warm colour at the front comes from `lights.ember`.
// `transmit` (Phase 4 Task 9): the sheet passes light from behind (a light with `behind: true`) on the shade pass's
// back path (PK_BACK, shade.ts), as glass does. Per channel it passes transmit x the paper's own colour at the point
// before ink (its tone, with the pulp and the scorch) x the share its relief's thickness lets through (`THICK_GLSL`)
// x (1 - the printed ink), so the light takes the paper's tone, thick relief passes less and ink blocks it. The
// paper declares no new law: the light behind declares `transmit`. At 0 or unset the paper's GLSL is as before.
// `varnish` (Phase 4 Task 33; the owner's call of 2026-11-30, bar 10's card face): a clear coat over the printed face,
// which mirrors a surround (`lights.sky`, `lights.studio`). It sets MatOut's f0 (VARNISH_F0), its mirror share (the
// option) and the blur (1, at the varnish's own satin width VARNISH_ROUGH through MatOut.blurRough), all inside
// `#ifdef PK_SURROUND_BLUR`, so it reflects only under a surround, and with that define absent the text is the
// unvarnished paper's. It leaves m.spec (0: bare paper has no key highlight) and m.rough alone, so the key's lobe on the
// paper does not change. Where ink is printed, printInk mixes f0, the share and the blur toward the ink's own (as on any
// paper under a surround); the width stays the varnish's, the top coat over the ink. At 0 or unset none of it compiles.
import { f0OfIor } from "../glsl/fresnel.ts";
import type { Material } from "../types.ts";
import { colourLedReason } from "./matte.ts";
import { TONE_GLSL, resolveTone, tonePosition, type ToneOptions } from "./tone.ts";

export type PaperOptions = ToneOptions & {
  /**
   * Why this sheet is colour-led: a sentence, as `materials.matte({ colourLed })`. Set it for a flat sheet of writing paper: its
   * lit fibre fills the detail check's reading by detail 0.5, so the check reads its unlit colour, where the dial still shows. It
   * excuses the sheet from no law. A blank or non-string reason throws. It changes no GLSL.
   */
  colourLed?: string;
  /** 0..1, how strongly the fibres tilt the light at detail 1 (default 1). */
  fibre?: number;
  /** 0..1, how much light the sheet lets through, which softens its shading round slopes (default 0.3). */
  translucency?: number;
  /** Read the sheet's param as scorch (fields.burn): above 0 the paper's lightness falls toward 0. Default false. */
  scorch?: boolean;
  /**
   * 0..1, the share of the light reaching the sheet's back (from a light with `behind: true`) the paper passes to the
   * viewer, before its tone, its thickness and its ink (default 0: none, and the paper compiles none of it).
   */
  transmit?: number;
  /**
   * 0..1, a clear varnish over the face: the share of its reflectance that mirrors a surround, blurred by a satin lobe
   * (default 0: none, and the paper compiles none of it). It reflects only under `lights.sky` or `lights.studio`.
   */
  varnish?: number;
};

/**
 * The varnish's head-on reflectance: an interface into index 1.5. Builder, with its reason: a clear overprint varnish is
 * an acrylic or UV-cured resin, whose indices sit near 1.5, and 1.5 is the kit's own clear dielectric (ink's binder,
 * shade.ts INK_F0, and materials.film's "dielectric" base). No varnish's own measured index was read.
 */
export const VARNISH_F0 = f0OfIor(1.5);

/**
 * The varnish's blur width, as a roughness (MatOut.blurRough, read by the blur's round lobe in place of rough). Builder,
 * with its reason, picked before any check or screenshot read it: a card's varnish is satin, not a mirror. Satin sits
 * between a semi-gloss and a matte finish, so its width is halfway between the kit's semi-gloss lobe (dried ink, rough
 * 0.5: printInk) and paper's matte one (rough 1: matBase): 0.75. Its lobe's exponent is 38, so the mirror ray spreads
 * with a sigma of 2 / sqrt(38) rad, about 19 degrees: a panel reflects as a soft glow that keeps its place, not a sharp
 * image.
 */
export const VARNISH_ROUGH = 0.75;

/**
 * The varnish's GLSL, at the end of `mat_$` before the ink is printed (header). Inside `#ifdef PK_SURROUND_BLUR`: the
 * blur's MatOut members exist only there, and with the define absent the text is the unvarnished paper's.
 */
const VARNISH_GLSL = /* glsl */ `#ifdef PK_SURROUND_BLUR
  // The varnish (VARNISH_F0, VARNISH_ROUGH): a clear coat, its share of the surround mirrored, blurred by its satin lobe.
  m.f0 = ${VARNISH_F0.toFixed(6)};
  m.mirror = u_$_varnish;
  m.blur = 1.0;
  m.blurRough = ${VARNISH_ROUGH.toFixed(6)};
#endif
`;

/**
 * The scorch curve: the share of the tone's lightness lost at param p (0 none, 1 all: black char). Builder, picked by
 * eye before any check ran: the paper darkens fast (half its lightness gone by p 0.3) and then chars slowly to black at
 * p 1, as paper behind a flame goes brown in a moment and black only near the hole.
 */
const SCORCH_GLSL = /* glsl */ `
float $_scorch(float p) { return 0.5 * smoothstep(0.0, 0.3, p) + 0.5 * smoothstep(0.3, 1.0, p); }
`;

/**
 * Paper's scorch, derived at level 0 for a perspective camera (Phase 4 Task 28 part F3, `Material.derive`, only when
 * `scorch` is set). The curve is non-linear in param, so a far footprint of mixed param must average the curve, not
 * take the curve of the mean param (part E's param test: -79% far, the worst case). Stored: the linear-light share the
 * scorch keeps, (1 - scorch(p))^3 (OKLab lightness is a cube root of the cone responses, so scaling it by k scales a
 * neutral tone's linear light by k^3; exact for a neutral tone, close for paper's near-neutral ones), read over paper's
 * own texels; the shade path scales the lightness by its cube root.
 */
const SCORCH_DERIVE =
  SCORCH_GLSL +
  /* glsl */ `
vec4 derive_$(vec2 uv) {
  float p = uHasParam > 0.5 ? paramDecode(textureLod(uDirTex, uv, 0.0)) : 0.0;
  float keep = 1.0 - $_scorch(p);
  return vec4(keep * keep * keep, 0.0, 0.0, 1.0);
}
`;

/**
 * The share of the light from behind that the paper's relief lets through at height h (short-side units): Beer-Lambert,
 * exp(-3 h / 0.0625), and 1 at or under the rest plane. 0.0625 is the tallest height the 8-bit sheet stores (sheet.ts;
 * the shadow march's SHADOW_TOP), so that relief passes e^-3, about 5%, as a fold several sheets thick does. The 3 is
 * a builder value, picked before any check read it: a stamp's lift (about 0.01) then passes about 60%, so raised
 * relief reads as darker paper against the light.
 */
const THICK_GLSL = /* glsl */ `
float $_thick(float h) { return exp(-3.0 * max(h, 0.0) / 0.0625); }
`;

/**
 * The frost's spread for paper lit from behind, short-side units: about 2.4 px on a 600 px sheet. Builder value, picked
 * before any check read it: paper is a thin diffuser (about 0.1 mm), so light from its back spreads over about its
 * own thickness, far under a pixel at page scale; 0.004 is about the smallest spread the frost's taps show, so a light
 * behind with a sharp edge (a lamp's cone) reads softened through the fibres, never
 * as glass's wide frost (bar 06: about half a tile).
 */
export const PAPER_FROST = 0.004;

/**
 * The tail of `mat_$` when the paper passes light from behind: the light's share per channel, from the paper's colour
 * before ink. Under the test fault 'backlight-through-ink' the ink does not block it; under 'backlight-painted' the
 * share is painted into the paper's colour (a glow baked in) and nothing passes from behind.
 */
const TRANSMIT_TAIL = /* glsl */ `  vec3 body = m.albedo;
  MatOut p = printInk(m, s, f0 * u_$_fibre, flow);
#ifdef PK_FAULT_BACKLIGHT_THROUGH_INK
  vec3 pass = u_$_transmit * body * $_thick(s.height);
#elif defined(PK_FAULT_BACKLIGHT_UNTONED)
  vec3 pass = vec3(u_$_transmit * $_thick(s.height) * (1.0 - clamp(s.ink, 0.0, 1.0))); // not-colour: the untoned fault's share, no body
#else
  vec3 pass = u_$_transmit * body * $_thick(s.height) * (1.0 - clamp(s.ink, 0.0, 1.0));
#endif
#ifdef PK_FAULT_BACKLIGHT_PAINTED
  p.albedo += pass;
#else
  p.transmit = pass;
  p.frost = ${PAPER_FROST.toFixed(3)};
#endif
  return p;
`;

/**
 * The paper's fibre term as the live page draws it (the text of `$_strands` in `glsl`, copied verbatim so `glslTiled` can swap it), and as the
 * tiled export draws it (`STRANDS_TILED`). The live strands use `snoise` on a turned frame, which does not repeat across a tile, so a swatch's
 * colour and normal pictures would carry a seam.
 */
const STRANDS_LIVE = /* glsl */ `float $_strands(vec2 q) {
  float side = min(uSheetSize.x, uSheetSize.y);
  float h = 0.0;
  for (int i = 0; i < 3; i++) {
    float a = hash11(uSeed * 0.71 + float(i) * 3.17) * 3.14159;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * side;
    h += snoise(p * vec2(0.035, 0.21) + float(i) * 17.3 + uSeed * 0.13);
  }
  return h / 3.0 * 0.85 + snoise(q * side * 0.45 + 41.0) * 0.15;
}`;

/**
 * The tiled export's fibres: the same three strand layers and pulp grain, built from `pkTileNoise` with whole counts per tile, moved by the export
 * check's shift like the fields (`uExportShift`). The live layers run at seeded angles, which cannot repeat, so these run along whole-number
 * directions (x, y and the diagonal) with `STRAND_ALONG` cells along each strand and `STRAND_ACROSS` across it per tile, the live page's 0.035 and
 * 0.21 cells per pixel on a 640 px sheet (22.4 and 134.4, rounded to whole counts); the pulp is 288 cells per tile (0.45 per pixel at 640). Builder
 * numbers with that reason; they change the picture's fibres only under the tiled export, and the live text above is untouched. They hold for
 * a tiled page with no `PaintOptions.metres`; a tiled page with `metres` takes its counts from its size (`STRANDS_METRIC_TILED`).
 */
export const STRAND_ALONG = 22;
export const STRAND_ACROSS = 134;
export const PULP_CELLS = 288;
const STRANDS_TILED = /* glsl */ `float $_strands(vec2 q) {
  vec2 w = q + 0.5 + uExportShift; // not-colour: the sheet position in tiles, moved by the check shift
  float h = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 c = i == 0 ? vec2(1.0, 0.0) : (i == 1 ? vec2(0.0, 1.0) : vec2(1.0, 1.0)); // not-colour: a whole-number strand direction
    vec2 p = vec2(dot(w, c) * ${STRAND_ALONG}.0, dot(w, vec2(-c.y, c.x)) * ${STRAND_ACROSS}.0); // not-colour: strand frame, along and across
    h += pkTileNoise(p, vec2(${STRAND_ALONG}.0, ${STRAND_ACROSS}.0), vec2(float(i) * 17.3 + uSeed * 0.13));
  }
  return h / 3.0 * 0.85 + pkTileNoise(w * ${PULP_CELLS}.0, vec2(${PULP_CELLS}.0), vec2(41.0 + uSeed * 0.13)) * 0.15;
}`;

/**
 * Paper's fibre on a sheet of real size (`PaintOptions.metres`, a swatch's `tile.metres`). The live text counts the strands and pulp
 * in sheet pixels (`side = min(uSheetSize)`), so on a swatch they would change physical size with every view, every detail-check close
 * view and every export `--size`. On a paint with `metres` they are counted in reference pixels of a fixed physical size instead:
 * `side` is the sheet's short side in mm (`uSheetMm`) x `PAPER_PX_PER_MM`. The rates per pixel (0.035 and 0.21 across a strand, 0.45
 * for the pulp) and the slope step (one pixel, `e`) are the live text's, so a metric sheet shows the same fibre per reference pixel as an
 * art page shows per sheet pixel.
 *
 * The scale is the art pages' own look at a stated reference: the art pages are judged at device ratio 1 (their notes: "960 x 600,
 * dpr 1"), where one sheet pixel is one CSS pixel, and CSS fixes the CSS pixel at 1/96 inch (CSS Values and Units Level 3,
 * "Absolute lengths": 1in = 96px). So an art page's fibre is drawn as if one sheet pixel were 25.4 / 96 = 0.2646 mm, and the metric
 * text keeps that: 96 / 25.4 = 3.7795 reference px per mm. Not a cited paper-fibre figure: a real fibre (tens of um wide) is under a
 * pixel at a swatch's shipped size, so drawn at its true size it would alias, not read as fibre.
 */
export const PAPER_PX_PER_MM = 96 / 25.4;

/** The live text's sheet side in pixels, and the metric text's in reference pixels (`PAPER_PX_PER_MM`). */
const SIDE_LIVE = "float side = min(uSheetSize.x, uSheetSize.y);";
const SIDE_METRIC = `float side = uSheetMm * ${PAPER_PX_PER_MM.toFixed(6)}; // the short side in reference px (PAPER_PX_PER_MM)`;

/**
 * The tiled export's fibres on a metric sheet: STRANDS_TILED with its whole counts per tile taken from the metric side, the live rates
 * x the tile's reference pixels, rounded to whole numbers (at least 1), so the tiled picture's fibre has the live metric fibre's size.
 */
const STRANDS_METRIC_TILED = /* glsl */ `float $_strands(vec2 q) {
  ${SIDE_METRIC}
  vec2 cells = max(floor(vec2(0.035, 0.21) * side + 0.5), 1.0); // not-colour: whole strand cells per tile, along and across
  float pulp = max(floor(0.45 * side + 0.5), 1.0);
  vec2 w = q + 0.5 + uExportShift; // not-colour: the sheet position in tiles, moved by the check shift
  float h = 0.0;
  for (int i = 0; i < 3; i++) {
    vec2 c = i == 0 ? vec2(1.0, 0.0) : (i == 1 ? vec2(0.0, 1.0) : vec2(1.0, 1.0)); // not-colour: a whole-number strand direction
    vec2 p = vec2(dot(w, c) * cells.x, dot(w, vec2(-c.y, c.x)) * cells.y); // not-colour: strand frame, along and across
    h += pkTileNoise(p, cells, vec2(float(i) * 17.3 + uSeed * 0.13));
  }
  return h / 3.0 * 0.85 + pkTileNoise(w * pulp, vec2(pulp), vec2(41.0 + uSeed * 0.13)) * 0.15;
}`;

/**
 * The detail dial's contract on a sheet of real size (AGENTS.md: the dial "changes only fine structure ... Macro relief stays at detail 0";
 * Phase 5 Task 12, the decision "a flat sheet only has to rise from flat"). The live text scales paper's whole colour variation by the dial
 * (`uDetail * 0.04 * f0`), its coarse strands with its fine pulp, so a sheet whose only colour is paper's is flat at detail 0 and the dial
 * grows coarse and fine tone alike. The metric texts split it: the strands' tone (the coarse part of f0, periods 4.8 and 28.6 reference px)
 * is macro structure and stays, at its own 0.04 weight, at every detail; the dial scales only the pulp's tone (period 2.2 reference px, the
 * finest structure paper adds). The relief (the normal's tilt by the fibre) is unchanged. A paint with no `metres` keeps the live text.
 */
const PULP_LIVE_RETURN = "  return h / 3.0 * 0.85 + snoise(q * side * 0.45 + 41.0) * 0.15;\n}";
const PULP_TILED_RETURN = "  return h / 3.0 * 0.85 + pkTileNoise(w * pulp, vec2(pulp), vec2(41.0 + uSeed * 0.13)) * 0.15;\n}";
const PULP_FN_LIVE = /* glsl */ `// The pulp's share of $_strands (its fine grain), for the dial (METRIC_TONE).
float $_pulp(vec2 q) {
  ${SIDE_METRIC}
  return snoise(q * side * 0.45 + 41.0) * 0.15;
}
`;
const PULP_FN_TILED = /* glsl */ `// The pulp's share of $_strands (its fine grain), for the dial (METRIC_TONE), with the tile's whole pulp count.
float $_pulp(vec2 q) {
  ${SIDE_METRIC}
  float pulp = max(floor(0.45 * side + 0.5), 1.0);
  vec2 w = q + 0.5 + uExportShift; // not-colour: the sheet position in tiles, moved by the check shift
  return pkTileNoise(w * pulp, vec2(pulp), vec2(41.0 + uSeed * 0.13)) * 0.15;
}
`;
const TONE_LIVE = "  m.albedo = mixOklab(u_$_tone, u_$_away, uDetail * 0.04 * f0);\n";
const METRIC_TONE = /* glsl */ `  // The strands' tone stays at every detail (macro); the dial scales only the pulp's (fine). METRIC_TONE in paper.ts.
#ifdef PK_CAMERA
  float fine = drawn.w * $_pulp(s.rest);
#else
  float fine = $_pulp(s.rest);
#endif
  m.albedo = mixOklab(u_$_tone, u_$_away, 0.04 * ((f0 - fine) + uDetail * fine));
`;

/** One exact replacement; throws when `from` is not in `text` once (the live text changed under it). */
function swapOnce(text: string, from: string, to: string, what: string): string {
  if (text.split(from).length !== 2) throw new Error(`paper: the ${what} text does not hold its swap target once; update paper.ts's metric texts`);
  return text.replace(from, to);
}

/**
 * `text` made metric: every sheet-pixel side in reference px, the pulp a function of its own (`$_pulp`, the live or the tiled one, per
 * `pulpReturn`), and the tone split by the dial contract (METRIC_TONE). Throws when the live text changed under it.
 */
function metricOf(text: string, what: string, pulpReturn: string, pulpFn: string): string {
  if (!text.includes(SIDE_LIVE)) throw new Error(`paper: the ${what} text holds no sheet side to make metric; update SIDE_LIVE`);
  let t = swapOnce(text, pulpReturn, "  return h / 3.0 * 0.85 + $_pulp(q);\n}", what);
  t = swapOnce(t, "float $_strands(vec2 q) {", pulpFn + "float $_strands(vec2 q) {", what);
  t = swapOnce(t, TONE_LIVE, METRIC_TONE, what);
  return t.replaceAll(SIDE_LIVE, SIDE_METRIC);
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function paper(opts: PaperOptions = {}): Material {
  const transmit = clamp01(opts.transmit ?? 0);
  // Structural: a paper that passes light compiles its share and its thickness; one that passes none compiles neither.
  const passes = transmit > 0;
  // Structural too: a varnished paper compiles its varnish (inside PK_SURROUND_BLUR); an unvarnished one compiles none.
  const varnish = clamp01(opts.varnish ?? 0);
  const varnished = varnish > 0;
  const colourLed = colourLedReason(opts);
  const glsl = paperGlsl(opts, passes, varnished);
  const glslTiled = glsl.replace(STRANDS_LIVE, STRANDS_TILED);
  if (glslTiled === glsl) throw new Error("paper: the live fibre text changed, so the tiled variant has nothing to swap; update STRANDS_LIVE");
  const glslMetric = metricOf(glsl, "live", PULP_LIVE_RETURN, PULP_FN_LIVE);
  const glslMetricTiled = metricOf(glsl.replace(STRANDS_LIVE, STRANDS_METRIC_TILED), "tiled", PULP_TILED_RETURN, PULP_FN_TILED);
  return {
    id: "paper",
    props: { ...opts },
    with: (p) => paper({ ...opts, ...p } as PaperOptions),
    laws: ["relief"],
    ...(colourLed === undefined ? {} : { colourLed }),
    ...(passes ? { transmit: true as const } : {}),
    uniforms: { fibre: clamp01(opts.fibre ?? 1), translucency: clamp01(opts.translucency ?? 0.3), scorch: opts.scorch ? 1 : 0, ...(passes ? { transmit } : {}), ...(varnished ? { varnish } : {}) },
    resolve: resolveTone(tonePosition(opts)),
    ...(opts.scorch ? { derive: SCORCH_DERIVE } : {}),
    glsl,
    glslTiled,
    glslMetric,
    glslMetricTiled,
  };
}

function paperGlsl(opts: PaperOptions, passes: boolean, varnished: boolean): string {
  return (
      TONE_GLSL +
      SCORCH_GLSL +
      (opts.scorch ? "#ifdef PK_CAMERA\n// The derived scorch share (SCORCH_DERIVE), mipped, read over paper's own texels.\nuniform sampler2D u_$_derived;\n#endif\n" : "") +
      (passes ? THICK_GLSL + "uniform float u_$_transmit;\n" : "") +
      (varnished ? "#ifdef PK_SURROUND_BLUR\nuniform float u_$_varnish;\n#endif\n" : "") +
      /* glsl */ `
uniform float u_$_fibre, u_$_translucency, u_$_scorch;
// Fibres: three layers of noise stretched about 6:1 at seeded angles, so they read as short strands, plus a
// finer pulp grain. About -1..1. "q" is in short-side units; strands are a few px wide at any canvas size.
float $_strands(vec2 q) {
  float side = min(uSheetSize.x, uSheetSize.y);
  float h = 0.0;
  for (int i = 0; i < 3; i++) {
    float a = hash11(uSeed * 0.71 + float(i) * 3.17) * 3.14159;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * side;
    h += snoise(p * vec2(0.035, 0.21) + float(i) * 17.3 + uSeed * 0.13);
  }
  return h / 3.0 * 0.85 + snoise(q * side * 0.45 + 41.0) * 0.15;
}
#ifdef PK_CAMERA
// Under a perspective camera (Phase 4 Task 28, detail sized to the screen): the same strands and pulp, each layer
// weighted by how much of it the pixel's footprint draws (w.xyz the three strand layers, w.w the pulp; $_drawn).
float $_strandsDrawn(vec2 q, vec4 w) {
  float side = min(uSheetSize.x, uSheetSize.y);
  float h = 0.0;
  for (int i = 0; i < 3; i++) {
    float a = hash11(uSeed * 0.71 + float(i) * 3.17) * 3.14159;
    vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * side;
    h += w[i] * snoise(p * vec2(0.035, 0.21) + float(i) * 17.3 + uSeed * 0.13);
  }
  return h / 3.0 * 0.85 + w.w * snoise(q * side * 0.45 + 41.0) * 0.15;
}
// How much of each layer is drawn (glsl/footprint.ts). A noise's period is its lattice step, 1 / its frequency (the
// spec reads the pulp's 0.45 per px as "a period near 2 pixels"). A strand layer is noise stretched along its turned
// frame p: frequency 0.21 per px across the strand (p.y, heading (sin a, cos a) on the sheet) and 0.035 along it (p.x,
// heading (cos a, -sin a)). It is drawn only as far as both axes are: min of the two. The pulp is round (pkDrawnRound).
vec4 $_drawn(float side) {
  mat2 foot = pkFootprint();
  vec4 w;
  for (int i = 0; i < 3; i++) {
    float a = hash11(uSeed * 0.71 + float(i) * 3.17) * 3.14159;
    w[i] = min(pkDrawnOn(1.0 / (0.21 * side), foot, vec2(sin(a), cos(a))), pkDrawnOn(1.0 / (0.035 * side), foot, vec2(cos(a), -sin(a))));
  }
  w.w = pkDrawnRound(1.0 / (0.45 * side), foot);
  return w;
}
#endif
MatOut mat_$(Surf s) {
  MatOut m = matBase(s, u_$_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 e = vec2(1.0 / side, 0.0);
  // Fibres and pulp are the flat sheet's: drawn at the rest position, so they move with the surface.
#ifdef PK_CAMERA
  // Each layer fades by its footprint toward its mean. The strands and pulp are zero-mean noise, so their mean height is
  // 0 and their mean slope is 0: an undrawn layer leaves the normal at the sheet's (s.n), the tone at the paper's
  // (u_$_tone) and the ink's edge at its own. The light it carried is kept to first order: the paper itself has no
  // highlight (matBase's spec 0), and a wrapped lambert's mean over small zero-mean tilts moves only at second order in
  // the tilt. What is not kept: printed ink's faint sheen (printInk's spec) loses the fibres' spread far away.
  vec4 drawn = $_drawn(side);
  float f0 = $_strandsDrawn(s.rest, drawn);
  vec2 g = vec2($_strandsDrawn(s.rest + e.xy, drawn), $_strandsDrawn(s.rest + e.yx, drawn)) - f0;
#else
  float f0 = $_strands(s.rest);
  vec2 g = vec2($_strands(s.rest + e.xy), $_strands(s.rest + e.yx)) - f0;
#endif
  float amt = u_$_fibre * uDetail;
  // Micro relief: the fibres' slope tilts the normal, by detail.
  m.n = normalize(vec3(s.n.xy - g * 0.9 * amt, s.n.z)); // not-colour: a normal vector
  // Fine colour variation about the tone, toward and away from the ramp stop beside it that lies farther from it
  // (u_$_away: stop 1 at tone 0), by detail: pulp and fibres
  // a touch apart in tone. Zero-mean (f0 is noise about 0), so the dial adds texture without moving the page's mean
  // tone (AGENTS.md: the dial "changes only fine structure"). The test fault keeps the old constant 0.05 pulp term,
  // which moved the whole sheet toward stop 1 as the dial rose.
#ifdef PK_FAULT_DETAIL_TONE_SHIFT
  m.albedo = mixOklab(u_$_tone, u_$_away, uDetail * (0.05 + 0.04 * f0));
#else
  m.albedo = mixOklab(u_$_tone, u_$_away, uDetail * 0.04 * f0);
#endif
  // Scorch: where a burn front has passed, the paper loses reflectance. Its OKLab lightness is scaled down by the curve
  // (a scale, not a colour: the hue stays the paper's).
` +
      (opts.scorch ? `#ifdef PK_CAMERA
  // Under a perspective camera (part F3): the footprint's mean of the linear-light share the scorch keeps
  // (SCORCH_DERIVE), as a lightness scale by its cube root.
  if (u_$_scorch > 0.5) {
    vec3 lab = _toOklab(m.albedo);
    lab.x *= pow(max(pkDerivedRead(u_$_derived, s.uv).x, 0.0), 1.0 / 3.0);
    m.albedo = max(_fromOklab(lab), 0.0);
  }
#else
  if (u_$_scorch > 0.5 && s.param > 0.0) {
    vec3 lab = _toOklab(m.albedo);
    lab.x *= 1.0 - $_scorch(s.param);
    m.albedo = max(_fromOklab(lab), 0.0);
  }
#endif
` : `  if (u_$_scorch > 0.5 && s.param > 0.0) {
    vec3 lab = _toOklab(m.albedo);
    lab.x *= 1.0 - $_scorch(s.param);
    m.albedo = max(_fromOklab(lab), 0.0);
  }
`) +
      `  m.wrap = 0.2 + 0.5 * u_$_translucency;
  // Along the fibre: across the slope of the strand pattern.
  vec2 flow = dot(g, g) > 1e-10 ? normalize(vec2(-g.y, g.x)) : vec2(1.0, 0.0);
` +
      (varnished ? VARNISH_GLSL : "") +
      (passes ? TRANSMIT_TAIL : "  return printInk(m, s, f0 * u_$_fibre, flow);\n") +
      `}
`
  );
}
