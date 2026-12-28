export declare const GRAVITY = 9.81;
/** `speed` is the wind 10 m above the sea, m/s, `WIND_SPEED.least` to `.most`; `heading` radians from +x toward +y, the way the waves travel. */
export type Wind = {
    speed: number;
    heading: number;
};
/**
 * The wind speeds the sea is made for, m/s: the winds Cox and Munk measured the slopes in (`slopeVariance`). In more wind a real sea
 * breaks and foams, which this one does not.
 */
export declare const WIND_SPEED: {
    readonly least: 1;
    readonly most: 14;
};
/**
 * The slope variance of a clean sea under a wind, both axes together: 0.003 + 0.00508 U. Source: C. Cox and W. Munk, "Measurement
 * of the Roughness of the Sea Surface from Photographs of the Sun's Glitter", J. Opt. Soc. Am. 44 (1954): along the wind
 * 0.00316 U, across it 0.003 + 0.00192 U.
 */
export declare const slopeVariance: (speed: number) => number;
/** Deep-water dispersion (eq. 31): the angular frequency, rad/s, of a wave vector k (rad/m). */
export declare function omega(k: [number, number]): number;
