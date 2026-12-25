import type { Ramp, Vec3 } from "../palette.ts";
/** A surround as a law sees it: its id and its declared props (`__paint.lights()`). */
export type SurroundInfo = {
    id: string;
    props: Record<string, unknown>;
};
/**
 * A surround's radiance as a function of the sheet point `p` (short-side units, the sheet's frame) and a unit direction
 * `dir`, from the page's ramp and the world's up: the TS twin of GLSL `pkSurroundAt`, dispatching on the light's id to
 * the surround's own twin (sky.ts `skyRadiance`, studio.ts `studioRadiance`). The colours are resolved once, so a law
 * can call it per pixel. `dir` is unit length, as the GLSL's is: the sky reads its cosine to up as dot(dir, up) without
 * dividing by the length, so a law that passes the same unit vector reads the sky bit for bit as before. Throws on a
 * light that is not a surround the kit knows.
 */
export declare function surroundOf(light: SurroundInfo, ramp: Ramp, up: Vec3): (p: Vec3, dir: Vec3) => Vec3;
/** A surround's radiance seen from sheet point `p` along the unit direction `dir` (`surroundOf`, called once). */
export declare function surroundAt(light: SurroundInfo, ramp: Ramp, up: Vec3, p: Vec3, dir: Vec3): Vec3;
/**
 * A surround's brightest direction and its light (lights/surround.ts `pkSurroundBright`; ruling 4 of Phase 4 Task 32),
 * from the page's ramp and up: sky.ts `skyBright` or studio.ts `studioBright`. Foil's grating share reads it as a light.
 */
export declare function surroundBright(light: SurroundInfo, ramp: Ramp, up: Vec3): {
    dir: Vec3;
    light: Vec3;
};
