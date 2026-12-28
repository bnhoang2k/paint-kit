// detail: the detail dial reaches the surface. The page is rendered frozen at detail 0, 0.5 and 1 (same seed, t 2,
// text hidden, ink off, the checks' standard view). For each frame, the high-frequency share is the energy of its luminance
// minus its 4 px box blur (a 9 px window), over the energy of its luminance about its mean (a flat frame has no
// structure to share). The share must rise strictly from 0 to 0.5 to 1, and its relative rise from 0 to 1,
// (share(1) - share(0)) / share(0), must be at least `detail.minRise`. Relative, because a smooth page has a
// small share at every detail (lights.html 0.006) and a textured one a large share (cloth.html 0.57); a dial
// wired to nothing rises by exactly 0 on either.
//
// The frames are read with the finish grain off (`__paint.setGrain(0)`, as relight and banding-grain read theirs).
// The grain does not depend on the dial, so it is not the dial's to score, and it is most of the fine energy at
// detail 0 (97 to 99% on the kit's test pages, Phase 2 Task 2c findings): on a dark frame, which has 3 to 14 times
// less total energy than the light one, it set a share baseline high enough to swamp the dial's real gain, and the
// rise read negative on pages whose paint does gain fine structure. With it off, the share is the paint's own.
// It cannot go under the finish's always-on half-level dither (the output's own rounding noise, on at grain 0):
// a page whose paint shows no fine structure reads a share of about 2e-4 at every detail (lights-overhead.html,
// light, seed 1: 1.96e-4 / 1.74e-4 / 2.18e-4, Phase 2 Task 2c fix round 1), and its rise is that noise's.
// The same rule takes the halftone screen off (`__paint.setScreen(false)`, Phase 2 Task 8), so the share reads with
// the whole finish off. The screen is print structure the dial does not drive, like the grain, and it is most of a
// screened frame's fine energy: test/pages/halftone-lit.html read 0.992 / 0.994 / 0.995 (light) with it on, a rise
// of 0.003. On a page with no screen the hook does nothing, so its share is as before. The relight run at detail 0
// below keeps the screen on: the page must take light as it is drawn.
//
// A colour-led page (every material slot sets `Material.colourLed`, colour-led.ts; the owner's decision of 2026-12-04) is
// read with its picture ink ON (text ink still off): its colour carries its look, so the fine colour the dial adds (an oak
// board's pore dashes) is the detail to score, where a relief page's dial shows through lit relief. Every other page is read
// as before, with all ink off. The line says which way the page was read.
//
// Close view (Phase 5 Task 7 fix round 5, the controller's ruling; the rule was written here before any reading): a colour-led
// page with a physical size (a swatch: swatch.json `tile.metres`) was read (the first rule; since Task 9 at the scale of its own dial structure, below) at 0.145 mm per pixel, where
// the cited median oak earlywood vessel (290 um, Hamburg wood atlas) spans 2 px. At the swatch's own view (640 px for a 0.6 m
// tile, 0.94 mm per px) a true-size pore is a third of a pixel, so the dial's colour detail is under the frame's resolution and
// the share reads the rings' lines instead. The page opens with its view scaled so one tile spans round(tile mm / 0.145) px
// (device ratio 1; the default ortho camera frames one tile, so the fields draw at that size), and the frame read is the centre
// crop of the page's own view size, as many pixels as the standard frame. Same limit, `detail.minRise`, and the same strict
// rise. Every other page, colour-led ones with no physical size included, is read at its standard view.
//
// What the close view reads (Phase 5 kit-fix unit, the owner's decision of 2026-12-04: "the detail check counts their colour
// detail"): the material's UNLIT colour picture, not the lit page (`__paint.setAlbedoView(true)`: each pixel is the albedo the
// export pass writes, ink printed, sRGB-encoded, with no light). At the close view the true-size pore dips are lit relief that
// follows the dial on its own, so a lit read could not tell colour detail from relief: the honest oak and the oak with only its
// colour detail frozen read the same (Task 7 round 5: 0.7050 / 0.7889 / 0.8312, rise 0.179, both). A colour-led material's colour
// carries its look, so its colour detail is what the dial must add. A page that is not colour-led, or has no physical size, is
// read exactly as before, lit. Planted faults: detail-wood-dial-dead (the wood with its field's dial pinned at 0.6) and
// detail-wood-colour-flat (the honest wood with only its colour detail frozen at detail 0): each must fail here.
//
// Each swatch is judged at the scale of its own dial structure (Phase 5 Task 9, the owner's ruling of 2026-12-04, written before any
// reading; it replaces the one fixed 0.145 mm per px, which cannot fit both a 1.5 m wall and 0.3 mm pores). A swatch declares in
// swatch.json `tile.detailScaleMm` the SIZE of the finest feature its detail dial adds (for a structure that fills its cell, grain, weave, strokes or sand, that is its period; for a sparse feature much smaller than its cell, such as wood's 0.29 mm pores in 2 mm cells, it is the feature's width), with the source in its
// notes.md. The check reads it at `detailScaleMm / detail.closeScalePx` (4) mm per pixel, so that size spans 4 px. Why 4, not 2: a
// size across 2 px is 0.5 cycles per pixel, Nyquist, and every field's anti-alias fade (structure finer than about 0.35 to 0.5
// cycles per px fades out) removes its own structure there; at 4 px it is 0.25 cycles per pixel, inside the fade's 0.35 start.
// Rule: mm per px = min(default view mm per px, max(detailScaleMm / 4, tile mm / detail.maxSheetPx)): never coarser than the default
// view, never past the largest sheet (8192 px). So wood (0.29 mm pore width: at 2 mm / 4 px = 0.5 mm per px a 0.29 mm pore would be sub-pixel, so wood declares the width) reads at the cap, 0.0732 mm per px; plaster (1 mm) at 0.25 (6000
// px); trim_paint (1.04 mm) at 0.26 (1923 px); 00-plain (10.4 mm) at 2.6, coarser than its default view (0.78 mm per px), so at its
// standard view. A colour-led part keeps the unlit-colour (albedo) read; every other swatch reads the LIT page at that view (centre
// crop, finish grain and screen off, all ink off). Same limit `detail.minRise`, same strict rise. A swatch with no
// `tile.detailScaleMm`, and every bar and test page, is read exactly as before.
//
// `shareAt` is the one share read: scripts/measure.mjs imports it from dist, so the readings behind
// `detail.minRise` are taken the way this check takes them.
//
// Macro relief stays at every detail level, so at detail 0 the page must still pass relight: its laws are run at
// detail 0 and reported in the line. A relight failure at detail 0 fails this check only when relight does not
// also fail at the page's own detail; otherwise it is the relight check's failure to report, not the dial's. Relight that is
// partial at detail 0 makes this check partial by the same rule: only when it passes at the page's own detail.
//
// One open per scheme (a speed change that moves no pixel): the page opens at detail 0 and the dial is set in place
// (`__paint.setDetail(0.5)`, then 1) for the other two shares; then the read's setup is undone and the dial set back to 0
// (`restoreRead`), and relight at detail 0 reads that same page (`relight.checkScheme`'s `page`). The close view is shown on
// that page too (`showClose`): its canvas becomes the centre of the larger picture, so the browser draws only what is read. It
// was a page opened at the larger size until 2026-12-26, which a browser cannot give past about 5760 x 5760: the wood
// (8192 px) and the plaster (6000 px) were read off centre, 1.42 and 1.04 times too large. A page whose own code reads
// `?detail=` (`readsDetailQuery`) is opened fresh at each level. test/pages/detail-reuse.test.ts holds every bar and swatch
// pixel-equal to fresh opens in both read states, and test/pages/close-up.test.ts holds the close view to the larger page.
//
// All of it runs twice, on the page opened in the light and then the dark colour scheme, and relight at detail 0 is
// read in the same scheme as the shares (`relight.checkScheme`). A dial can reach the surface in one palette and
// barely show in the other (bar 06 in dark, Phase 2 Task 1). The line names the failing scheme first
// (`joinSchemes`), and every measured key carries its scheme: `rise.light`, `rise.dark`.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PageHandle, Rgba } from "./harness.ts";
import { hasHook, hideText, open, round, viewOf } from "./frames.ts";
import { boxBlur, luminance } from "./image.ts";
import { colourLedOf } from "./colour-led.ts";
import * as relight from "./relight.ts";
import { threshold } from "./threshold.ts";
import { joinSchemes } from "./combine.ts";
import { SCHEMES, type Check, type CheckOpts, type CheckResult, type Scheme, type SchemePart, type Target } from "./types.ts";

const NAME = "detail";
const T = 2;
const BLUR_RADIUS = 4;
export const LEVELS = [0, 0.5, 1] as const;

const result = (status: CheckResult["status"], line: string, measured: Record<string, number>): CheckResult => ({ name: NAME, status, line: `${NAME}: ${line}`, measured });

/** Energy of (luminance minus its 4 px blur) over the energy of luminance about its mean; 0 for a flat frame. */
export function highFrequencyShare(f: Rgba): number {
  const lum = luminance(f);
  const blur = boxBlur(lum, f.w, f.h, BLUR_RADIUS);
  let mean = 0;
  for (const v of lum) mean += v / lum.length;
  let fine = 0;
  let total = 0;
  for (let i = 0; i < lum.length; i++) {
    fine += (lum[i]! - blur[i]!) ** 2;
    total += (lum[i]! - mean) ** 2;
  }
  return total > 0 ? fine / total : 0;
}

const NO_HOOK = "the page has no window.__paint hook, so its detail cannot be set";
const CLOSE_OLD = "the page's engine has no __paint.closeUp(), so it is older than this kit: run paint-kit init again to refresh the copy";

/** The close view a page with a physical size is read at: the size of the picture, and the centre crop of it that the page's canvas shows. */
export type CloseView = { mmPerPx: number; width: number; height: number; clip: { x: number; y: number; width: number; height: number } };

/**
 * The mm per pixel a swatch is read at (the rule in the header): min(the default view's mm per px, max(scaleMm / scalePx, tile mm / maxPx)).
 * Pure, for unit tests.
 */
export function closeMmPerPx(tileMetres: number, scaleMm: number, viewShortPx: number, scalePx: number, maxPx: number): number {
  const tileMm = tileMetres * 1000;
  return Math.min(tileMm / viewShortPx, Math.max(scaleMm / scalePx, tileMm / maxPx));
}

/**
 * The close view for a target: null when it declares no dial-structure size (`target.swatch.tile.detailScaleMm`), or when the rule's mm
 * per px is not finer than its default view. The default ortho camera frames one tile on the view's short side, so the picture's short
 * side is round(tile mm / mm per px) and the long side goes with it; the crop is the page's own view size, centred. Pure, for unit tests.
 */
export function closeViewOf(target: Target, scalePx: number, maxPx: number): CloseView | null {
  const metres = target.swatch?.tile.metres;
  const scaleMm = target.swatch?.tile.detailScaleMm;
  if (metres === undefined || scaleMm === undefined) return null;
  const view = viewOf(target);
  const short0 = Math.min(view.width, view.height);
  const mmPerPx = closeMmPerPx(metres, scaleMm, short0, scalePx, maxPx);
  const short = Math.round((metres * 1000) / mmPerPx);
  if (short <= short0) return null;
  const scale = short / short0;
  const width = Math.round(view.width * scale);
  const height = Math.round(view.height * scale);
  const clip = { x: Math.round((width - view.width) / 2), y: Math.round((height - view.height) / 2), width: view.width, height: view.height };
  return { mmPerPx: Number(mmPerPx.toPrecision(4)), width, height, clip };
}

/**
 * The high-frequency share at one dial level, read as this check reads it: frozen at t 2, text hidden, all ink off (a
 * colour-led page: text ink off, picture ink on, and at the close view when it has a physical size),
 * the whole finish off (grain 0, halftone screen hidden). `null` when the page has no hook. scripts/measure.mjs reads its detail cells through this too.
 */
export async function shareAt(target: Target, opts: CheckOpts, detail: number, dark: boolean): Promise<number | null> {
  return (await readShare(target, opts, detail, dark, closeFor(target)))?.share ?? null;
}

/** The view hooks a page's detail read turns on beyond the finish being off: the albedo view for a colour-led page, whatever view it is read at. Pure, for unit tests. */
export function readHooks(colourLed: readonly string[] | null): string[] {
  return colourLed ? ["__paint.setAlbedoView(true)"] : [];
}

/** The reason a colour-led swatch with a physical size and no declared dial-structure size fails detail. Exported so the fault row pins it. */
export const NO_SCALE_REASON = "colour-led swatch declares no detail scale";

/** The close view this page is read at, or null: every target with a physical size (`tile.metres`) is read at it, colour-led or not. */
function closeFor(target: Target): CloseView | null {
  return closeViewOf(target, threshold("detail.closeScalePx", target.bar), threshold("detail.maxSheetPx", target.bar));
}

/**
 * The page's own code reads the `?detail=` query (a `.get("detail")` call in its HTML or in a .js / .mjs file beside it):
 * the value may reach something at start that `__paint.setDetail` does not, so such a page is opened fresh at each level, as
 * the check always did. Every other page is opened once per scheme and its dial set in place (`readShares`), which the page
 * test test/pages/detail-reuse.test.ts holds pixel-equal to a fresh open for every bar. Pure over the files, for unit tests.
 * Its limit: it is a text match, so a page that reads the query from a script in another folder, or by another route
 * (Object.fromEntries of the params, a split of location.search), is not caught and takes the reuse path.
 */
export const DETAIL_QUERY = /\.get\(\s*["'`]detail["'`]\s*\)/;
export function readsDetailQuery(target: Target): boolean {
  if (!target.file) return false;
  const dir = path.dirname(target.file);
  const files = [target.file, ...readdirSync(dir).filter((f) => /\.m?js$/.test(f)).map((f) => path.join(dir, f))];
  return files.some((f) => DETAIL_QUERY.test(readFileSync(f, "utf8")));
}

export type Prepared = { colourLed: string[] | null; grain: number; screen: boolean; showText(): Promise<void> };

/**
 * Sets an open page up for the share read: text hidden, ink off (a colour-led page: text ink only), the finish off (grain 0,
 * halftone screen hidden), and the albedo view for a colour-led page. Null when the page has no hook. Returns what `restoreRead`
 * needs to put the page back as it opened.
 */
export async function prepareRead(h: PageHandle): Promise<Prepared | null> {
  if (!(await hasHook(h))) return null;
  const showText = await hideText(h);
  // All ink off: text ink is not paint (text-contrast's floor turns it off too; picture ink, such as halftone
  // dots, is paint there). detail turns picture ink off as well, for its own reason: ink spread softens glyph
  // edges as detail rises, which would lower the share on a page whose frame is mostly text (the paper-mud
  // faults), and dots, which do not change with the dial, could dilute its rise. Not re-measured with dots on.
  // A colour-led page keeps its picture ink (its colour is its look) and hides only the text ink.
  const colourLed = await colourLedOf(h);
  // The grain as opened, put back by `restoreRead` (as relight's laws put theirs back).
  const grain = await h.hook<number>("__paint.grain()");
  // The screen as opened, put back by `restoreRead` like the grain, so relight on a reused page starts where a fresh open does.
  const screen = await h.hook<boolean>("__paint.screen()");
  if (colourLed) await h.hook('__paint.setInk(false, "text")');
  else await h.hook("__paint.setInk(false)");
  await h.hook("__paint.setGrain(0)");
  await h.hook("__paint.setScreen(false)");
  // A colour-led page reads its unlit colour picture at every view (close or standard); any other page reads the lit page.
  for (const hook of readHooks(colourLed)) await h.hook(hook);
  return { colourLed, grain, screen, showText };
}

/**
 * Undoes `prepareRead` and sets the dial to `detail`, so relight can read the page as a fresh open at that detail. The dial is
 * set last: its refresh draws the fields again from the seed (a frozen page replays every tick), with the ink and finish
 * as opened. Every setter here only flips a flag or the grain; the CSS that hides the text stays (relight hides it too).
 * `close`: the page shows the close view, so it goes back to the whole picture first. That lays the printed words out again,
 * and only words the page shows are printed, so they are shown for that one draw.
 */
export async function restoreRead(h: PageHandle, p: Prepared, detail: number, close: CloseView | null): Promise<void> {
  if (close) {
    await p.showText();
    await showClose(h, null);
    await hideText(h);
  }
  if (p.colourLed) await h.hook("__paint.setAlbedoView(false)");
  await h.hook(`__paint.setScreen(${JSON.stringify(p.screen)})`);
  await h.hook(`__paint.setGrain(${JSON.stringify(p.grain)})`);
  if (p.colourLed) await h.hook('__paint.setInk(true, "text")');
  else await h.hook("__paint.setInk(true)");
  await h.hook(`__paint.setDetail(${JSON.stringify(detail)})`);
}

/**
 * Shows the close view on an open page: its canvas becomes the centre of a picture `close.width` x `close.height`
 * (`PaintHook.closeUp`); null, the whole page again. A page opened that large would draw every pixel of it to read the
 * centre, and past about 33 million px the browser gives the canvas a smaller buffer and stretches it, so its centre is
 * another place at another scale.
 */
export async function showClose(h: PageHandle, close: CloseView | null): Promise<void> {
  if ((await h.hook<string>("typeof __paint.closeUp")) !== "function") throw new Error(CLOSE_OLD);
  if (!close) return void (await h.hook("__paint.closeUp(null)"));
  await h.hook(`__paint.closeUp(${JSON.stringify({ width: close.width, height: close.height, x: close.clip.x, y: close.clip.y })})`);
  const info = await h.hook<{ sheetW: number; sheetH: number }>("__paint.info()");
  if (info.sheetW !== close.width || info.sheetH !== close.height)
    throw new Error(`detail: the close view is a picture ${close.width} x ${close.height} but its sheet drew at ${info.sheetW} x ${info.sheetH}`);
}

/** `shareAt` with the page's colour-led reasons (colour-led.ts; null when it is not colour-led), on a page opened fresh at `detail`. */
async function readShare(target: Target, opts: CheckOpts, detail: number, dark: boolean, close: CloseView | null): Promise<{ share: number; colourLed: string[] | null } | null> {
  const h = await open(target, opts, { t: T, detail, dark, hold: true });
  try {
    const p = await prepareRead(h);
    if (!p) return null;
    if (close) await showClose(h, close);
    return { share: highFrequencyShare(await h.shot()), colourLed: p.colourLed };
  } finally {
    await h.close();
  }
}

/**
 * The shares at every level of LEVELS, on one page opened at the first level, with the dial set in place for the others
 * (`__paint.setDetail`). The page is then put back at detail 0 as opened (`restoreRead`) and handed back open for relight.
 * Null when the page has no hook.
 */
async function readShares(target: Target, opts: CheckOpts, dark: boolean, close: CloseView | null): Promise<{ shares: number[]; colourLed: string[] | null; page: PageHandle } | null> {
  const h = await open(target, opts, { t: T, detail: LEVELS[0], dark, hold: true });
  let kept = false;
  try {
    const p = await prepareRead(h);
    if (!p) return null;
    if (close) await showClose(h, close);
    const shares: number[] = [];
    for (const [i, d] of LEVELS.entries()) {
      if (i > 0) await h.hook(`__paint.setDetail(${JSON.stringify(d)})`);
      shares.push(highFrequencyShare(await h.shot()));
    }
    await restoreRead(h, p, LEVELS[0], close);
    kept = true;
    return { shares, colourLed: p.colourLed, page: h };
  } finally {
    if (!kept) await h.close();
  }
}

/** detail in one colour scheme: the shares at detail 0, 0.5 and 1 and relight at detail 0, all opened in `scheme`. */
async function checkScheme(target: Target, opts: CheckOpts, scheme: Scheme): Promise<SchemePart & { noHook?: true }> {
  const minRise = threshold("detail.minRise", target.bar);
  const dark = scheme === "dark";
  const close = closeFor(target);
  // One page per scheme, its dial set in place; relight at detail 0 reads the same page. A page whose own code reads the
  // detail query (`readsDetailQuery`) opens fresh at each level, and again for relight.
  const fresh = readsDetailQuery(target);
  let shares: number[] = [];
  let led: string[] | null = null;
  let page: PageHandle | undefined;
  if (fresh) {
    for (const d of LEVELS) {
      const read = await readShare(target, opts, d, dark, close);
      if (read === null) return { scheme, status: "partial", line: NO_HOOK, measured: {}, noHook: true };
      shares.push(read.share);
      led = read.colourLed;
    }
  } else {
    const read = await readShares(target, opts, dark, close);
    if (read === null) return { scheme, status: "partial", line: NO_HOOK, measured: {}, noHook: true };
    ({ shares, colourLed: led, page } = read);
  }
  try {
    // A colour-led swatch must declare its dial structure's size: the albedo read at the standard view would not judge what the dial adds.
    if (led && target.swatch?.tile.metres !== undefined && target.swatch.tile.detailScaleMm === undefined)
      return { scheme, status: "fail", line: `${NO_SCALE_REASON}: every colour-led swatch sets tile.detailScaleMm in swatch.json (the size of the finest structure its detail dial adds, with its source in notes.md) so the check reads its colour at the scale of that structure`, measured: { colourLed: 1, noScale: 1 } };
    return await judge(target, opts, scheme, minRise, close, shares, led, page);
  } finally {
    await page?.close();
  }
}

/** The verdict from the shares, with relight at detail 0 read on `page` when it is given (else on its own fresh page). */
export async function judge(target: Target, opts: CheckOpts, scheme: Scheme, minRise: number, close: CloseView | null, shares: number[], led: string[] | null, page: PageHandle | undefined): Promise<SchemePart> {
  const [s0, s5, s1] = shares as [number, number, number];
  const rise = s0 > 0 ? (s1 - s0) / s0 : 0;
  const measured: Record<string, number> = { "share.0": s0, "share.0.5": s5, "share.1": s1, rise, ...(led ? { colourLed: 1 } : {}), ...(close ? { closeMmPerPx: close.mmPerPx } : {}) };

  const atZero = await relight.checkScheme(target, { ...opts, detail: 0 }, scheme, opts.laws, page);
  measured["relight0.fail"] = atZero.status === "fail" ? 1 : 0;
  const relightLine = `at detail 0 relight: ${atZero.line}`;
  let relightProblem = "";
  let relightGap = false;
  if (atZero.status === "fail" || atZero.status === "partial") {
    const own = await relight.checkScheme(target, opts, scheme, opts.laws);
    relightGap = atZero.status === "partial" && own.status === "pass";
    measured["relightOwn.fail"] = own.status === "fail" ? 1 : 0;
    if (atZero.status === "fail" && own.status !== "fail") relightProblem = "at detail 0 the page fails relight, though it passes at its own detail: its macro relief does not survive the dial";
  }

  // The laws as they read at detail 0. A page that fails relight at its own detail too is forgiven above, so a caller that
  // allows a page one known miss reads here that it is the only one.
  const laws = atZero.laws ?? [];
  const where = close ? `, at the close view: ${close.mmPerPx} mm per px, the centre ${close.clip.width} x ${close.clip.height} of ${close.width} x ${close.height}` : "";
  const facts = `high-frequency share (finish grain and screen off${led ? `, picture ink on: every material is colour-led (${led.join(" / ")})` : ""}${where}) ${round(s0)} / ${round(s5)} / ${round(s1)} at detail 0 / 0.5 / 1, relative rise ${round(rise)} (minimum ${minRise})`;
  const problems: string[] = [];
  if (!(s0 < s5 && s5 < s1)) problems.push("the high-frequency share does not rise strictly with the dial");
  else if (rise < minRise) problems.push(`the high-frequency share does not rise enough: a relative rise of ${round(rise)} from detail 0 to 1, under ${minRise}`);
  if (relightProblem) problems.push(relightProblem);
  return problems.length
    ? { scheme, status: "fail", line: `${problems.join("; ")} (${facts}; ${relightLine})`, measured, laws }
    : relightGap
      ? { scheme, status: "partial", line: `relight measures the page at its own detail and not at detail 0, so whether its macro relief survives the dial is not known (${facts}; ${relightLine})`, measured, laws }
      : { scheme, status: "pass", line: `${facts}; ${relightLine}`, measured, laws };
}

export const check: Check = async (target, opts) => {
  const parts: SchemePart[] = [];
  for (const scheme of SCHEMES.filter((x) => opts.schemes === undefined || opts.schemes.includes(x))) {
    const part = await checkScheme(target, opts, scheme);
    if (part.noHook) return result("partial", NO_HOOK, {});
    parts.push(part);
  }
  return joinSchemes(NAME, parts);
};
