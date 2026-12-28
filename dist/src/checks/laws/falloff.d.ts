import { type LampOptions } from "../../engine/lights/lamp.ts";
import { type Ctx, type LawResult } from "./ctx.ts";
import { type LawView } from "./view.ts";
/**
 * The falloff law's span rule, per page: the page's noise is the rms of its widest fit's log residuals (`widest`; the
 * declared fit's when the widest has none). A narrow fit's own rms is not a safe noise measure: the overhead fault's
 * declared cone (span 0.0217, rms 0.0052 at seed 2) misses its exponent by about 1.2 where 2 x 0.0052 / 0.0217 = 0.48
 * predicts much less (header, falloff). The declared cone is read when its samples span at least `ratio` x that noise; else the
 * cone is opened (`open`). Either fit resolves the falloff only when its own span is at least `ratio` x `noise`.
 */
export declare function falloffPlan(declared: {
    span: number;
    rms: number;
}, widest: {
    rms: number;
}, ratio: number): {
    open: boolean;
    noise: number;
};
/**
 * The falloff law's slot rule (Phase 2 Task 2d): the material slot the lamp's declared full-light pool mostly falls on.
 * Of the sheet texels (`grid`, the whole page, rows top down) that are fully covered (coverage at least 1, as a kept
 * sample must be) and whose centre, seen from the bulb, lies within `cone - soft` degrees of the lamp's aim, it is the
 * slot with the most texels; a tie goes to the lower slot. -1 when no texel qualifies. A texel's centre is
 * ((x + 0.5) / w, (y + 0.5) / h) in the page frame at z 0 (the sheet's own height is ignored, as in
 * `lampSheetPoint`). The falloff fit then leaves out every sample whose patch has a texel on any other slot.
 * Self-contained (no imports; it repeats `pageToSheet`'s scale), because the check runs its source in the page so the
 * whole sheet is not copied out to node (copying it made relight about 4 x slower on lights.html: 37.6 s, not 8.8 s).
 */
export declare function poolSlot(grid: {
    slot: ArrayLike<number>;
    coverage: ArrayLike<number>;
    w: number;
    h: number;
}, lamp: Pick<LampOptions, "at" | "aim" | "cone" | "soft">, aspect: number): number;
/**
 * The azimuths (degrees around the aim; 0 along away from the foot, 90 across toward screen right) the falloff law's
 * outside probe tries on the 1.5 x cone ring, in order: the four turns the probe always tried, in their old order
 * (along away from the foot, along toward it, across right, across left), then the rest of the ring every 15 degrees.
 * The first that lands on the page is read, so a page whose old probe found a point keeps that point (Phase 2 Task 2d).
 */
export declare const OUTSIDE_AZIMUTHS: readonly number[];
/**
 * The rings, as multiples of the cone angle, the falloff law's outside probe tries in order: 1.5 (the probe's own
 * ring since Task 5a, so every page it reaches keeps its point), then down by 0.05 to 1.05. Beyond the cone the lamp
 * adds exactly nothing (the soft edge lies inside it), so any ring past 1 reads the law; the steps only keep the
 * probe as far from the edge as the page allows. Rule set before measuring (Phase 4, bar 01's high lamp).
 */
export declare const OUTSIDE_RINGS: readonly number[];
/**
 * True when every pixel on the edge of the probe's patch about frame point `p` is more than `cone` degrees off the
 * lamp's aim. `v`: the frame's camera (view.ts), which takes each edge pixel back to the sheet point it shows (ortho: the
 * pixel's own page point); a pixel whose ray misses the plane cannot be judged, so the patch is not outside.
 */
export declare function patchOutsideCone(lamp: Pick<LampOptions, "at" | "aim" | "cone">, aspect: number, p: [number, number], w: number, h: number, v?: LawView): boolean;
/**
 * The falloff law's outside probe point: the first ring of OUTSIDE_RINGS, and on it the first of OUTSIDE_AZIMUTHS, with a
 * usable point; or null. `point` is the page point (on the sheet), `frame` the frame point that shows it (`seen`; the
 * same point under the ortho camera).
 */
export declare function outsideProbe(lamp: Pick<LampOptions, "at" | "aim" | "cone">, aspect: number, w: number, h: number, v?: LawView): {
    ring: number;
    azimuth: number;
    point: [number, number];
    frame: [number, number];
} | null;
export declare function falloff(c: Ctx): Promise<LawResult>;
