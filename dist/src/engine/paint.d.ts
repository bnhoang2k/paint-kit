import type { HostDraw, HostPainter, PaintHost, PaintOptions, Painter } from "./types.ts";
export declare const MAX_DPR = 1.5;
/** A host whose `gl` is not a WebGL2 context. */
export declare const HOST_NEEDS_WEBGL2 = "paint-kit: PaintHost.gl must be a WebGL2 context";
export declare function paint(canvas: HTMLCanvasElement, opts: PaintOptions): Painter;
export declare function paint(host: PaintHost, opts: PaintOptions): HostPainter;
/**
 * `paint` for a host, with the shaders built beside the page (background.ts): a browser may take a second to build them
 * the first time a visitor comes, and `paint` with its first `draw` holds the page for all of it. The promise gives the
 * painter once everything the first draw needs is built, and nothing is drawn before that. Pass the first draw's options
 * as `d`: a camera takes other shaders than the view straight down. It rejects with the error `paint` or that draw would
 * throw, and leaves nothing behind.
 */
export declare function prepare(host: PaintHost, opts: PaintOptions, d?: HostDraw): Promise<HostPainter>;
