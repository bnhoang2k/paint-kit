import type { PageHandle, Rgba } from "./harness.ts";
import { type Check, type CheckOpts, type Target } from "./types.ts";
export declare const LEVELS: readonly [0, 0.5, 1];
/** Energy of (luminance minus its 4 px blur) over the energy of luminance about its mean; 0 for a flat frame. */
export declare function highFrequencyShare(f: Rgba): number;
/** The close view a colour-led page with a physical size is read at: the page's open size and the centre crop read from it. */
export type CloseView = {
    mmPerPx: number;
    width: number;
    height: number;
    clip: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
};
/**
 * The mm per pixel a swatch is read at (the rule in the header): min(the default view's mm per px, max(scaleMm / scalePx, tile mm / maxPx)).
 * Pure, for unit tests.
 */
export declare function closeMmPerPx(tileMetres: number, scaleMm: number, viewShortPx: number, scalePx: number, maxPx: number): number;
/**
 * The close view for a target: null when it declares no dial-structure size (`target.swatch.tile.detailScaleMm`), or when the rule's mm
 * per px is not finer than its default view. The default ortho camera frames one tile on the view's short side, so the short side
 * opens at round(tile mm / mm per px) and the long side with it; the crop is the page's own view size, centred. Pure, for unit tests.
 */
export declare function closeViewOf(target: Target, scalePx: number, maxPx: number): CloseView | null;
/**
 * The high-frequency share at one dial level, read as this check reads it: frozen at t 2, text hidden, all ink off (a
 * colour-led page: text ink off, picture ink on, and at the close view when it has a physical size),
 * the whole finish off (grain 0, halftone screen hidden). `null` when the page has no hook. scripts/measure.mjs reads its detail cells through this too.
 */
export declare function shareAt(target: Target, opts: CheckOpts, detail: number, dark: boolean): Promise<number | null>;
/** The view hooks a page's detail read turns on beyond the finish being off: the albedo view for a colour-led page, whatever view it is read at. Pure, for unit tests. */
export declare function readHooks(colourLed: readonly string[] | null): string[];
/** The reason a colour-led swatch with a physical size and no declared dial-structure size fails detail. Exported so the fault row pins it. */
export declare const NO_SCALE_REASON = "colour-led swatch declares no detail scale";
/**
 * The page's own code reads the `?detail=` query (a `.get("detail")` call in its HTML or in a .js / .mjs file beside it):
 * the value may reach something at start that `__paint.setDetail` does not, so such a page is opened fresh at each level, as
 * the check always did. Every other page is opened once per scheme and its dial set in place (`readShares`), which the page
 * test test/pages/detail-reuse.test.ts holds pixel-equal to a fresh open for every bar. Pure over the files, for unit tests.
 * Its limit: it is a text match, so a page that reads the query from a script in another folder, or by another route
 * (Object.fromEntries of the params, a split of location.search), is not caught and takes the reuse path.
 */
export declare const DETAIL_QUERY: RegExp;
export declare function readsDetailQuery(target: Target): boolean;
export type Prepared = {
    colourLed: string[] | null;
    grain: number;
    screen: boolean;
};
/**
 * Sets an open page up for the share read: text hidden, ink off (a colour-led page: text ink only), the finish off (grain 0,
 * halftone screen hidden), and the albedo view for a colour-led page. Null when the page has no hook. Returns what `restoreRead`
 * needs to put the page back as it opened.
 */
export declare function prepareRead(h: PageHandle): Promise<Prepared | null>;
/**
 * Undoes `prepareRead` and sets the dial to `detail`, so relight can read the page as a fresh open at that detail. The dial is
 * set last: its refresh draws the fields again from the seed (a frozen page replays every tick), with the ink and finish
 * as opened. Every setter here only flips a flag or the grain; the CSS that hides the text stays (relight hides it too).
 */
export declare function restoreRead(h: PageHandle, p: Prepared, detail: number): Promise<void>;
/** The frame the share is read from: the whole page, or at the close view its centre crop (after checking the sheet drew at the open size). */
export declare function frameOf(h: PageHandle, close: CloseView | null): Promise<Rgba>;
export declare const check: Check;
