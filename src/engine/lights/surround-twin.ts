// The surround's TS twin (Phase 4 Task 31): a surround's radiance read from the page's tokens, dispatching on the light's id
// to the surround's own twin (sky.ts `skyRadiance`, studio.ts `studioRadiance`), so a law can predict the reflection
// without the engine. Split from lights/surround.ts (the shared GLSL) so that file imports neither sky.ts nor studio.ts:
// both of those import its GLSL, and a cycle through it crashed on a module-level constant once.
import type { Ramp, Vec3 } from "../palette.ts";
import { artistColours, artistGather, artistRadiance, type ArtistSkyOptions } from "./artist-sky.ts";
import { skyBright, skyColours, skyRadiance } from "./sky.ts";
import { studioBright, studioColours, studioRadiance, type StudioOptions } from "./studio.ts";

/** A surround as a law sees it: its id and its declared props (`__paint.lights()`). */
export type SurroundInfo = { id: string; props: Record<string, unknown> };

/**
 * A surround's radiance as a function of the sheet point `p` (short-side units, the sheet's frame) and a unit direction
 * `dir`, from the page's ramp and the world's up: the TS twin of GLSL `pkSurroundAt`, dispatching on the light's id to
 * the surround's own twin (sky.ts `skyRadiance`, studio.ts `studioRadiance`). The colours are resolved once, so a law
 * can call it per pixel. `dir` is unit length, as the GLSL's is: the sky reads its cosine to up as dot(dir, up) without
 * dividing by the length, so a law that passes the same unit vector reads the sky bit for bit as before. Throws on a
 * light that is not a surround the kit knows.
 */
export function surroundOf(light: SurroundInfo, ramp: Ramp, up: Vec3): (p: Vec3, dir: Vec3) => Vec3 {
  if (light.id === "sky") {
    const pr = light.props;
    const z = skyColours({ level: Number(pr["level"]), zenith: Number(pr["zenith"]), horizon: Number(pr["horizon"]) }, ramp);
    return (_p, dir) => skyRadiance(z.zenith, z.horizon, dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2]);
  }
  if (light.id === "studio") {
    const room = studioColours(light.props as unknown as StudioOptions, ramp);
    return (p, dir) => studioRadiance(room, up, p, dir);
  }
  if (light.id === "artistSky") {
    const o = light.props as unknown as Required<ArtistSkyOptions>;
    const c = artistColours(o, ramp);
    return (_p, dir) => artistRadiance(c, o.shape, o.sun, up, o.below, dir);
  }
  throw new Error(`paint-kit: surroundAt reads lights.sky, lights.studio and lights.artistSky, got ${light.id}`);
}

/** A surround's radiance seen from sheet point `p` along the unit direction `dir` (`surroundOf`, called once). */
export function surroundAt(light: SurroundInfo, ramp: Ramp, up: Vec3, p: Vec3, dir: Vec3): Vec3 {
  return surroundOf(light, ramp, up)(p, dir);
}

/**
 * A surround's brightest direction and its light (lights/surround.ts `pkSurroundBright`; ruling 4 of Phase 4 Task 32),
 * from the page's ramp and up: sky.ts `skyBright` or studio.ts `studioBright`. Foil's grating share reads it as a light.
 */
export function surroundBright(light: SurroundInfo, ramp: Ramp, up: Vec3): { dir: Vec3; light: Vec3 } {
  if (light.id === "sky") {
    const pr = light.props;
    const z = skyColours({ level: Number(pr["level"]), zenith: Number(pr["zenith"]), horizon: Number(pr["horizon"]) }, ramp);
    return skyBright(z.zenith, z.horizon, up);
  }
  if (light.id === "studio") return studioBright(studioColours(light.props as unknown as StudioOptions, ramp), up);
  if (light.id === "artistSky") {
    const o = light.props as unknown as Required<ArtistSkyOptions>;
    const g = artistGather(artistColours(o, ramp), o.shape, o.sun, up, o.below, [...up] as Vec3);
    return { dir: [...up] as Vec3, light: g.map((v) => Math.PI * v) as Vec3 };
  }
  throw new Error(`paint-kit: surroundBright reads lights.sky, lights.studio and lights.artistSky, got ${light.id}`);
}
