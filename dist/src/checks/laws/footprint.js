import { hideText, round } from "../frames.js";
import { openPage } from "../harness.js";
import { lawVerdict, airLightsOff, json, lawSchemeReading, MIN_SET_PX, RELIGHT_T, restore } from "./ctx.js";
import { linearRgba } from "./haze.js";
import { linearReadError } from "./headroom.js";
import { frameToPage, lawCamera } from "./view.js";
/** Pixels (builder) every read pixel keeps from the horizon, bare ground and another slot: a half-pixel move shifts an edge by half a pixel and the GPU's filtering spreads it about one more, so two clear both. */
export const FOOT_ERODE = 2;
/**
 * The reference's scale (the spec's "a reference drawn at four times the size and averaged down"). The brief's rule
 * (Task 28 driver's ruling 5): time it, and open it at twice the view when a row passes 100 s; thresholds.json's
 * `relight.footprintMean` says which scale the readings used and how long the reference took.
 */
export const REF_SCALE = 4;
/**
 * (b)'s instants (the owner's item 1, 2026-12-02, fixed before any reading under it): 16 times, `t0 + 30 frac(k phi)`
 * for k = 0 to 15, phi = 0.6180339887, so k = 0 is the law's own time and the rest are a golden-ratio low-discrepancy
 * set over 30 s: no instant locks to a wave period. One instant of a moving sea scatters the far mean by a standard
 * deviation of 0.021 to 0.032 (.planning/sdd/2026-12-01-phase-4-bar15-water/footprint-6c-diagnosis.md, section 2).
 */
export const FOOT_INSTANTS = 16;
export const FOOT_SPAN = 30;
export const footprintInstants = (t0) => Array.from({ length: FOOT_INSTANTS }, (_, k) => t0 + FOOT_SPAN * ((k * 0.6180339887) % 1));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return [a[0] / l, a[1] / l, a[2] / l];
};
/**
 * The camera turned about its eye so the image moves by (dx, dy) px (x right, y down) at the frame's centre, in a
 * frame `h` px high (lab/footprint-baked scene.mjs `shifted`, EXP-001's half-pixel shift): the target moves along the
 * camera's right and up by -dx and +dy pixels' worth of the view's height at the target's distance.
 */
export function footShifted(cam, dx, dy, h) {
    const f = sub(cam.target, cam.eye);
    const dist = Math.hypot(f[0], f[1], f[2]);
    const fw = unit(f);
    const r = unit(cross(fw, cam.up));
    const u = cross(r, fw);
    const px = ((2 * Math.tan((cam.fovY * Math.PI) / 360)) / h) * dist;
    const t = [0, 1, 2].map((i) => cam.target[i] - r[i] * dx * px + u[i] * dy * px);
    return { ...cam, eye: [...cam.eye], target: t };
}
/**
 * The far third of a view (header). `covered(p)` says whether frame pixel p is fully covered in the linear output;
 * null when no pixel is read.
 */
export function farThird(v, grid, covered) {
    const n = v.w * v.h;
    const slot = new Int32Array(n).fill(-1);
    for (let y = 0; y < v.h; y++)
        for (let x = 0; x < v.w; x++) {
            const p = y * v.w + x;
            if (!covered(p))
                continue;
            const at = frameToPage(v, [(x + 0.5) / v.w, (y + 0.5) / v.h]);
            if (!at)
                continue;
            const tx = Math.min(grid.w - 1, Math.max(0, Math.floor(at[0] * grid.w)));
            const ty = Math.min(grid.h - 1, Math.max(0, Math.floor(at[1] * grid.h)));
            slot[p] = Math.max(0, Math.round(grid.slot[ty * grid.w + tx]));
        }
    const e = FOOT_ERODE;
    const read = [];
    let top = Infinity;
    let bottom = -Infinity;
    for (let y = e; y < v.h - e; y++)
        for (let x = e; x < v.w - e; x++) {
            const s = slot[y * v.w + x];
            if (s < 0)
                continue;
            let all = true;
            for (let dy = -e; dy <= e && all; dy++)
                for (let dx = -e; dx <= e && all; dx++)
                    all = slot[(y + dy) * v.w + x + dx] === s;
            if (!all)
                continue;
            read.push(y * v.w + x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
        }
    if (!read.length)
        return null;
    const cut = top + (bottom - top + 1) / 3;
    return { px: Int32Array.from(read.filter((p) => Math.floor(p / v.w) < cut)), top, cut, bottom };
}
/** The mean absolute change between two display frames over pixels `px` and R, G, B, in 8-bit levels. */
export function meanAbsRgb(a, b, px) {
    let s = 0;
    for (const p of px)
        for (let c = 0; c < 3; c++)
            s += Math.abs(a.data[p * 4 + c] - b.data[p * 4 + c]);
    return px.length ? s / (3 * px.length) : 0;
}
/** A display frame box-averaged `k` x `k` down (R, G, B and A as floats, 8-bit levels): the 4x reference's frame on the page's pixels. */
export function boxDownRgb(f, k) {
    const w = Math.floor(f.w / k);
    const h = Math.floor(f.h / k);
    const out = new Float32Array(w * h * 4);
    for (let y = 0; y < h * k; y++) {
        const row = Math.floor(y / k) * w;
        for (let x = 0; x < w * k; x++) {
            const i = (y * f.w + x) * 4;
            const o = (row + Math.floor(x / k)) * 4;
            for (let c = 0; c < 4; c++)
                out[o + c] += f.data[i + c] / (k * k);
        }
    }
    return { w, h, data: out };
}
/** (a)'s reading per shift (header, driver's ruling 2): the page's change minus its reference's under the same shift. */
export const shimmerExcess = (s) => ({ x: s.x - s.refX, y: s.y - s.refY });
/** (a)'s reading: the larger of the two shifts' (header). */
export const shimmerReading = (s) => {
    const e = shimmerExcess(s);
    return Math.max(e.x, e.y);
};
/** The mean of `y` over pixels `px`. */
export function meanOver(y, px) {
    let s = 0;
    for (const p of px)
        s += y[p];
    return px.length ? s / px.length : 0;
}
/** Per column of a `w` px wide frame, the mean of `y` over that column's pixels in `px`; NaN for a column with none. */
export function columnProfile(y, w, px) {
    const sum = new Float64Array(w);
    const cnt = new Float64Array(w);
    for (const p of px) {
        sum[p % w] += y[p];
        cnt[p % w] += 1;
    }
    return Float64Array.from(sum, (s, x) => (cnt[x] > 0 ? s / cnt[x] : NaN));
}
/** The width at half height of a column profile (header); null when it has no finite value or no rise over its base. */
export function halfWidth(p) {
    let peakAt = -1;
    let peak = -Infinity;
    let base = Infinity;
    for (let i = 0; i < p.length; i++) {
        const v = p[i];
        if (!Number.isFinite(v))
            continue;
        if (v > peak)
            (peak = v), (peakAt = i);
        base = Math.min(base, v);
    }
    if (peakAt < 0 || !(peak > base))
        return null;
    const level = base + (peak - base) / 2;
    const ok = (i) => i >= 0 && i < p.length && Number.isFinite(p[i]) && p[i] >= level;
    let clipped = false;
    let l = peakAt;
    while (ok(l - 1))
        l--;
    let left;
    if (l - 1 >= 0 && Number.isFinite(p[l - 1]))
        left = l - 1 + (level - p[l - 1]) / (p[l] - p[l - 1]);
    else
        (left = l - 0.5), (clipped = true);
    let r = peakAt;
    while (ok(r + 1))
        r++;
    let right;
    if (r + 1 < p.length && Number.isFinite(p[r + 1]))
        right = r + (p[r] - level) / (p[r] - p[r + 1]);
    else
        (right = r + 0.5), (clipped = true);
    return { width: right - left, left, right, peakAt, peak, base, clipped };
}
const WORD = { pass: "pass", fail: "FAIL", partial: "PARTIAL" };
const rel = (a, b) => Math.abs(a / b - 1);
/** The measured keys of a reading (none when it was not read). */
export function footprintMeasured(r) {
    if ("notRead" in r || "broken" in r)
        return {};
    const m = {
        "footprint.shimmer": shimmerReading(r.shimmer),
        "footprint.shimmerX": shimmerExcess(r.shimmer).x,
        "footprint.shimmerY": shimmerExcess(r.shimmer).y,
        "footprint.shimmerPageX": r.shimmer.x,
        "footprint.shimmerPageY": r.shimmer.y,
        "footprint.shimmerRefX": r.shimmer.refX,
        "footprint.shimmerRefY": r.shimmer.refY,
        "footprint.mean": rel(r.mean.page, r.mean.ref),
        "footprint.meanPage": r.mean.page,
        "footprint.meanRef": r.mean.ref,
        "footprint.px": r.px,
        "footprint.refScale": r.ref.scale,
        "footprint.refMs": r.ref.ms,
        "footprint.instants": r.mean.instants.length,
    };
    if (r.readMs !== undefined)
        m["footprint.readMs"] = r.readMs;
    if (r.width && !("notRead" in r.width)) {
        m["footprint.width"] = rel(r.width.page.width, r.width.ref.width);
        m["footprint.widthPage"] = r.width.page.width;
        m["footprint.widthRef"] = r.width.ref.width;
    }
    return m;
}
/** The footprint law's verdict: (a) and (b), each named in the line; a fail outranks a partial. */
export function footprintVerdict(r, lim) {
    if ("broken" in r)
        return { status: "fail", line: `footprint FAIL (the reading throws: ${r.broken})`, measured: {} };
    if ("notRead" in r)
        return { status: "partial", line: `footprint PARTIAL (${r.notRead})`, measured: {} };
    const parts = [];
    const where = `over the far third (${r.px} px, rows ${r.rows.top} to ${Math.ceil(r.rows.cut) - 1})`;
    {
        const s = shimmerReading(r.shimmer);
        const e = shimmerExcess(r.shimmer);
        const t = `${where} a half-pixel turn changes the frame by ${round(r.shimmer.x, 4)} levels sideways and ${round(r.shimmer.y, 4)} down, the ${r.ref.scale}x reference by ${round(r.shimmer.refX, 4)} and ${round(r.shimmer.refY, 4)}, so ${round(e.x, 4)} and ${round(e.y, 4)} over the reference`;
        parts.push(s < lim.shimmer ? { tag: "a", status: "pass", text: `${t}, under ${lim.shimmer}` } : { tag: "a", status: "fail", text: `the far part shimmers: ${t}, not under ${lim.shimmer}` });
    }
    {
        const m = rel(r.mean.page, r.mean.ref);
        const mt = `the mean luminance over ${r.mean.instants.length} instants is ${round(r.mean.page, 5)} against the ${r.ref.scale}x reference's ${round(r.mean.ref, 5)}, off by ${round(m, 4)}`;
        const mOk = m < lim.mean;
        // The width is information only (header): printed where a sun path is declared, never judged.
        let wt = "";
        if (r.width === null)
            wt = "";
        else if ("notRead" in r.width)
            wt = `; the sun's path's width (reported, not judged) is not read: ${r.width.notRead}`;
        else
            wt = `; the sun's path is ${round(r.width.page.width, 2)} px wide at half height against the reference's ${round(r.width.ref.width, 2)} px, off by ${round(rel(r.width.page.width, r.width.ref.width), 4)} (reported, not judged)`;
        parts.push(mOk ? { tag: "b", status: "pass", text: `${where} ${mt}, under ${lim.mean}${wt}` } : { tag: "b", status: "fail", text: `the far mean departs from the reference (${mt}, not under ${lim.mean})${wt}` });
    }
    return lawVerdict("footprint", parts, footprintMeasured(r), { a: ["footprintShimmer"], b: ["footprintMean"] });
}
/**
 * The linear luminance of the open page's whole frame, box-averaged `k` x `k` down, rows top down: reduced in the page,
 * so a reference frame of REF_SCALE^2 times the pixels sends only the page's frame's worth back.
 */
export async function linearLumDown(h, k) {
    const r = await h.hook(`(() => { const W = innerWidth, H = innerHeight, k = ${k}, w = Math.floor(W / k), h = Math.floor(H / k); const out = new Float32Array(w * h); const l = __paint.linear(0, 0, W, H); const d = l.data; for (let y = 0; y < h * k; y++) { const row = Math.floor(y / k) * w; for (let x = 0; x < w * k; x++) { const i = (y * W + x) * 4; out[row + Math.floor(x / k)] += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / (k * k); } } const b = new Uint8Array(out.buffer); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return { w, h, b64: btoa(s) }; })()`);
    const buf = Buffer.from(r.b64, "base64");
    return { w: r.w, h: r.h, y: new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)) };
}
/** The footprint law's reading on an open page (header). Puts the camera and every light back. */
export async function readFootprint(c, scale = REF_SCALE) {
    const cam = await lawCamera(c);
    if (cam.kind !== "perspective")
        return { notRead: "the page does not draw through a perspective camera, so every pixel's footprint is one texel and nothing is filtered" };
    const tStart = Date.now();
    try {
        const [w, h] = await c.h.hook("[innerWidth, innerHeight]");
        const grid = await c.h.hookPacked("(() => { const s = __paint.stats(); const r = __paint.sheetRegion(0, 0, innerWidth, innerHeight); return { slot: r.slot, w: s.sheetW, h: s.sheetH }; })()");
        const lin = await linearRgba(c, w, h);
        const full = c.th("relight.fullCoverage");
        const far = farThird({ camera: cam, w, h }, grid, (p) => lin[p * 4 + 3] >= full);
        if (!far || far.px.length < MIN_SET_PX)
            return { notRead: `the far third holds ${far?.px.length ?? 0} px whose ray meets the plane on a fully covered surface, ${FOOT_ERODE} px inside its slot, under ${MIN_SET_PX}` };
        const lum = new Float32Array(w * h);
        for (let p = 0; p < lum.length; p++)
            lum[p] = 0.2126 * lin[p * 4] + 0.7152 * lin[p * 4 + 1] + 0.0722 * lin[p * 4 + 2];
        // (a), the page's frames
        const base = await c.h.shot();
        const camX = footShifted(cam, 0.5, 0, h);
        const camY = footShifted(cam, 0, 0.5, h);
        await c.h.hook(`__paint.setCamera(${json(camX)})`);
        const sx = await c.h.shot();
        await c.h.hook(`__paint.setCamera(${json(camY)})`);
        const sy = await c.h.shot();
        await c.h.hook(`__paint.setCamera(${json(cam)})`);
        // (b) and (a)'s reference
        const tRef = Date.now();
        const ref = await reference(c, cam, w, h, scale, far.px);
        const ms = Date.now() - tRef;
        const shimmer = { x: meanAbsRgb(base, sx, far.px), y: meanAbsRgb(base, sy, far.px), refX: meanAbsRgb(ref.base, ref.x, far.px), refY: meanAbsRgb(ref.base, ref.y, far.px) };
        // (b) over the instants: k = 0 is the law's time (read above); the rest step the open page's time.
        const t0 = c.t ?? RELIGHT_T;
        const instants = footprintInstants(t0);
        const pageEach = [meanOver(lum, far.px)];
        try {
            for (const t of instants.slice(1)) {
                await c.h.hook(`__paint.setTime(${t})`);
                const l = await linearRgba(c, w, h);
                const y = new Float32Array(w * h);
                for (const p of far.px)
                    y[p] = 0.2126 * l[p * 4] + 0.7152 * l[p * 4 + 1] + 0.0722 * l[p * 4 + 2];
                pageEach.push(meanOver(y, far.px));
            }
        }
        finally {
            await c.h.hook(`__paint.setTime(${t0})`);
        }
        const refEach = [meanOver(ref.lum, far.px), ...ref.later];
        const avg = (v) => v.reduce((a, b) => a + b, 0) / v.length;
        const mean = { page: avg(pageEach), ref: avg(refEach), instants, pageEach, refEach };
        let width = null;
        if (c.target.bar?.footprint?.sunPath === true) {
            const pw = halfWidth(columnProfile(lum, w, far.px));
            const rw = halfWidth(columnProfile(ref.lum, w, far.px));
            width = pw && rw ? { page: pw, ref: rw } : { notRead: `the far third's column profile has no rise over its least value (${pw ? "the reference's" : "the page's"})` };
        }
        return { px: far.px.length, rows: { top: far.top, cut: far.cut, bottom: far.bottom }, shimmer, mean, width, ref: { scale, ms }, readMs: Date.now() - tStart };
    }
    catch (e) {
        return linearReadError(e);
    }
    finally {
        await c.h.hook(`__paint.setCamera(${json(cam)})`).catch(() => undefined);
        await restore(c);
    }
}
/** The reference (header): the page's URL opened at `scale` times the frame, the same scheme, its luminance and display frames box-averaged down. */
async function reference(c, cam, w, h, scale, far) {
    const dark = await c.h.hook("matchMedia('(prefers-color-scheme: dark)').matches");
    const r = await openPage(c.h.url, { width: w * scale, height: h * scale, dpr: 1, dark, readyTimeout: 120_000 });
    try {
        await hideText(r);
        await airLightsOff({ h: r, lights: await r.hook("__paint.lights()") });
        // The law's camera first, so the luminance and the display frames read the same view even where the page's own
        // paint-time camera differs from the one the law read.
        await r.hook(`__paint.setCamera(${json(cam)})`);
        const down = await linearLumDown(r, scale);
        if (down.w !== w || down.h !== h)
            throw new Error(`footprint: the reference reads ${down.w} x ${down.h} after averaging down, not the page's ${w} x ${h}`);
        const frame = async () => {
            const f = boxDownRgb(await r.shot(), scale);
            if (f.w !== w || f.h !== h)
                throw new Error(`footprint: the reference's display frame reads ${f.w} x ${f.h} after averaging down, not the page's ${w} x ${h}`);
            return f;
        };
        const base = await frame();
        await r.hook(`__paint.setCamera(${json(footShifted(cam, 0.5 * scale, 0, h * scale))})`);
        const x = await frame();
        await r.hook(`__paint.setCamera(${json(footShifted(cam, 0, 0.5 * scale, h * scale))})`);
        const y = await frame();
        // (b)'s later instants (k >= 1): the same open reference stepped with setTime; only the far third's mean is kept.
        await r.hook(`__paint.setCamera(${json(cam)})`);
        const later = [];
        for (const t of footprintInstants(c.t ?? RELIGHT_T).slice(1)) {
            await r.hook(`__paint.setTime(${t})`);
            later.push(meanOver((await linearLumDown(r, scale)).y, far));
        }
        return { lum: down.y, later, base, x, y };
    }
    finally {
        await r.close();
    }
}
/** The footprint law's limits from the thresholds (the width has none: header). */
export const footprintLimits = (th) => ({ shimmer: th("relight.footprintShimmer"), mean: th("relight.footprintMean") });
/** The law relight runs (src/checks/relight.ts, `LAWS`). */
export async function footprint(c) {
    return footprintVerdict(await readFootprint(c), footprintLimits(c.th));
}
/** The footprint law's reading on one page in one scheme, with no limit in use (the gap rule's readings, scripts/measure.mjs). */
export async function footprintSchemeReading(target, opts, scheme) {
    return lawSchemeReading("footprint", target, opts, scheme, readFootprint);
}
