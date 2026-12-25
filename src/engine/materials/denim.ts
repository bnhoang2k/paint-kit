// `denim`: indigo cloth on a twill field. Warp threads take the dye and weft threads the ground: the twill's
// direction image marks weft with a shorter direction (0.6), so the weave's colours follow its relief exactly.
// Dye and wear: the dye fades a little in broad mottles (always), wear lightens it where the relief stands
// highest locally (rib tops and fold crests), and the warp's uneven yarn streaks it along the warp (broad streaks
// always, thread-fine ones by detail). Its sheen is
// anisotropic: a soft, low highlight streaked along the threads (the direction image, the warp axis), stronger on
// warp floats than on weft, which moves when the light moves. The undyed yarn (the weft, and what the dye fades
// toward) is its tone, a ramp position (default 0, the ground). The weave's colours and its dial-driven streaks
// run between the tone and the dye, so a tone equal to the dye (tone 1 with the ink dye, 0.5 with "accent0" on a
// one-accent page) leaves an undyed cloth: no weave colour, no streaks. Laws: relief and highlight.
import type { Material } from "../types.ts";
import { TONE_GLSL, resolveTone, tonePosition, type ToneOptions } from "./tone.ts";

export type DenimOptions = ToneOptions & {
  /** 0..1, how far wear lightens the dye on the highest relief (default 0.4). */
  wear?: number;
  /**
   * The warp's dye: `'ink'` (default) is the ink token; `'accent0'` is the ramp's middle stop, which is the page's
   * accent when it declares one (with two accents it is their OKLab mix).
   */
  dye?: "ink" | "accent0";
};

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Denim's cavity, crest and warp share, derived at level 0 for a perspective camera (Phase 4 Task 28 part D1,
 * `Material.derive`): the same ring, the same local relief and the same two curves as the shade GLSL's ortho path below,
 * at each texel of the committed sheet. Both curves are non-linear in the local relief, so the mean of a far footprint's
 * cavity is not the cavity of its mean relief (EXP-001: as the relief averages toward 0, cavity tends to 0.93 and the
 * gaps' 0.72 shadow is lost, the dark-denim far band's +4 to 7% hypothesis). The warp share is the share pass's (the
 * direction image's alpha, sheet.ts SHARE: the ortho path's smoothstep at the texel), 1 without a written direction.
 * Stored as (cavity, crest, warp) times denim's own-slot mask (derive.ts), mipped, read by `pkDerivedRead`, so beside a
 * slot boundary denim averages only denim's texels (part F3: it read paper's weft share and relief there).
 */
export const DENIM_DERIVE = /* glsl */ `
float $_dh(vec2 uv) { return sheetDecode(textureLod(uSheet, uv, 0.0)).x; }
vec4 derive_$(vec2 uv) {
  float side = min(uSheetSize.x, uSheetSize.y);
  vec2 r = vec2(0.02 * side) / uSheetSize;
  float ring = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    ring += $_dh(uv + vec2(cos(a), sin(a)) * r);
  }
  float local = $_dh(uv) - ring / 8.0;
  float crest = smoothstep(0.0, 0.0012, local);
  float cavity = mix(0.72, 1.0, smoothstep(-0.0006, 0.0002, local));
  float warp = uHasDir > 0.5 ? textureLod(uDirTex, uv, 0.0).a : 1.0;
  return vec4(cavity, crest, warp, 1.0);
}
`;

export function denim(opts: DenimOptions = {}): Material {
  return {
    id: "denim",
    props: { ...opts },
    with: (p) => denim({ ...opts, ...p } as DenimOptions),
    laws: ["relief", "highlight"],
    uniforms: { wear: clamp01(opts.wear ?? 0.4), dye: opts.dye === "accent0" ? 1 : 0 },
    resolve: resolveTone(tonePosition(opts)),
    derive: DENIM_DERIVE,
    glsl:
      TONE_GLSL +
      /* glsl */ `
uniform float u_$_wear, u_$_dye;
#ifdef PK_CAMERA
// The derived (cavity, crest, warp) image (DENIM_DERIVE), mipped: read filtered by the footprint over denim's own texels
// (glsl/sample.ts pkDerivedRead).
uniform sampler2D u_$_derived;
#else
float $_h(vec2 uv) { return sheetDecode(texture(uSheet, uv)).x; }
#endif
MatOut mat_$(Surf s) {
  MatOut m = matBase(s, u_$_tone);
  float side = min(uSheetSize.x, uSheetSize.y);
  vec3 dye = u_$_dye > 0.5 ? uRamp[2] : uInk;
#ifdef PK_CAMERA
  // Under a perspective camera the warp is the footprint's share of warp (derived at level 0 by the same smoothstep,
  // sheet.ts SHARE), and cavity and crest are the footprint's mean of their level-0 values (DENIM_DERIVE), each over
  // denim's own texels.
  vec3 dv = pkDerivedRead(u_$_derived, s.uv);
  float warp = dv.z;
  float crest = dv.y;
  float cavity = dv.x;
#else
  float warp = smoothstep(0.7, 0.9, s.dirLen);
  // Local relief: the height over the mean of eight points on a ring 0.02 short-side units out (about a wale
  // and a half). Crests (rib tops, fold crests) wear; hollows (the gaps where a yarn dives) sit in shadow.
  vec2 r = vec2(0.02 * side) / uSheetSize;
  float ring = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398;
    ring += $_h(s.uv + vec2(cos(a), sin(a)) * r);
  }
  float local = s.height - ring / 8.0;
  float crest = smoothstep(0.0, 0.0012, local);
  float cavity = mix(0.72, 1.0, smoothstep(-0.0006, 0.0002, local));
#endif
  // The direction image is the warp axis (a twill field writes it). Ring-dyed warp yarn is uneven, so the dye runs
  // in streaks along the warp: broad ones always (abrash), fine ones a thread wide by detail. Positions along and
  // across the warp, in sheet px, at the rest position (the dye is the cloth's, so it moves with it).
  vec2 wd = s.dir;
  vec2 tq = vec2(dot(s.rest, wd), dot(s.rest, vec2(-wd.y, wd.x))) * side;
#ifdef PK_CAMERA
  // Under a perspective camera (Phase 4 Task 28, detail sized to the screen) each dye term fades by how much of it the
  // pixel's footprint draws (glsl/footprint.ts). A noise's period is its lattice step, 1 / its frequency, in short-side
  // units. The streaks are noise stretched along the warp: across it (tq.y, heading (-wd.y, wd.x)) the abrash's
  // frequency is 0.06 per px and the fine streak's 0.3; along it (tq.x, heading wd) 0.004 and 0.03. Each is drawn only
  // as far as both axes are: min of the two. The mottle is round (2.5 per short side: pkDrawnRound). Each is zero-mean
  // noise, so an undrawn term fades toward its mean, 0: the dye's base fade (0.1), the mean colour the streaks vary
  // about. They are colour only (no normal, no roughness), so no light moves elsewhere.
  mat2 foot = pkFootprint();
  vec2 wa = vec2(-wd.y, wd.x);
  float abrash = min(pkDrawnOn(1.0 / (0.06 * side), foot, wa), pkDrawnOn(1.0 / (0.004 * side), foot, wd)) * snoise(tq * vec2(0.004, 0.06) + uSeed * 0.31);
  float streak = min(pkDrawnOn(1.0 / (0.3 * side), foot, wa), pkDrawnOn(1.0 / (0.03 * side), foot, wd)) * snoise(tq * vec2(0.03, 0.3) + uSeed);
  float mottle = pkDrawnRound(0.4, foot) * snoise(s.rest * 2.5 + uSeed * 0.7);
#else
  float abrash = snoise(tq * vec2(0.004, 0.06) + uSeed * 0.31);
  float streak = snoise(tq * vec2(0.03, 0.3) + uSeed);
  float mottle = snoise(s.rest * 2.5 + uSeed * 0.7);
#endif
  float fade = clamp(0.1 + 0.07 * mottle + 0.06 * abrash + u_$_wear * 0.6 * crest + uDetail * 0.1 * streak, 0.0, 1.0);
  vec3 warpCol = mixOklab(dye, u_$_tone, fade);
  // The weft is undyed, but it shows only in the shade between warp floats and picks up some dye from them.
  vec3 weftCol = mixOklab(u_$_tone, dye, clamp(0.42 + 0.06 * uDetail * streak, 0.0, 1.0));
#ifdef PK_CAMERA
  // A footprint holding a share of warp and of weft averages their light: the mix is in linear light (equal to
  // mixOklab at shares 0 and 1).
  m.albedo = mix(weftCol, warpCol, warp) * cavity;
#else
  m.albedo = mixOklab(weftCol, warpCol, warp) * cavity;
#endif
  m.wrap = 0.35;
  m.spec = mix(0.05, 0.16, warp);
  m.rough = 0.45;
  m.aniso = 0.7;
  return printInk(m, s, 0.0, s.dir);
}
`,
  };
}
