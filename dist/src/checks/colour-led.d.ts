import type { PageHandle } from "./harness.ts";
/** The distinct colour-led reasons when every slot in `mats` is colour-led (at least one slot), else null. Pure, for unit tests. */
export declare function colourLedReasons(mats: readonly {
    colourLed?: unknown;
}[]): string[] | null;
/** The page's colour-led reasons (`colourLedReasons` over `__paint.materials()`), or null for a page that is not colour-led. */
export declare function colourLedOf(h: PageHandle): Promise<string[] | null>;
/** The distinct plain-paint reasons when every slot in `mats` is plain (at least one slot), else null. Pure, for unit tests. */
export declare function plainReasons(mats: readonly {
    plain?: unknown;
}[]): string[] | null;
/** The page's plain-paint reasons (`plainReasons` over `__paint.materials()`), or null for a page that is not plain. */
export declare function plainOf(h: PageHandle): Promise<string[] | null>;
