import { type Pointer, type PointerStop, type Tilt } from "./pointer.ts";
import { type Surface } from "./surface.ts";
/**
 * The drawing's size: the buffer (`w`, `h`), its corner in the target (`x`, `y`: the host's rect; 0 on a canvas), the
 * CSS box (`cssW`, `cssH`), the sheet (`sw`, `sh`), and the pixel ratio before (`raw`) and after the cap (`dpr`).
 */
export type Size = {
    raw: number;
    dpr: number;
    cssW: number;
    cssH: number;
    w: number;
    h: number;
    sw: number;
    sh: number;
    x: number;
    y: number;
};
/**
 * What a paint draws on: a canvas of its own (standalone, `canvasMount`) or a host's box of its target (host mode,
 * `hostMount`). The core in `paint` reads the size, the pointer events and the pointer path's frame only through this.
 */
export type Mount = {
    /** The size now; `sheetScale` sizes the sheet from the buffer. */
    measure(sheetScale: number): Size;
    /** Makes the drawing buffer this size: a canvas's width and height. A host's buffer is the host's. */
    applySize(size: Pick<Size, "w" | "h">): void;
    /** Calls `onResize` when the size may have changed. Returns the unsubscribe. */
    watch(onResize: () => void): () => void;
    /** Feeds the engine pointer and the tilt from the page's pointer events. Returns the unsubscribe. */
    listen(pointer: Pointer, tilt: Tilt): () => void;
    /** A path in viewport fractions (the hook's `setPointerPath`) as fractions of the drawing. */
    toCanvas(path: readonly PointerStop[]): PointerStop[];
    /** Where the drawing is on the page (surface.ts): the canvas standalone; the host's surface, or null, in host mode. */
    surface: Surface | null;
};
/** The standalone mount: the canvas's CSS box at the capped pixel ratio, watched by a ResizeObserver and the ratio's query. */
export declare function canvasMount(canvas: HTMLCanvasElement, maxDpr: number): Mount;
