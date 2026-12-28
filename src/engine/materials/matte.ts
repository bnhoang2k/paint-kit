// `matte`: a plain diffuse surface in its tone (a ramp position, default 0: the page's ground colour), with ink
// printed on it from the ink token.
// Its only law is relief: it shows the sheet's height through the light, nothing else. A colour-led matte
// (`colourLed: <reason>`: a smooth material whose colour carries its look, such as a sanded, oiled board) is held to it like
// any other; the claim says only where its detail is read (`Material.colourLed`, REFERENCE.md "Colour-led materials").
import type { Material } from "../types.ts";
import { TONE_GLSL, resolveTone, tonePosition, type ToneOptions } from "./tone.ts";

export type MatteOptions = ToneOptions & {
  /**
   * Why this surface is colour-led: a sentence. Set it when the fine structure its detail dial adds is in its colour, so the
   * detail check reads the unlit colour picture; it excuses the surface from nothing. A blank or non-string reason throws.
   */
  colourLed?: string;
  /**
   * Why this surface is plain paint: a sentence that names its true-size structure against the slope a swatch's picture can
   * hold (`relight.minSwatchSlope`). Implies `colourLed` (same reason; do not set both). A swatch whose every material is plain
   * skips the relief law, with the reason on the line, and fails it if its slope is over that floor ("claims plain but has
   * structure"): the one declared way out of the law. A blank or non-string reason throws.
   */
  plain?: string;
};

/** The colour-led reason from a material's options: undefined when unset; a blank or non-string one throws (no silent opt-out). */
export function colourLedReason(opts: { colourLed?: unknown }): string | undefined {
  const why = opts.colourLed;
  if (why === undefined) return undefined;
  if (typeof why !== "string" || why.trim().length === 0)
    throw new TypeError(`paint-kit: colourLed takes the reason the surface's colour carries its look (a sentence), got ${JSON.stringify(why)}`);
  return why.trim();
}

/** The colour variation's noise as the live page draws it, and as the tiled export draws it (the same 24 cells per tile, seamless, moved by the export check's shift). */
const VARIATION = "float v = snoise(s.rest * 24.0 + uSeed * 0.37) * 0.5 + 0.5;";
const VARIATION_TILED = "float v = pkTileNoise((s.rest + 0.5 + uExportShift) * 24.0, vec2(24.0), vec2(uSeed * 0.37)) * 0.5 + 0.5;";

/** The plain reason from a material's options: undefined when unset; a blank or non-string one throws (no silent opt-out). Setting both `plain` and `colourLed` throws. */
export function plainReason(opts: { plain?: unknown; colourLed?: unknown }): string | undefined {
  const why = opts.plain;
  if (why === undefined) return undefined;
  if (typeof why !== "string" || why.trim().length === 0)
    throw new TypeError(`paint-kit: plain takes the reason the surface is plain paint (a sentence), got ${JSON.stringify(why)}`);
  if (opts.colourLed !== undefined) throw new TypeError("paint-kit: plain already implies colourLed; set one of them");
  return why.trim();
}

export function matte(opts: MatteOptions = {}): Material {
  const plain = plainReason(opts);
  const colourLed = plain ?? colourLedReason(opts);
  return {
    id: "matte",
    props: { ...opts },
    with: (p) => matte({ ...opts, ...p } as MatteOptions),
    laws: ["relief"],
    local: true,
    ...(colourLed === undefined ? {} : { colourLed }),
    ...(plain === undefined ? {} : { plain }),
    glsl: glslWith(VARIATION),
    glslTiled: glslWith(VARIATION_TILED),
    uniforms: {},
    resolve: resolveTone(tonePosition(opts)),
  };
}

const glslWith = (variation: string): string =>
      TONE_GLSL +
      /* glsl */ `
MatOut mat_$(Surf s) {
  // Fine colour variation about the tone, toward and away from the ramp stop beside it that lies farther from it
  // (u_$_away: stop 1 at tone 0), scaled by detail. Zero-mean (v - 0.5, v in
  // 0..1), so the dial adds texture without moving the page's mean tone: AGENTS.md, the dial "changes only fine
  // structure". The test fault keeps the old one-sided mix, which lightened a dark page and darkened a light one.
  ${variation}
  MatOut m = matBase(s, u_$_tone);
#ifdef PK_FAULT_DETAIL_TONE_SHIFT
  m.albedo = mixOklab(u_$_tone, u_$_away, uDetail * 0.1 * v);
#else
  m.albedo = mixOklab(u_$_tone, u_$_away, uDetail * 0.1 * (v - 0.5));
#endif
  m.wrap = 0.15;
  // No fibres: the ink prints flat, exactly as the channel says.
  return printInk(m, s, 0.0, vec2(1.0, 0.0));
}
`;
