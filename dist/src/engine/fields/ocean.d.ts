import { type Wind } from "../ocean/spectrum.ts";
import type { Field } from "../types.ts";
export type OceanOptions = {
    /** `speed` 1 to 14 m/s: how long, high and steep the waves are; `heading` radians from +x toward +y, the way they travel. */
    wind: Wind;
    /** Metres per short side of the canvas. */
    metres: number;
    /** The settle time, seconds (default 2). */
    settle?: number;
};
/** The sea's index of refraction in the report (plain data): the 1.33 `materials.water({ body })` sets its f0 from (materials/water.ts, `pkF0(1.33)`). */
export declare const OCEAN_IOR = 1.33;
export declare function ocean(opts: OceanOptions): Field;
