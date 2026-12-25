import type { Material } from "../types.ts";
import { type ToneOptions } from "./tone.ts";
export type DenimOptions = ToneOptions & {
    /** 0..1, how far wear lightens the dye on the highest relief (default 0.4). */
    wear?: number;
    /**
     * The warp's dye: `'ink'` (default) is the ink token; `'accent0'` is the ramp's middle stop, which is the page's
     * accent when it declares one (with two accents it is their OKLab mix).
     */
    dye?: "ink" | "accent0";
};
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
export declare const DENIM_DERIVE = "\nfloat $_dh(vec2 uv) { return sheetDecode(textureLod(uSheet, uv, 0.0)).x; }\nvec4 derive_$(vec2 uv) {\n  float side = min(uSheetSize.x, uSheetSize.y);\n  vec2 r = vec2(0.02 * side) / uSheetSize;\n  float ring = 0.0;\n  for (int i = 0; i < 8; i++) {\n    float a = float(i) * 0.785398;\n    ring += $_dh(uv + vec2(cos(a), sin(a)) * r);\n  }\n  float local = $_dh(uv) - ring / 8.0;\n  float crest = smoothstep(0.0, 0.0012, local);\n  float cavity = mix(0.72, 1.0, smoothstep(-0.0006, 0.0002, local));\n  float warp = uHasDir > 0.5 ? textureLod(uDirTex, uv, 0.0).a : 1.0;\n  return vec4(cavity, crest, warp, 1.0);\n}\n";
export declare function denim(opts?: DenimOptions): Material;
