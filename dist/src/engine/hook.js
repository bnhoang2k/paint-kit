// `window.__paint`: the one debug hook the checks drive a page through. It holds no engine state; it turns
// check calls into engine calls and does the read-backs (on demand only).
import { lumAt } from "./colour.js";
import { madeBy, sameMaker } from "./kit.js";
/** The ink source a `setInk` call names, checked: anything but "text" or "picture" throws (checks call the hook by string, so a typo would otherwise be a silent no-op). */
export function checkInkSource(source) {
    if (source === "text" || source === "picture")
        return source;
    throw new Error(`setInk: unknown ink source ${JSON.stringify(source)}; use "text" or "picture"`);
}
/**
 * The part a `closeUp` call names, checked: a picture of whole px that the GPU's largest texture holds, and a corner inside it.
 * `scale`: the most texture px the page draws per CSS px (its device ratio, times `sheetScale` where that is over 1).
 */
export function checkCloseUp(p, maxTexture, scale) {
    const { width, height, x, y } = p;
    if (![width, height, x, y].every(Number.isInteger) || width < 1 || height < 1 || x < 0 || y < 0 || x >= width || y >= height)
        throw new RangeError(`__paint.closeUp: a part is { width, height, x, y } in whole CSS px, its corner inside the picture, or null; got ${JSON.stringify(p)}`);
    if (Math.round(Math.max(width, height) * scale) > maxTexture)
        throw new RangeError(`__paint.closeUp: a picture of ${width} x ${height}${scale === 1 ? "" : ` at ${scale} px per CSS px`} is over this device's largest texture, ${maxTexture} px`);
    return { width, height, x, y };
}
/** The linear read's one error, where there are no float render targets (`?nofloat=1`, the 2D fallback). */
export const LINEAR_NEEDS_FLOAT = "paint-kit: the linear read needs float render targets";
/** The linear read's error when its RGBA16F target is not framebuffer-complete: a read would return zeros silently. */
export const LINEAR_TARGET_INCOMPLETE = "paint-kit: the linear read's float render target is incomplete";
/**
 * `stats()` on a host painter whose output is linear: its percentiles are of display light, which that frame is not.
 * It refuses before it reads anything (`info().output`).
 */
export const STATS_NEEDS_DISPLAY = "paint-kit: stats() reads display light; a host painter with linear output has none (read it with linear())";
/** A host frame read (`stats`, a direct `linear`) of a multisampled framebuffer: readPixels cannot read one and gives zeros. */
export const HOST_READ_MULTISAMPLED = "paint-kit: a host frame read needs a single-sampled PaintHost.framebuffer (resolve a multisampled one first)";
/** A host frame read whose readPixels raised a GL error (it would give zeros): the message ends with the error code. */
export const HOST_READ_FAILED = "paint-kit: the host frame read failed with a GL error";
/** One slot's material as `__paint.materials()` reports it: read only, with its structural flags. */
export function materialReport(m) {
    return {
        id: m.id,
        laws: [...m.laws],
        ...(m.colourLed ? { colourLed: m.colourLed } : {}),
        ...(m.plain ? { plain: m.plain } : {}),
        ...(m.grating ? { grating: true } : {}),
        ...(m.film ? { film: { range: [m.film.range[0], m.film.range[1]], ior: m.film.ior, base: m.film.base } } : {}),
        ...(m.transmit ? { transmit: true } : {}),
        ...(m.absorb ? { absorb: true } : {}),
        ...(m.glint ? { glint: true } : {}),
        ...(m.soft ? { soft: true } : {}),
        ...(typeof m.uniforms?.["rough"] === "number" ? { rough: m.uniforms["rough"] } : {}),
        ...(typeof m.uniforms?.["aniso"] === "number" ? { aniso: m.uniforms["aniso"] } : {}),
        ...(m.id === "paper" && typeof m.props?.["varnish"] === "number" && m.props["varnish"] > 0 ? { varnish: Math.min(1, m.props["varnish"]) } : {}),
    };
}
/**
 * One field's `__paint.fields()` entry: its own `report` (plain data, copied so the page keeps nothing of it), or its
 * kind. `grid` 0 reports no points (the no-WebGL path, which has no sheet).
 */
export function fieldReport(f, t, grid, sheet) {
    return f.report ? structuredClone(f.report(t, grid, sheet)) : { kind: f.kind };
}
export const SHEET_GRID = 64;
const BINS = 1024;
/** Luminance percentiles (Rec. 709 weights on the encoded 0..1 values) from a 1024-bin histogram. */
export function lumaPercentiles(data, ps) {
    const hist = new Uint32Array(BINS);
    const n = data.length / 4;
    // 8-bit levels, or display values 0..1 from a float host target (host mode, display output).
    const full = data instanceof Float32Array ? 1 : 255;
    for (let i = 0; i < data.length; i += 4) {
        const l = lumAt(data, i) / full;
        hist[Math.max(0, Math.min(BINS - 1, Math.floor(l * BINS)))]++;
    }
    return ps.map((p) => {
        const want = p * n;
        let seen = 0;
        for (let b = 0; b < BINS; b++) {
            seen += hist[b];
            if (seen >= want)
                return (b + 0.5) / BINS;
        }
        return 1;
    });
}
/** A light's props with each per-frame prop (a function of t, as a moving glow's `at`) read at time `t`. */
export function propsNow(props, t) {
    return Object.fromEntries(Object.entries(props).map(([k, v]) => [k, typeof v === "function" ? v(t) : v]));
}
function withProps(l, props) {
    const next = { ...l.props, ...props };
    // The rebuilt light is the same part of the page, so it keeps the kit's mark (kit.ts).
    return sameMaker(l, l.with ? l.with(next) : { ...l, props: next });
}
/**
 * The hook's setter for one kind of part, `setMaterial` or `setField`. `set(i, props)` replaces part i by its `with` of
 * the props in force with `props` laid over; the rebuilt part keeps the kit's mark (kit.ts), so `parts()` still names
 * its factory. `set(i, null)` puts back the part the page declared at i. A put-back happens only while the part the
 * hook drew is still drawn: once the page sets its own parts, those are what it declares.
 */
function partSetter(what, noun, list, put, name) {
    const changed = new Map();
    const replace = (i, part) => {
        const parts = list().slice();
        parts[i] = part;
        put(parts);
    };
    return (i, props) => {
        const part = list()[i];
        if (!part)
            throw new RangeError(`__paint.${what}: no ${noun} at index ${i}`);
        const kept = changed.get(i);
        const live = kept && kept.drawn === part ? kept : undefined;
        if (props === null) {
            changed.delete(i);
            if (live)
                replace(i, live.declared);
            return;
        }
        if (typeof props !== "object" || Array.isArray(props))
            throw new TypeError(`__paint.${what}: props are an object of settings or null, got ${JSON.stringify(props)}`);
        if (!part.with)
            throw new Error(`__paint.${what}: ${noun} ${i} (${name(part)}) has no with, so the hook cannot rebuild it with other props (a part the page wrote itself, or fields.burn, which the page and its ember hold)`);
        const next = sameMaker(part, part.with({ ...part.props, ...props }));
        changed.set(i, { declared: live ? live.declared : part, drawn: next });
        replace(i, next);
    };
}
/** Installs `window.__paint` for this engine (the latest painter on a page owns it). `ready` starts false. */
export function installHook(e) {
    const lightAt = (i) => {
        const l = e.lights()[i];
        if (!l)
            throw new RangeError(`__paint: no light at index ${i}`);
        return l;
    };
    // Lights the hook changed, by index: the light the page declared there and the one the hook drew. A put-back happens
    // only while the hook's light is still drawn, as `partSetter`'s.
    const lightChanges = new Map();
    const changeLight = (i, next) => {
        const cur = lightAt(i);
        const kept = lightChanges.get(i);
        lightChanges.set(i, { declared: kept && kept.drawn === cur ? kept.declared : cur, drawn: next });
        replaceLight(i, next);
    };
    const replaceLight = (i, l) => {
        const ls = e.lights().slice();
        ls[i] = l;
        e.setLights(ls);
    };
    const hook = {
        ready: false,
        setTime: (t) => e.setTime(t),
        setPointerPath: (path) => e.setPointerPath(path),
        setTilt: (deg) => e.setTilt(deg),
        tilt: () => {
            const [a, b] = e.tilt();
            return [a, b];
        },
        tiltOptions: () => {
            const t = e.tiltOptions();
            return t ? { max: t.max, drive: t.drive } : null;
        },
        up: () => {
            const [x, y, z] = e.up();
            return [x, y, z];
        },
        air: () => {
            const a = e.air();
            return a ? { density: a.density, metres: a.metres } : null;
        },
        setAir: (a) => e.setAir(a === null ? null : { density: a.density, metres: a.metres }),
        unbounded: () => e.unbounded(),
        camera: () => structuredClone(e.camera()),
        setCamera: (c) => e.setCamera(c),
        sky: () => structuredClone(e.sky()),
        setLight(i, props) {
            if (props !== null)
                return changeLight(i, withProps(lightAt(i), props));
            const cur = lightAt(i);
            const kept = lightChanges.get(i);
            lightChanges.delete(i);
            if (kept && kept.drawn === cur)
                replaceLight(i, kept.declared);
        },
        moveLight(i, step, swing) {
            const l = lightAt(i);
            if (!l.testPositions)
                throw new Error(`__paint.moveLight: light ${i} (${l.id}) declares no test positions`);
            changeLight(i, withProps(l, l.testPositions(step, swing)));
        },
        hold: (on) => e.hold(on === true),
        defer: (on) => e.defer(on === true),
        flush: () => e.flush(),
        closeUp: (part) => e.closeUp(part),
        setMaterial: partSetter("setMaterial", "material", () => e.materials(), (ms) => e.setMaterials(ms), (m) => m.id),
        setField: partSetter("setField", "field", () => e.fields(), (fs) => e.setFields(fs), (f) => madeBy(f) ?? f.kind),
        setPalette(tokens) {
            for (const [k, v] of Object.entries(tokens))
                document.documentElement.style.setProperty(k, v);
            e.paletteChanged();
        },
        tokens() {
            const t = e.tokens();
            return t ? { ground: t.ground, ink: t.ink, accents: [...t.accents], ...(t.named ? { named: { ...t.named } } : {}) } : null;
        },
        setDetail: (d) => e.setDetail(d),
        detail: () => e.detail(),
        setInk: (on, source) => e.setInk(on, source === undefined ? undefined : checkInkSource(source)),
        grain: () => e.grain(),
        setGrain: (g) => e.setGrain(g),
        screen: () => e.screen(),
        setScreen: (on) => e.setScreen(on === true),
        stats() {
            // Refused before the read: a linear host would pay a whole-rect float read only to throw.
            if (e.info().output === "linear")
                throw new Error(STATS_NEEDS_DISPLAY);
            const [p5, p50, p95, p99] = lumaPercentiles(e.readCanvas().data, [0.05, 0.5, 0.95, 0.99]);
            // The info after the read, as before (a standalone read draws, and counts that frame).
            return { p5, p50, p95, p99, ...hook.info() };
        },
        info() {
            const { output: _output, ...info } = e.info();
            return info;
        },
        sheet: () => ({ w: SHEET_GRID, h: SHEET_GRID, ...e.sheetGrid(SHEET_GRID) }),
        sheetRegion: (x, y, w, h) => e.sheetRegion(x, y, w, h),
        linear(x, y, w, h) {
            if (![x, y, w, h].every(Number.isFinite) || !(w > 0 && h > 0))
                throw new RangeError(`__paint.linear: a region is x, y, w, h in CSS px, w and h above 0; got ${JSON.stringify([x, y, w, h])}`);
            return e.readLinear(x, y, w, h);
        },
        surroundProbe: (dirs, normals) => e.surroundProbe(dirs, normals),
        waterProbe: (points, t, foot) => e.waterProbe(points, t, foot),
        waterProbeRows: (rows) => e.waterProbeRows(rows),
        exportMaps: (width, height, opts) => e.exportMaps(width, height, opts),
        setReduced: (on) => e.setReduced(on),
        setAlbedoView: (on) => e.setAlbedoView(on),
        laws: () => e.laws(),
        lights: () => e.lights().map((l) => {
            const region = l.region?.(e.time());
            const props = structuredClone(propsNow(l.props, e.time()));
            return { id: l.id, laws: [...l.laws], props, ...(typeof props["level"] === "number" ? { level: props["level"] } : {}), ...(region ? { region: { at: [region.at[0], region.at[1]], radius: region.radius } } : {}), ...(l.surround ? { surround: true } : {}), ...(l.dome ? { dome: true } : {}), ...(l.inAir ? { inAir: true } : {}) };
        }),
        materials: () => e.materials().map(materialReport),
        parts: () => ({
            fields: e.fields().map((f) => ({ id: f.kind, from: madeBy(f) })),
            materials: e.materials().map((m) => ({ id: m.id, from: madeBy(m), laws: [...m.laws] })),
            lights: e.lights().map((l) => ({ id: l.id, from: madeBy(l) })),
        }),
        fields: () => e.fieldReports(SHEET_GRID),
        motion: () => e.motion(),
    };
    window.__paint = hook;
    return hook;
}
