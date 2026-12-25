// The relief law's reading of a picture material (Phase 5 Task 4 fix round 1, as laws/sea-slope.ts reads a sea). A picture's
// bumps live in its normal picture, not in the sheet's height map, so a page on a flat sheet reads a height range of 0 and the
// relief law's floor (`relight.minRelief`) would fail it whatever its normal picture holds. A page with a `picture` material
// reads the material's own slope instead: the export pass's normal picture (`__paint.exportMaps`, the material's `m.n` before
// the tilt) at `PICTURE_RELIEF.size` texels a side, as the root-mean-square slope sqrt(mean of (nx^2 + ny^2) / nz^2), no
// unit (metres of height per metre, as the sea's). Over `relight.minPictureSlope` the picture has relief; the rest of the
// verdict (the frame change, the raw floor) is unchanged.
import type { Ctx } from "./ctx.ts";

/** The export size the slope is read at: 32 x 32 texels, a read of the whole tile (the pictures are 64 x 64 or larger; builder: a coarse grid is enough for an rms). */
export const PICTURE_RELIEF = { size: 32 } as const;

/** The rms slope of an RGBA normal picture (xyz in -1..1, rows of 4). NaN for none. */
export function rmsTilt(normal: ArrayLike<number>): number {
  const n = Math.floor(normal.length / 4);
  if (!n) return NaN;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [normal[i * 4]!, normal[i * 4 + 1]!, Math.max(normal[i * 4 + 2]!, 1e-3)];
    sum += (x * x + y * y) / (z * z);
  }
  return Math.sqrt(sum / n);
}

/**
 * The page's picture relief: the rms slope, `null` when the page has a picture material the export cannot read (no float
 * render targets, or a field that does not repeat without `exportRepeat: false`), `undefined` when it has none.
 */
export async function readPictureSlope(c: Ctx): Promise<number | null | undefined> {
  const mats = await c.h.hook<{ id: string }[]>("__paint.materials()");
  if (!mats.some((m) => m.id === "picture")) return undefined;
  try {
    const normal = await c.h.hookPacked<number[]>(`Array.from(__paint.exportMaps(${PICTURE_RELIEF.size}).normal)`);
    return rmsTilt(normal);
  } catch {
    return null;
  }
}
