// Two readings the foil and the film law share, as each of them has a colour that must turn with the surface and stand
// still with the clock: how much a tilt changes the colour, and how much one second does where the sheet held.
import type { Rgba } from "../harness.ts";
import { type Ctx, MIN_SET_PX, RELIGHT_T, restore, shot } from "./ctx.ts";
import { HELD_REACH, meanAbsDiffIn, pointChromaShift, sheetHeld } from "./sample.ts";
import { SHEET_READ, texelOf } from "./surface.ts";

/**
 * Runs `f` with the surface held at tilt [0, 0], then hands the tilt back to the pointer. `max` is the page's largest
 * tilt in degrees (`__paint.tiltOptions()`), 0 on a page that does not tilt, which is left alone.
 */
export async function heldFlat<T>(c: Ctx, f: (max: number) => Promise<T>): Promise<T> {
  const max = (await c.h.hook<{ max: number } | null>("__paint.tiltOptions()"))?.max ?? 0;
  if (!(max > 0)) return f(0);
  await c.h.hook("__paint.setTilt([0, 0])");
  try {
    return await f(max);
  } finally {
    await c.h.hook("__paint.setTilt(null)");
  }
}

/** The colour change per point (`pointChromaShift`, over `keep`) between tilt [0, 0] and half of `max` about the vertical axis, nothing else moved; null when the page does not tilt. */
export async function tiltShift(c: Ctx, max: number, keep: (p: number) => boolean): Promise<number | null> {
  if (!(max > 0)) return null;
  const flat = await shot(c);
  await c.h.hook(`__paint.setTilt([${max / 2}, 0])`);
  const tipped = await shot(c);
  await c.h.hook("__paint.setTilt([0, 0])");
  return pointChromaShift(flat, tipped, keep);
}

/**
 * The clock: one second on, nothing moved. The lights are held at their place at t (`restore` sets the props
 * `__paint.lights()` read at t, so a light whose place is a function of time stands still); a light through water draws
 * its caustic from the clock in its own shader, so it is read through still water (caustic 0). The sheet is read at t and
 * again at t + 1, and only the pixels of `keep` where it held are compared: `time` is their mean change (null when fewer
 * than MIN_SET_PX held), `still` their share of `keep`, `stillPx` their count. `tex` is the sheet's size in texels, as the law read it.
 */
export async function clockChange(c: Ctx, tex: { w: number; h: number }, keep: (p: number) => boolean): Promise<{ time: number | null; still: number; stillPx: number }> {
  for (const [j, l] of c.lights.entries()) if (l.id === "throughWater") await c.h.hook(`__paint.setLight(${j}, { caustic: 0 })`);
  const now: Rgba = await shot(c);
  // void: keep the sheet in the page; the assignment's value would otherwise be serialised back to Node and dropped.
  await c.h.hook(`void (window.__pkHeldSheet = ${SHEET_READ})`);
  const t0 = c.t ?? RELIGHT_T;
  await c.h.hook(`__paint.setTime(${t0 + 1})`);
  const later = await shot(c);
  const held = await c.h.hookPacked<number[]>(`(${sheetHeld.toString()})(window.__pkHeldSheet, ${SHEET_READ}, ${tex.w}, ${tex.h}, ${HELD_REACH})`);
  await c.h.hook("delete window.__pkHeldSheet");
  await c.h.hook(`__paint.setTime(${t0})`);
  await restore(c);
  let kept = 0;
  let still = 0;
  const holds = new Uint8Array(now.w * now.h);
  for (let p = 0; p < holds.length; p++) {
    if (!keep(p)) continue;
    kept++;
    if (held[texelOf(tex, p, now.w, now.h)] === 1) (holds[p] = 1), still++;
  }
  return { time: still >= MIN_SET_PX ? meanAbsDiffIn(now, later, (p) => holds[p] === 1) : null, still: kept ? still / kept : 0, stillPx: still };
}
