import type { Material } from "../types.ts";
import { type ToneOptions } from "./tone.ts";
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
export declare function colourLedReason(opts: {
    colourLed?: unknown;
}): string | undefined;
/** The plain reason from a material's options: undefined when unset; a blank or non-string one throws (no silent opt-out). Setting both `plain` and `colourLed` throws. */
export declare function plainReason(opts: {
    plain?: unknown;
    colourLed?: unknown;
}): string | undefined;
export declare function matte(opts?: MatteOptions): Material;
