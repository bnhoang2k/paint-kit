import { type PageHandle } from "../harness.ts";
/** The sheet's channels at its full resolution, rows top down. `dir` only where a field writes it. */
export type SheetGrid = {
    w: number;
    h: number;
    slot: number[];
    coverage: number[];
    ink: number[];
    height: number[];
    param: number[];
    dir?: [number, number][];
};
/** The page expression that reads the whole sheet at its own size. A law that reduces the sheet in the page starts from it. */
export declare const SHEET_READ = "(() => { const s = (window.__paint.info?.() ?? window.__paint.stats()); return { ...__paint.sheetRegion(0, 0, innerWidth, innerHeight), w: s.sheetW, h: s.sheetH }; })()";
/** The whole sheet as drawn now. */
export declare const readSheet: (h: Pick<PageHandle, "hookPacked">) => Promise<SheetGrid>;
/** The sheet texel under pixel `p` of a frame `fw` x `fh`, the ortho way (one to one; a camera maps its own, view.ts). */
export declare const texelOf: (t: {
    w: number;
    h: number;
}, p: number, fw: number, fh: number) => number;
/** Whether texel `t` has no printed ink. Ink is print, not the material: it must not count as the material's gloss or colour. */
export declare const uninked: (g: Pick<SheetGrid, "ink">, t: number) => boolean;
/** Whether texel `t` is the bare material: covered to at least `full` (an edge mixes the ground in) and without ink. */
export declare const isBare: (g: Pick<SheetGrid, "ink" | "coverage">, t: number, full: number) => boolean;
/** The material slot at texel `t`. */
export declare const slotOf: (g: Pick<SheetGrid, "slot">, t: number) => number;
