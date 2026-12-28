// The one reader of the sheet under a frame: which texel a pixel shows, and whether that texel is the bare material. A law
// asks these questions here and never writes its own formula, so what counts as ink, an edge or a slot is decided once.
import { PAINT_INFO, type PageHandle } from "../harness.ts";

/** The sheet's channels at its full resolution, rows top down. `dir` only where a field writes it. */
export type SheetGrid = { w: number; h: number; slot: number[]; coverage: number[]; ink: number[]; height: number[]; param: number[]; dir?: [number, number][] };

/** The page expression that reads the whole sheet at its own size. A law that reduces the sheet in the page starts from it. */
export const SHEET_READ = `(() => { const s = ${PAINT_INFO}; return { ...__paint.sheetRegion(0, 0, innerWidth, innerHeight), w: s.sheetW, h: s.sheetH }; })()`;

/** The whole sheet as drawn now. */
export const readSheet = (h: Pick<PageHandle, "hookPacked">): Promise<SheetGrid> => h.hookPacked<SheetGrid>(SHEET_READ);

/** The sheet texel under pixel `p` of a frame `fw` x `fh`, the ortho way (one to one; a camera maps its own, view.ts). */
export const texelOf = (t: { w: number; h: number }, p: number, fw: number, fh: number): number =>
  Math.floor((Math.floor(p / fw) * t.h) / fh) * t.w + Math.floor(((p % fw) * t.w) / fw);

/** Whether texel `t` has no printed ink. Ink is print, not the material: it must not count as the material's gloss or colour. */
export const uninked = (g: Pick<SheetGrid, "ink">, t: number): boolean => !(g.ink[t]! > 0);

/** Whether texel `t` is the bare material: covered to at least `full` (an edge mixes the ground in) and without ink. */
export const isBare = (g: Pick<SheetGrid, "ink" | "coverage">, t: number, full: number): boolean => g.coverage[t]! >= full && uninked(g, t);

/** The material slot at texel `t`. */
export const slotOf = (g: Pick<SheetGrid, "slot">, t: number): number => Math.round(g.slot[t]!);
