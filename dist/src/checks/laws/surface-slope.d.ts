import type { Ctx } from "./ctx.ts";
export declare const SURFACE_SLOPE: {
    readonly size: 640;
};
/** The surface's rms slope; null when the page cannot export it (no float render targets); undefined for a picture material, which has a reading of its own. */
export declare function readSurfaceSlope(c: Pick<Ctx, "h">): Promise<number | null | undefined>;
