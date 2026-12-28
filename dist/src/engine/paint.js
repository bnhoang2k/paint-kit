// paint(): wires palette, fields, sheet, shade pass and frame loop to one canvas, and installs the hook. paint(host):
// the same core drawn into a host's box of its target on the host's clock, with no loop, canvas, fallback or
// reduced-motion read of its own (host mode, host.ts).
import { HOST_CAMERA_OPTION, HOST_CAMERA_READ, HOST_CAMERA_SET, cameraMatrices, checkCameraUse, checkPerspectiveUse, sheetCamera } from "./camera.js";
import { enterFallback, lawsOf } from "./fallback.js";
import { FAULT_DEFINES, faultOn, mixUniforms, PART_STALE } from "./faults.js";
import { checkAir } from "./glsl/air.js";
import { mulberry32 } from "./glsl/noise.js";
import { HOST_READ_FAILED, HOST_READ_MULTISAMPLED, LINEAR_NEEDS_FLOAT, LINEAR_TARGET_INCOMPLETE, checkCloseUp, fieldReport, installHook } from "./hook.js";
import { hostClock, hostMount, isHost } from "./host.js";
import { STEP, createLoop } from "./loop.js";
import { MIN_CELL } from "./fields/halftone.js";
import { clamp01, qualityOf, resolve, settings, slotWeights } from "./options.js";
import { rampAt, rampColours } from "./palette.js";
import { canvasMount } from "./mount.js";
import { createPointer, createTilt, tiltTurn } from "./pointer.js";
import { readFloats, topDown, withFloatTarget } from "./reads.js";
import { displayVariant, createShade, fieldChunks, unitsOf } from "./shade.js";
import { EXPORT_NEEDS_FLOAT, checkExport } from "./export.js";
import { surroundProbe, waterProbe, waterProbeRows } from "./probe.js";
import { assertAbsorbMetres, assertGlintOcean } from "./materials/water.js";
import { fillGreyUniforms } from "./lights/sky.js";
import { skyData } from "./lights/sun.js";
import { STUDIO_PANEL_COLOURS } from "./lights/studio.js";
import { createSheet } from "./sheet.js";
import { createDerive } from "./derive.js";
import { buildBeside, inTurn } from "./background.js";
import { deferPrograms, dropDead, dropSpares } from "./gl.js";
import { withHostState } from "./gl-state.js";
import { checkFieldSurface, checkPointerSurface } from "./surface.js";
export const MAX_DPR = 1.5;
/** A host whose `gl` is not a WebGL2 context. */
export const HOST_NEEDS_WEBGL2 = "paint-kit: PaintHost.gl must be a WebGL2 context";
/** `stateful` unset: fields that grow or move points keep state. */
const stateful = (r) => r.rt.stateful ?? (r.field.kind === "grown" || r.field.kind === "points");
export function paint(target, opts) {
    // Host mode's construction issues GL (the sheet's targets and programs, each field's init) inside the host's save,
    // baseline and restore, as every later call does (`hosted` below). A gl that is not WebGL2 reaches paintOn's error.
    if (!isHost(target) || !isWebGL2(target.gl))
        return paintOn(target, opts);
    return withHostState(target.gl, unitsOf(opts.materials ?? [], opts.fields ?? []), leavesBlend(), () => paintOn(target, opts));
}
/**
 * `paint` for a host, with the shaders built beside the page (background.ts): a browser may take a second to build them
 * the first time a visitor comes, and `paint` with its first `draw` holds the page for all of it. The promise gives the
 * painter once everything the first draw needs is built, and nothing is drawn before that. Pass the first draw's options
 * as `d`: a camera takes other shaders than the view straight down. It rejects with the error `paint` or that draw would
 * throw, and leaves nothing behind.
 */
export async function prepare(host, opts, d) {
    const camera = d?.camera == null ? null : sheetCamera(d.camera);
    if (!isWebGL2(host.gl))
        throw new TypeError(HOST_NEEDS_WEBGL2);
    const gl = host.gl;
    const make = () => withHostState(gl, unitsOf(opts.materials ?? [], opts.fields ?? []), leavesBlend(), () => paintOn(host, opts, { camera }));
    const { made, programs } = await inTurn(() => deferPrograms(gl, make));
    const beside = !faultOn("host-prepare-waits");
    try {
        if (beside)
            await Promise.all(programs.map((p) => inTurn(() => buildBeside(p))));
        for (const p of programs)
            await inTurn(() => p.build());
    }
    catch (e) {
        made.dispose();
        throw e;
    }
    return made;
}
const isWebGL2 = (gl) => typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
const leavesBlend = () => faultOn("host-leaves-blend");
/**
 * Host mode: the hook's engine-handle members that skip the save, baseline and restore, because they issue no GL of
 * their own. Each either reads or sets plain values (in host mode the loop's `redraw` and `refresh` issue no GL: the
 * next host draw does), or sets options whose GL work waits for that draw too (setLights, setDetail, setGrain, setMaterials: `apply` makes GL
 * objects only for new fields or a new seed, and those hook members are wrapped), or reaches GL only through a member that saves and restores itself: `hookDraw` (setTime, through the host loop's `freeze`) and the palette watcher's
 * `onPalette` (paletteChanged). `sky` reads the lights' uniforms as drawn, plain numbers. In host mode `camera` throws while a host camera is in force, and `setCamera` always
 * throws, both before any GL (the host owns the camera).
 * Every other member, and every painter member, is wrapped: a new member is guarded unless it is named here.
 */
const NO_GL = ["setTime", "time", "setPointerPath", "setTilt", "tilt", "tiltOptions", "up", "air", "setAir", "unbounded", "camera", "setCamera", "sky", "lights", "hold", "defer", "flush", "closeUp", "setLights", "setDetail", "detail", "grain", "setGrain", "screen", "setScreen", "setReduced", "setAlbedoView", "paletteChanged", "tokens", "laws", "fields", "fieldReports", "materials", "setMaterials", "motion", "info"];
/**
 * Texels of sheet drawn around the part a close-up shows (`PaintHook.closeUp`), for what a `Material.local` reads beside its
 * pixel. test/pages/close-up.test.ts holds every swatch to the pixels of the whole picture.
 */
const CLOSE_UP_MARGIN = 64;
const sameRamp = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/**
 * `first`: `prepare`'s, the camera of the host's first draw in the sheet's frame. The draw's programs are built then, and
 * nothing is drawn. A paint that throws takes back all it made (GL objects, listeners, the hook), so the page gets one
 * error and nothing left running.
 */
function paintOn(target, opts, first) {
    const undo = [];
    try {
        return makePainter(target, opts, undo, first);
    }
    catch (e) {
        for (const f of undo.reverse())
            f();
        throw e;
    }
}
/** The painter itself. What it has made so far is in `undo`, in the order made; once it can dispose itself, that is the whole list. */
function makePainter(target, opts, undo, first) {
    // Host mode: the host owns the context, the target and the clock. `canvas` is null there, and every canvas-only
    // part below (the fallback, the context-lost handler, the loop, the reduced-motion read) is off.
    const host = isHost(target) ? target : null;
    const canvas = host ? null : target;
    const url = new URLSearchParams(location.search);
    const env = settings(url);
    let o = resolve(opts, url, opts.pointer?.ease);
    // Host mode: the host owns the camera (HostDraw.camera), so the painter's own camera stays ortho (at paint and at
    // every Painter.set, before anything changes).
    const hostOrtho = (c) => {
        if (host && c.kind !== "ortho")
            throw new Error(HOST_CAMERA_OPTION);
    };
    hostOrtho(o.camera);
    // The air the hook's `setAir` set (null: the page's own, `o.air`); it changes the uniform only (shade.ts `uAir`).
    let airSet = null;
    // The camera the page declared: the hook's `setCamera(null)` puts it back.
    const declaredCamera = o.camera;
    // The test fault 'haze-screen-gradient': the camera the page painted with, kept at paint and at a page's own
    // Painter.set that names a camera, but not at the hook's setCamera (`hookCamera`); the fault's haze reads distance
    // through it (glsl/air.ts pkHazeKeep). Honest paints read neither.
    const hazeFault = env.fault === "haze-screen-gradient";
    let paintedCamera = o.camera;
    let hookCamera = false;
    // The detail-dead fault: the dial is wired to nothing, so the page's declared detail stays.
    const declaredDetail = clamp01(opts.detail ?? 0.5);
    const dial = () => {
        if (env.fault === "detail-dead")
            o.detail = declaredDetail;
    };
    dial();
    const maxDpr = env.fault === "dpr3" ? Infinity : MAX_DPR;
    const followsPalette = env.fault !== "nopalette";
    const fallbackOn = env.fault !== "nofallback";
    const fallbackInput = () => ({ palette: o.palette, fields: o.fields, materials: o.materials, lights: o.lights, up: o.up, air: o.air, camera: o.camera, tilt: o.tilt, dpr: Math.min(window.devicePixelRatio || 1, maxDpr) });
    // A host's context is the host's: host mode has no 2D fallback, so anything but a WebGL2 context is a named error.
    if (host && !isWebGL2(host.gl))
        throw new TypeError(HOST_NEEDS_WEBGL2);
    const gl = canvas ? canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, premultipliedAlpha: false }) : host.gl;
    if (!gl) {
        if (!fallbackOn)
            throw new Error("paint-kit: WebGL2 is not available");
        const fb = enterFallback(canvas, fallbackInput());
        return { set() { }, dispose: () => fb.dispose(), maxTextureSize: 0 };
    }
    dropDead(gl);
    const mount = canvas ? canvasMount(canvas, maxDpr) : hostMount(host);
    // Host mode with no pointer events: a pointer-following light or a pointer-driven tilt is a named error; with no
    // surface, fields.text is (surface.ts). Both run before any GL object is made, so a refused paint leaves none.
    checkPointerSurface(host !== null, mount.surface, o.lights, o.tilt);
    checkFieldSurface(host !== null, mount.surface, o.fields);
    const float = !env.noFloat && gl.getExtension("EXT_color_buffer_float") !== null;
    if (!float) {
        // The page's one warning for the whole no-float path: fields read `ctx.float` and stay silent. It names grown
        // fields only on a page that runs one (at start); the sea is grown in its shade chunk, so it needs no float target.
        const grown = o.fields.some((f) => f.kind === "grown" && !f.shade) ? " and grown fields draw nothing" : "";
        console.warn(`paint-kit: float render targets (EXT_color_buffer_float) are off, so the sheet is RGBA8${grown ? "," : " and"} relief is coarser${grown}.`);
    }
    // Host mode's save, baseline and restore around one call (gl-state.ts), over the texture units a shade draw binds now
    // and `more` after them.
    const leaves = leavesBlend();
    const hosted = (fn, more = 0) => (host ? withHostState(gl, unitsOf(o.materials, o.fields) + more, leaves, fn) : fn());
    const guardMembers = (obj, skip = [], more = 0) => {
        for (const [k, v] of Object.entries(obj))
            if (typeof v === "function" && !skip.includes(k))
                obj[k] = (...a) => hosted(() => v.apply(obj, a), more);
    };
    // The part of a bigger picture the canvas shows (`PaintHook.closeUp`); null, the canvas is the picture. `size` is the
    // picture's in both, so the fields and the shade pass draw what a canvas of that size would show there.
    let cut = null;
    const measure = () => {
        const own = mount.measure(o.sheetScale);
        if (!cut)
            return own;
        const px = (css, scale = 1) => Math.max(1, Math.round(css * own.dpr * scale));
        return { ...own, cssW: cut.width, cssH: cut.height, w: px(cut.width), h: px(cut.height), sw: px(cut.width, o.sheetScale), sh: px(cut.height, o.sheetScale) };
    };
    let size = measure();
    /** The canvas's own buffer, in px. */
    const buffer = () => (cut ? mount.measure(o.sheetScale) : size);
    /** True when the canvas's buffer has that size. */
    const canvasFits = () => gl.canvas.width === buffer().w && gl.canvas.height === buffer().h;
    /** Where the picture's bottom-left corner sits in the canvas's buffer under a close-up (at or below 0 on both axes). */
    const cutCorner = () => (cut ? { x: -Math.round(cut.x * size.dpr), y: buffer().h + Math.round(cut.y * size.dpr) - size.h } : undefined);
    const fieldSize = { w: size.sw, h: size.sh, dpr: size.dpr, cssW: size.cssW };
    // The fields' surface (surface.ts): the mount's. The fault 'host-text-at-window' gives fields.text the window's box
    // in place of the host's surface box.
    const fieldSurface = host && mount.surface && env.fault === "host-text-at-window" ? { ...mount.surface, rect: () => new DOMRect(0, 0, innerWidth, innerHeight) } : mount.surface;
    const needsDir = () => o.fields.some((f) => f.writes.includes("direction"));
    const writesRest = (f) => f.writes.includes("rest");
    const readsRest = env.fault !== "rest-ignored";
    const needsParam = () => o.fields.some((f) => f.writes.includes("param"));
    const makeSheet = () => createSheet(gl, size.sw, size.sh, float, needsDir(), o.fields.some(writesRest), readsRest, needsParam());
    const applySize = () => {
        mount.applySize(buffer());
        Object.assign(fieldSize, { w: size.sw, h: size.sh, dpr: size.dpr, cssW: size.cssW });
    };
    applySize();
    const rectFault = env.fault === "host-ignores-rect" ? "ignores-rect" : env.fault === "host-frag-at-window" ? "frag-at-window" : "";
    const shade = createShade(gl, float, env.fault !== "nofinish", FAULT_DEFINES[env.fault] ?? "", env.fault === "picture-on-active-unit", env.fault.startsWith("rest-ignored-") ? env.fault.slice("rest-ignored-".length) : "", rectFault, !!host, env.fault === "live-bound-once");
    undo.push(() => shade.dispose());
    let sheet = makeSheet();
    undo.push(() => sheet.dispose());
    let ramp = o.palette.read();
    let lightUniforms = [];
    let materialUniforms = [];
    let inkOn = true;
    // The halftone screen drawn (`setScreen`): the detail check reads its shares with the whole finish off.
    let screenShown = true;
    // The reduced model (`setReduced`): the shade pass's "reduced" variant draws, as three.js's standard material would show it.
    let reducedModel = false;
    // The albedo view (`setAlbedoView`): the shade pass's "albedo" variant draws each pixel as the material's unlit colour.
    let albedoView = false;
    let frames = 0;
    const specFixed = env.fault === "spec-fixed-light";
    // The "fill-grey" fault recolours every surround's resolved colours to the key's hue (lights/sky.ts `fillGreyUniforms`).
    const fillGrey = env.fault === "fill-grey";
    // The "fill-stale-palette" fault resolves every surround against the first ramp the paint read.
    let firstRamp = null;
    const staleSky = env.fault === "fill-stale-palette";
    // The "surround-part-stale" fault mixes every surround's resolved uniforms: PART_STALE against the first ramp.
    const partStale = env.fault === "surround-part-stale";
    const panelBaked = env.fault === "studio-panel-baked";
    const resolveLights = () => {
        firstRamp ??= ramp;
        lightUniforms = o.lights.map((l) => (!l.resolve ? l.uniforms : { ...l.uniforms, ...(partStale && l.surround ? mixUniforms(l.resolve(firstRamp), l.resolve(ramp), PART_STALE) : l.resolve(staleSky && l.surround ? firstRamp : ramp)) }));
        if (fillGrey)
            lightUniforms = fillGreyUniforms(o.lights, lightUniforms, ramp);
        // The test fault 'studio-panel-baked': each studio panel's colour is resolved once, against the first ramp the paint
        // read; the walls still follow (lights/studio.ts STUDIO_PANEL_COLOURS).
        if (panelBaked)
            lightUniforms = lightUniforms.map((u, i) => {
                const l = o.lights[i];
                if (l.id !== "studio" || !l.resolve)
                    return u;
                const first = l.resolve(firstRamp);
                return { ...u, ...Object.fromEntries(STUDIO_PANEL_COLOURS.map((k) => [k, first[k]])) };
            });
    };
    // The light uniforms as drawn now. The "spec-fixed-light" fault keeps the key's lobe at its declared direction,
    // laid last so a key's own per-draw hooks (`follow`) cannot move it.
    // The "shadow-baked" fault holds the casting light's shadow march (its "ray" uniforms) at its declared place.
    const bakedShadow = env.fault === "shadow-baked";
    const rayOf = (l) => Object.fromEntries(Object.entries(l.uniforms).filter(([k]) => k.startsWith("ray")));
    const drawnLights = () => {
        const us = pointer.uniforms(o.lights, lightUniforms, loop.t);
        if (!specFixed && !bakedShadow)
            return us;
        return us.map((u, i) => {
            const l = o.lights[i];
            let v = u;
            if (specFixed && l.id === "key" && l.testPositions)
                v = { ...v, specDir: l.testPositions(0).dir };
            if (bakedShadow && l.shadow && l.testPositions && l.with)
                v = { ...v, ...rayOf(l.with(l.testPositions(0))) };
            return v;
        });
    };
    resolveLights();
    // The materials' palette uniforms (their tone), resolved against the ramp: at start, and again whenever the ramp
    // rebuilds or the materials change. The "tone-read-once" fault skips the rebuild after a palette change.
    const toneFollows = env.fault !== "tone-read-once";
    const resolveMaterials = () => (materialUniforms = o.materials.map((m) => (m.resolve ? { ...m.uniforms, ...m.resolve(ramp) } : m.uniforms)));
    resolveMaterials();
    // The engine-owned pointer, stepped on the clock's ticks (pointer.ts).
    const pointer = createPointer(opts.pointer);
    // The tilt's own eased pointer, with the pointer's ease (pointer.ts `createTilt`). It runs on every page, so a
    // `set({ tilt })` finds it in step; only a page with a `tilt` option draws it.
    const tilt = createTilt(opts.pointer?.ease, env.fault === "tilt-leave-snaps");
    const unlisten = mount.listen(pointer, tilt);
    undo.push(unlisten);
    const tiltNow = () => (o.tilt ? tilt.at(o.tilt) : [0, 0]);
    const surfaceFixed = env.fault === "tilt-surface-fixed";
    // The "iridescence-pointer-x" fault keys the foil's colour to the eased pointer's x (glsl/grating.ts).
    const pointerFault = env.fault === "iridescence-pointer-x";
    // A field's own redraw request (text reflowed): one refresh per task, none once disposed.
    let invalidQueued = false;
    let disposed = false;
    const invalidate = () => {
        if (invalidQueued || disposed)
            return;
        invalidQueued = true;
        queueMicrotask(() => {
            invalidQueued = false;
            drawn = null; // what the sheet holds is old: the next frame draws every field
            if (loop.motion() === "live")
                return;
            // before the first draw of a painter from `prepare` there is nothing to replay: that draw starts every field, with the shaders built for it
            if (!disposed && !fallback && !(first && frames === 0))
                loop.refresh();
        });
    };
    // A field's settle time changed (a waiting burn started): under reduced motion, rest on the new settle frame, as after
    // a re-init through `set`; otherwise redraw, as `invalidate`. One per task, none once disposed.
    let resettleQueued = false;
    const resettle = () => {
        if (resettleQueued || disposed)
            return;
        resettleQueued = true;
        queueMicrotask(() => {
            resettleQueued = false;
            if (disposed || fallback)
                return;
            if (!settleIfReduced(true))
                loop.refresh();
        });
    };
    const initField = (field, i) => {
        const ctx = { seed: o.seed, rand: mulberry32(o.seed + Math.imul(i + 1, 0x9e3779b9)), detail: o.detail, size: fieldSize, surface: fieldSurface, float, invalidate, resettle, colours: () => rampColours(ramp) };
        const rt = field.init(gl, ctx);
        if (writesRest(field) && !rt.drawRest) {
            rt.dispose();
            throw new Error(`paint-kit: a ${field.kind} field writes "rest" but has no drawRest`);
        }
        return { field, ctx, rt };
    };
    /** Every field of the list made, or none: a field whose `init` throws takes the ones before it down again. */
    const initFields = (fields) => {
        const made = [];
        try {
            fields.forEach((f, i) => made.push(initField(f, i)));
        }
        catch (e) {
            for (const r of made)
                r.rt.dispose();
            throw e;
        }
        return made;
    };
    undo.push(() => dropSpares(gl));
    let runs = initFields(o.fields);
    const disposeRuns = () => runs.forEach((r) => r.rt.dispose());
    undo.push(disposeRuns);
    /** The options' fields on a sheet of their own, after `disposeRuns`. */
    const startFields = () => {
        sheet.dispose();
        sheet = makeSheet();
        runs = initFields(o.fields);
    };
    // Ink shown by source (`setInk(on, source)`): a hidden source's ink is not committed to the sheet.
    const inkShown = { text: true, picture: true };
    const inkSourceOf = (f) => (f.kind === "ink" ? "text" : "picture");
    // Every rest pass draws first (in list order), so every field can be carried by the rest image they leave. Then
    // every field's other passes draw and commit in list order, so slot and direction (last writer wins) keep the
    // list's precedence. A field that writes only "rest" has nothing to commit.
    const restOnly = (f) => f.writes.every((c) => c === "rest");
    // Field draws since the painter was made: the sheet's version, which derive.ts keys its derived data and mips on
    // (a camera move draws no fields, so it derives and mips nothing). Read by the hook's info().prep.
    let fieldDraws = 0;
    /** What the sheet holds since the last draw of every field: which sheet, which fields drew it, and the part they drew (`cutSheet`, as text). */
    let drawn = null;
    /**
     * The fields at `t` for a frame that nothing but the clock asked for. When every field says it would draw
     * what it drew last (`FieldRuntime.still`), the sheet already holds this frame, and the derived images and mips keyed on it stay too.
     */
    const stepFields = (t, dt) => {
        const still = askFields(t);
        if (!(still && drawn?.sheet === sheet && drawn.runs === runs && JSON.stringify(cutSheet()) === drawn.part))
            drawAsked(t, dt);
    };
    const drawFields = (t, dt, only) => {
        askFields(t, only);
        drawAsked(t, dt, only);
    };
    /** Whether every field is still at `t`. Each is asked, once, before every draw, whatever the others said: it reads its page's functions then. */
    const askFields = (t, only = () => true) => runs.filter(only).map((r) => !!r.rt.still?.(t) && !stateful(r)).every(Boolean);
    const drawAsked = (t, dt, only) => {
        fieldDraws++;
        drawn = null; // until every field has drawn: one that throws leaves the sheet half done
        const box = cutSheet();
        if (box) {
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(box.x, box.y, box.w, box.h);
        }
        try {
            drawSheet(t, dt, only);
        }
        finally {
            if (box)
                gl.disable(gl.SCISSOR_TEST);
        }
        if (!only)
            drawn = { sheet, runs, part: JSON.stringify(box) };
    };
    // Under a close-up, the part of the sheet the canvas's pixels read, in sheet px from the bottom left: the shown part and
    // CLOSE_UP_MARGIN texels around it. Null draws the whole sheet: with no close-up, with a field that draws more than its
    // own texels (`FieldRuntime.local`) or a material that may read further to the side (`Material.local`), under a light whose shadow is marched across the sheet, through a camera (it reads
    // the sheet's mips), or in the reduced model (it wraps at the tile's edge).
    const cutSheet = () => {
        const at = cutCorner();
        if (!at || !runs.every((r) => r.rt.local) || !o.materials.every((m) => m.local) || o.lights.some((l) => l.laws.includes("shadow")) || cameraNow() || reducedModel)
            return null;
        const { w, h } = buffer();
        const [kx, ky] = [size.sw / size.w, size.sh / size.h];
        const x = Math.max(0, Math.floor(-at.x * kx) - CLOSE_UP_MARGIN);
        const y = Math.max(0, Math.floor(-at.y * ky) - CLOSE_UP_MARGIN);
        return { x, y, w: Math.min(size.sw, Math.ceil((w - at.x) * kx) + CLOSE_UP_MARGIN) - x, h: Math.min(size.sh, Math.ceil((h - at.y) * ky) + CLOSE_UP_MARGIN) - y };
    };
    const drawSheet = (t, dt, only) => {
        sheet.begin();
        for (const r of runs)
            if (writesRest(r.field) && (!only || only(r)))
                r.rt.drawRest(sheet, t, dt);
        for (const r of runs) {
            if ((only && !only(r)) || restOnly(r.field))
                continue;
            sheet.clearOut();
            r.rt.draw(sheet, t, dt);
            sheet.commit(inkShown[inkSourceOf(r.field)] ? r.field.writes : r.field.writes.filter((c) => c !== "ink"));
        }
    };
    // The quality of the last host draw (`HostDraw.quality`, clamped): every shade draw in host mode uses it, the hook's
    // own-target linear read too, so a read shows the frame the last draw made. A draw with no quality is quality 1.
    let hostQuality = 1;
    // The camera of the last host draw (`HostDraw.camera` in the sheet's frame, camera.ts `sheetCamera`: the camera and
    // the model together), null for the ortho view: every shade draw in host mode uses it, the hook's own-target linear
    // read and the hook's own draws (`hookDraw`) too, so a hook draw redraws the view the host asked for.
    let hostCamera = null;
    // A standalone perspective camera's uniforms for this rect's aspect (a resize follows); in host mode, the last draw's.
    const cameraNow = () => (host ? hostCamera : o.camera.kind === "perspective" ? cameraMatrices(o.camera, size.w / size.h) : null);
    // `output` and `target`: the linear read draws the linear output into its own float target (engine.readLinear); host
    // mode draws its output into the host's framebuffer at the rect (`rect`).
    // Baked sheet detail under a perspective camera (derive.ts): made at the first perspective draw, so a page that stays
    // ortho never compiles, allocates or runs any of it. Before each perspective draw the sheet is derived and mipped if
    // it changed since (by `fieldDraws`), its textures sample trilinear for that one draw, then go back to NEAREST.
    let derive = null;
    const shadeNow = (output = "display", target = null, rect = target ? undefined : cutCorner(), only) => {
        const camera = cameraNow();
        const draw = () => shade.draw({ ...shadeInput(output, target, rect, camera), ...(only ? { only } : {}) });
        if (!camera)
            return draw();
        derive ??= createDerive(gl, float);
        derive.prepare(sheet, fieldDraws, o.materials);
        derive.sampling(sheet, true);
        try {
            draw();
        }
        finally {
            derive.sampling(sheet, false);
        }
    };
    // Everything one shade draw reads, as the paint is now. The probe passes (`probeRun`) take it too, so they see the same uniforms.
    const shadeInput = (output, target, rect, camera) => ({
        ...(camera && derive ? { derived: o.materials.map((_, n) => derive.derived(n)) } : {}),
        output,
        target,
        ...(rect ? { rect } : {}),
        ...(displayVariant({ reducedModel, exportRepeat: o.exportRepeat, albedoView }) ? { variant: displayVariant({ reducedModel, exportRepeat: o.exportRepeat, albedoView }) } : {}),
        ...(o.metres !== undefined ? { sheetMm: o.metres * 1000 } : {}),
        sheet,
        width: size.w,
        height: size.h,
        ramp,
        materials: o.materials,
        materialUniforms,
        lights: o.lights,
        lightUniforms: drawnLights(),
        fields: o.fields,
        time: loop.t,
        detail: o.detail,
        seed: o.seed,
        grain: o.grain,
        // The screen's cell in buffer px (a cell under MIN_CELL CSS px draws as MIN_CELL, as fields.halftone's), its
        // ground read off the ramp now, so it follows a palette change like every other colour.
        screen: o.halftone && screenShown
            ? { cell: Math.max(MIN_CELL, o.halftone.cell) * size.dpr, angle: (o.halftone.angle * Math.PI) / 180, ground: rampAt(ramp, o.halftone.ground), slots: slotWeights(o.halftone.slots) }
            : null,
        inkOn,
        up: o.up,
        tilt: o.tilt ? tiltTurn(surfaceFixed ? [0, 0] : tiltNow()) : null,
        ...(pointerFault ? { faultPointer: pointer.at() } : {}),
        ...(host ? { quality: hostQuality } : {}),
        camera,
        ...(hazeFault && !host && paintedCamera.kind === "perspective" ? { faultCamera: cameraMatrices(paintedCamera, size.w / size.h) } : {}),
        air: o.air && airSet ? airSet : o.air,
    });
    // Builds every program the host's first draw uses, in the order the draw does (`prepare`).
    const buildFirst = (camera) => {
        if (camera)
            checkPerspectiveUse(o.fields, o.lights, o.tilt);
        for (const r of runs)
            r.rt.build?.(sheet);
        if (camera)
            (derive ??= createDerive(gl, float)).build(sheet, o.materials);
        shade.build(shadeInput(hostOutput, host.framebuffer, { x: size.x, y: size.y }, camera));
    };
    // A probe pass (probe.ts, shade.ts `Shade.probe`): the shade pass's own program text with main() swapped, the same
    // defines, no camera (a probe reads no ray), drawn into a float target of its own.
    // The ocean is the field whose shade chunk defines PK_OCEAN (shade.ts's no-floor guard reads the same).
    const canProbeWater = () => float && o.fields.some((f) => /#define PK_OCEAN\b/.test(f.shade?.glsl ?? ""));
    const probeRun = (kind, input, n, rows, uniforms) => shade.probe(kind, { ...shadeInput("display", null, undefined, null), ...(uniforms.t !== undefined ? { time: uniforms.t } : {}) }, input, n, rows, uniforms);
    // Reduced motion: after a live frame, rest once every field has settled (a field without `settled` after one frame).
    // Host mode reads no `prefers-reduced-motion`: the host draws the settle frame itself (`HostPainter.settle`).
    const reduced = canvas ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    // Read once here, then kept by the change event. Reading `reduced.matches` again (each live frame) updates the
    // list's cached value, and on a page with any stylesheet media query (a `prefers-color-scheme` block is enough)
    // Chromium then sends no change event for it, so a switch on mid-run went unseen.
    let reducedOn = reduced?.matches ?? false;
    const restsWhenReduced = env.fault !== "ignores-reduced";
    const frame = (t, dt) => {
        // Pixel-ratio changes that come with no event (devtools emulation) are caught by the next live frame.
        if ((window.devicePixelRatio || 1) !== size.raw)
            resize(false);
        pointer.advance(t, dt);
        tilt.advance(t, dt);
        if (dt === 0) {
            // something changed (`loop.refresh`): the fields draw again whatever they say, and `defer` may put the frame off
            drawFields(t, 0);
            return show();
        }
        stepFields(t, dt);
        shadeNow();
        stale = false;
        frames++;
    };
    // Host mode: the host's clock in place of the frame loop. The host draws (`draw(t)`), and nothing draws between its
    // draws. A change the frame loop would show at once (a light, the palette, the grain) waits for the host's next draw;
    // a change that makes fields again (`set` with fields, a seed or the detail, a field's own request: the loop's
    // `refresh`) replays them from the seed at that draw, as a frozen standalone page does. The hook's `setTime(t)` is a
    // host draw at t with the last host draw's camera (`hookDraw`).
    let hostT = 0;
    let lastTick = 0;
    let replayNext = false;
    // The hook set or dropped a pointer path since the last host draw, so the next one replays the pointer along it.
    let pathNew = false;
    const hostLoop = () => ({
        get t() {
            return hostT;
        },
        frozen: true,
        start() { },
        stop() { },
        freeze: (t) => hookDraw(t),
        settle: (t) => hookDraw(t),
        refresh() {
            replayNext = true;
        },
        redraw() { },
        motion: () => "still",
        dispose() { },
    });
    // A change on a still page draws its frame at once, unless the hook asked for it later (`PaintHook.defer`): then the
    // frame is only marked stale, and `flush` or the next live frame draws it. A check that changes three lights before it
    // looks pays for one draw, not three.
    let deferred = false;
    let stale = false;
    const show = () => {
        stale = deferred;
        if (deferred)
            return;
        shadeNow();
        frames++;
    };
    const flush = () => {
        if (!stale || fallback || disposed)
            return;
        stale = false;
        shadeNow();
        frames++;
    };
    /** Fields that keep state start again from their seed. */
    const reseed = () => {
        runs = runs.map((r, i) => (stateful(r) ? (r.rt.dispose(), initField(r.field, i)) : r));
    };
    /** Fields that keep state step through every tick after `from` and before `to`. The caller's own draw is the tick `to`. */
    const stepBetween = (from, to) => {
        if (runs.some(stateful))
            for (let k = from + 1; k < to; k++)
                drawFields(k * STEP, STEP, stateful);
    };
    const loop = host ? hostLoop() : createLoop({
        rest: () => restsWhenReduced && reducedOn && runs.every((r) => r.rt.settled?.() ?? true),
        frame,
        replay(t) {
            // Fields that keep state start again from their seed and step in fixed 1/60 s ticks up to t.
            // A page with no stateful field steps no ticks: each of its frames depends on t alone, so one draw at t is it.
            pointer.replay(t);
            tilt.replay(t);
            reseed();
            const n = Math.round(t / STEP);
            stepBetween(0, n);
            drawFields(t, n > 0 ? STEP : 0);
            show();
        },
        forward(from, t) {
            // The ticks `replay(t)` would run after those `replay(from)` ran: every frozen change of field state (detail,
            // size, palette hooks, `set`) refreshes through `replay`, so the fields are at `from`'s tick.
            pointer.replay(t);
            tilt.replay(t);
            const n = Math.round(t / STEP);
            stepBetween(Math.round(from / STEP), n);
            stepFields(t, n > 0 ? STEP : 0);
            show();
        },
        redraw() {
            // A close-up's sheet holds the part it needed: a change that needs another (a light that casts) draws the fields again.
            if (cut && drawn?.part !== JSON.stringify(cutSheet()))
                loop.refresh();
            else
                show();
        },
        onError: (e) => console.error(e),
    }, { pauseHidden: env.fault !== "runs-hidden" });
    /** Host mode's output: the host's choice, else linear light into a float target and the display finish into any other. */
    const hostOutput = host ? (host.output ?? (host.float ? "linear" : "display")) : "display";
    /**
     * One host draw at the host's time `t` (host.ts `hostClock`). `host.rect`, `host.dpr` and `host.framebuffer` are read
     * now: a new size makes a new sheet and resizes the fields, which keep their state, as on a live standalone resize.
     * Forward, stateful fields step every tick from the last drawn one to round(t / STEP), with no catch-up cap, and the
     * pointer and the tilt step on from where they are (along a set pointer path tick by tick, pointer.ts `stepTo`).
     * Backward, stateful fields start again from the seed and step every tick to there, and the pointer and the tilt
     * replay from rest: the frame a fresh painter's `draw(t)` gives. After a change that makes fields again the fields
     * replay the same way, and the pointer and the tilt stay where the visitor left them. `d.quality` (Task 20) is clamped to 0..1, default 1 (`qualityOf`);
     * `d.camera` (Task 22) is taken into the sheet's frame and checked first (camera.ts `sheetCamera`, then the
     * perspective camera's refusals), so a refused draw draws nothing; unset, the draw is ortho.
     */
    function hostDraw(t, d) {
        const camera = d?.camera == null ? null : sheetCamera(d.camera);
        if (camera)
            checkPerspectiveUse(o.fields, o.lights, o.tilt);
        hosted(() => hostDrawNow(t, d, camera));
    }
    /**
     * The hook's own draw in host mode (`setTime`, through the host loop's `freeze`; its `settle` too): a host draw at `t` with the last host draw's camera and model (`hostCamera`), so a reading after it (a
     * law, a linear read) is of the view the host asked for, not another one. Its quality is 1 (a hook draw gives none,
     * Task 20's rule). Before any host draw with a camera it is ortho. The camera's refusals run again first, as the
     * painter's parts may have changed since that draw (`Painter.set`, `setLight`), so a refused hook draw draws nothing.
     */
    function hookDraw(t) {
        const camera = hostCamera;
        if (camera)
            checkPerspectiveUse(o.fields, o.lights, o.tilt);
        hosted(() => hostDrawNow(t, undefined, camera));
    }
    function hostDrawNow(t, d, camera) {
        if (disposed)
            throw new Error("paint-kit: draw() on a disposed painter");
        const step = hostClock(lastTick, t); // refuses a bad `t`, so before anything below changes
        hostQuality = qualityOf(d?.quality);
        hostCamera = camera;
        const replay = replayNext || step.replay;
        const from = replay ? 0 : step.from;
        resize(false);
        // The pointer is the visitor's: only a draw back in time (or a new path) replays it, not a field made again.
        if (step.replay || pathNew) {
            pointer.replay(t);
            tilt.replay(t);
        }
        else {
            pointer.stepTo(t);
            tilt.stepTo(t);
        }
        pathNew = false;
        if (replay)
            reseed();
        hostT = t;
        // The fault 'host-capped-step' leaves a forward draw's last field draw alone to step the fields, which a field's own
        // tick clock caps at MAX_CATCHUP ticks, as on a live frame (a replay still steps every tick).
        if (replay || env.fault !== "host-capped-step")
            stepBetween(from, step.to);
        (replay ? drawFields : stepFields)(t, step.to > from ? STEP : 0);
        lastTick = step.to;
        replayNext = false;
        // The one draw into the host's framebuffer. Display output replaces what is there (the baseline's blending off);
        // linear output lays its premultiplied light over it (ONE, ONE_MINUS_SRC_ALPHA: the premultiplied "over"), so bare
        // ground (alpha 0) leaves the target's own content and a ground shadow (black at the share of light it takes)
        // darkens it. The field passes and the sheet before it keep the blending they set themselves.
        // After the draw, the switch and the function go back to the baseline's (off; ONE, ZERO), so no later pass in the
        // same call inherits them; the equation stays the baseline's FUNC_ADD throughout. The fault 'host-linear-unblended'
        // leaves linear output's blending off, so the draw replaces the host's view.
        const hgl = host.gl;
        const blends = hostOutput === "linear" && env.fault !== "host-linear-unblended";
        if (blends) {
            hgl.enable(hgl.BLEND);
            hgl.blendFunc(hgl.ONE, hgl.ONE_MINUS_SRC_ALPHA);
        }
        shadeNow(hostOutput, host.framebuffer, { x: size.x, y: size.y });
        if (blends) {
            hgl.disable(hgl.BLEND);
            hgl.blendFunc(hgl.ONE, hgl.ZERO);
        }
        frames++;
    }
    // The test fault 'host-own-loop': host mode runs a frame loop of its own as well, drawing on its own clock.
    const ownLoop = host && env.fault === "host-own-loop" ? createLoop({ frame: (t) => hostDraw(t), replay: (t) => hostDraw(t), redraw() { }, onError: (e) => console.error(e) }) : null;
    /**
     * The page's settle time: the largest `settleTicks` of the fields it runs now, in seconds. Stateless fields count
     * too: a timeline field (a frame from t alone) declares where its picture holds.
     */
    const countsSettle = (r) => env.fault !== "stateless-settle-ignored" || stateful(r);
    const tickOff = env.fault === "settle-tick-off" ? 1 : 0;
    const settleTime = () => Math.max(0, Math.max(0, ...runs.map((r) => (countsSettle(r) ? (r.rt.settleTicks ?? 0) : 0))) - tickOff) * STEP;
    /**
     * Reduced motion with a settle time: rest on the frame `setTime` gives there. Stateful fields replay to it once;
     * stateless ones draw once at it, stepping no ticks. `fresh` false (reduced motion switched on mid-run) on a page
     * with a stateful field: a clock already at or past the settle time stops where it is, because live ticks run in
     * fixed steps and the live frame already is `setTime(t)`'s; a replay from tick 0 would cost every tick up to now
     * in one task. A page with no stateful field settles at the settle time even then: one draw, and its frame there
     * is the held one (a timeline field may have moved on past it). `fresh` true (start, or a re-init through `set`):
     * the fields are at tick 0, so they settle at the settle time. A frozen clock stays where it is; pages with no
     * settle time keep the live path, which rests after one frame.
     */
    const settleIfReduced = (fresh) => {
        const at = settleTime();
        if (!restsWhenReduced || !reducedOn || loop.frozen || at <= 0)
            return false;
        if (!fresh && loop.t >= at && runs.some(stateful))
            loop.stop();
        else
            loop.settle(at);
        return true;
    };
    // Motion allowed again: go on from where the clock rested (a frozen clock stays frozen). Reduced motion switched
    // on: settle at once, as paint() does at start.
    const onReducedChange = () => {
        reducedOn = reduced?.matches ?? false;
        if (!reducedOn)
            loop.start();
        else
            settleIfReduced(false);
    };
    reduced?.addEventListener("change", onReducedChange);
    /**
     * After a new palette is read: fields that build from the palette (the halftone's function source) build again.
     * True when any did, so the sheet must be drawn again, not only re-shaded.
     */
    const callsPaletteHooks = env.fault !== "stale-picture";
    const paletteFields = () => {
        const hooked = callsPaletteHooks ? runs.filter((r) => r.rt.palette) : [];
        for (const r of hooked)
            r.rt.palette();
        return hooked.length > 0;
    };
    // A palette change can come from the page (a colour-scheme switch) between the host's draws, and a field's palette
    // hook may upload (fields.halftone's picture): in host mode it runs inside the save, baseline and restore too.
    const onPalette = () => hosted(paletteNow);
    const paletteNow = () => {
        if (!followsPalette)
            return;
        let next;
        try {
            next = o.palette.read();
        }
        catch (e) {
            console.error(e);
            return;
        }
        // The hook's setPalette tells the paint at once, and the page's own watcher sees the same change a moment later.
        if (sameRamp(next, ramp))
            return;
        ramp = next;
        resolveLights();
        if (toneFollows)
            resolveMaterials();
        if (paletteFields())
            loop.refresh();
        else
            loop.redraw();
    };
    let unwatch = followsPalette ? o.palette.watch(onPalette) : () => { };
    /** Re-measures; on a new size, makes a new sheet and (unless `draw` is false) draws it. */
    function resize(draw = true) {
        const next = measure();
        size.raw = next.raw;
        // A host's rect may move and keep its size: the shade pass then draws at the new corner on the same sheet.
        size.x = next.x;
        size.y = next.y;
        if (next.w === size.w && next.h === size.h && next.sw === size.sw && next.sh === size.sh && (host === null || next.dpr === size.dpr)) {
            // Under a close-up the canvas may change size while the picture it shows a part of does not.
            if (!cut || canvasFits())
                return;
            applySize();
            if (draw)
                loop.refresh();
            return;
        }
        size = next;
        applySize();
        sheet.dispose();
        sheet = makeSheet();
        for (const r of runs)
            r.rt.resize(size.sw, size.sh);
        if (draw)
            loop.refresh();
    }
    const unwatchSize = mount.watch(() => resize());
    // After context loss the painter is the fallback's: GL calls would only fail.
    let fallback = null;
    const stopAll = () => {
        disposed = true;
        loop.dispose();
        ownLoop?.dispose();
        reduced?.removeEventListener("change", onReducedChange);
        unwatchSize();
        unlisten();
        unwatch();
        canvas?.removeEventListener("webglcontextlost", onLost);
    };
    function onLost() {
        stopAll();
        // Fields give back what they changed outside the canvas (the text field's hidden HTML text). Their GL deletes
        // on a lost context do nothing.
        disposeRuns();
        fallback = enterFallback(canvas, fallbackInput());
    }
    // Host mode installs no context-lost handler: the context is the host's, and so is what to do when it goes.
    if (fallbackOn && canvas)
        canvas.addEventListener("webglcontextlost", onLost);
    // Read once, while the context is live: the limit is the context's and does not change (a lost context reads null).
    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    /** While a check holds the page (`PaintHook.hold`), the page's own `Painter.set` does nothing: only the hook changes the paint. */
    let held = false;
    const painter = {
        maxTextureSize,
        set(p) {
            if (!held)
                apply(p);
        },
        dispose() {
            if (fallback)
                return fallback.dispose();
            stopAll();
            disposeRuns();
            dropSpares(gl);
            sheet.dispose();
            shade.dispose();
            derive?.dispose();
            if (window.__paint === hook)
                delete window.__paint;
        },
    };
    undo.splice(0, undo.length, () => painter.dispose());
    /** `Painter.set` itself, which the hook's setters call whether or not the page is held. */
    const apply = (p) => {
        if (fallback || disposed)
            return;
        const prev = o;
        // `finish` merges into the one in force: a set that names only the grain (setGrain) keeps the screen.
        const next = resolve({ ...prev, ...p, detail: p.detail ?? prev.detail, finish: { grain: prev.grain, halftone: prev.halftone, ...p.finish } }, undefined, opts.pointer?.ease, p);
        hostOrtho(next.camera);
        // Every refusal comes before the painter takes the new options: a refused set leaves it drawing as it was.
        checkPointerSurface(host !== null, mount.surface, next.lights, next.tilt);
        checkFieldSurface(host !== null, mount.surface, next.fields);
        const paletteNew = followsPalette && p.palette !== undefined && p.palette !== prev.palette;
        const prevRamp = ramp;
        if (paletteNew)
            ramp = next.palette.read(); // throws on a token the page does not set
        o = next;
        dial();
        const sheetStale = p.fields !== undefined || (p.seed !== undefined && p.seed !== prev.seed);
        if (sheetStale) {
            // The old fields go first: a text field shows its page text again as it goes, and a new one hides it.
            disposeRuns();
            try {
                startFields();
            }
            catch (e) {
                // A field's own `init` refused: the painter goes on with the fields it had, started again.
                o = prev;
                ramp = prevRamp;
                startFields();
                if (!settleIfReduced(true))
                    loop.refresh();
                throw e;
            }
        }
        if (p.camera !== undefined && !hookCamera)
            paintedCamera = o.camera;
        if (paletteNew) {
            unwatch();
            unwatch = o.palette.watch(onPalette);
        }
        resolveLights();
        // New materials resolve against the ramp as it is; a new palette re-resolves the kept ones (not under the fault).
        if (p.materials !== undefined || (paletteNew && toneFollows))
            resolveMaterials();
        // Fields made again above built from the new palette at init; fields kept build from it here.
        const rebuilt = !sheetStale && paletteNew && paletteFields();
        if (p.detail !== undefined)
            for (const r of runs)
                r.ctx.detail = o.detail;
        if (p.sheetScale !== undefined && p.sheetScale !== prev.sheetScale)
            resize();
        // A re-init starts the fields again from tick 0: under reduced motion, settle them again (the settle time
        // comes from the new fields).
        if (sheetStale && settleIfReduced(true))
            return;
        if (sheetStale || rebuilt || p.detail !== undefined)
            loop.refresh();
        else
            loop.redraw();
    };
    /**
     * Host mode: a box of the host's target, (bx, by) bw x bh in buffer px from the rect's bottom-left corner, in GL row
     * order (bottom up). Float when the target is float, else 8-bit. Runs inside the host's save and restore (a guarded
     * member), which binds the read framebuffer back. A read that would give zeros silently throws by name instead: a
     * multisampled framebuffer (`HOST_READ_MULTISAMPLED`), or any GL error the read raises (`HOST_READ_FAILED`). A GL error the
     * host left pending before the call is reported the same way: GL does not say which call raised an error.
     */
    const readHostBox = (bx, by, bw, bh) => {
        const h = host;
        const data = h.float ? new Float32Array(bw * bh * 4) : new Uint8Array(bw * bh * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, h.framebuffer);
        if (gl.getParameter(gl.SAMPLES) > 0)
            throw new Error(HOST_READ_MULTISAMPLED);
        gl.readPixels(size.x + bx, size.y + by, bw, bh, gl.RGBA, h.float ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
        const error = gl.getError();
        if (error !== gl.NO_ERROR)
            throw new Error(`${HOST_READ_FAILED} (0x${error.toString(16)})`);
        return data;
    };
    const hideInk = (s) => (inkOn ? s : { ...s, ink: s.ink.map(() => 0) });
    const engine = {
        setTime: (t) => loop.freeze(t),
        time: () => loop.t,
        setPointerPath(path) {
            const canvasPath = path ? mount.toCanvas(path) : null;
            pointer.setPath(canvasPath);
            tilt.setPath(canvasPath);
            pathNew = true;
            if (loop.frozen)
                loop.refresh();
        },
        setTilt(deg) {
            if (!o.tilt)
                throw new Error("__paint.setTilt: this page has no tilt option (PaintOptions.tilt)");
            if (deg !== null && !(Array.isArray(deg) && deg.length === 2 && deg.every((v) => Number.isFinite(v) && Math.abs(v) <= 89)))
                throw new RangeError(`__paint.setTilt: a tilt is [degrees, degrees], each from -89 to 89, or null; got ${JSON.stringify(deg)}`);
            tilt.hold(deg);
            loop.redraw();
        },
        tilt: tiltNow,
        tiltOptions: () => o.tilt,
        up: () => o.up,
        air: () => o.air,
        unbounded: () => fieldChunks(o.fields).some((g) => g.includes("#define PK_FIELD_UNBOUNDED")),
        setAir(a) {
            if (!o.air)
                return false;
            airSet = a === null ? null : checkAir(a);
            loop.redraw();
            return true;
        },
        // In host mode the host owns the camera (HostDraw.camera). camera() is ortho while no host camera is in force (no host
        // draw has passed one, or the last passed none: that frame is the standalone ortho picture), and throws while one
        // is (a host's matrices are not a Camera). setCamera always throws. Both before any GL.
        camera: () => {
            if (host && hostCamera)
                throw new Error(HOST_CAMERA_READ);
            return host ? { kind: "ortho" } : o.camera;
        },
        // Through Painter.set, so a refused camera leaves the painter drawing as it was.
        setCamera: (c) => {
            if (host)
                throw new Error(HOST_CAMERA_SET);
            hookCamera = true;
            try {
                apply({ camera: c ?? declaredCamera });
            }
            finally {
                hookCamera = false;
            }
        },
        // The sky's resolved data (lights/sun.ts skyData): the lights' uniforms as drawn now, no GL.
        sky: () => skyData(o.lights, drawnLights(), o.up),
        lights: () => o.lights,
        hold: (on) => void (held = on),
        defer(on) {
            deferred = on;
            if (!on)
                flush();
        },
        flush,
        closeUp(part) {
            if (host)
                throw new Error("__paint.closeUp: a host painter draws where its host puts it");
            cut = part && checkCloseUp(part, maxTextureSize, size.dpr * Math.max(1, o.sheetScale));
            resize(false);
            // The same picture seen at another place keeps its size, but its sheet holds only what was looked at before.
            loop.refresh();
        },
        setLights: (lights) => apply({ lights }),
        setDetail: (detail) => apply({ detail }),
        detail: () => o.detail,
        setInk(on, source) {
            if (source === undefined)
                inkOn = on;
            else {
                inkShown[source] = on;
                // The fields again at the current time, stepping nothing (dt 0), so the sheet holds only the ink shown.
                if (!fallback && !disposed)
                    drawFields(loop.t, 0);
            }
            loop.redraw();
        },
        // The nofinish fault draws no finish, so no grain, whatever the page declares.
        grain: () => (env.fault === "nofinish" ? 0 : o.grain),
        setGrain: (grain) => apply({ finish: { grain } }),
        screen: () => o.halftone !== null && screenShown,
        setScreen(on) {
            screenShown = on;
            loop.redraw();
        },
        paletteChanged: onPalette,
        tokens: () => o.palette.tokens ?? null,
        readCanvas() {
            // Host mode: the rect of the host's target as the last draw left it (no draw here: a second draw of linear output
            // would lay its light over itself), as float when the target is float.
            if (host)
                return { w: size.w, h: size.h, data: readHostBox(0, 0, size.w, size.h) };
            // The drawing buffer is not preserved, so draw and read in the same task.
            shadeNow();
            stale = false;
            const { w, h } = buffer();
            const data = new Uint8Array(w * h * 4);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
            return { w, h, data };
        },
        surroundProbe(dirs, normals) {
            if (!float || !o.lights.some((l) => l.surround))
                return null;
            return surroundProbe(probeRun, dirs, normals);
        },
        waterProbe(points, t, foot) {
            if (!canProbeWater())
                return null;
            // Draw the fields at `t`, probe, then draw them at the time the paint had and redraw, so the visible frame is as it
            // was (the analytic sea reads its own `t`, but a field that keeps images drawn at the paint's time would not). probe.ts
            // checks the arguments first, so a bad call draws nothing.
            return waterProbe(probeRun, points, t, foot, (at, f) => {
                const was = loop.t;
                drawFields(at, 0);
                try {
                    return f();
                }
                finally {
                    drawFields(was, 0);
                    loop.redraw();
                }
            });
        },
        waterProbeRows(rows) {
            if (!canProbeWater())
                return null;
            // As waterProbe, with one field draw per run of rows at one time and one put-back and redraw at the end.
            return waterProbeRows(probeRun, rows, (ts, f) => {
                const was = loop.t;
                try {
                    return ts.map((at, k) => {
                        drawFields(at, 0);
                        return f(k);
                    });
                }
                finally {
                    drawFields(was, 0);
                    loop.redraw();
                }
            });
        },
        setReduced(on) {
            reducedModel = on;
            loop.redraw();
        },
        setAlbedoView(on) {
            albedoView = on;
            loop.redraw();
        },
        exportMaps(width, heightArg, opts) {
            const height = heightArg ?? width; // one number is a square
            // Checked before any draw: a size, a material three.js cannot show, a field that cannot repeat (export.ts).
            if (cut)
                throw new Error("__paint.exportMaps: the page shows a close-up, so its fields draw only a part; call __paint.closeUp(null) first");
            checkExport(width, o.materials, o.fields, o.exportRepeat, height);
            if (!float)
                throw new Error(EXPORT_NEEDS_FLOAT);
            // The ortho sheet at the export's own resolution: the fields draw into a temporary `width` x `height` sheet (never an
            // upsample of the view's), shaded over its whole 0..1. The caller sizes it at the view's aspect (export-write.ts `exportDims`),
            // so a view that is not square is not squeezed. One float target, drawn and read three times (albedo, normal, roughness). The view's sheet and the fields' size
            // are put back after, and the fields drawn into it again (as waterProbe does).
            const viewSheet = sheet;
            const viewSize = { ...fieldSize };
            const exportSheet = createSheet(gl, width, height, float, needsDir(), o.fields.some(writesRest), readsRest, needsParam());
            try {
                Object.assign(fieldSize, { w: width, h: height, cssW: width / size.dpr });
                for (const r of runs)
                    r.rt.resize(width, height);
                sheet = exportSheet;
                const shift = opts?.shift ?? 0;
                for (const r of runs)
                    r.ctx.tileShift = shift === 0 ? undefined : [shift, shift];
                drawFields(loop.t, 0);
                const [albedo, normal, rough] = withFloatTarget(gl, "RGBA32F", width, height, "paint-kit: the export's float target is not complete", (fb) => [0, 1, 2].map((exportChannel) => {
                    shade.draw({ ...shadeInput("display", fb, undefined, null), variant: o.exportRepeat ? "export-tiled" : "export", exportChannel, exportShift: shift, width, height });
                    return readFloats(gl, 0, 0, width, height);
                }));
                return { size: Math.min(width, height), width, height, albedo, normal, rough };
            }
            finally {
                gl.viewport(0, 0, size.w, size.h);
                sheet = viewSheet;
                for (const r of runs)
                    r.ctx.tileShift = undefined;
                exportSheet.dispose();
                Object.assign(fieldSize, viewSize);
                for (const r of runs)
                    r.rt.resize(size.sw, size.sh);
                drawFields(loop.t, 0);
                loop.redraw();
            }
        },
        readLinear(x, y, w, h) {
            // Host mode with linear output into a float target: the target holds the linear light, so the read is the rect of
            // it as the last draw left it. Otherwise (standalone, display output, an RGBA8 target) the pass is drawn once in
            // linear output into a float target of paint-kit's own, which needs float render targets.
            const direct = host !== null && hostOutput === "linear" && host.float;
            if (!direct && !float)
                throw new Error(LINEAR_NEEDS_FLOAT);
            // The region in drawing-buffer px, cut to the buffer; GL rows run bottom up.
            const sx = size.w / size.cssW;
            const sy = size.h / size.cssH;
            const x0 = Math.max(0, Math.min(size.w, Math.round(x * sx)));
            const y0 = Math.max(0, Math.min(size.h, Math.round(y * sy)));
            const bw = Math.max(0, Math.min(size.w, Math.round((x + w) * sx)) - x0);
            const bh = Math.max(0, Math.min(size.h, Math.round((y + h) * sy)) - y0);
            if (bw === 0 || bh === 0)
                return { w: bw, h: bh, data: new Float32Array(0) };
            const glY = size.h - y0 - bh;
            if (direct)
                return { w: bw, h: bh, data: topDown(readHostBox(x0, glY, bw, bh), bw, bh) };
            try {
                const rows = withFloatTarget(gl, "RGBA16F", size.w, size.h, LINEAR_TARGET_INCOMPLETE, (fb) => {
                    shadeNow("linear", fb, undefined, { x: x0, y: glY, w: bw, h: bh });
                    return readFloats(gl, x0, glY, bw, bh);
                });
                return { w: bw, h: bh, data: topDown(rows, bw, bh) };
            }
            finally {
                gl.viewport(0, 0, size.w, size.h); // the display draw's own
            }
        },
        // While the ink is hidden the hook reads it as 0, as the shade pass sees it.
        sheetGrid: (n) => hideInk(sheet.readGrid(n)),
        sheetRegion(x, y, w, h) {
            const sx = size.sw / size.cssW;
            const sy = size.sh / size.cssH;
            return hideInk(sheet.readRegion(x * sx, y * sy, w * sx, h * sy));
        },
        laws: () => lawsOf(o.materials, o.lights, loop.t),
        fields: () => o.fields,
        fieldReports: (n) => o.fields.map((f) => fieldReport(f, loop.t, n, { w: size.sw, h: size.sh })),
        materials: () => o.materials,
        // The hook's setMaterial and setField. A new material redraws (a frozen page redraws its frame).
        setMaterials: (materials) => apply({ materials }),
        setFields(fields) {
            if (fallback || disposed)
                return;
            assertAbsorbMetres(o.materials, fields);
            assertGlintOcean(o.materials, fields);
            checkFieldSurface(host !== null, mount.surface, fields);
            checkCameraUse(o.camera, fields, o.lights, o.tilt);
            // A list whose fields write other channels needs another sheet: Painter.set makes every field again on one.
            if (fields.length !== o.fields.length || fields.some((f, i) => f.writes.join() !== o.fields[i].writes.join()))
                return apply({ fields });
            // Otherwise only the fields that changed are made again (a fresh init, as on first paint); the others keep their
            // state, so a text field does not read the page's HTML again (the relight check hides that text before a law).
            // This path skips `resolve` and `check`: they read no field, so the fields alone change.
            o = { ...o, fields };
            runs = runs.map((r, i) => (r.field === fields[i] ? r : (r.rt.dispose(), initField(fields[i], i))));
            // As Painter.set after a re-init: under reduced motion settle again; otherwise redraw at the current time (a frozen
            // page replays to it).
            if (!settleIfReduced(true))
                loop.refresh();
        },
        motion: () => loop.motion(),
        info: () => ({ frames, dpr: size.dpr, webgl: true, sheetW: size.sw, sheetH: size.sh, compiles: shade.compiles(), settle: settleTime(), output: hostOutput, prep: { fieldDraws, derives: derive?.counts.derives ?? 0, mipGens: derive?.counts.mipGens ?? 0 } }),
    };
    // Host mode: every member of the painter, and every member of the hook's engine handle that issues GL (all but
    // NO_GL), runs between a save of the host's GL state, paint-kit's baseline and the restore, as `draw` does, so no
    // call through either leaves the host's state changed.
    if (host) {
        guardMembers(painter);
        guardMembers(engine, NO_GL, 1); // a probe's own image sits on the unit after a draw's (shade.ts `probe`)
    }
    const hook = installHook(engine);
    // Host mode draws nothing until the host's first draw: no first frame, no ?t= freeze (the host owns the clock).
    if (host) {
        ownLoop?.start();
        hook.ready = true;
        if (first)
            buildFirst(first.camera);
        return {
            ...painter,
            draw: hostDraw,
            get settle() {
                return settleTime();
            },
        };
    }
    // The first frame. Reduced motion with fields that grow to a settle time rests on that frame (settleIfReduced).
    let settled = false;
    if (env.startT !== null)
        loop.freeze(env.startT);
    else if (!(settled = settleIfReduced(true)))
        frame(0, 0);
    if (env.startT === null && !settled)
        loop.start();
    hook.ready = true;
    return painter;
}
