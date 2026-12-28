// `text`: an ink field fed by the page's own HTML text. Elements matching the selector (default
// `[data-paint-ink]`) are drawn into a 2D canvas at the places the browser laid their words out, and the canvas's
// coverage becomes the sheet's ink channel, so the page's lights fall on the words. While WebGL runs the HTML copy
// is made transparent (it stays selectable and readable by screen readers): each matched element carries the
// `data-paint-inked` attribute, and one injected rule makes it and all its children transparent with a layered
// `!important`, so styled children (`<a>`, `<em>`) and author `!important` rules are covered. The element's own inline colour is
// saved, overridden with an inline `!important` (which beats an author's inline `!important`), and put back exactly.
// `dispose` gives every touched element back; the engine disposes fields on context loss before its fallback.
//
// Placement copies the browser's layout rather than redoing it: each word's box comes from Range.getClientRects
// on its text node, so wrapping, line breaks, justification and letter spacing are the browser's. A word split
// over two lines (a hyphen break) is drawn one character at a time. Font, weight, size, style and letter and word
// spacing come from the text node's computed style; the baseline sits where the font's ascent puts it in the box.
// Text under a CSS rotate, scale or skew is drawn under the same turn: the browser gives only the upright box round each
// turned word, and the word is centred in it. A turn that the surface's own canvas is under is left to CSS, which turns the
// picture and its words together.
// text-transform is applied with its context: capitalize raises only a word's first letter, even when the word is
// drawn in pieces, and a transform that changes length (uppercase "ß" is "SS") is drawn no wider than its box.
// The layout is read again on a resize of any matched element or of the page, a loaded font, a window resize or
// a scroll; each asks the engine for one redraw.
// The text is printed on the sheet, so it is carried: on a page whose fields move the surface (write "rest"), each
// pixel reads the text where its point sat on the flat sheet, and the words sway and lift with a strip.
import { HEADER, VS_FULLSCREEN, bindTexture, quad, sharedProgram } from "../gl.js";
import { TEXT_NEEDS_SURFACE } from "../surface.js";
import { GLSL_SHEET, sheetDefines } from "../sheet.js";
import { withStill } from "./still.js";
const FS = /* glsl */ `
uniform sampler2D uText;
#ifdef PK_CARRIED
uniform sampler2D uRest;
#endif
out vec4 o;
void main() {
  // The 2D canvas is the sheet's size and uploaded flipped, so texel and fragment line up one to one.
#ifdef PK_CARRIED
  // Read where this point sat on the flat sheet, filtered, so a sub-pixel sway moves the words smoothly.
  float a = texture(uText, (gl_FragCoord.xy + restOffsetHere(uRest)) / vec2(textureSize(uText, 0))).a;
#else
  float a = texelFetch(uText, ivec2(gl_FragCoord.xy), 0).a;
#endif
  o = sheetEncode(vec4(0.0, 1.0, a, -1.0)); // height 0, coverage 1, slot none: ink only
}
`;
const spacing = (v) => (v === "normal" ? "0px" : v);
/** The text the browser shows for `data[from, to)` under `text-transform: how`. Capitalize looks at the character
 * before `from`, so a word drawn in pieces gets one capital, at its start. */
function shown(data, from, to, how) {
    const s = data.slice(from, to);
    if (how === "uppercase")
        return s.toUpperCase();
    if (how === "lowercase")
        return s.toLowerCase();
    if (how === "capitalize") {
        let out = "";
        for (let k = from; k < to;) {
            const ch = String.fromCodePoint(data.codePointAt(k));
            out += k === 0 || /\s/.test(data[k - 1]) ? ch.toUpperCase() : ch;
            k += ch.length;
        }
        return out;
    }
    return s;
}
const HIDDEN = "data-paint-inked";
let hideUsers = 0;
let hideStyle = null;
/** Adds the one rule that hides marked text and its children; the returned function removes it with its last user. */
function useHideRule() {
    if (hideUsers++ === 0) {
        hideStyle = document.createElement("style");
        hideStyle.dataset.paintKit = "text";
        // An `!important` rule in a cascade layer beats every unlayered `!important` rule whatever its specificity
        // (`.note em { color: red !important }` included), and the first layer declared beats later ones, so the
        // style goes first in <head>.
        hideStyle.textContent = `@layer paint-kit-ink { [${HIDDEN}], [${HIDDEN}] * { color: transparent !important; } }`;
        document.head.prepend(hideStyle);
    }
    let done = false;
    return () => {
        if (done)
            return;
        done = true;
        if (--hideUsers === 0) {
            hideStyle?.remove();
            hideStyle = null;
        }
    };
}
const colourOf = (el) => ({ value: el.style.getPropertyValue("color"), priority: el.style.getPropertyPriority("color") });
const isHidden = (c) => c.value === "transparent" && c.priority === "important";
/**
 * The elements whose text is hidden under ink: each one's own inline colour, to put back exactly, and the text fields that
 * ink it. Two canvases on a page may ink the same words, so the page's text shows again when the last field lets go.
 */
const inked = new Map();
/** Hides `el`'s text for the field `me`. It writes nothing on an element that is hidden already: a write would tell the other field that the page changed it. */
function hide(el, me) {
    const now = colourOf(el);
    let e = inked.get(el);
    if (!e)
        inked.set(el, (e = { own: now, by: new Set() }));
    // The page has set a colour of its own over the hidden one: that is the one to give back.
    else if (!isHidden(now))
        e.own = now;
    e.by.add(me);
    if (!el.hasAttribute(HIDDEN))
        el.setAttribute(HIDDEN, "");
    if (!isHidden(now))
        el.style.setProperty("color", "transparent", "important");
}
function show(el, me) {
    const e = inked.get(el);
    if (!e?.by.delete(me) || e.by.size > 0)
        return;
    inked.delete(el);
    el.removeAttribute(HIDDEN);
    if (e.own.value)
        el.style.setProperty("color", e.own.value, e.own.priority);
    else
        el.style.removeProperty("color");
}
/** CSS `rotate` as a transform function: "10deg" turns in the page's plane, "x 10deg" and "1 0 0 10deg" name an axis. */
function rotateFn(v) {
    const p = v.split(" ");
    if (p.length === 1)
        return `rotate(${v})`;
    const axis = { x: "1, 0, 0", y: "0, 1, 0", z: "0, 0, 1" }[p[0]] ?? p.slice(0, 3).join(", ");
    return `rotate3d(${axis}, ${p[p.length - 1]})`;
}
/** The box round `el` in the page as it is drawn: the slot it is shown in, else its parent, else its shadow tree's host. */
const above = (el) => {
    const root = el.getRootNode();
    return el.assignedSlot ?? el.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
};
/**
 * The turn, scale and skew that CSS puts on `el`: every `rotate`, `scale` and `transform` from the page's root down to it,
 * in the order CSS applies them. Read its four linear numbers only: the moves in it are not placed about each box's own
 * origin, and a word's box already holds them. Null where there is none.
 */
function turnOf(el, seen) {
    const known = seen.get(el);
    if (known !== undefined)
        return known;
    const box = above(el);
    let m = box ? turnOf(box, seen) : null;
    const cs = getComputedStyle(el);
    // A transform does nothing to an inline box, though its style still names one.
    if (cs.display !== "inline" && cs.display !== "contents" && (cs.rotate !== "none" || cs.scale !== "none" || cs.transform !== "none")) {
        m = m ? DOMMatrix.fromMatrix(m) : new DOMMatrix();
        if (cs.rotate !== "none")
            m.multiplySelf(new DOMMatrix(rotateFn(cs.rotate)));
        if (cs.scale !== "none")
            m.multiplySelf(new DOMMatrix(`scale(${cs.scale.split(" ").slice(0, 2).join(", ")})`));
        if (cs.transform !== "none")
            m.multiplySelf(new DOMMatrix(cs.transform));
    }
    seen.set(el, m);
    return m;
}
const UPRIGHT = { a: 1, b: 0, c: 0, d: 1 };
/** `m` as a turn in the page's plane. Null for none, and for one that leaves the plane (a 3D turn): its text is drawn upright. */
function inPlane(m) {
    if (!m?.is2D || Math.abs(m.a - 1) + Math.abs(m.b) + Math.abs(m.c) + Math.abs(m.d - 1) < 1e-6)
        return null;
    return { a: m.a, b: m.b, c: m.c, d: m.d };
}
/** From the client's px back to the px of a turned surface: undoes `turn` about the centre of the surface's client box, which a turn keeps. */
function backTo(el, box, turn) {
    const det = turn.a * turn.d - turn.b * turn.c;
    if (Math.abs(det) < 1e-9)
        return null; // scaled to nothing: not on the screen
    const back = { a: turn.d / det, b: -turn.b / det, c: -turn.c / det, d: turn.a / det };
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const at = (x, y) => {
        const dx = x - (box.left + box.width / 2);
        const dy = y - (box.top + box.height / 2);
        return [back.a * dx + back.c * dy + w / 2, back.b * dx + back.d * dy + h / 2];
    };
    const then = (t) => ({ a: back.a * t.a + back.c * t.b, b: back.b * t.a + back.d * t.b, c: back.a * t.c + back.c * t.d, d: back.b * t.c + back.d * t.d });
    return { w, h, at, then };
}
/** Draws every matched element's text at its laid-out place on `surface` (surface.ts). */
function drawText(l, els, surface) {
    const { ctx, w, h } = l;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const origin = surface.rect();
    const turns = new Map();
    const under = surface.element ? inPlane(turnOf(surface.element, turns)) : null;
    const page = under ? backTo(surface.element, origin, under) : null;
    const sx = w / Math.max(1, page ? page.w : origin.width);
    const sy = h / Math.max(1, page ? page.h : origin.height);
    // Client px to sheet px; on a turned surface, the surface's own px to sheet px.
    if (page)
        ctx.setTransform(sx, 0, 0, sy, 0, 0);
    else
        ctx.setTransform(sx, 0, 0, sy, -origin.left * sx, -origin.top * sy);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    const range = document.createRange();
    for (const el of els) {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
            const parent = node.parentElement;
            if (!parent)
                continue;
            const cs = getComputedStyle(parent);
            if (cs.visibility !== "visible")
                continue;
            ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            ctx.letterSpacing = spacing(cs.letterSpacing);
            ctx.wordSpacing = spacing(cs.wordSpacing);
            ctx.fontKerning = cs.fontKerning;
            ctx.fontVariantCaps = cs.fontVariantCaps;
            const m = ctx.measureText("Hg");
            const asc = m.fontBoundingBoxAscent;
            const content = asc + m.fontBoundingBoxDescent;
            // The browser paints a line from its top snapped to a whole CSS px, then the ascent, then snaps the baseline to
            // a whole device px (half up). Measured at dpr 1.5 and 1.25 (2026-11-13): with the unsnapped top, a line whose
            // top sits at 139.44 css drew one device row low (234.66 rounds to 235; the browser's is (139 + 17) * 1.5 = 234).
            const baseline = (r) => Math.round((Math.round(r.top) + (r.height - content) / 2 + asc - origin.top) * sy) / sy + origin.top;
            const data = node.data;
            const how = cs.textTransform;
            const own = inPlane(turnOf(parent, turns));
            const turn = page ? page.then(own ?? UPRIGHT) : own;
            /** Draws `data[from, to)` in the box the browser gave it. */
            const put = (from, to, r) => {
                if (r.width <= 0)
                    return;
                const str = shown(data, from, to, how);
                if (turn) {
                    // A turn, a scale and a skew all keep a box's centre in the middle of the upright box round it.
                    const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
                    ctx.save();
                    ctx.translate(...(page ? page.at(cx, cy) : [cx, cy]));
                    ctx.transform(turn.a, turn.b, turn.c, turn.d, 0, 0);
                    ctx.fillText(str, -ctx.measureText(str).width / 2, asc - content / 2);
                    ctx.restore();
                    return;
                }
                // A transform that changed the length shows text the DOM offsets do not describe: keep it inside its box.
                if (str.length !== to - from && ctx.measureText(str).width > r.width)
                    ctx.fillText(str, r.left, baseline(r), r.width);
                else
                    ctx.fillText(str, r.left, baseline(r));
            };
            for (const word of data.matchAll(/\S+/g)) {
                const at = word.index;
                const end = at + word[0].length;
                range.setStart(node, at);
                range.setEnd(node, end);
                const rects = range.getClientRects();
                if (rects.length === 0)
                    continue;
                if (rects.length === 1) {
                    put(at, end, rects[0]);
                    continue;
                }
                // Split over lines: one character (code point) at a time, each at its own box.
                for (let k = at; k < end;) {
                    const n = data.codePointAt(k) > 0xffff ? 2 : 1;
                    range.setStart(node, k);
                    range.setEnd(node, k + n);
                    put(k, k + n, range.getBoundingClientRect());
                    k += n;
                }
            }
        }
    }
    range.detach();
}
export function text(opts = {}) {
    const selector = opts.selector ?? "[data-paint-ink]";
    const carries = opts.carried ?? true;
    return {
        kind: "ink",
        writes: ["ink"],
        props: { ...opts },
        with: (p) => text({ ...opts, ...p }),
        report: () => ({ kind: "ink", selector }),
        init(gl, fctx) {
            if (!fctx.surface)
                throw new Error(TEXT_NEEDS_SURFACE);
            const canvas = document.createElement("canvas");
            const c2d = canvas.getContext("2d");
            if (!c2d)
                throw new Error("paint-kit: fields.text needs a 2D canvas context");
            const layout = { ctx: c2d, w: 0, h: 0 };
            // The ink is laid out from the surface's box: the canvas standalone, the host's surface in host mode.
            const surface = fctx.surface;
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            // Linear for the carried read; the uncarried one fetches its texel, which filtering does not touch.
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            let built;
            let dirty = true;
            const elements = () => Array.from(document.querySelectorAll(selector));
            const mine = new Set();
            const releaseRule = useHideRule();
            const stale = () => {
                dirty = true;
                fctx.invalidate();
            };
            const ro = new ResizeObserver(stale);
            // New words, a class or an inline style may change what the ink shows and leave the box as it was.
            const mo = new MutationObserver(stale);
            // Observing only new elements: an observer fires once when it starts watching, so re-observing all of
            // them on every layout would ask for a redraw after every redraw.
            const watched = new Set();
            const observe = (els) => {
                for (const el of els) {
                    if (watched.has(el))
                        continue;
                    watched.add(el);
                    ro.observe(el);
                    if (el !== document.documentElement)
                        mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "style"] });
                }
            };
            observe([document.documentElement, ...elements()]);
            const fonts = document.fonts;
            fonts?.addEventListener("loadingdone", stale);
            window.addEventListener("resize", stale);
            // A CSS transition or animation on the words, the canvas or a box round either moves them with no other sign.
            const onMoved = (e) => {
                const box = e.target;
                if (box instanceof Element && [...elements(), ...(surface.element ? [surface.element] : [])].some((el) => box.contains(el) || el.contains(box)))
                    stale();
            };
            const MOVED = ["transitionend", "animationend"];
            for (const type of MOVED)
                document.addEventListener(type, onMoved);
            // Where each inked element sits on the surface: a scroll that moves none of them (all fixed) lays nothing out again.
            const places = () => {
                const o = surface.rect();
                return elements().map((el) => {
                    const r = el.getBoundingClientRect();
                    return `${r.left - o.left} ${r.top - o.top}`;
                }).join();
            };
            let placed = "";
            const onScroll = (e) => {
                const inside = e.target instanceof Element && e.target.closest(selector) !== null;
                if (!dirty && (inside || places() !== placed))
                    stale();
            };
            // On the way down: a scroll inside the page (an element with its own scroll bar) does not bubble.
            window.addEventListener("scroll", onScroll, { passive: true, capture: true });
            const relayout = (w, h) => {
                if (canvas.width !== w || canvas.height !== h) {
                    canvas.width = w;
                    canvas.height = h;
                }
                layout.w = w;
                layout.h = h;
                const els = elements();
                const now = new Set(els);
                // An element that no longer matches shows its text again.
                for (const el of mine)
                    if (!now.has(el))
                        (mine.delete(el), show(el, mine));
                for (const el of els)
                    (mine.add(el), hide(el, mine));
                observe(els);
                mo.takeRecords(); // the hiding above is not a change of the page's
                drawText(layout, els, surface);
                placed = places();
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
                gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                dirty = false;
            };
            const builtFor = (sheet) => {
                const carried = carries && !!sheet.rest && sheet.readsRest;
                if (!built || built.float !== sheet.float || built.carried !== carried) {
                    const shared = sharedProgram(gl, VS_FULLSCREEN, HEADER + (carried ? "#define PK_CARRIED\n" : "") + sheetDefines(sheet.float) + GLSL_SHEET + FS);
                    built?.shared.release();
                    built = { float: sheet.float, carried, shared };
                }
                return built;
            };
            const rt = {
                stateful: false,
                local: true,
                build: (sheet) => void builtFor(sheet),
                draw(sheet) {
                    if (dirty || layout.w !== sheet.w || layout.h !== sheet.h)
                        relayout(sheet.w, sheet.h);
                    const { carried, shared } = builtFor(sheet);
                    sheet.out.bind();
                    shared.use();
                    if (carried)
                        bindTexture(gl, shared.loc("uRest"), 1, sheet.rest.tex);
                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D, tex);
                    gl.uniform1i(shared.loc("uText"), 0);
                    quad(gl);
                },
                resize() {
                    dirty = true;
                },
                dispose() {
                    ro.disconnect();
                    mo.disconnect();
                    watched.clear();
                    fonts?.removeEventListener("loadingdone", stale);
                    window.removeEventListener("resize", stale);
                    for (const type of MOVED)
                        document.removeEventListener(type, onMoved);
                    window.removeEventListener("scroll", onScroll, { capture: true });
                    for (const el of mine)
                        show(el, mine);
                    mine.clear();
                    releaseRule();
                    built?.shared.release();
                    built = undefined;
                    gl.deleteTexture(tex);
                },
            };
            return withStill(rt, () => !dirty);
        },
    };
}
