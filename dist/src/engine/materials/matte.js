import { TONE_GLSL, resolveTone, tonePosition } from "./tone.js";
/** The colour-led reason from a material's options: undefined when unset; a blank or non-string one throws (no silent opt-out). */
export function colourLedReason(opts) {
    const why = opts.colourLed;
    if (why === undefined)
        return undefined;
    if (typeof why !== "string" || why.trim().length === 0)
        throw new TypeError(`paint-kit: colourLed takes the reason the surface's colour carries its look (a sentence), got ${JSON.stringify(why)}`);
    return why.trim();
}
/** The colour variation's noise as the live page draws it, and as the tiled export draws it (the same 24 cells per tile, seamless, moved by the export check's shift). */
const VARIATION = "float v = snoise(s.rest * 24.0 + uSeed * 0.37) * 0.5 + 0.5;";
const VARIATION_TILED = "float v = pkTileNoise((s.rest + 0.5 + uExportShift) * 24.0, vec2(24.0), vec2(uSeed * 0.37)) * 0.5 + 0.5;";
/** The plain reason from a material's options: undefined when unset; a blank or non-string one throws (no silent opt-out). Setting both `plain` and `colourLed` throws. */
export function plainReason(opts) {
    const why = opts.plain;
    if (why === undefined)
        return undefined;
    if (typeof why !== "string" || why.trim().length === 0)
        throw new TypeError(`paint-kit: plain takes the reason the surface is plain paint (a sentence), got ${JSON.stringify(why)}`);
    if (opts.colourLed !== undefined)
        throw new TypeError("paint-kit: plain already implies colourLed; set one of them");
    return why.trim();
}
export function matte(opts = {}) {
    const plain = plainReason(opts);
    const colourLed = plain ?? colourLedReason(opts);
    return {
        id: "matte",
        props: { ...opts },
        with: (p) => matte({ ...opts, ...p }),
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
const glslWith = (variation) => TONE_GLSL +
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
