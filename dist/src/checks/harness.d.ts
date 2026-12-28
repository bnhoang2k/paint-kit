import type { Page } from "playwright";
export declare const PLAYWRIGHT_MISSING = "paint-kit needs Playwright's Chromium. Install it with: pnpm add -D playwright && pnpm exec playwright install chromium";
/** Playwright, or null when it cannot be imported. Never throws. */
export declare function playwrightOrNull(): Promise<typeof import("playwright") | null>;
export type OpenOpts = {
    seed?: number;
    t?: number;
    detail?: number;
    reduced?: boolean;
    webgl?: boolean;
    width?: number;
    height?: number;
    dark?: boolean;
    /** Device scale factor (default 2). */
    dpr?: number;
    /** Installed before navigation, so it runs before any page script. */
    initScript?: string;
    /**
     * Holds the page for a law, and puts its redraws off until a read or a shot needs the frame (`PaintHook.hold`, `defer`): no pointer event reaches the page's own listeners from the start, and once
     * the paint is ready the page's own `Painter.set` does nothing. Without it a stray pointer event (headless Chromium sends
     * one at 0, 0 now and then) lets a page that follows the pointer move its light back after a law moved it.
     */
    hold?: boolean;
    /**
     * Whether the page paints, when the caller knows. True: its hook may come late (a page that waits for a font or a picture
     * before it paints, on a busy machine), so it is waited for `HOOK_WAIT_MS`. False: it is not looked for. Unset, a page
     * that has no hook a second after its load is taken for one that does not paint.
     */
    paints?: boolean;
    /** Max wait for `window.__paint.ready` on a paint page, in ms (default 60000). */
    readyTimeout?: number;
};
export type Rgba = {
    w: number;
    h: number;
    data: Uint8ClampedArray;
};
export type PageHandle = {
    page: Page;
    /** The url it was opened by, its query included. To open the same page again use this, not `page.url()`: a planted fault's page is the live one with a switch on (fault-page.ts). */
    url: string;
    errors: string[];
    /** Console warnings from page load on. */
    warnings: string[];
    /** The page's pixels, or those of a `clip` of it, with every change the hook made drawn. `name` also writes the PNG to out/. */
    shot(name?: string, clip?: Clip): Promise<Rgba>;
    hook<T>(expr: string): Promise<T>;
    /**
     * `hook` for a big result, such as a full-view `__paint.sheetRegion` grid. The page packs each long all-number array
     * (and each long array of equal-length number tuples, such as `dir`) into its bytes in base64, and Node rebuilds the
     * same plain arrays, every value equal by `Object.is` (-0, NaN and the infinities included; `src/checks/packed.ts`).
     * `expr` must be one expression. A full-view grid comes back in about 0.5 s, against 11-50 s through `hook`.
     */
    hookPacked<T>(expr: string): Promise<T>;
    /**
     * The hook's linear read (`__paint.linear`): the shade pass drawn once in linear output, a region in CSS px read back
     * as float RGBA (premultiplied), rows top to bottom. Rejects with the hook's error where there are no float targets.
     */
    linear(x: number, y: number, w: number, h: number): Promise<{
        w: number;
        h: number;
        data: Float32Array;
    }>;
    /**
     * The same linear read as each pixel's Rec. 709 luminance (0.2126 R + 0.7152 G + 0.0722 B, in float64, stored as
     * float32), worked out in the page, rows top to bottom. A whole-frame read sends half the bytes `linear` does, so a law
     * that needs luminance only reads it here.
     * float32 keeps 24 bits, far under the RGBA16F target's 11. Rejects with the hook's error, as `linear` does.
     */
    linearLuminance(x: number, y: number, w: number, h: number): Promise<{
        w: number;
        h: number;
        y: Float32Array;
    }>;
    close(): Promise<void>;
};
/** Which GL the browser draws with: SwiftShader (the default, what every threshold was measured on) or the machine's GPU. */
export type GlMode = "swiftshader" | "metal";
/** The GL mode a name picks. Undefined or empty is the default; any name but `swiftshader` and `metal` throws. */
export declare function parseGlMode(v: string | undefined): GlMode;
/** Sets the GL mode for browsers launched from now on (the CLI's `--gl`). A browser already open keeps its own. */
export declare function setGlMode(mode: GlMode | undefined): void;
/** The GL mode in force: `setGlMode`'s, else the PK_GL environment variable, else SwiftShader. */
export declare function glMode(): GlMode;
/** The line a preview run prints first, and the verdict word it ends with. */
export declare const PREVIEW_LINE = "preview: metal GL, thresholds were measured on SwiftShader; this is not a pass";
export declare const PREVIEW_VERDICT = "preview";
/** The Chromium arguments for a browser with or without WebGL, in a GL mode. The default mode's are unchanged. */
export declare function launchArgs(webgl: boolean, mode?: GlMode): string[];
/** Decodes an 8-bit RGB or RGBA, non-interlaced PNG into RGBA. */
export declare function decodePng(buf: Buffer): Rgba;
/**
 * The painter's own numbers, as a page expression: `__paint.info()`, which draws nothing. An engine copy from before it has
 * only `stats()`, which holds the same numbers and draws the frame to read its percentiles.
 */
export declare const PAINT_INFO = "(window.__paint.info?.() ?? window.__paint.stats())";
/** A part of the viewport, in CSS px. */
export type Clip = {
    x: number;
    y: number;
    width: number;
    height: number;
};
/**
 * Screenshots of `page`'s viewport, or of a `clip` of it: PNG with Chromium's light compression (`optimizeForSpeed`), which
 * `page.screenshot` cannot ask for. At device ratio 1 the pixels are `page.screenshot`'s, bit for bit
 * (test/pages/flash.test.ts compares them); only the file is bigger. On bar 12 a frame takes about 180 ms, against
 * 262 ms. Like `page.screenshot` it waits for the page's fonts; unlike it, it does not hide a text caret.
 * The session is given the page's own device ratio: without it Chromium answers at ratio 1, whatever Playwright set. A
 * picture that is not the asked size in device pixels throws, so no check reads one.
 */
export declare function fastShooter(page: Page): Promise<(clip?: Clip) => Promise<Buffer>>;
/** Closes the shared browsers, each on its own. The next `openPage` starts new ones. */
export declare function closeBrowsers(): Promise<void>;
/** Stops every pointer event before the page's own listeners: a capturing listener on window, added before any page script. */
export declare const NO_POINTER = "for (const type of [\"pointermove\", \"pointerrawupdate\", \"pointerover\", \"pointerenter\", \"pointerdown\", \"pointerup\", \"pointerout\", \"pointerleave\", \"mousemove\", \"mouseover\", \"mouseenter\", \"mousedown\", \"mouseup\", \"mouseout\", \"mouseleave\"])\n  window.addEventListener(type, (e) => e.stopImmediatePropagation(), true);";
/** Opens `url` in headless Chromium. Only the params given are appended to the URL. */
export declare function openPage(url: string, opts?: OpenOpts): Promise<PageHandle>;
