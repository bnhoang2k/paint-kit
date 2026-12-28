// What a paint draws on, standalone: the canvas mount (its CSS box at the capped pixel ratio, its resize and
// pixel-ratio watch, its pointer and tilt listeners), and the `Mount` seam the core in paint.ts reads. Host mode's
// mount is host.ts `hostMount`.
import { listenPointer, listenTilt, viewportToCanvas, type Pointer, type PointerStop, type Tilt } from "./pointer.ts";
import { canvasSurface, type Surface } from "./surface.ts";

/** Calls `onChange` when `devicePixelRatio` changes (zoom, a move to another screen). Returns the unsubscribe. */
function watchPixelRatio(onChange: () => void): () => void {
  let mq: MediaQueryList | null = null;
  const arm = () => {
    mq?.removeEventListener("change", fire);
    mq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mq.addEventListener("change", fire);
  };
  function fire() {
    arm();
    onChange();
  }
  arm();
  return () => mq?.removeEventListener("change", fire);
}

/**
 * The drawing's size: the buffer (`w`, `h`), its corner in the target (`x`, `y`: the host's rect; 0 on a canvas), the
 * CSS box (`cssW`, `cssH`), the sheet (`sw`, `sh`), and the pixel ratio before (`raw`) and after the cap (`dpr`).
 */
export type Size = { raw: number; dpr: number; cssW: number; cssH: number; w: number; h: number; sw: number; sh: number; x: number; y: number };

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
export function canvasMount(canvas: HTMLCanvasElement, maxDpr: number): Mount {
  const surface = canvasSurface(canvas);
  return {
    surface,
    measure(sheetScale) {
      const raw = window.devicePixelRatio || 1;
      const dpr = Math.min(raw, maxDpr);
      const cssW = Math.max(1, canvas.clientWidth);
      const cssH = Math.max(1, canvas.clientHeight);
      return {
        raw,
        dpr,
        cssW,
        cssH,
        w: Math.max(1, Math.round(cssW * dpr)),
        h: Math.max(1, Math.round(cssH * dpr)),
        sw: Math.max(1, Math.round(cssW * dpr * sheetScale)),
        sh: Math.max(1, Math.round(cssH * dpr * sheetScale)),
        x: 0,
        y: 0,
      };
    },
    applySize(size) {
      canvas.width = size.w;
      canvas.height = size.h;
    },
    watch(onResize) {
      const ro = new ResizeObserver(() => onResize());
      ro.observe(canvas);
      // A pixel-ratio change alone leaves the CSS box as it was, so the ResizeObserver does not fire.
      const unwatchDpr = watchPixelRatio(onResize);
      return () => {
        ro.disconnect();
        unwatchDpr();
      };
    },
    listen(pointer, tilt) {
      const unlistenPointer = listenPointer(surface, pointer);
      const unlistenTilt = listenTilt(surface, tilt);
      return () => {
        unlistenPointer();
        unlistenTilt();
      };
    },
    toCanvas: (path) => viewportToCanvas(path, surface),
  };
}
