// What a paint draws on, standalone: the canvas mount (its CSS box at the capped pixel ratio, its resize and
// pixel-ratio watch, its pointer and tilt listeners), and the `Mount` seam the core in paint.ts reads. Host mode's
// mount is host.ts `hostMount`.
import { listenPointer, listenTilt, viewportToCanvas } from "./pointer.js";
import { canvasSurface } from "./surface.js";
/** Calls `onChange` when `devicePixelRatio` changes (zoom, a move to another screen). Returns the unsubscribe. */
function watchPixelRatio(onChange) {
    let mq = null;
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
/** The standalone mount: the canvas's CSS box at the capped pixel ratio, watched by a ResizeObserver and the ratio's query. */
export function canvasMount(canvas, maxDpr) {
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
