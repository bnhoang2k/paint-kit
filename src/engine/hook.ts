// `window.__paint`: the one debug hook the checks drive a page through. It holds no engine state; it turns
// check calls into engine calls and does the read-backs (on demand only).
import { lumAt } from "./colour.ts";
import type { Motion } from "./loop.ts";
import type { PointerStop } from "./pointer.ts";
import type { PaletteTokens, Vec3 } from "./palette.ts";
import { madeBy, sameMaker } from "./kit.ts";
import type { WaterProbeBatchRow, WaterProbeRow } from "./probe.ts";
import type { ExportMaps } from "./export.ts";
import type { AirOptions, Camera, Field, FieldReport, InkSource, Law, Light, Material, PaintStats, SheetSample, SkyData, TiltOptions } from "./types.ts";

/** The ink source a `setInk` call names, checked: anything but "text" or "picture" throws (checks call the hook by string, so a typo would otherwise be a silent no-op). */
export function checkInkSource(source: unknown): InkSource {
  if (source === "text" || source === "picture") return source;
  throw new Error(`setInk: unknown ink source ${JSON.stringify(source)}; use "text" or "picture"`);
}

/** A part of a bigger picture (`PaintHook.closeUp`): the picture's size, and the part's top-left corner in it, all in CSS px. */
export type CloseUp = { width: number; height: number; x: number; y: number };

/**
 * The part a `closeUp` call names, checked: a picture of whole px that the GPU's largest texture holds, and a corner inside it.
 * `scale`: the most texture px the page draws per CSS px (its device ratio, times `sheetScale` where that is over 1).
 */
export function checkCloseUp(p: CloseUp, maxTexture: number, scale: number): CloseUp {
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

/** What the hook needs from a running painter. */
export type EngineHandle = {
  setTime(t: number): void;
  /** The paint's time now, in seconds. */
  time(): number;
  setPointerPath(path: PointerStop[] | null): void;
  /** Holds the surface's tilt (degrees), or null to hand it back to the pointer; throws on a page with no tilt. */
  setTilt(deg: [number, number] | null): void;
  /** The surface's tilt now, in degrees; [0, 0] on a page with no tilt. */
  tilt(): [number, number];
  /** The page's tilt option as resolved (`PaintOptions.tilt`), or null on a page with no tilt. */
  tiltOptions(): TiltOptions | null;
  /** The world's up as resolved (`PaintOptions.up`, unit length). */
  up(): [number, number, number];
  /** The air as resolved (`PaintOptions.air`, glsl/air.ts `checkAir`), null with no air. */
  air(): AirOptions | null;
  /** Sets the air drawn (`setAir` on `PaintHook`); false with no air or in the fallback. */
  setAir(a: AirOptions | null): boolean;
  /** Whether a field's shade chunk defines PK_FIELD_UNBOUNDED (`PaintHook.unbounded`). */
  unbounded(): boolean;
  /** The camera as drawn now (`PaintOptions.camera` resolved, or the last `setCamera`). In host mode `{ kind: "ortho" }` while no host camera is in force, and throws while one is (camera.ts `HOST_CAMERA_READ`). */
  camera(): Camera;
  /** Draws with this camera, checked as `paint` checks it; null puts back the camera given to `paint`, even over one the page later set through `Painter.set`. Throws in host mode (`HOST_CAMERA_SET`). */
  setCamera(c: Camera | null): void;
  /** The sky's resolved data as drawn now (types.ts `SkyData`, lights/sun.ts `skyData`), or null with no sun and no sky. Plain numbers, no GL. */
  sky(): SkyData | null;
  lights(): Light[];
  /** Turns the page's own `Painter.set` off (true) or on; the hook's setters work either way. */
  hold(on: boolean): void;
  /** Puts off a still page's redraws until `flush` (true), or draws them at once again (`PaintHook.defer`). */
  defer(on: boolean): void;
  /** Draws the frame a deferred change left undrawn; nothing when there is none. */
  flush(): void;
  /** Draws the canvas as a part of a bigger picture, or as the whole again (`PaintHook.closeUp`). */
  closeUp(part: CloseUp | null): void;
  setLights(lights: Light[]): void;
  setDetail(d: number): void;
  /** The detail dial now, 0..1. */
  detail(): number;
  setInk(on: boolean, source?: InkSource): void;
  /** The finish's grain as the painter draws it now (0 when the finish draws none). */
  grain(): number;
  /** Redraws with the finish's grain at `g`; nothing else changes. */
  setGrain(g: number): void;
  /** Whether the finish's halftone screen draws now (the page has one and it is shown). */
  screen(): boolean;
  /** Shows or hides the finish's halftone screen (`finish.halftone`), then redraws; its options stay. */
  setScreen(on: boolean): void;
  /** Re-reads the palette now (the page's tokens just changed). */
  paletteChanged(): void;
  /** The palette's token names, when its source lists them (`fromPage` does); otherwise null. */
  tokens(): PaletteTokens | null;
  /**
   * The frame read, rows bottom to top. Standalone: draws the current state and reads the canvas back, RGBA8, display
   * output. Host mode: the rect of the host's target as the last draw left it, float when the target is float, in the
   * host painter's output (`info().output`).
   */
  readCanvas(): { w: number; h: number; data: Uint8Array | Float32Array };
  /**
   * A region (CSS px of the canvas, or of the host's rect: its buffer px over `dpr`) in linear light: RGBA float,
   * premultiplied, rows top to bottom, at drawing-buffer resolution. Standalone, and in host mode with display output or
   * an RGBA8 target, it draws the current state once in linear output into a float target of its own and reads that;
   * the canvas and the next display frame are left as they were, and with no float render targets it throws
   * `LINEAR_NEEDS_FLOAT`. In host mode with linear output into a float target it draws nothing: it reads the rect of the
   * host's target as the last draw left it.
   */
  readLinear(x: number, y: number, w: number, h: number): { w: number; h: number; data: Float32Array };
  sheetGrid(n: number): SheetSample;
  /** A region in CSS px of the canvas, at the sheet's full resolution. */
  sheetRegion(x: number, y: number, w: number, h: number): SheetSample;
  /**
   * The probe pass (Phase 4 Task 0, probe.ts): each direction through the engine's own `pkSurround` and each normal
   * through `pkSurroundFill`, read back as float32. null with no surround light, without float render targets, and on the
   * fallback.
   */
  surroundProbe(dirs: Vec3[], normals: Vec3[]): { radiance: Vec3[]; fill: Vec3[] } | null;
  /**
   * The probe pass for the ocean: each sheet point through `pkWaterAt(q, t, F)` with the footprint matrix `foot` (four
   * numbers, [F00, F01, F10, F11], column major, sheet units). It sets the paint's time to `t`, draws the fields, probes,
   * then puts the time back and redraws.
   * Each row is `{ h, slope, spread, rest, foot }`: `spread` the slope variance the footprint filter left out, `rest` the rest
   * point and `foot` the footprint's square root of its area, both in metres (`pkSeaP`, `pkSeaFoot`).
   * null with no ocean field, without float render targets, and on the fallback.
   */
  waterProbe(points: [number, number][], t: number, foot: [number, number, number, number]): WaterProbeRow[] | null;
  /**
   * Many `waterProbe` calls in one (probe.ts `waterProbeRows`): each row is `{ points, t, foot }`, and its result is the one
   * `waterProbe(points, t, foot)` gives, bit for bit. The fields are drawn once per run of rows at one time, not once per
   * row, and put back and redrawn once at the end. null as `waterProbe`.
   */
  waterProbeRows(rows: WaterProbeBatchRow[]): WaterProbeRow[][] | null;
  /** The export pass (Phase 5 Task 2, export.ts): the sheet, `width` x `height` (one number is a square), three pictures. Throws a named error (export.ts) when the paint cannot export. */
  exportMaps(width: number, height?: number, opts?: { shift?: number }): ExportMaps;
  /** Draws with the reduced model (shade.ts "reduced" variant) when on, and redraws. */
  setReduced(on: boolean): void;
  /** Draws each pixel as the material's unlit colour (shade.ts "albedo" variant) when on, and redraws. */
  setAlbedoView(on: boolean): void;
  laws(): Law[];
  /** The page's fields, in draw order as declared. */
  fields(): Field[];
  /** Each field's report (`fieldReport`) at the paint's time, on an n x n grid of the sheet (the hook's `fields()`). */
  fieldReports(n: number): FieldReport[];
  /** The page's materials, by sheet slot. */
  materials(): Material[];
  /** Draws with these materials (the hook's `setMaterial`), as `Painter.set({ materials })`. */
  setMaterials(materials: Material[]): void;
  /**
   * Draws with these fields (the hook's `setField`). Each field that changed is made again and the others keep their
   * state; a list whose fields write other channels goes through `Painter.set({ fields })`, which makes every one again.
   */
  setFields(fields: Field[]): void;
  motion(): Motion;
  /**
   * `output`: the frame's output, "linear" only for a host painter with linear output (`readCanvas` gives that light).
   * `prep` (Phase 4 Task 28 part D1, derive.ts): field draws (the sheet's version), derive passes and mip chains built since
   * the painter was made. A camera move over an unchanged sheet adds 0 to each; an ortho page's derives and mipGens stay 0.
   */
  info(): { frames: number; dpr: number; webgl: boolean; sheetW: number; sheetH: number; compiles: number; settle: number; output: "display" | "linear"; prep: { fieldDraws: number; derives: number; mipGens: number } };
};

export type PaintHook = {
  ready: boolean;
  setTime(t: number): void;
  /**
   * The path the engine's pointer follows on a frozen page, in viewport fractions ({ t, x, y }, t in s), or null for
   * its rest point. `setTime(t)` then replays the eased pointer along it tick by tick. The flash check sets a bar's
   * `flash.pointer` this way. Hook extra for REFERENCE.md.
   */
  setPointerPath(path: PointerStop[] | null): void;
  /**
   * Holds the surface's tilt at `[a, b]` degrees (pointer.ts: a about the vertical axis, positive when the right side
   * goes away; b about the horizontal axis, positive when the top goes away) at once, over the pointer, and redraws;
   * `null` hands the tilt back to the eased pointer. Each angle is -89 to 89 (it is not held to the page's `max`).
   * Throws on a page with no `tilt` option. Lights and geometry stay; only the view the materials see turns.
   */
  setTilt(deg: [number, number] | null): void;
  /** The surface's tilt as drawn now, in degrees ([a, b], as `setTilt`); [0, 0] on a page with no `tilt` option. */
  tilt(): [number, number];
  /**
   * The page's tilt option, `{ max, drive }` (a copy), or null on a page with no `tilt` option. The relight check's
   * iridescence law turns the surface by `max / 2` with it. Hook extra for REFERENCE.md.
   */
  tiltOptions(): TiltOptions | null;
  /**
   * The world's up, the sky's direction in the sheet's frame (`PaintOptions.up` resolved: unit length, default [0, 0, 1]),
   * a copy. The relight check's bounce law reads each face's `dot(n, up)` with it. Hook extra for REFERENCE.md.
   */
  up(): [number, number, number];
  /**
   * The air as resolved (`PaintOptions.air`, checked by glsl/air.ts `checkAir`): `{ density, metres }`, a copy, or null
   * with no air. The relight check's haze law reads the share of light the air keeps at each pixel's distance with it
   * (`airKeep`). Hook extra for REFERENCE.md.
   */
  air(): { density: number; metres: number } | null;
  /**
   * Sets the air drawn: `{ density, metres }` (each finite, at least 0) puts that air in `uAir`, `null` puts the page's own
   * back; no recompile (the program is the same, only the uniform changes). Returns false and changes nothing on a paint
   * with no air (the haze is not compiled in), and in the fallback. `air()` keeps reading the page's own air. The relight
   * check's haze law draws the page with density 0 (the haze adds nothing) beside the page's air. Hook extra for REFERENCE.md.
   */
  setAir(a: { density: number; metres: number } | null): boolean;
  /**
   * Whether a field's shade chunk defines PK_FIELD_UNBOUNDED (`fields.ocean`, `fields.water({ horizon: true })`, a page's
   * own): under a perspective camera that field's coverage holds past the sheet's edges, the sheet's reads clamped to its
   * edge, so the surface runs to the horizon. A plain boolean; false in the fallback. The haze law reads the pixels past
   * the sheet with it. Hook extra for REFERENCE.md.
   */
  unbounded(): boolean;
  /**
   * The camera as drawn now (`PaintOptions.camera` resolved: `{ kind: "ortho" }` by default), a copy. Hook extra for
   * REFERENCE.md. In host mode it is `{ kind: "ortho" }` while no host camera is in force (no host draw has passed
   * `HostDraw.camera`, or the last one passed none: that frame is the standalone ortho picture), and it throws a named
   * error while one is: the host owns the camera and passes it with each draw, which `Camera` cannot express.
   */
  camera(): Camera;
  /**
   * Draws with camera `c` from now on, and redraws. `null` always means the camera given to `paint`
   * (`PaintOptions.camera`, ortho if unset): it puts that one back, and so replaces a camera the page set later through
   * `Painter.set` as well as one set here (unlike `setLight(i, null)`, which keeps the page's own). It is checked as
   * `paint` checks `PaintOptions.camera`: a degenerate camera throws, and so does a perspective camera on a page with
   * `fields.text`, a light that follows the pointer or a tilt driven by it. A refused call leaves the camera as it was.
   * In host mode it throws a named error (the host owns the camera).
   */
  setCamera(c: Camera | null): void;
  /**
   * The sky's resolved data (spec, interface item 15, "Sky data for the grade"; types.ts `SkyData`), a copy: the first
   * `lights.sun` that is on and above the horizon (its direction, unit length, and its colour as drawn, linear) or null,
   * and the surround's zenith and horizon colours as drawn (linear; [0, 0, 0] with no sky; a `lights.studio` reports its
   * walls' radiance as both, the room's even wall). Null when the paint has no sun
   * and no sky, and on the fallback. Plain numbers: a host's grade reads them and never samples the sky on the GPU. It
   * follows `setLight`, `moveLight` and a palette change. Hook extra for REFERENCE.md.
   */
  sky(): SkyData | null;
  /**
   * Changes light i's props: its `with` of the props in force with `props` laid over, and redraws. `null` puts back the
   * light the page declared at i, the one before the hook's first change (`setLight` or `moveLight`); it does nothing when
   * the hook has not changed it, or the page has set its own lights since. So a prop a law added that the page never
   * declared (the sky's `fill`) goes with it. The relight check's `restore` puts every light back this way.
   */
  setLight(i: number, props: Record<string, unknown> | null): void;
  moveLight(i: number, step: 0 | 1, swing?: number): void;
  /**
   * Holds the page for a check: while held, the page's own `Painter.set` does nothing, so a pointer handler or an easing
   * loop cannot undo what the hook set. The hook's setters are not held. The laws hold the page for their whole read.
   */
  hold(on: boolean): void;
  /**
   * While on, a change to a still page (frozen by `setTime` or `?t=`, or resting) draws no frame of its own: `flush` draws
   * the last state once. A check that sets three lights before it looks then pays for one draw. The fields still step at
   * once, and a read (`stats`, `linear`, `sheet`) gives the state as set. Off, the default, every change draws at once;
   * turning it off draws what is undrawn. A running page's next frame draws as always.
   */
  defer(on: boolean): void;
  /** Draws the frame a change under `defer` left undrawn; nothing when there is none. A screenshot needs it first. */
  flush(): void;
  /**
   * Draws the canvas as the part at (x, y) of a picture `width` x `height` CSS px, each pixel as a canvas of that size would
   * draw it there; null draws the whole canvas again. Words printed by `fields.text` keep the page's own layout, enlarged with
   * the picture. The size `info` gives is the picture's. A browser gives a canvas at
   * most about 33 million px (5760 x 5760) and stretches it over a bigger element, so a look at a large picture is only true
   * this way; it also draws only the pixels that are looked at. `sheet`, `sheetRegion`, `linear` and `exportMaps` are not for use under it:
   * the sheet may be drawn only around the part shown.
   */
  closeUp(part: CloseUp | null): void;
  /**
   * Replaces material i by its `with` of the props in force with `props` laid over, and redraws (a frozen page redraws
   * its frame). `null` puts back the material the page declared at i, the one before the hook's first change; it does
   * nothing when the hook has not changed it, or the page has set its own materials since. Throws on a material with no
   * `with` (one the page wrote itself). The relight check switches one term off with it (`{ absorb: null }`) and puts every
   * change back after each law. Hook extra for REFERENCE.md.
   */
  setMaterial(i: number, props: Record<string, unknown> | null): void;
  /**
   * As `setMaterial`, for field i: that field is made again (a fresh init, as on first paint; the other fields keep their
   * state), and a frozen page replays to its time. `null` puts back the declared field. Throws on a field with no
   * `with` (a page's own field, or `fields.burn`, which the page and its ember hold). Hook extra for REFERENCE.md.
   */
  setField(i: number, props: Record<string, unknown> | null): void;
  setPalette(tokens: Record<string, string>): void;
  /**
   * The custom property names the painter's palette reads now ({ ground, ink, accents, named? }), or null when its source
   * does not list them. The palette check reads it on a page with no bar, to swap the accent tokens too.
   */
  tokens(): PaletteTokens | null;
  setDetail(d: number): void;
  /**
   * The detail dial as drawn now, 0..1 (`?detail=`, the page's `detail`, the default 0.5, or the last `setDetail`).
   * The relight check's iridescence law reads (b) and (d) at 0 and puts the dial back with it. Hook extra for REFERENCE.md.
   */
  detail(): number;
  /**
   * Shows or hides printed ink, then redraws. With no `source`, all ink (the shade pass reads the ink channel as 0).
   * With a source, only that ink: "text" is the ink the text field (`fields.text`, kind "ink") prints, "picture" the
   * ink any other field prints (halftone dots). The source is where the ink comes from, never which elements a bar
   * scores. A source switch re-draws the fields at the current time with no step, so the sheet itself (and
   * `sheetRegion`) holds only the ink still shown. Hook extra for REFERENCE.md.
   */
  setInk(on: boolean, source?: InkSource): void;
  /** The finish's grain as drawn now: the page's declared `finish.grain` (or the default), or the last `setGrain`. */
  grain(): number;
  /**
   * Redraws the frozen frame with the finish's grain at `g` and nothing else changed, so the finish's own share of
   * a frame is frame(declared grain) minus frame(grain 0). The banding-grain check reads it that way.
   */
  setGrain(g: number): void;
  /** Whether the finish's halftone screen (`finish.halftone`) draws now: the page has one and it is not hidden. */
  screen(): boolean;
  /**
   * Shows or hides the finish's halftone screen and redraws, keeping its options; on a page without one it does
   * nothing. The detail check reads its high-frequency share with it off, as with the grain. Hook extra for REFERENCE.md.
   */
  setScreen(on: boolean): void;
  /** `info` with the canvas's luminance percentiles. It draws the frame and reads every pixel back. */
  stats(): PaintStats;
  /** The painter's own numbers, `stats` without the percentiles: no draw and no read, so it is the one to ask for a size. */
  info(): Omit<PaintStats, "p5" | "p50" | "p95" | "p99">;
  /** The sheet's channels on a 64 x 64 grid; `param` is 0 everywhere on a page where no field writes it. */
  sheet(): { w: number; h: number } & SheetSample;
  sheetRegion(x: number, y: number, w: number, h: number): SheetSample;
  /**
   * The linear read: the shade pass drawn once in linear output (scene-linear light with no shoulder, grain, encode or
   * dither; premultiplied: rgb is the colour times the coverage, a the coverage; light over bare ground adds to rgb and
   * not to a; a ground shadow is black at the share of light it takes) into a float target of its own, and the region
   * x, y, w, h in CSS px of the canvas read back as float RGBA, rows top to bottom, at drawing-buffer resolution (at
   * pixel ratio 1 a CSS px is a buffer px). It does not change the canvas or the next display frame. With no float
   * render targets (`?nofloat=1`, the 2D fallback) it throws "paint-kit: the linear read needs float render targets".
   * A host painter with linear output into a float target draws nothing: it reads its rect of the target as the last
   * draw left it (`EngineHandle.readLinear`).
   */
  linear(x: number, y: number, w: number, h: number): { w: number; h: number; data: Float32Array };
  /**
   * The probe pass (Phase 4 Task 0): each direction through the engine's own `pkSurround` (the surround's radiance toward
   * the unit direction) and each normal through `pkSurroundFill` (its fill on a face with that unit normal), as float32,
   * the same GLSL the shade pass runs, built from the same defines (so a planted engine fault reaches it). `dirs` and
   * `normals` are the same length, 1 to 2048. null with no surround light and without float render targets. A law reads
   * the engine through it, never a copy of it. Hook extra for REFERENCE.md.
   */
  surroundProbe(dirs: [number, number, number][], normals: [number, number, number][]): { radiance: [number, number, number][]; fill: [number, number, number][] } | null;
  /**
   * The probe pass for the ocean: each sheet point (short-side units, the sheet's frame) through the engine's `pkWaterAt(q,
   * t, F)`, the footprint matrix `foot` = [F00, F01, F10, F11] (column major, in sheet units; its column lengths are the
   * footprint's axes). It sets the paint's time to `t`, draws the fields, probes, then puts the time back and redraws, so the visible frame is unchanged. null
   * with no `fields.ocean` and without float render targets. Hook extra for REFERENCE.md.
   */
  waterProbe(points: [number, number][], t: number, foot: [number, number, number, number]): WaterProbeRow[] | null;
  /**
   * The water probe batched: `rows` is a list of `{ points, t, foot }`, each as `waterProbe` takes its three arguments, and
   * the result is one list of rows per entry, each bit for bit what `waterProbe(points, t, foot)` gives. The fields are
   * drawn once for each run of consecutive rows at one time (one draw for a batch at one time), probed per row, then
   * put back and redrawn once, so the visible frame is unchanged. Every row is checked before anything is drawn. null as
   * `waterProbe`. Hook extra for REFERENCE.md.
   */
  waterProbeRows(rows: { points: [number, number][]; t: number; foot: [number, number, number, number] }[]): WaterProbeRow[][] | null;
  /**
   * The export pass (Phase 5 Task 2, export.ts): the material as unlit pictures. It draws the ortho sheet, framed as one
   * tile, into a `width` x `height` float target (`height` defaults to `width`; `opts.shift`, in tiles, draws every tiling field with its domain moved by that much in x and y: the export check's periodicity reading, `ctx.tileShift`; a picture that repeats is square, and a view whose aspect the size does not follow is squeezed, so `paint-kit export` sizes it at the view's aspect), three times, and reads each back as RGBA32F, rows bottom to top. `albedo` is the material's linear
   * colour with its ink and no light; `normal` is the material's normal (xyz, -1..1, +Y up) as it is before the tilt turns
   * it; `rough` is its roughness in every channel. Throws `EXPORT_UNSUPPORTED(slot, material)` for a slot whose material
   * is foil, film, glass or water, and `EXPORT_NOT_TILED(field)` for a field whose `tiles` is not true unless the paint
   * set `exportRepeat: false`. Needs float render targets. Hook extra for REFERENCE.md.
   */
  exportMaps(width: number, height?: number, opts?: { shift?: number }): { size: number; width: number; height: number; albedo: Float32Array; normal: Float32Array; rough: Float32Array };
  /**
   * Draws the reduced model when on and redraws: wrap, aniso, transmit and mirror of every material set to 0, what
   * three.js's standard material cannot show. Off puts the full model back. Hook extra for REFERENCE.md.
   */
  setReduced(on: boolean): void;
  /**
   * Draws each pixel as the material's unlit colour when on and redraws: the albedo the export pass reads (ink printed, sRGB
   * encoded for the canvas), with no light, shoulder, grain or dither. The detail check's close view of a colour-led page
   * reads it. Off puts the lit page back. Hook extra for REFERENCE.md.
   */
  setAlbedoView(on: boolean): void;
  laws(): Law[];
  /**
   * The page's lights as declared now (after any setLight or moveLight): id, laws and props, read only. A per-frame
   * prop (a moving glow's `at`) shows its value at the paint's current time, and so does `region` (Light.region).
   * `laws` here is what each light declares; `laws()` above reports only the lights that are on now (level not 0).
   * `surround: true` marks the surround (`lights.sky`, Light.surround), which the fill law reads, and `dome: true` a
   * light that emits into the dome (`lights.sun`, Light.dome), which the sky law reads, and `inAir: true` a light that
   * puts light into the air (`lights.lamp` with `scatter`, Light.inAir: its halo shows in the dome too), which the sky law
   * also reads. Hook extra for REFERENCE.md.
   */
  lights(): { id: string; laws: Law[]; props: Record<string, unknown>; level?: number; region?: { at: [number, number]; radius: number }; surround?: true; dome?: true; inAir?: true }[];
  /**
   * The page's materials by sheet slot (index = the sheet's slot value): id and declared laws, read only, `grating`
   * for a diffraction grating (`materials.foil`), for a thin film its `film` data (thickness range, index, base), and
   * `transmit` for a material that passes light from behind (`materials.glass`, `materials.paper` with `transmit`), and
   * `absorb` for water that absorbs with depth (`materials.water` with `absorb`), which the absorb law reads; `rough` and
   * `aniso`, the highlight's lobe (specLobe) as drawn, for a material that sets them (`materials.sheen`, `foil`, `film`),
   * which the reflect law reads (its blur is that lobe: lights/surround.ts); `varnish`, a paper's varnish share from its
   * props when it is above 0 (`materials.paper` with `varnish`), which the reflect law reads as a glossy slot;
   * `colourLed`, the reason a colour-led material gives (`materials.matte({ colourLed })`), which the relief law and the
   * detail check read (a page whose every slot is colour-led); `plain`, the reason a plain-paint material gives
   * (`materials.matte({ plain })`), which render's blank floor and the export picture-slope floor read (a page whose every
   * slot is plain).
   */
  materials(): { id: string; laws: Law[]; colourLed?: string; plain?: string; grating?: true; film?: { range: [number, number]; ior: number; base: "metal" | "dielectric" }; transmit?: true; absorb?: true; glint?: true; soft?: true; rough?: number; aniso?: number; varnish?: number }[];
  /**
   * Where each part of the page came from: `from` is the kit factory that made it ("materials.paper"), or null for a
   * part the page wrote itself (a custom material) or built by spreading a kit part into a new object. Fields in the
   * order declared, materials by slot, lights by index. The gate prints it, and the relight check applies a custom
   * material's laws to it.
   */
  parts(): PageParts;
  /**
   * The page's fields in the order declared, plain data, at the paint's current time. A water field (`fields.water`)
   * gives `{ kind: "water", floor, ior, metres, depths }`: `depths` is the depth (short-side units) of what the eye
   * meets straight down, at the `sheet()` grid's 64 x 64 points in the same order (rows from the bottom up). Every
   * other field gives `{ kind }`. Without WebGL2 a water field's `depths` is empty, as `sheet()`'s lists are.
   * Hook extra for REFERENCE.md.
   */
  fields(): FieldReport[];
  motion(): Motion;
};

/** One part of the page as `__paint.parts()` reports it. */
export type PagePart = { id: string; from: string | null };
/** `__paint.parts()`: a field's `id` is its kind ("shape", "ink"); a material's and a light's is its own `id`. */
export type PageParts = { fields: PagePart[]; materials: (PagePart & { laws: Law[] })[]; lights: PagePart[] };

declare global {
  interface Window {
    __paint?: PaintHook;
  }
}

/** One material as `__paint.materials()` reports it. */
export type MaterialReport = ReturnType<PaintHook["materials"]>[number];

/** One slot's material as `__paint.materials()` reports it: read only, with its structural flags. */
export function materialReport(m: Material): MaterialReport {
  return {
    id: m.id,
    laws: [...m.laws],
    ...(m.colourLed ? { colourLed: m.colourLed } : {}),
    ...(m.plain ? { plain: m.plain } : {}),
    ...(m.grating ? { grating: true as const } : {}),
    ...(m.film ? { film: { range: [m.film.range[0], m.film.range[1]] as [number, number], ior: m.film.ior, base: m.film.base } } : {}),
    ...(m.transmit ? { transmit: true as const } : {}),
    ...(m.absorb ? { absorb: true as const } : {}),
    ...(m.glint ? { glint: true as const } : {}),
    ...(m.soft ? { soft: true as const } : {}),
    ...(typeof m.uniforms?.["rough"] === "number" ? { rough: m.uniforms["rough"] } : {}),
    ...(typeof m.uniforms?.["aniso"] === "number" ? { aniso: m.uniforms["aniso"] } : {}),
    ...(m.id === "paper" && typeof m.props?.["varnish"] === "number" && m.props["varnish"] > 0 ? { varnish: Math.min(1, m.props["varnish"]) } : {}),
  };
}

/**
 * One field's `__paint.fields()` entry: its own `report` (plain data, copied so the page keeps nothing of it), or its
 * kind. `grid` 0 reports no points (the no-WebGL path, which has no sheet).
 */
export function fieldReport(f: Field, t: number, grid: number, sheet: { w: number; h: number }): FieldReport {
  return f.report ? structuredClone(f.report(t, grid, sheet)) : { kind: f.kind };
}

export const SHEET_GRID = 64;
const BINS = 1024;

/** Luminance percentiles (Rec. 709 weights on the encoded 0..1 values) from a 1024-bin histogram. */
export function lumaPercentiles(data: Uint8Array | Float32Array, ps: number[]): number[] {
  const hist = new Uint32Array(BINS);
  const n = data.length / 4;
  // 8-bit levels, or display values 0..1 from a float host target (host mode, display output).
  const full = data instanceof Float32Array ? 1 : 255;
  for (let i = 0; i < data.length; i += 4) {
    const l = lumAt(data, i) / full;
    hist[Math.max(0, Math.min(BINS - 1, Math.floor(l * BINS)))]!++;
  }
  return ps.map((p) => {
    const want = p * n;
    let seen = 0;
    for (let b = 0; b < BINS; b++) {
      seen += hist[b]!;
      if (seen >= want) return (b + 0.5) / BINS;
    }
    return 1;
  });
}

/** A light's props with each per-frame prop (a function of t, as a moving glow's `at`) read at time `t`. */
export function propsNow(props: Record<string, unknown>, t: number): Record<string, unknown> {
  return Object.fromEntries(Object.entries(props).map(([k, v]) => [k, typeof v === "function" ? (v as (t: number) => unknown)(t) : v]));
}

function withProps(l: Light, props: Record<string, unknown>): Light {
  const next = { ...l.props, ...props };
  // The rebuilt light is the same part of the page, so it keeps the kit's mark (kit.ts).
  return sameMaker(l, l.with ? l.with(next) : { ...l, props: next });
}

/** A part the hook can rebuild with other props: a material or a field (`Material.with`, `Field.with`). */
type Rebuilt<P> = { props?: Record<string, unknown>; with?(props: Record<string, unknown>): P };

/**
 * The hook's setter for one kind of part, `setMaterial` or `setField`. `set(i, props)` replaces part i by its `with` of
 * the props in force with `props` laid over; the rebuilt part keeps the kit's mark (kit.ts), so `parts()` still names
 * its factory. `set(i, null)` puts back the part the page declared at i. A put-back happens only while the part the
 * hook drew is still drawn: once the page sets its own parts, those are what it declares.
 */
function partSetter<P extends object & Rebuilt<P>>(what: "setMaterial" | "setField", noun: string, list: () => P[], put: (parts: P[]) => void, name: (p: P) => string) {
  const changed = new Map<number, { declared: P; drawn: P }>();
  const replace = (i: number, part: P) => {
    const parts = list().slice();
    parts[i] = part;
    put(parts);
  };
  return (i: number, props: Record<string, unknown> | null): void => {
    const part = list()[i];
    if (!part) throw new RangeError(`__paint.${what}: no ${noun} at index ${i}`);
    const kept = changed.get(i);
    const live = kept && kept.drawn === part ? kept : undefined;
    if (props === null) {
      changed.delete(i);
      if (live) replace(i, live.declared);
      return;
    }
    if (typeof props !== "object" || Array.isArray(props)) throw new TypeError(`__paint.${what}: props are an object of settings or null, got ${JSON.stringify(props)}`);
    if (!part.with)
      throw new Error(`__paint.${what}: ${noun} ${i} (${name(part)}) has no with, so the hook cannot rebuild it with other props (a part the page wrote itself, or fields.burn, which the page and its ember hold)`);
    const next = sameMaker(part, part.with({ ...part.props, ...props }));
    changed.set(i, { declared: live ? live.declared : part, drawn: next });
    replace(i, next);
  };
}

/** Installs `window.__paint` for this engine (the latest painter on a page owns it). `ready` starts false. */
export function installHook(e: EngineHandle): PaintHook {
  const lightAt = (i: number) => {
    const l = e.lights()[i];
    if (!l) throw new RangeError(`__paint: no light at index ${i}`);
    return l;
  };
  // Lights the hook changed, by index: the light the page declared there and the one the hook drew. A put-back happens
  // only while the hook's light is still drawn, as `partSetter`'s.
  const lightChanges = new Map<number, { declared: Light; drawn: Light }>();
  const changeLight = (i: number, next: Light) => {
    const cur = lightAt(i);
    const kept = lightChanges.get(i);
    lightChanges.set(i, { declared: kept && kept.drawn === cur ? kept.declared : cur, drawn: next });
    replaceLight(i, next);
  };
  const replaceLight = (i: number, l: Light) => {
    const ls = e.lights().slice();
    ls[i] = l;
    e.setLights(ls);
  };
  const hook: PaintHook = {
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
      if (props !== null) return changeLight(i, withProps(lightAt(i), props));
      const cur = lightAt(i);
      const kept = lightChanges.get(i);
      lightChanges.delete(i);
      if (kept && kept.drawn === cur) replaceLight(i, kept.declared);
    },
    moveLight(i, step, swing) {
      const l = lightAt(i);
      if (!l.testPositions) throw new Error(`__paint.moveLight: light ${i} (${l.id}) declares no test positions`);
      changeLight(i, withProps(l, l.testPositions(step, swing)));
    },
    hold: (on) => e.hold(on === true),
    defer: (on) => e.defer(on === true),
    flush: () => e.flush(),
    closeUp: (part) => e.closeUp(part),
    setMaterial: partSetter<Material>("setMaterial", "material", () => e.materials(), (ms) => e.setMaterials(ms), (m) => m.id),
    setField: partSetter<Field>("setField", "field", () => e.fields(), (fs) => e.setFields(fs), (f) => madeBy(f) ?? f.kind),
    setPalette(tokens) {
      for (const [k, v] of Object.entries(tokens)) document.documentElement.style.setProperty(k, v);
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
      if (e.info().output === "linear") throw new Error(STATS_NEEDS_DISPLAY);
      const [p5, p50, p95, p99] = lumaPercentiles(e.readCanvas().data, [0.05, 0.5, 0.95, 0.99]) as [number, number, number, number];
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
      if (![x, y, w, h].every(Number.isFinite) || !(w > 0 && h > 0)) throw new RangeError(`__paint.linear: a region is x, y, w, h in CSS px, w and h above 0; got ${JSON.stringify([x, y, w, h])}`);
      return e.readLinear(x, y, w, h);
    },
    surroundProbe: (dirs, normals) => e.surroundProbe(dirs, normals),
    waterProbe: (points, t, foot) => e.waterProbe(points, t, foot),
    waterProbeRows: (rows) => e.waterProbeRows(rows),
    exportMaps: (width, height, opts) => e.exportMaps(width, height, opts),
    setReduced: (on) => e.setReduced(on),
    setAlbedoView: (on) => e.setAlbedoView(on),
    laws: () => e.laws(),
    lights: () =>
      e.lights().map((l) => {
        const region = l.region?.(e.time());
        const props = structuredClone(propsNow(l.props, e.time()));
        return { id: l.id, laws: [...l.laws], props, ...(typeof props["level"] === "number" ? { level: props["level"] } : {}), ...(region ? { region: { at: [region.at[0], region.at[1]] as [number, number], radius: region.radius } } : {}), ...(l.surround ? { surround: true as const } : {}), ...(l.dome ? { dome: true as const } : {}), ...(l.inAir ? { inAir: true as const } : {}) };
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
