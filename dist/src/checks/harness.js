import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { openedAs } from "./fault-page.js";
import { packedExpr, packNumbers, unpackNumbers, unpackResult } from "./packed.js";
import { REPO_ROOT } from "./root.js";
export const PLAYWRIGHT_MISSING = "paint-kit needs Playwright's Chromium. Install it with: pnpm add -D playwright && pnpm exec playwright install chromium";
/** Playwright, or null when it cannot be imported. Never throws. */
export async function playwrightOrNull() {
    try {
        return await import("playwright");
    }
    catch {
        return null;
    }
}
// <repo root>/out, resolved from this module (src/checks or dist/src/checks), never from cwd.
// Software WebGL flags, as lab/2026-11-wild-sampler/shot.mjs uses them.
const GL_FLAGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"];
// The GPU preview flags (`--gl metal`, or PK_GL=metal): the machine's own GPU through ANGLE's Metal backend, about an
// order of magnitude faster on a sea page. Its pixels differ from SwiftShader's, and every threshold was measured on
// SwiftShader, so a run on these flags is a preview and never a pass (`gate()` says so).
const METAL_GL_FLAGS = ["--use-gl=angle", "--use-angle=metal", "--ignore-gpu-blocklist", "--enable-webgl"];
/** The GL mode a name picks. Undefined or empty is the default; any name but `swiftshader` and `metal` throws. */
export function parseGlMode(v) {
    if (v === undefined || v === "" || v === "swiftshader")
        return "swiftshader";
    if (v === "metal")
        return "metal";
    throw new Error(`unknown GL mode "${v}": use swiftshader (the default) or metal (a preview, never a pass)`);
}
let glModeSet;
/** Sets the GL mode for browsers launched from now on (the CLI's `--gl`). A browser already open keeps its own. */
export function setGlMode(mode) {
    glModeSet = mode;
}
/** The GL mode in force: `setGlMode`'s, else the PK_GL environment variable, else SwiftShader. */
export function glMode() {
    return glModeSet ?? parseGlMode(process.env.PK_GL);
}
/** The line a preview run prints first, and the verdict word it ends with. */
export const PREVIEW_LINE = "preview: metal GL, thresholds were measured on SwiftShader; this is not a pass";
export const PREVIEW_VERDICT = "preview";
/** The Chromium arguments for a browser with or without WebGL, in a GL mode. The default mode's are unchanged. */
export function launchArgs(webgl, mode = "swiftshader") {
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
export function decodePng(buf) {
    let pos = 8;
    let w = 0;
    let h = 0;
    let channels = 4;
    const idat = [];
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
        }
        else if (type === "IDAT")
            idat.push(body);
        pos += 12 + len;
    }
    const raw = inflateSync(Buffer.concat(idat));
    const stride = w * channels;
    const data = new Uint8ClampedArray(w * h * 4);
    let prev = new Uint8Array(stride);
    for (let y = 0; y < h; y++) {
        const filter = raw[y * (stride + 1)];
        const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
        for (let i = 0; i < stride; i++) {
            const a = i >= channels ? line[i - channels] : 0;
            const b = prev[i];
            const c = i >= channels ? prev[i - channels] : 0;
            let add = 0;
            if (filter === 1)
                add = a;
            else if (filter === 2)
                add = b;
            else if (filter === 3)
                add = (a + b) >> 1;
            else if (filter === 4) {
                const p = a + b - c;
                const pa = Math.abs(p - a);
                const pb = Math.abs(p - b);
                const pc = Math.abs(p - c);
                add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            }
            line[i] = (line[i] + add) & 255;
        }
        for (let x = 0; x < w; x++) {
            const o = (y * w + x) * 4;
            data[o] = line[x * channels];
            data[o + 1] = line[x * channels + 1];
            data[o + 2] = line[x * channels + 2];
            data[o + 3] = channels === 4 ? line[x * channels + 3] : 255;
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
const shared = new Map();
let sharedNoGl;
async function launch(webgl, mode) {
    const pw = await playwrightOrNull();
    if (!pw)
        throw new Error(PLAYWRIGHT_MISSING);
    const b = await pw.chromium.launch({ headless: true, args: launchArgs(webgl, mode) });
    b.on("disconnected", () => {
        if (webgl)
            shared.delete(mode);
        else
            sharedNoGl = undefined;
    });
    return b;
}
function browserFor(webgl, mode) {
    const p = launch(webgl, mode);
    p.catch(() => {
        if (webgl)
            shared.delete(mode);
        else
            sharedNoGl = undefined;
    });
    if (webgl)
        shared.set(mode, p);
    else
        sharedNoGl = p;
    return p;
}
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
export async function fastShooter(page) {
    const cdp = await page.context().newCDPSession(page);
    const ratio = await page.evaluate(() => devicePixelRatio);
    if (ratio !== 1)
        await cdp.send("Emulation.setDeviceMetricsOverride", { ...page.viewportSize(), deviceScaleFactor: ratio, mobile: false });
    return async (clip) => shootFast(page, cdp, (await page.evaluate(READY_TO_SHOOT)), clip);
}
async function shootFast(page, cdp, at, clip) {
    const part = clip && { clip: { ...clip, x: clip.x + at.sx, y: clip.y + at.sy, scale: 1 }, captureBeyondViewport: false };
    const png = Buffer.from((await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, ...part })).data, "base64");
    const view = clip ?? page.viewportSize(); // openPage always sets one
    const want = [Math.round(view.width * at.ratio), Math.round(view.height * at.ratio)];
    const got = [png.readUInt32BE(16), png.readUInt32BE(20)]; // the PNG header's width and height
    if (got[0] !== want[0] || got[1] !== want[1])
        throw new Error(`fastShooter: a ${got.join(" x ")} picture of a ${want.join(" x ")} view`);
    return png;
}
/** `PageHandle.shot`'s camera: the fast one where its pixels are Playwright's (ratio 1, no caret to hide), else Playwright's. */
function shooter(page) {
    let cdp;
    return async (clip) => {
        const at = (await page.evaluate(READY_TO_SHOOT));
        if (at.ratio !== 1 || at.caret)
            return page.screenshot({ type: "png", ...(clip ? { clip } : {}) });
        return shootFast(page, await (cdp ??= page.context().newCDPSession(page)), at, clip);
    };
}
/** Closes the shared browsers, each on its own. The next `openPage` starts new ones. */
export async function closeBrowsers() {
    const list = [...shared.values(), sharedNoGl];
    shared.clear();
    sharedNoGl = undefined;
    await Promise.allSettled(list.map(async (b) => (b ? (await b).close() : undefined)));
}
/** The page expression of a linear read `l` of a region, sending the typed array `of` works out from it. */
const linearExpr = (region, of) => `(() => { const l = window.__paint.linear(${region.map((v) => JSON.stringify(v)).join(", ")}); return { w: l.w, h: l.h, data: (${packNumbers.toString()})(${of}) }; })()`;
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
async function hookSeen(page, ms, busy, broken) {
    for (let waited = 0; waited < ms && !(waited > 0 && broken()); waited += 1000) {
        // Playwright's own wait goes on when the page moves to another address as it loads. Its second also runs out on a page
        // that was busy all the while, so the page is then asked once more, and answers when it is free.
        const seen = await page.waitForFunction(HOOK, undefined, { timeout: 1000 }).then(() => true, (e) => {
            if (e.name !== "TimeoutError")
                throw e;
            return Promise.race([page.evaluate(HOOK).catch(() => false), new Promise((r) => setTimeout(r, busy, false).unref())]);
        });
        if (seen)
            return true;
    }
    return false;
}
/** Opens `url` in headless Chromium. Only the params given are appended to the URL. */
export async function openPage(url, opts = {}) {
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
    const errors = [];
    const warnings = [];
    let broken = false;
    page.on("pageerror", (e) => {
        broken = true;
        errors.push(`pageerror: ${e.message}`);
    });
    // A script of the page's own that does not come: a page whose analytics are blocked paints all the same.
    const ownScript = (r) => r.resourceType() === "script" && new URL(r.url()).origin === u.origin;
    page.on("response", (r) => {
        if (r.status() >= 400 && ownScript(r.request()))
            broken = true;
    });
    page.on("console", (m) => {
        if (m.type() === "error")
            errors.push(`console: ${m.text()}`);
        else if (m.type() === "warning" && !GL_DRIVER_NOISE.test(m.text()))
            warnings.push(m.text());
    });
    page.on("requestfailed", (r) => {
        if (ownScript(r))
            broken = true;
        errors.push(`requestfailed: ${r.url()}`);
    });
    if (opts.hold)
        await page.addInitScript(NO_POINTER);
    if (opts.seed !== undefined)
        u.searchParams.set("seed", String(opts.seed));
    if (opts.t !== undefined)
        u.searchParams.set("t", String(opts.t));
    if (opts.detail !== undefined)
        u.searchParams.set("detail", String(opts.detail));
    try {
        const live = openedAs(u);
        if (live.init)
            await page.addInitScript(live.init);
        if (opts.initScript)
            await page.addInitScript(opts.initScript);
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
            if (opts.hold)
                await page.evaluate("window.__paint.hold?.(true); window.__paint.defer?.(true)");
        }
    }
    catch (e) {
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
        hook: (expr) => page.evaluate(expr),
        hookPacked: async (expr) => unpackResult(await page.evaluate(packedExpr(expr))),
        async linear(x, y, w, h) {
            const r = await page.evaluate(linearExpr([x, y, w, h], "l.data"));
            return { w: r.w, h: r.h, data: Float32Array.from(unpackNumbers(r.data)) };
        },
        async linearLuminance(x, y, w, h) {
            const r = await page.evaluate(linearExpr([x, y, w, h], "Float32Array.from({ length: l.w * l.h }, (_, p) => 0.2126 * l.data[p * 4] + 0.7152 * l.data[p * 4 + 1] + 0.0722 * l.data[p * 4 + 2])"));
            return { w: r.w, h: r.h, y: Float32Array.from(unpackNumbers(r.data)) };
        },
        close: () => context.close(),
    };
}
