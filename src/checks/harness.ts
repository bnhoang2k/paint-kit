import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import type { Browser, CDPSession, Page, Request } from "playwright";
import { openedAs } from "./fault-page.ts";
import { packedExpr, packNumbers, unpackNumbers, unpackResult, type PackedNumbers } from "./packed.ts";
import { REPO_ROOT } from "./root.ts";

export const PLAYWRIGHT_MISSING =
  "paint-kit needs Playwright's Chromium. Install it with: pnpm add -D playwright && pnpm exec playwright install chromium";

/** Playwright, or null when it cannot be imported. Never throws. */
export async function playwrightOrNull(): Promise<typeof import("playwright") | null> {
  try {
    return await import("playwright");
  } catch {
    return null;
  }
}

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

export type Rgba = { w: number; h: number; data: Uint8ClampedArray };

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
  linear(x: number, y: number, w: number, h: number): Promise<{ w: number; h: number; data: Float32Array }>;
  /**
   * The same linear read as each pixel's Rec. 709 luminance (0.2126 R + 0.7152 G + 0.0722 B, in float64, stored as
   * float32), worked out in the page, rows top to bottom. A whole-frame read sends half the bytes `linear` does, so a law
   * that needs luminance only reads it here.
   * float32 keeps 24 bits, far under the RGBA16F target's 11. Rejects with the hook's error, as `linear` does.
   */
  linearLuminance(x: number, y: number, w: number, h: number): Promise<{ w: number; h: number; y: Float32Array }>;
  close(): Promise<void>;
};

// <repo root>/out, resolved from this module (src/checks or dist/src/checks), never from cwd.

// Software WebGL flags, as lab/2026-11-wild-sampler/shot.mjs uses them.
const GL_FLAGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"];

// The GPU preview flags (`--gl metal`, or PK_GL=metal): the machine's own GPU through ANGLE's Metal backend, about an
// order of magnitude faster on a sea page. Its pixels differ from SwiftShader's, and every threshold was measured on
// SwiftShader, so a run on these flags is a preview and never a pass (`gate()` says so).
const METAL_GL_FLAGS = ["--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist", "--enable-webgl"];

/** Which GL the browser draws with: SwiftShader (the default, what every threshold was measured on) or the machine's GPU. */
export type GlMode = "swiftshader" | "metal";

/** The GL mode a name picks. Undefined or empty is the default; any name but `swiftshader` and `metal` throws. */
export function parseGlMode(v: string | undefined): GlMode {
  if (v === undefined || v === "" || v === "swiftshader") return "swiftshader";
  if (v === "metal") return "metal";
  throw new Error(`unknown GL mode "${v}": use swiftshader (the default) or metal (a preview, never a pass)`);
}

let glModeSet: GlMode | undefined;

/** Sets the GL mode for browsers launched from now on (the CLI's `--gl`). A browser already open keeps its own. */
export function setGlMode(mode: GlMode | undefined): void {
  glModeSet = mode;
}

/** The GL mode in force: `setGlMode`'s, else the PK_GL environment variable, else SwiftShader. */
export function glMode(): GlMode {
  return glModeSet ?? parseGlMode(process.env.PK_GL);
}

/** The line a preview run prints first, and the verdict word it ends with. */
export const PREVIEW_LINE = "preview: metal GL, thresholds were measured on SwiftShader; this is not a pass";
export const PREVIEW_VERDICT = "preview";

/** The Chromium arguments for a browser with or without WebGL, in a GL mode. The default mode's are unchanged. */
export function launchArgs(webgl: boolean, mode: GlMode = "swiftshader"): string[] {
  // sRGB output profile on every machine, so a painted pixel is the CSS colour (palette checks allow 1 level).
  const colour = ["--force-color-profile=srgb"];
  return [...colour, ...(webgl ? (mode === "metal" ? METAL_GL_FLAGS : GL_FLAGS) : ["--disable-webgl", "--disable-webgl2"])];
}

// SwiftShader's GPU process logs "GL Driver Message ... GPU stall due to ReadPixels" (up to 4 times) on the
// first WebGL page a fresh browser opens, whatever that page does. It is the browser's log, not the page's,
// so `warnings` leaves it out and a "warns exactly once" check holds on whichever page opens first. Chrome
// prefixes the line with the context, as in "[.WebGL-0x12c0043f000]GL Driver Message (OpenGL, Performance, ...".
const GL_DRIVER_NOISE = /^(\[\.WebGL-[^\]]*\])?GL Driver Message/;

/** Decodes an 8-bit RGB or RGBA, non-interlaced PNG into RGBA. */
export function decodePng(buf: Buffer): Rgba {
  let pos = 8;
  let w = 0;
  let h = 0;
  let channels = 4;
  const idat: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      const depth = body[8];
      const colour = body[9];
      const interlace = body[12];
      if (depth !== 8 || (colour !== 2 && colour !== 6) || interlace !== 0) {
        throw new Error(`unsupported PNG: depth ${depth}, colour type ${colour}, interlace ${interlace}`);
      }
      channels = colour === 2 ? 3 : 4;
    } else if (type === "IDAT") idat.push(body);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const data = new Uint8ClampedArray(w * h * 4);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0;
      const b = prev[i]!;
      const c = i >= channels ? prev[i - channels]! : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = (line[i]! + add) & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      data[o] = line[x * channels]!;
      data[o + 1] = line[x * channels + 1]!;
      data[o + 2] = line[x * channels + 2]!;
      data[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    prev = line;
  }
  return { w, h, data };
}

/**
 * The painter's own numbers, as a page expression: `__paint.info()`, which draws nothing. An engine copy from before it has
 * only `stats()`, which holds the same numbers and draws the frame to read its percentiles.
 */
export const PAINT_INFO = "(window.__paint.info?.() ?? window.__paint.stats())";

// One shared WebGL browser per GL mode, so a mode change never reuses a browser launched in another.
const shared = new Map<GlMode, Promise<Browser>>();
let sharedNoGl: Promise<Browser> | undefined;

async function launch(webgl: boolean, mode: GlMode): Promise<Browser> {
  const pw = await playwrightOrNull();
  if (!pw) throw new Error(PLAYWRIGHT_MISSING);
  const b = await pw.chromium.launch({ headless: true, args: launchArgs(webgl, mode) });
  b.on("disconnected", () => {
    if (webgl) shared.delete(mode);
    else sharedNoGl = undefined;
  });
  return b;
}

function browserFor(webgl: boolean, mode: GlMode): Promise<Browser> {
  const p = launch(webgl, mode);
  p.catch(() => {
    if (webgl) shared.delete(mode);
    else sharedNoGl = undefined;
  });
  if (webgl) shared.set(mode, p);
  else sharedNoGl = p;
  return p;
}

/** A part of the viewport, in CSS px. */
export type Clip = { x: number; y: number; width: number; height: number };

// The page as a screenshot needs it, once its fonts are in: the frame a deferred change left undrawn is drawn
// (`PaintHook.flush`; an engine copy from before it has none, and has drawn it). `caret`: a text field has the focus, in the page or a
// component of it, or a frame has, which may hold one.
type Readied = { ratio: number; caret: boolean; sx: number; sy: number };
const READY_TO_SHOOT = `document.fonts.ready.then(() => {
  window.__paint?.flush?.();
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  return { ratio: devicePixelRatio, caret: !!at && (at.isContentEditable || at.matches("input, textarea, iframe")), sx: scrollX, sy: scrollY };
})`;

/**
 * Screenshots of `page`'s viewport, or of a `clip` of it: PNG with Chromium's light compression (`optimizeForSpeed`), which
 * `page.screenshot` cannot ask for. At device ratio 1 the pixels are `page.screenshot`'s, bit for bit
 * (test/pages/flash.test.ts compares them); only the file is bigger. On bar 12 a frame takes about 180 ms, against
 * 262 ms. Like `page.screenshot` it waits for the page's fonts; unlike it, it does not hide a text caret.
 * The session is given the page's own device ratio: without it Chromium answers at ratio 1, whatever Playwright set. A
 * picture that is not the asked size in device pixels throws, so no check reads one.
 */
export async function fastShooter(page: Page): Promise<(clip?: Clip) => Promise<Buffer>> {
  const cdp = await page.context().newCDPSession(page);
  const ratio = await page.evaluate(() => devicePixelRatio);
  if (ratio !== 1) await cdp.send("Emulation.setDeviceMetricsOverride", { ...page.viewportSize()!, deviceScaleFactor: ratio, mobile: false });
  return async (clip) => shootFast(page, cdp, (await page.evaluate(READY_TO_SHOOT)) as Readied, clip);
}

async function shootFast(page: Page, cdp: CDPSession, at: Readied, clip?: Clip): Promise<Buffer> {
  const part = clip && { clip: { ...clip, x: clip.x + at.sx, y: clip.y + at.sy, scale: 1 }, captureBeyondViewport: false };
  const png = Buffer.from((await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, ...part })).data, "base64");
  const view = clip ?? page.viewportSize()!; // openPage always sets one
  const want = [Math.round(view.width * at.ratio), Math.round(view.height * at.ratio)];
  const got = [png.readUInt32BE(16), png.readUInt32BE(20)]; // the PNG header's width and height
  if (got[0] !== want[0] || got[1] !== want[1]) throw new Error(`fastShooter: a ${got.join(" x ")} picture of a ${want.join(" x ")} view`);
  return png;
}

/** `PageHandle.shot`'s camera: the fast one where its pixels are Playwright's (ratio 1, no caret to hide), else Playwright's. */
function shooter(page: Page): (clip?: Clip) => Promise<Buffer> {
  let cdp: Promise<CDPSession> | undefined;
  return async (clip) => {
    const at = (await page.evaluate(READY_TO_SHOOT)) as Readied;
    if (at.ratio !== 1 || at.caret) return page.screenshot({ type: "png", ...(clip ? { clip } : {}) });
    return shootFast(page, await (cdp ??= page.context().newCDPSession(page)), at, clip);
  };
}

/** Closes the shared browsers, each on its own. The next `openPage` starts new ones. */
export async function closeBrowsers(): Promise<void> {
  const list = [...shared.values(), sharedNoGl];
  shared.clear();
  sharedNoGl = undefined;
  await Promise.allSettled(list.map(async (b) => (b ? (await b).close() : undefined)));
}

/** A linear read as the page sends it. */
type Frame = { w: number; h: number; data: PackedNumbers };
/** The page expression of a linear read `l` of a region, sending the typed array `of` works out from it. */
const linearExpr = (region: number[], of: string) =>
  `(() => { const l = window.__paint.linear(${region.map((v) => JSON.stringify(v)).join(", ")}); return { w: l.w, h: l.h, data: (${packNumbers.toString()})(${of}) }; })()`;

/** Stops every pointer event before the page's own listeners: a capturing listener on window, added before any page script. */
export const NO_POINTER = `for (const type of ["pointermove", "pointerrawupdate", "pointerover", "pointerenter", "pointerdown", "pointerup", "pointerout", "pointerleave", "mousemove", "mouseover", "mouseenter", "mousedown", "mouseup", "mouseout", "mouseleave"])
  window.addEventListener(type, (e) => e.stopImmediatePropagation(), true);`;

/** How long a page that is known to paint gets for its hook to appear, after its load. It costs only a page that never paints. */
const HOOK_WAIT_MS = 10_000;
const HOOK = "window.__paint !== undefined";

/**
 * True once the page has its hook. `ms` after the load it has none; a broken one (a script threw, or one of its own did not come) gets a
 * second, for it will hardly paint now. A page may be busy for `busy` ms before it answers.
 */
async function hookSeen(page: Page, ms: number, busy: number, broken: () => boolean): Promise<boolean> {
  for (let waited = 0; waited < ms && !(waited > 0 && broken()); waited += 1000) {
    // Playwright's own wait goes on when the page moves to another address as it loads. Its second also runs out on a page
    // that was busy all the while, so the page is then asked once more, and answers when it is free.
    const seen = await page.waitForFunction(HOOK, undefined, { timeout: 1000 }).then(
      () => true,
      (e: Error) => {
        if (e.name !== "TimeoutError") throw e;
        return Promise.race([page.evaluate<boolean>(HOOK).catch(() => false), new Promise<boolean>((r) => setTimeout(r, busy, false).unref())]);
      },
    );
    if (seen) return true;
  }
  return false;
}

/** Opens `url` in headless Chromium. Only the params given are appended to the URL. */
export async function openPage(url: string, opts: OpenOpts = {}): Promise<PageHandle> {
  const webgl = opts.webgl ?? true;
  const readyTimeout = opts.readyTimeout ?? 60000;
  const mode = glMode();
  const browser = await (webgl ? (shared.get(mode) ?? browserFor(true, mode)) : (sharedNoGl ?? browserFor(false, mode)));
  const context = await browser.newContext({
    viewport: { width: opts.width ?? 1440, height: opts.height ?? 900 },
    deviceScaleFactor: opts.dpr ?? 2,
    reducedMotion: opts.reduced ? "reduce" : "no-preference",
    colorScheme: opts.dark ? "dark" : "light",
  });
  const page = await context.newPage();
  const u = new URL(url);
  const errors: string[] = [];
  const warnings: string[] = [];
  let broken = false;
  page.on("pageerror", (e) => {
    broken = true;
    errors.push(`pageerror: ${e.message}`);
  });
  // A script of the page's own that does not come: a page whose analytics are blocked paints all the same.
  const ownScript = (r: Request) => r.resourceType() === "script" && new URL(r.url()).origin === u.origin;
  page.on("response", (r) => {
    if (r.status() >= 400 && ownScript(r.request())) broken = true;
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
    else if (m.type() === "warning" && !GL_DRIVER_NOISE.test(m.text())) warnings.push(m.text());
  });
  page.on("requestfailed", (r) => {
    if (ownScript(r)) broken = true;
    errors.push(`requestfailed: ${r.url()}`);
  });
  if (opts.hold) await page.addInitScript(NO_POINTER);

  if (opts.seed !== undefined) u.searchParams.set("seed", String(opts.seed));
  if (opts.t !== undefined) u.searchParams.set("t", String(opts.t));
  if (opts.detail !== undefined) u.searchParams.set("detail", String(opts.detail));
  try {
    const live = openedAs(u);
    if (live.init) await page.addInitScript(live.init);
    if (opts.initScript) await page.addInitScript(opts.initScript);
    // The first draw can hold up the page's load event, so the load gets the time a page has to become ready (at least
    // the browser's own 30 s).
    await page.goto(live.url.toString(), { waitUntil: "load", timeout: Math.max(30_000, readyTimeout) });
    // A page with a hook must become ready, or this throws.
    if (opts.paints !== false && (await hookSeen(page, opts.paints ? HOOK_WAIT_MS : 1000, readyTimeout, () => broken))) {
      await page
        .waitForFunction("window.__paint?.ready === true", undefined, { timeout: readyTimeout })
        .catch(() => {
          throw new Error(`page never became ready (window.__paint.ready): ${u.toString()}`);
        });
      // An engine copy from before the hold has no `hold`; the pointer guard above still covers it.
      if (opts.hold) await page.evaluate("window.__paint.hold?.(true); window.__paint.defer?.(true)");
    }
  } catch (e) {
    await context.close();
    throw e;
  }

  const shoot = shooter(page);
  return {
    page,
    url: u.toString(),
    errors,
    warnings,
    async shot(name, clip) {
      const png = await shoot(clip);
      if (name) {
        const file = path.join(REPO_ROOT, "out", `${name}.png`);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, png);
      }
      return decodePng(png);
    },
    hook: <T>(expr: string) => page.evaluate(expr) as Promise<T>,
    hookPacked: async <T>(expr: string) => unpackResult<T>(await page.evaluate(packedExpr(expr))),
    async linear(x, y, w, h) {
      const r = await page.evaluate<Frame>(linearExpr([x, y, w, h], "l.data"));
      return { w: r.w, h: r.h, data: Float32Array.from(unpackNumbers(r.data)) };
    },
    async linearLuminance(x, y, w, h) {
      const r = await page.evaluate<Frame>(linearExpr([x, y, w, h], "Float32Array.from({ length: l.w * l.h }, (_, p) => 0.2126 * l.data[p * 4] + 0.7152 * l.data[p * 4 + 1] + 0.0722 * l.data[p * 4 + 2])"));
      return { w: r.w, h: r.h, y: Float32Array.from(unpackNumbers(r.data)) };
    },
    close: () => context.close(),
  };
}
