import { type Ramp, type Vec3 } from "./palette.ts";
import { type Sheet } from "./sheet.ts";
import type { Camera, Field, Light, Material, Uniforms } from "./types.ts";
/**
 * What materials and lights see. `q` is the position in short-side units, centred (no stretch at any aspect);
 * `n` the unit normal from the sheet's height (height is in short-side units too); `view` points at the viewer: +z.
 * On a page that tilts (`PaintOptions.tilt`) the material's normal and the groove direction its highlight reads are
 * turned by the tilt (`uTilt`, pointer.ts `tiltTurn`) after the material and before the lights: the card turns under
 * a fixed eye and fixed lights. `q`, `rest` and the sheet do not move.
 * `rest` is where this point of the surface sat on the flat sheet, in the same units as `q` (`restUv` as a uv):
 * `q` itself on a page whose fields do not move the surface. Materials draw their texture (fibres, pulp, dye,
 * brushing) at `rest`, so it moves with the surface; lights use `q` and `n`, the moved surface.
 * Under a perspective camera (PK_CAMERA, `PaintOptions.camera`) the pixel shades the point where its ray meets the
 * sheet's plane: `uv`, `q` and every sheet read are that point's, `view` is the ray's reverse (unit, toward the eye), and
 * three more members say what the ray met (glsl/camera.ts `pkCameraHit`): `dist`, the distance from the eye; `foot`,
 * the pixel's footprint on the plane along the screen's x and y; `sky`, 1 where the ray misses the plane (and 0 where it
 * hits). Under the ortho camera those three do not exist. `px` is the pixel's position on the screen under either.
 */
/**
 * Ink's head-on reflectance (Phase 4 Task 32, ruling 5): an interface from air into index 1.5, pkF0(1.5) = 0.04.
 * Builder, with its reason: a printing ink dries as pigment held in a clear binder (drying oils and resins, whose
 * indices sit near 1.5), and 1.5 is the kit's own clear dielectric (materials.film's "dielectric" base). No ink's own
 * measured index was read.
 */
export declare const INK_F0: number;
/** Ink's highlight: semi-gloss, the round lobe at this roughness (builder), on every material. */
export declare const INK_ROUGH = 0.5;
/**
 * The width of ink's highlight on the streaked lobe's scale, for ink on a streaked material: sqrt(2 / e) with e the round
 * lobe's exponent at INK_ROUGH, so both lobes have one slope sigma, 1 / sqrt(e) (lights/surround.ts).
 */
export declare const INK_WIDTH: number;
/**
 * The least `aniso` that still picks the streaked lobe, whose two widths then differ by 0.02%: round to the eye, on the
 * streaked lobe's scale. materials.sheen with no streak and ink on a streaked material use it.
 */
export declare const ANISO_ROUND = 0.0001;
/**
 * Ink's mirror share (ruling 5): builder, 0.25. Why: a dried ink is semi-gloss, its surface roughened by its pigment
 * and the paper's fibres, so most of its surface reflectance scatters and a quarter is kept as a reflection; its width
 * is the ink's own lobe (printInk's rough 0.5, through the blur). At f0 0.04 head-on that is 1% of the surround, rising
 * by Schlick's curve toward grazing: a sheen on dark ink, never brighter than the paper beside it. It reflects only a
 * surround, so a page with none does not change.
 */
export declare const INK_MIRROR = 0.25;
/** The surface chunk every page compiles, with the roughness blur's pieces when `blur` (above). */
export declare const glslSurf: (blur: boolean, glint?: boolean) => string;
/**
 * The shadow march (Phase 2 Task 7), shared by the shading pass and the relight check's shadow law (its geometric
 * oracle, `shadowOracle`, marches the same way on the CPU). From a surface point the march walks across the sheet
 * toward the light, `steps` samples evenly from `start` texels out to where the ray has risen to `top` (or to the
 * light's own run, a lamp's foot), and asks whether the sheet's height stands above the ray.
 * - `top` 0.0625 short-side units: the highest height the 8-bit sheet stores (sheet.ts, height keeps +-0.0625), so
 *   on every device nothing above the ray there can block it. On a float sheet a surface taller than that casts its
 *   shadow as if it ended there (a limit, named in REFERENCE.md).
 * - `start` 1.5 texels: the receiver's own texel and its neighbour are skipped, so a surface does not shadow itself
 *   through its own slope or its micro relief (fibres, threads) at one texel (builder's choice against shadow acne).
 * - `steps` 40: at a key 40 degrees up, a receiver at height 0 runs 0.075 short-side units, 1.1 px a step at 600 px
 *   (builder's choice; the steps grow under a grazing light).
 */
export declare const SHADOW_MARCH: {
    readonly steps: 40;
    readonly top: 0.0625;
    readonly start: 1.5;
};
/**
 * Throws when more than one light casts a shadow (Phase 2: one shadow-casting light per page), naming the first two.
 * `paint()` and `Painter.set` check it before anything draws.
 */
export declare function assertOneShadow(lights: Pick<Light, "id" | "shadow">[]): void;
/**
 * Throws when more than one light is a surround (`Light.surround`: `lights.sky`), naming the first two, as
 * `assertOneShadow` does: the shade pass defines one `pkSurround`. `paint()` and `Painter.set` check it before anything draws.
 */
export declare function assertOneSurround(lights: Pick<Light, "id" | "surround">[]): void;
/** What a probe pass evaluates (`shadeSource`'s `probe`). */
export type ProbeKind = "sky" | "water";
/**
 * A define-gated variant of the shade pass (`shadeSource`'s `variant`). "export" (PK_EXPORT, Phase 5 Task 2) writes one
 * MatOut member per draw (`uExportChannel`) in place of the lit colour; "reduced" (PK_REDUCED) zeroes the MatOut members
 * three.js's standard material cannot show (wrap, aniso, transmit, mirror) and lights as usual; "albedo" (PK_ALBEDO_VIEW) draws
 * the display output with each pixel the material's unlit colour (sRGB-encoded `m.albedo`, ink printed), the detail check's
 * close view of a colour-led page. Unset, the source is as it was.
 */
export type ShadeVariant = "export" | "export-tiled" | "reduced" | "reduced-tiled" | "albedo";
/** The shade variant a page draws with, from the reduced-model switch, the page's `exportRepeat` and the albedo view: a repeating page's reduced model reads the tiled terms. */
export declare function displayVariant(o: {
    reducedModel: boolean;
    exportRepeat?: boolean;
    albedoView?: boolean;
}): ShadeVariant | undefined;
/** The fields' shade chunks (`Field.shade`), each distinct source once, in field order. */
export declare const fieldChunks: (fields: Field[]) => string[];
/**
 * What the shade pass compiles: `shadeSource`, with a declaration of every function in its parts put before the first of
 * them, so a part may call a function from any other whatever order they are joined in. GLSL needs a function declared
 * before its call, and each order was once a page that did not compile (foil under a sky). A declaration of a function
 * an `#ifdef` leaves out is legal: nothing calls it. A function that takes a type its own part declares (the water's) has none.
 */
export declare function programSource(materials: Material[], lights: Light[], opts?: ShadeSourceOptions): string;
/** What `shadeSource` stitches in beside the materials and lights (each explained at the function). Every one has a default. */
export type ShadeSourceOptions = {
    /** Default true: the sheet is a float texture. */
    float?: boolean;
    finish?: boolean;
    chunks?: string[];
    defines?: string;
    rest?: boolean;
    restIgnoredBy?: string;
    screen?: boolean;
    tilt?: boolean;
    output?: ShadeOutput;
    quality?: boolean;
    camera?: Camera["kind"];
    air?: boolean;
    probe?: ProbeKind | undefined;
    variant?: ShadeVariant | undefined;
    metric?: boolean;
};
/**
 * The stitched fragment source for these materials and lights. `finish: false` is the "nofinish" test fault.
 * `chunks` are the fields' shade chunks (`fieldChunks`), stitched in before the materials; `defines` are test-fault
 * defines (`#define ...` lines) put after the header. `rest`: the sheet has a rest image the pass reads. `screen`: the
 * finish's halftone screen after light is on (`finish.halftone`); off, the source holds none of it. `tilt`: the page
 * tilts (`PaintOptions.tilt`), so the surface's normal and grooves turn by the uniform `uTilt`; off, the source holds
 * none of it. A surround (`Light.surround`, at most one) defines `pkSurround`: its GLSL is stitched in under `PK_SURROUND`
 * before the fields' chunks and the materials, so any part may call it; the other lights follow the materials.
 * `output`: "display" (default) is today's source, unchanged; "linear" defines `PK_LINEAR` and swaps main()'s ground
 * mix and last line for the linear output's (premultiplied coverage, `pkLinearOut`: no shoulder, grain, encode or dither).
 * `quality`: a host painter's source (Phase 4 Task 20): it defines PK_QUALITY, which compiles the PK_QUALITY blocks
 * (GLSL_QUALITY's `uQuality` and the spends); off (the standalone path), those blocks are inert.
 * `camera`: the camera's kind (Phase 4 Task 22). "perspective" defines PK_CAMERA and stitches in glsl/camera.ts, which
 * compiles the PK_CAMERA blocks (the ray, the hit point, `s.view` from the ray, Surf's `dist`, `foot` and `sky`), and
 * glsl/footprint.ts after GLSL_QUALITY (`pkDrawn`: detail sized to the screen, Phase 4 Task 28); "ortho" (default) holds
 * none of either. A field's shade chunk that defines PK_FIELD_UNBOUNDED keeps its coverage beyond the sheet's edges under
 * PK_CAMERA, page-wide: every slot on that page then reads to the horizon (the sheet's reads clamp to its edge). With a surround that emits (`lights.sky`), "perspective" also defines PK_SKY_SEEN (and PK_EMIT):
 * a ray that misses the plane draws the sky's radiance there (`pkSkySeen`), opaque; "ortho" defines neither for it.
 * `probe`: a probe program (Phase 4 Task 0): main() is the probe main for that kind (PROBE_SKY, PROBE_WATER, which define
 * PK_PROBE_SKY or PK_PROBE_WATER) in place of the shade pass's; everything before main() is the shade pass's, so a probe
 * reads the engine's own functions. Unset (every paint's draw), the source is unchanged.
 * `air`: the paint has air (`PaintOptions.air`, Phase 4 Task 26). It defines PK_AIR and stitches in glsl/air.ts after the
 * surround (`uAir`, `pkAirKeep`; under PK_CAMERA too, the haze, which main() applies last before the finish where the
 * ray meets the plane: DISPLAY_HAZE, LINEAR_HAZE). Off (default), the source holds none of it; under the ortho camera it
 * compiles no haze. A light that puts light into the air (`Light.inAir`: a lamp's halo) defines PK_AIR_LIGHT and stitches
 * in `pkAirLight` (GLSL_AIR_LIGHT) and main()'s parts that add it (AIR_ON_PLANE before the haze where the ray meets the
 * plane, AIR_ON_SKY after it where the ray misses); with none, the source holds none of it.
 * `variant`: "export" or "reduced" (`ShadeVariant`); each defines its PK_ key and adds its lines to main(), and unset the
 * source is exactly what it was.
 */
export declare function shadeSource(materials: Material[], lights: Light[], opts?: ShadeSourceOptions): string;
/** What the shade pass writes: "display" (the finish, to an 8-bit canvas) or "linear" (scene-linear light, premultiplied). */
export type ShadeOutput = "display" | "linear";
export type ShadeInput = {
    /** Default "display". "linear" draws the linear output's program (`shadeSource`'s `output`), kept beside the display one. */
    output?: ShadeOutput;
    /** A define-gated variant of the program (`ShadeVariant`), kept beside the display one. Unset, the shade pass as it was. */
    variant?: ShadeVariant;
    /** With the "export" variant: the MatOut member this draw writes, 0 albedo, 1 normal, 2 rough. */
    exportChannel?: number;
    /** With the "export-tiled" variant: the domain shift in tiles (`uExportShift`), the same the fields draw with, so a material's own tiling variation moves with them. */
    exportShift?: number;
    /** The sheet's short side in mm (`PaintOptions.metres` x 1000): the program reads each material's metric text and `uSheetMm`. Unset, the source is as it was. */
    sheetMm?: number;
    /** The framebuffer to draw to; default null, the canvas. */
    target?: WebGLFramebuffer | null;
    /**
     * Host mode (paint.ts): the corner of the host's rect in the target, in drawing-buffer px from its bottom-left. The
     * viewport and the scissor sit at the rect, and `uOrigin` (`pkFrag()`) is its corner, so pixel positions count from
     * it. Unset on the standalone path: viewport at (0, 0), no scissor, `uOrigin` (0, 0).
     */
    rect?: {
        x: number;
        y: number;
    };
    /** The part of the target to draw, in its px from the bottom left; unset, the whole picture. For a read of a few pixels. */
    only?: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
    sheet: Sheet;
    /** Drawing-buffer size of the canvas, or of the host's rect. */
    width: number;
    height: number;
    ramp: Ramp;
    materials: Material[];
    /** Uniforms per material as resolved against the ramp now, by index: `uniforms` with `resolve(ramp)` laid over. */
    materialUniforms: Uniforms[];
    lights: Light[];
    /** Uniforms per light as drawn now, by index: resolved, with its per-draw hooks laid over (pointer.ts `uniforms`). */
    lightUniforms: Uniforms[];
    /** The paint's fields: their shade chunks are stitched in and their shade uniforms set. */
    fields: Field[];
    time: number;
    detail: number;
    seed: number;
    grain: number;
    /**
     * The halftone screen after light: cell in drawing-buffer px, angle in radians, ground as linear colour, and `slots`
     * as one weight per material slot (1 screened, 0 not); or none.
     */
    screen: {
        cell: number;
        angle: number;
        ground: Vec3;
        slots: [number, number, number, number];
    } | null;
    inkOn: boolean;
    /** The sky's direction in the sheet's frame, unit length (`PaintOptions.up`, resolved): the uniform `uUp`. */
    up: Vec3;
    /**
     * The tilt's rotation on a page that tilts (`PaintOptions.tilt`, pointer.ts `tiltTurn`: 9 numbers, column order),
     * turning the surface's normal and grooves; null when the page does not tilt, and the source holds no tilt code.
     */
    tilt: number[] | null;
    /** Test seam: the engine pointer in canvas fractions, set only under the `iridescence-pointer-x` fault (paint.ts). */
    faultPointer?: [number, number];
    /** Host mode's quality, 0..1, clamped by paint.ts (`HostDraw.quality`): `uQuality`. Read only by a shade made with `quality` on. */
    quality?: number;
    /**
     * A perspective camera in the sheet's frame (camera.ts `cameraMatrices`): the eye and the inverse view-projection, 16
     * numbers in column order, for this draw's rect (`uEye`, `uInvViewProj`). Unset or null: the ortho camera, and the
     * source holds no camera code.
     */
    camera?: {
        eye: Vec3;
        invViewProj: number[];
    } | null;
    /**
     * Test seam: the camera the page was painted with (`uFaultEye`, `uFaultInvViewProj`), in the same form as `camera`,
     * set only under the `haze-screen-gradient` fault (paint.ts); the fault's haze reads distance through it.
     */
    faultCamera?: {
        eye: Vec3;
        invViewProj: number[];
    };
    /**
     * The air (`PaintOptions.air`, checked by glsl/air.ts `checkAir`): `uAir` = (density, metres). Unset or null: no air,
     * and the source holds no air code.
     */
    air?: {
        density: number;
        metres: number;
    } | null;
    /**
     * Under a perspective camera (derive.ts, Phase 4 Task 28 part D1): each material's derived image by index, bound to
     * `u_<id>_<n>_derived` on the unit after the pictures. Unset under the ortho camera, which binds nothing new.
     */
    derived?: (WebGLTexture | null)[];
};
export type Shade = {
    draw(input: ShadeInput): void;
    /** Builds the program `draw(input)` uses, and draws nothing. */
    build(input: ShadeInput): void;
    /**
     * One probe pass (`shadeSource`'s `probe`): `input` (RGBA32F, n x rows) is bound to `uProbeIn`, the program is the shade
     * pass's own text with its main() swapped, built from the same defines, and its n x rows RGBA32F output is read back.
     * `uniforms` sets the probe's own uniforms (a float, or a 2 x 2 matrix as four floats, column major).
     */
    probe(kind: ProbeKind, i: ShadeInput, input: Float32Array, n: number, rows: number, uniforms: {
        t?: number;
        foot?: number[];
    }): Float32Array;
    compiles(): number;
    dispose(): void;
};
/**
 * The texture units a shade draw binds (0 to the result - 1): the sheet, the direction image and the rest image on 0 to
 * 2, then one unit per picture of every field's shade chunk and every material, as `draw` hands them out. Host mode
 * saves and restores these (gl-state.ts).
 */
export declare const unitsOf: (materials: Material[], fields: Field[]) => number;
/**
 * Host mode's test seams for the rect (paint.ts): "ignores-rect" (fault 'host-ignores-rect') keeps the viewport at
 * (0, 0) with no scissor; "frag-at-window" (fault 'host-frag-at-window') leaves `uOrigin` at (0, 0).
 */
export type RectFault = "" | "ignores-rect" | "frag-at-window";
/**
 * `defines`: test-fault `#define` lines for the shade source (paint's test seam). `pictureOnActiveUnit` is the test
 * fault 'picture-on-active-unit': a picture is uploaded on whatever texture unit is active (the sheet's, unit 0, in
 * a draw), not on its own unit, so the first draw after a new material object samples the picture as the sheet.
 * `rectFault`: host mode's rect faults (`RectFault`). `quality`: a host painter's shade, whose sources take `uQuality`
 * (`shadeSource`'s `quality`); each draw sets it from `ShadeInput.quality`, 1 when unset.
 */
export declare function createShade(gl: WebGL2RenderingContext, float: boolean, finish?: boolean, defines?: string, pictureOnActiveUnit?: boolean, restIgnoredBy?: string, rectFault?: RectFault, quality?: boolean, liveBoundOnce?: boolean): Shade;
