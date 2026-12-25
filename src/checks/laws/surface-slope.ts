// The relief law's reading of a swatch: the slope of the surface's own normal, which is what light sees. The height of the
// sheet is not: cloth, plaster and wool stand 0.0032 to 0.0034 short sides high, a hair over the height floor, with slopes of
// 0.04 to 0.6, while a sanded board stands 0.0003 high with a slope of 0.023. Each material whose height was too small for the
// floor used to need its own way out of the law; the slope needs none.
// Read from the export pass (`__paint.exportMaps`: the material's normal before the tilt, float, so no 8-bit rounding), as the
// root-mean-square slope laws/picture-slope.ts defines, at `SURFACE_SLOPE.size` texels a side. The size is part of the reading: a
// pore or a fibre is seen only at a scale that holds it, and 640 is the size a swatch is viewed at.
import type { Ctx } from "./ctx.ts";
import { rmsTilt } from "./picture-slope.ts";

export const SURFACE_SLOPE = { size: 640 } as const;

/** The surface's rms slope; null when the page cannot export it (no float render targets); undefined for a picture material, which has a reading of its own. */
export async function readSurfaceSlope(c: Pick<Ctx, "h">): Promise<number | null | undefined> {
  if ((await c.h.hook<{ id: string }[]>("__paint.materials()")).some((m) => m.id === "picture")) return undefined;
  try {
    return rmsTilt(await c.h.hookPacked<number[]>(`Array.from(__paint.exportMaps(${SURFACE_SLOPE.size}).normal)`));
  } catch {
    return null;
  }
}
