export declare const GRAVITY = 9.81;
export type Wind = {
    speed: number;
    heading: number;
};
/** Deep-water dispersion (eq. 31): the angular frequency, rad/s, of a wave vector k (rad/m). */
export declare function omega(k: [number, number]): number;
