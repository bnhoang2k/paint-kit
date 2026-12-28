import type { Surface } from "./surface.ts";
import type { PaletteSource, Ramp, Vec3 } from "./palette.ts";
import type { PointerOptions } from "./pointer.ts";
import type { Sheet } from "./sheet.ts";
export type Law = "relief" | "falloff" | "highlight" | "tint" | "caustic" | "transmit" | "shadow" | "iridescence" | "burn" | "fill" | "bounce" | "gobo" | "absorb" | "mirror" | "headroom" | "sky" | "haze" | "halo" | "footprint" | "reflect" | "ocean" | "conserve";
export type Uniforms = Record<string, number | number[]>;
/**
 * What a field writes. "rest" is the rest image: per pixel, where that point of the surface sat on the flat sheet
 * (see sheet.ts). A field that writes it is drawn before every other field, at the screen position; fields that
 * are carried (fields.sheet, fields.twill, fields.text, a shape with `carried: true`) and every material's texture
 * then read the rest position, so texture moves with the surface while lights use the moved surface's normal.
 * "param" is a free 0..1 number per pixel that a material reads as `s.param` (see sheet.ts): it overwrites where the
 * writing field's coverage is above 0.5, and reads 0 where no field wrote it.
 */
export type SheetChannel = "height" | "coverage" | "ink" | "slot" | "direction" | "rest" | "param";
export type FieldContext = {
    seed: number;
    /**
     * Seeded random numbers, 0..1, a fresh stream from the seed at each `init`. `setTime` re-inits only stateful
     * fields, so only they draw the same numbers again on a replay; a field that is not stateful should use
     * `rand` in `init` alone.
     */
    rand(): number;
    /** Live: the engine updates `detail` and `size` in place, so read them at draw time. */
    detail: number;
    /**
     * The export check's domain shift, in tiles (x, y), set only while `__paint.exportMaps(size, { shift })` draws: a field that
     * tiles (`tiles: true`) draws the same picture with its domain moved by this much. `fields.shape` honours it in one place
     * (its main function adds it to `uv`), so every tiling field does. Unset or [0, 0] draws as usual.
     */
    tileShift?: [number, number] | undefined;
    /** The sheet (`w`, `h`), the pixel ratio, and the drawing's width in CSS px (`cssW`: the buffer's width over `dpr`). */
    size: {
        w: number;
        h: number;
        dpr: number;
        cssW: number;
    };
    /**
     * Where the drawing is on the page (surface.ts): the canvas standalone; in host mode the host's surface box and
     * pointer element, or null when the host gives neither. `fields.text` lays its ink out from `surface.rect()` and
     * `fields.halftone` sizes its cell from `surface.cssWidth()`.
     */
    surface: Surface | null;
    /**
     * Float render targets are on (EXT_color_buffer_float, and no `?nofloat=1`). Without them the engine has already
     * said so in its one console warning, so a field that cannot run without them draws nothing and stays silent.
     */
    float: boolean;
    /**
     * The field's input changed outside the engine (page text reflowed, a font loaded): draw the sheet again at the
     * current time. Calls in one task are merged into one redraw. Safe to call after dispose (it does nothing).
     */
    invalidate(): void;
    /**
     * The field's settle time changed (a waiting burn started): under reduced motion the engine rests on the frame at
     * the new settle time, as after a re-init through `Painter.set`; otherwise it draws the sheet again, as `invalidate`.
     * Safe to call after dispose (it does nothing).
     */
    resettle(): void;
    /**
     * The palette as the engine read it last, as CSS colour strings (`rgb()` of the clipped sRGB the browser paints):
     * ground, ink and the five ramp stops. For a field that builds a source picture from the palette (the halftone's
     * tone), so page code never reads the tokens itself (the palette check's static rule).
     */
    colours(): RampColours;
};
/** The palette as CSS colour strings: see `FieldContext.colours`. */
export type RampColours = {
    ground: string;
    ink: string;
    stops: string[];
};
export type FieldRuntime = {
    /**
     * Draws this field's own layer into `sheet.out` (and `sheet.outDir` when it writes direction or param), encoded
     * with the GLSL `sheetEncode` (`dirEncode` for direction, `paramEncode` for param). The engine then blends it into `sheet.a` by the blend rule. `dt` 0 steps nothing.
     * Before each call the engine clears `out` to the "no effect" layer (height 0, coverage 1, ink 0, slot none,
     * direction none), so a field may draw only part of the sheet.
     */
    draw(sheet: Sheet, t: number, dt: number): void;
    /**
     * A field that writes "rest" draws only its rest pass here, straight into `sheet.rest` (no commit). The engine
     * calls it for every rest writer, in list order, before any field's `draw`; `draw` then draws the field's other
     * passes in list order, so commit order (slot and direction go to the last writer) stays the list's.
     */
    drawRest?(sheet: Sheet, t: number, dt: number): void;
    /**
     * Builds the programs the first `draw` (and `drawRest`) into this sheet uses, and draws nothing. Only `prepare` calls
     * it, to have them built before that draw. A field that leaves it out builds them when it first draws, as always.
     */
    build?(sheet: Sheet): void;
    resize(w: number, h: number): void;
    dispose(): void;
    settled?(): boolean;
    /**
     * True when each pass draws a texel from that texel's own place alone, straight into the sheet's targets, so the engine
     * may cut the draw to the part of the sheet that is looked at (`PaintHook.closeUp`). Unset, the whole sheet is drawn.
     */
    local?: boolean;
    /**
     * True when a draw at `t` would give the layer drawn last, so there is nothing to draw. The engine asks it once before
     * every draw, the first too, so a field may read there what its page's functions give at `t`. When every field says so, a frame
     * the clock alone asks for keeps the sheet as it is. A change through the engine (options, detail, palette, size,
     * `invalidate`) draws every field again without asking. Unset, the field draws on every frame; so does a stateful one. A kit
     * field answers for its own draws only, so a wrapper with a draw of its own (`{ ...rt, draw }`) is drawn on every frame.
     */
    still?(t: number): boolean;
    /**
     * True when a draw depends on earlier draws (a simulation). `setTime` replays such fields from their seed.
     * Unset, it is true for fields of kind `grown` and `points`, and false otherwise.
     */
    stateful?: boolean;
    /**
     * The field's settle time, in fixed 1/60 s ticks: where its picture holds. Under reduced motion the engine takes
     * the largest settle time on the page and rests on the frame `setTime` gives there: stateful fields replay to it
     * once; a stateless field (a timeline whose frame depends on t alone) is drawn once at it, with no tick replay.
     * A stateful field pairs it with `settled()`, true from that tick count on. Fields and pages never read
     * `prefers-reduced-motion` themselves.
     */
    settleTicks?: number;
    /**
     * Called when the palette changes (the page's tokens change, or `Painter.set({ palette })`), after the engine has
     * read the new palette, so `ctx.colours()` gives it. A field that built something from the palette at init (the
     * halftone's function source) builds it again here; the engine then redraws the sheet. Unset, a palette change
     * only re-shades.
     */
    palette?(): void;
};
/** Where printed ink comes from: "text" from the text field (kind "ink"), "picture" from any other field (halftone dots). */
export type InkSource = "text" | "picture";
export type Field = {
    kind: "shape" | "points" | "grown" | "ink";
    writes: SheetChannel[];
    /**
     * True when the field repeats exactly across a whole tile: its picture at uv 0..1 matches its picture at 1..2, so
     * a material export can tile it with no seam. Unset means false (the field makes no promise).
     */
    tiles?: boolean;
    init(gl: WebGL2RenderingContext, ctx: FieldContext): FieldRuntime;
    /**
     * GLSL this field shares with the shade pass, so a material or light can evaluate the field's own formula at any
     * point and time (the water's surface at a refracted point) instead of reading the sheet's half-float height.
     * `glsl` is stitched in once per distinct source, before the materials; each key of `uniforms` is set on the
     * uniform of that name every shade draw (the field's settings, so they stay uniforms; time is `uTime`).
     * `frame(t)` gives uniforms read per shade draw at the paint's time, over `uniforms` (a floor that comes up).
     * `textures` are pictures the chunk samples, each bound to the sampler of its key's name (`uniform sampler2D
     * <key>`), uploaded once per record as `Material.textures` are.
     * `live` gives GPU images the field keeps current itself (a simulation's state): called on every shade draw, each
     * entry bound to `uniform sampler2D <key>` on its own unit after the field's `textures`, its minification set to
     * trilinear (`LINEAR_MIPMAP_LINEAR`) with `mips` and `LINEAR` without. The keys are fixed for the field's life (a
     * draw that returns other keys throws); a new texture object under the same key needs no recompile. The field owns
     * and frees the textures: the shade pass never deletes them. `live` may also be called outside a draw (to count
     * units), so keep it cheap and free nothing in it. With `mips` the field builds the mip chain itself.
     */
    shade?: {
        glsl: string;
        uniforms: Uniforms;
        frame?(t: number): Uniforms;
        textures?: Record<string, TexImageSource>;
        live?: () => Record<string, {
            tex: WebGLTexture;
            mips?: boolean;
        }>;
    };
    /**
     * The options the field was made with, as `Light.props`. A kit field records its own; a field a page writes itself may
     * leave it out.
     */
    props?: Record<string, unknown>;
    /**
     * The same field with other props (the hook's `setField`, which passes the props in force with its own laid over):
     * a kit field rebuilds itself from its options. Unset, the hook cannot rebuild the field and `setField` throws.
     */
    with?(props: Record<string, unknown>): Field;
    /**
     * What the field reports through `__paint.fields()`, plain data only (a function cannot cross `page.evaluate`): at
     * the paint's time `t`, on an `grid` x `grid` set of points of a sheet `sheet.w` x `sheet.h` texels, the points
     * `__paint.sheet()` samples. Unset, the hook reports `{ kind }`. `fields.water` reports its geometry.
     */
    report?(t: number, grid: number, sheet: {
        w: number;
        h: number;
    }): FieldReport;
};
/**
 * One field as `__paint.fields()` reports it. A water field (`fields.water`): its floor's depth (short-side units, at
 * the time read), its index, its `metres` per short side (null when the page declares none) and `depths`, the depth
 * of what the eye meets straight down (the lifted layer where it covers and lies above the floor, else the floor
 * less its rise), short-side units, at the `__paint.sheet()` grid points in the same order. Every other field: its kind.
 */
export type FieldReport = {
    kind: "water";
    floor: number;
    ior: number;
    metres: number | null;
    depths: number[];
} | {
    kind: "ocean";
    seed: number;
    ior: number;
    metres: number;
    wind: {
        speed: number;
        heading: number;
    };
} | {
    kind: "ink";
    selector: string;
} | {
    kind: Field["kind"];
};
/**
 * A setting read per shade draw: a value, or a function of the paint's time in seconds (a card that rises, a floor
 * that comes up). Per-frame change goes through uniforms this way, never through a new material or light.
 */
export type PerFrame<T> = T | ((t: number) => T);
/**
 * A material for one slot. `glsl` defines `MatOut mat_$(Surf s)`. Every `$` is replaced by `<id>_<slot>`, and
 * each key of `uniforms` is set on the uniform `u_<id>_<slot>_<key>` (declare it as `u_$_<key>`). A material
 * starts from `matBase(s, tone)` (its base colour, a linear vec3) or `matBase(s)` (the ground).
 */
export type Material = {
    id: string;
    glsl: string;
    /**
     * The text used in place of `glsl` under the tiled export ("export-tiled", shade.ts), for a material whose own noise does not
     * repeat: it reads `pkTileNoise`, and `uExportShift` (the export check's shift in tiles) so it moves with the fields. Unset, `glsl`
     * is used. The live page and the plain export never read it, so their source is unchanged.
     */
    glslTiled?: string;
    /**
     * The text used in place of `glsl` (and `glslMetricTiled` in place of `glslTiled`) on a paint whose sheet has a real size
     * (`PaintOptions.metres`), for a material that sizes its own micro structure in sheet pixels: it sizes it in mm instead, reading
     * the uniform `uSheetMm` (the sheet's short side in mm), so the structure keeps its physical size at any view, sheet or export
     * size. Unset, `glsl` (and `glslTiled`) is used. A paint with no `metres` never reads it, so its source is unchanged.
     */
    glslMetric?: string;
    glslMetricTiled?: string;
    uniforms: Uniforms;
    laws: Law[];
    /**
     * True when the shader reads the sheet at its own pixel and at most a few texels beside it. The hook's close-up then draws only
     * the part of the sheet it shows. Unset, it draws the whole sheet: right for every material, and slower.
     */
    local?: boolean;
    /** Uniforms read per shade draw at the paint's time, over `uniforms` and the resolved ones (named the same way). */
    frame?(t: number): Uniforms;
    /**
     * Uniforms from the palette, laid over `uniforms` (named the same way): as `Light.resolve`, the engine calls it at
     * start and again whenever the ramp rebuilds (the page's tokens change, `Painter.set` with a new palette or new
     * materials), so what it gives follows the tokens. The engine's materials resolve their `tone` here.
     */
    resolve?(ramp: Ramp): Uniforms;
    /**
     * Pictures the material samples, each bound to the sampler `u_$_<key>` (declare `uniform sampler2D u_$_<key>`):
     * uploaded once, linear and clamped, rows top down as drawn (uv y up). A new material object uploads again.
     */
    textures?: Record<string, TexImageSource>;
    /**
     * Values the material derives from the committed sheet at level 0, for a perspective camera only (Phase 4 Task 28
     * part D1, derive.ts): GLSL defining `vec4 derive_$(vec2 uv)`, run once over the whole sheet after each sheet change
     * (never on a camera move), with `uSheet` and `uDirTex` (the direction image, its alpha the warp share; read only where
     * `uHasDir` is 1) read at level 0 (`textureLod(..., uv, 0.0)`), `uSheetSize` and the sheet's decoders in scope. Its
     * rgb (each 0..1; alpha is the engine's) is stored times the material's own-slot mask, the mask in alpha, in an RGBA8
     * image of the sheet's size, mipped, and read by the material's shade GLSL through `pkDerivedRead(u_$_derived, s.uv)`
     * (a vec3) inside `#ifdef PK_CAMERA` (declare `uniform sampler2D u_$_derived` there): the footprint's mean over the
     * material's own texels only, so beside a slot boundary it never averages the neighbour's values (Task 28 part F3).
     * For a term that is a non-linear function of the sheet (denim's cavity and crest of the local relief): the mean of
     * the function, not the function of the mean. Unset: nothing is allocated or run. Under the ortho camera it is never
     * run or read. A derive pass sees only uSheet, uDirTex, uHasDir, uHasParam, uSheetSize, uSlot and uSlots: it does not
     * see the material's own `u_$_*` uniforms, and it is not re-run when they change.
     */
    derive?: string;
    /**
     * The material's highlight is a diffraction grating's (`materials.foil`): the shade pass then compiles the grating
     * lobe and the spectrum (`PK_GRATING`), and every light's highlight is coloured by it wherever the material sets
     * MatOut's `diffract` above 0. Structural: changing it recompiles. Unset on every other material, whose pages
     * compile none of it.
     */
    grating?: true;
    /**
     * The material's highlight is a thin film's (`materials.film`): the shade pass then compiles the film lobe and the
     * spectrum (`PK_FILM`), and every light's highlight is coloured by it wherever the material sets MatOut's `filmShare`
     * above 0. `range` is the thickness in nm at param 0 and 1, `ior` the film's index and `base` what lies under it. The
     * relight check reads this data through `__paint.materials()`. Unset on every other material.
     */
    film?: {
        range: [number, number];
        ior: number;
        base: "metal" | "dielectric";
    };
    /**
     * The material passes light from behind the sheet (it sets MatOut's `transmit` above 0): `materials.glass`, and
     * `materials.paper` with `transmit` above 0. The relight check's transmit law reads it through `__paint.materials()`
     * to find the pixels a light behind should light. Unset on every opaque material.
     */
    transmit?: true;
    /**
     * The material's water absorbs with depth (`materials.water` with `absorb`): the shade pass then defines `PK_ABSORB`
     * and compiles `pkAbsorb` (glsl/absorb.ts). `paint()` then requires the water field's
     * `metres`. Structural: changing it recompiles. Unset on every other material.
     */
    absorb?: true;
    /**
     * The material's highlight is the sea's glint lobe (`materials.water` with `glint`): the shade pass then defines
     * `PK_SEA_GLINT`, adds `glint`, `glitD` and `glitRate` to `MatOut` and stitches in `pkSeaGlint` (glsl/ocean.ts).
     * `paint()` then requires an ocean field. Structural: changing it recompiles. Unset on every other material.
     */
    glint?: true;
    /**
     * Water with a soft mirror (`materials.water` with `soft`): the shade pass then defines `PK_BLUR_VAR` and blurs the
     * surround by the material's own slope variance. Structural: changing it to or from 0 recompiles. Unset elsewhere.
     */
    soft?: true;
    /**
     * The material's look is colour-led, and this is why (`materials.matte({ colourLed })`, a sanded, oiled board): the fine
     * structure its detail dial adds is in its colour. The detail check reads the unlit colour picture of a page whose every
     * material slot says so. It excuses the page from no law. Unset on every other material. Never empty: a claim states its reason.
     */
    colourLed?: string;
    /**
     * The surface is plain paint, and this is why (`materials.matte({ plain })`): its true-size structure is under the slope a
     * swatch's picture can hold. It implies colour-led (`colourLed` carries the same reason). A swatch whose every material slot is
     * plain skips the relief law, and fails it when its slope is over `relight.minSwatchSlope` ("claims plain but has structure").
     */
    plain?: string;
    /**
     * The options the material was made with, as `Light.props`. A kit material records its own; a material a page writes
     * itself may leave it out.
     */
    props?: Record<string, unknown>;
    /**
     * The same material with other props (the hook's `setMaterial`, which passes the props in force with its own laid
     * over): a kit material rebuilds itself from its options. Unset, the hook cannot rebuild it and `setMaterial` throws.
     */
    with?(props: Record<string, unknown>): Material;
};
/**
 * A light. `glsl` defines `LightSum light_$(Surf s, MatOut m)`, which the shade pass adds up. `$` becomes
 * `<id>_<index>`; uniforms are named as for materials. `props` are the declared settings; `resolve` turns them
 * into uniforms against the palette (colour from kelvin, tinted toward the ramp), `with` makes the same light with
 * other props (the hook's `setLight`), and `testPositions` gives the two positions `moveLight` uses.
 */
export type Light = {
    id: string;
    glsl: string;
    uniforms: Uniforms;
    laws: Law[];
    props: Record<string, unknown>;
    resolve?(ramp: Ramp): Uniforms;
    with?(props: Record<string, unknown>): Light;
    /** `swing` (degrees) is read only by the key and the sun, for step 1: the angle about the view axis, default 60. */
    testPositions?(step: 0 | 1, swing?: number): Record<string, unknown>;
    /**
     * Where the light falls at paint time `t`, for the tint law: a circle, `at` in page fractions (x right, y down) and
     * `radius` in short-side units, as `lights.glow`'s props. A light whose light is not a glow's circle (`lights.ember`,
     * which lights a band along a moving front) gives it here; unset, the law reads `props.at` and `props.radius`.
     */
    region?(t: number): {
        at: [number, number];
        radius: number;
    };
    /** Uniforms from the engine's eased pointer (canvas fractions), laid over `uniforms` at each draw; see pointer.ts. */
    pointer?(p: [number, number]): Uniforms;
    /**
     * Uniforms read per shade draw at the paint's time and the engine's eased pointer (canvas fractions), over the
     * resolved ones and the `pointer` hook's (named the same way). The engine's moving lights (a glow with a moving
     * `at` or a `follow`, a key with a `follow`) compute their position here, from their own props, so `with` keeps it.
     */
    frame?(t: number, pointer: [number, number]): Uniforms;
    /**
     * The light sits behind the sheet. Its `diffuse` term is then the light reaching the sheet's back at the point it
     * is evaluated, not light on the front: the shade pass adds none of it to the front, and a material passes it to
     * the viewer by its `transmit` (MatOut), spread over its `frost` radius (backlit glass, paper with `transmit`).
     * Opaque materials pass none, so a light behind shows only through them. `lights.glow`, `lights.key` and
     * `lights.lamp` take `behind: true`, and then declare the transmit law in place of their own. It is structural:
     * changing it recompiles.
     */
    behind?: boolean;
    /**
     * The light casts a shadow from the sheet's height (its `shadow` prop: `lights.key` and `lights.lamp` take one).
     * Its GLSL then also defines `vec4 ray_$(Surf s)`, the unit direction from the point toward the light (xyz) and the
     * farthest the shadow march may run across the sheet (w, short-side units), and declares `uniform float u_$_soft`.
     * The shade pass multiplies the light's diffuse and highlight by what the march leaves (light, then shadow).
     * `ground`: the shadow also darkens the bare ground (coverage 0), by a multiply, never lighter. Structural:
     * changing it recompiles. At most one light per paint casts (`assertOneShadow`).
     */
    shadow?: {
        ground: boolean;
    };
    /**
     * The light gives off light of its own over the bare ground: its GLSL adds to `pkEmit`, which the shade pass adds after
     * the coverage mix (`PK_EMIT`), so it shows where no surface is (`lights.ember`'s specks). Structural: changing it recompiles.
     * A surround that emits (`lights.sky`) is the visible sky: it is seen only where a ray misses the sheet's plane, so it
     * emits only under a perspective camera (`PK_SKY_SEEN`, and `PK_EMIT` with it); under the ortho camera no ray misses
     * and its source holds none of it. Its GLSL then defines `vec3 pkSkySeen(Surf s)` under `PK_SKY_SEEN`, the radiance
     * the eye sees along the pixel's ray, and the shade pass draws that pixel opaque with that light alone (shade.ts).
     */
    emits?: boolean;
    /**
     * The light emits into the dome (`lights.sun`: its disc and the glow round it): its GLSL also defines
     * `vec3 dome_$(Surf s)`, the radiance it adds along a ray that misses the sheet's plane, inside `#ifdef PK_DOME`. Only a
     * perspective camera has such rays, so `shadeSource` defines PK_DOME (and, for such a light, PK_EMIT) only under one;
     * under the ortho camera none of it compiles and the light lights as it would without it. The shade pass adds every
     * such light's `dome_$` to `pkEmit` where the ray misses, after the visible sky's (`pkDome`, shade.ts). Set with
     * `emits`. Structural: changing it recompiles.
     */
    dome?: true;
    /**
     * The light puts light into the air the eye looks through (`lights.lamp` with `scatter`: its halo). Its GLSL adds to
     * `pkAirLight`, its own sum (shade.ts GLSL_AIR_LIGHT, compiled under `PK_AIR_LIGHT` only when a light sets this), not to
     * `pkEmit`: on a ray that meets the plane the shade pass adds it where it adds the emitted light, before the haze; on a
     * ray that misses the plane (under a perspective camera) after the visible sky, unhazed. It is not `dome`: the sky law
     * reads every `dome` light as a sun. Structural: changing it recompiles.
     */
    inAir?: true;
    /**
     * The light is a surround (`lights.sky`): light from every direction, given as radiance by direction. Its GLSL defines
     * `vec3 pkSurround(vec3 dir)`, the radiance toward a unit direction, which the shade pass stitches in before the
     * materials and the other lights under `PK_SURROUND`, so any part may call it. Structural: changing it recompiles. At
     * most one light per paint is a surround (`assertOneSurround`).
     */
    surround?: true;
    /**
     * The light carries a bounce (`lights.key`'s `bounce`): its GLSL also defines `vec3 bounce_$(Surf s, MatOut m)`, which
     * calls `vec3 pkBounce(vec3 colour, float level, vec3 l, vec3 n)` (compiled under `PK_BOUNCE` only when a light has
     * one). The shade pass adds `bounce_$` to the diffuse sum after the light's own light, outside its shadow and anything
     * else that masks the light on its way in: the bounce comes from the ground. Structural: changing it recompiles.
     */
    bounce?: true;
    /**
     * The light carries a gobo (`lights.key`'s `gobo`): its GLSL calls `float pkGobo(...)` (glsl/gobo.ts, compiled under
     * `PK_GOBO` only when a light has one) inside its own `light_$`, on its diffuse and highlight, and defines
     * `float gobo_$(Surf s)`. Nothing else reads it: the bounce and the other lights reach the pattern's shadow. Structural:
     * changing it recompiles.
     */
    gobo?: true;
};
/**
 * The halftone screen after light (`PaintOptions.finish.halftone`). After light (shadows included) and before grain,
 * the lit colour is screened: each cell of a square grid prints one dot of the lit colour on the `ground` tone (the
 * bed), sized so the cell brightens as the light grows (finish.ts `screenArea`; luminance as Rec. 709 weights on the
 * displayed, sRGB-encoded colour, as `fields.halftone` reads its source). A dot lighter than the bed grows with the
 * light; a dot darker than it shrinks (a negative print). So brighter lit areas print more light. `fields.halftone`
 * screens a picture before the light; this screens the lit result.
 */
export type HalftoneFinish = {
    /** Grid pitch in CSS px; under 1 draws as 1 (`fields.halftone`'s `MIN_CELL`). */
    cell: number;
    /** The grid's angle, degrees anticlockwise from the x axis (as `fields.halftone`). */
    angle: number;
    /** The tone the dots sit on: a ramp position, 0 the ground token to 1 the ink token (`rampAt`). */
    ground: number;
    /**
     * The material slots the screen prints on (indexes into `PaintOptions.materials`); unset, every slot. A pixel of
     * another slot keeps its lit colour. Printed ink (the sheet's ink channel: text, picture dots) is never screened.
     */
    slots?: number[];
};
export type PaintOptions = {
    seed: number;
    /** 0 flat .. 1 near-photo; default 0.5. Changes micro relief only. */
    detail?: number;
    palette: PaletteSource;
    fields: Field[];
    /** 1..4 materials; the index is the sheet's material slot. */
    materials: Material[];
    lights: Light[];
    /**
     * `grain`: seeded luminance grain, default 0.04. `halftone`: the halftone screen after light (finish.ts,
     * `HalftoneFinish`); `null` or absent, no screen. `Painter.set` merges `finish` into the one in force, so a set
     * that names only `grain` keeps the screen, and `halftone: null` removes it.
     */
    finish?: {
        grain?: number;
        halftone?: HalftoneFinish | null;
    };
    /** Sheet size as a fraction of the drawing buffer; default 1. */
    sheetScale?: number;
    /** The engine-owned pointer's lag and rest point (pointer.ts); lights with a `pointer` hook follow it. */
    pointer?: PointerOptions;
    /**
     * The pointer tips the surface (pointer.ts, `TiltOptions`): the shade pass turns the surface's normal and groove
     * direction by the tilt (pointer.ts `tiltTurn`), as a card tipped under fixed room lights; the eye stays at +z, the
     * lights stay, and no geometry moves. Unset: no tilt, and the page draws exactly as before.
     */
    tilt?: TiltOptions;
    /**
     * The direction of the sky in the sheet's frame (x right, y up, z toward the viewer), as `lights.lamp`'s `z` is height
     * above the sheet: default `[0, 0, 1]`, the sheet lying flat under the sky. A page that shows a wall sets `[0, 1, 0]`.
     * Scaled to unit length; the zero vector throws a RangeError. The shade pass gets it as `uniform vec3 uUp`; the
     * surround and the bounce read it (no light can read another, so it is the engine's).
     */
    up?: Vec3;
    /**
     * The eye (Phase 4 Task 22, camera.ts). Default `{ kind: "ortho" }`: today's picture, every view ray +z and each pixel
     * seeing the sheet point under it. A perspective camera turns the sheet into a plane at z = 0 that the camera looks at:
     * each pixel shades the point where its ray meets the plane, and a ray that misses it sees no surface. `paint` and
     * the hook's `setCamera` throw on a degenerate camera, and on a perspective camera with `fields.text`, a light that
     * follows the pointer, or a tilt driven by the pointer. Changing the kind recompiles the shade pass. In host mode the
     * host owns the camera (`HostDraw.camera`): only the ortho camera is allowed here, a perspective one throws.
     */
    camera?: Camera;
    /**
     * The air (Phase 4 Task 26, glsl/air.ts): how much it scatters. `density` is per metre and `metres` how many metres
     * one short side is, so light keeps exp(-density x dist x metres) over a distance `dist` in short-side units. Under a
     * perspective camera it draws the haze: a surface the ray meets is dimmed by that share and takes the rest from the
     * sky's light toward the horizon in the ray's direction (`lights.sky`; with no surround it only dims); the sky itself
     * is not hazed. Under the ortho camera every pixel is the same distance away, so it draws no haze. Unset or `null`:
     * no air, and the shade source holds none of it. A negative or non-finite `density` or `metres` throws a RangeError.
     */
    air?: AirOptions | null;
    /**
     * Phase 5, the material export (`__paint.exportMaps`): the paint's picture repeats as a tile. Default true: the export
     * throws a named error for any field whose `tiles` is not true. A swatch that is not meant to repeat sets false.
     */
    exportRepeat?: boolean;
    /**
     * The sheet's real size: how many metres its short side is (a swatch passes its swatch.json `tile.metres`). Set, a material that
     * sizes its micro structure in sheet pixels draws it at a physical size instead (`Material.glslMetric`: paper's fibre and pulp
     * at `PAPER_PX_PER_MM`), so it is the same in mm at any view, any detail-check close view and any export `--size`. Unset (every
     * art page), the source is unchanged. A value that is not a finite number over 0 throws a RangeError.
     */
    metres?: number;
};
/** The air's two numbers (`PaintOptions.air`): `density` per metre, `metres` per short side. Both finite, at least 0. */
export type AirOptions = {
    density: number;
    metres: number;
};
/**
 * The eye, in the sheet's frame (x right, y up, z toward the viewer; short-side units, the plane at z = 0). `ortho`:
 * every view ray is +z. `perspective`: a pinhole at `eye` looking at `target`, `up` the screen's up (any vector not
 * parallel to the view), `fovY` the full vertical field of view in degrees, open range (0, 180); the horizontal one
 * follows the drawn rect's aspect. The eye sits above the plane (`eye[2] > 0`).
 */
export type Camera = {
    kind: "ortho";
} | {
    kind: "perspective";
    eye: Vec3;
    target: Vec3;
    up: Vec3;
    fovY: number;
};
/**
 * Tilt: the engine's eased pointer tips the surface about the canvas centre by up to `max` degrees, a canvas edge
 * giving the whole of it, and the surface eases back to flat when the pointer leaves the canvas. It eases with the
 * pointer's own ease (`PointerOptions.ease`), so a page that tilts with `drive: "pointer"` must set an ease under 1:
 * `paint()` throws otherwise (at 1 a leave would snap flat in one tick). `drive: "none"`: the pointer tips nothing,
 * and only the hook's `setTilt` does. Turning tilt on or off recompiles the shade pass.
 */
export type TiltOptions = {
    /** The most the surface tips, in degrees, 0 up to 89. */
    max: number;
    drive: "pointer" | "none";
};
export type Painter = {
    set(p: Partial<PaintOptions>): void;
    dispose(): void;
    /**
     * The most pixels the GPU takes on one side of a picture (a material's or a field's texture): MAX_TEXTURE_SIZE of
     * the painter's own WebGL2 context, read once when it is made, so a page sizes its pictures without a context of
     * its own. At least 2048 wherever WebGL2 runs; 0 when the painter draws the fallback (no WebGL2), which uploads no
     * pictures.
     */
    readonly maxTextureSize: number;
};
/**
 * Host mode (Phase 4): a host that owns the WebGL2 context, the target and the clock (stage-kit, or a test host) passes
 * this plain object to `paint` in place of a canvas. paint-kit then runs no frame loop, sizes no canvas, installs no
 * fallback and no context-lost handler, and does not read `prefers-reduced-motion`. `rect`, `dpr` and `framebuffer` are
 * read on every draw.
 */
export type PaintHost = {
    gl: WebGL2RenderingContext;
    /** The target paint-kit draws into; null is the context's default framebuffer. */
    framebuffer: WebGLFramebuffer | null;
    /** paint-kit's box of the target, in drawing-buffer px from its bottom-left corner. Pixel positions in the shade pass count from this corner. */
    rect: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
    dpr: number;
    /** The target takes float colour. */
    float: boolean;
    /** Default "linear" when `float`, else "display". */
    output?: "linear" | "display";
    /** The surface's rectangle on the page in CSS px, read each frame (Task 19). */
    surface?: () => DOMRect;
    /** The element whose pointer events drive the engine pointer (Task 19). */
    pointerElement?: HTMLElement;
};
/**
 * The host's camera for one draw (Phase 4 Task 22, `HostDraw.camera`), in the host's world, each matrix 16 numbers in
 * column order (GL's, as three.js `Matrix4.elements`). paint-kit takes it into the surface's sheet frame (camera.ts
 * `sheetCamera`) and casts the same rays as a standalone perspective camera; the identity `model` is the standalone case.
 * It is a pinhole camera: every ray starts at the eye. An orthographic projection, and one the shade pass cannot cast
 * in float32 (a near-singular model, an infinite far plane), throw a named error at the draw.
 * - `eye`: the eye's position in the world. `invViewProj` holds it too, and where the two differ the matrix's counts.
 * - `invViewProj`: the inverse view-projection, the host's clip space to the world, with a finite far plane. Its ndc are
 *   the host's rect's (`PaintHost.rect`): -1..1 across the rect, x right and y up, as the host's viewport set to the
 *   rect gives them.
 * - `model`: the surface's model matrix, its sheet frame (x right, y up, z out of the sheet toward the viewer,
 *   short-side units, the origin at the sheet's centre) to the world. Affine (its last row 0, 0, 0, 1) and invertible.
 */
export type HostCamera = {
    eye: Vec3;
    invViewProj: number[];
    model: number[];
};
/** Per-draw options a host passes with `draw(t, d)`. */
export type HostDraw = {
    /**
     * Phase 4 Task 20: how much fine structure this draw spends, 0 to 1 (default 1; clamped, so -1 draws as 0 and 2 as
     * 1). It lowers the shadow march's samples (never under a quarter of them) and the water's ripples; macro relief and
     * every law hold at every quality. At 1 every loop runs in full.
     */
    quality?: number;
    /**
     * Phase 4 Task 22: the host's camera for this draw (`HostCamera`), in place of the ortho view. Unset (or null): the
     * ortho camera. Checked at the draw before anything draws: a malformed camera throws (camera.ts `sheetCamera`), and so
     * does a camera on a painter with `fields.text`, a light that follows the pointer or a tilt driven by it (the
     * standalone perspective camera's refusals). A refused draw draws nothing. The hook's own draws (`setTime`) reuse the
     * last host draw's camera.
     */
    camera?: HostCamera | null;
};
/**
 * The painter `paint(host, opts)` returns. `draw(t)` draws the frame at the host's time `t` in seconds (host.ts
 * `hostClock`: forward every tick with no cap, backward a replay from the seed). `settle` is the largest field settle time in
 * seconds, as `PaintStats.settle`; under reduced motion the host draws that frame once.
 */
export type HostPainter = Painter & {
    draw(t: number, d?: HostDraw): void;
    readonly settle: number;
};
export type PaintStats = {
    p5: number;
    p50: number;
    p95: number;
    p99: number;
    frames: number;
    dpr: number;
    webgl: boolean;
    sheetW: number;
    sheetH: number;
    /** Programs the shade pass has compiled. It compiles only when the material or light list changes, and keeps the last few, so going back to one costs nothing. */
    compiles: number;
    /** The page's settle time in seconds (the largest field `settleTicks`); reduced motion rests there. 0: none. */
    settle: number;
    /**
     * Since the painter was made (Phase 4 Task 28 part D1, derive.ts): field draws (the sheet's version), derive passes
     * and mip chains built for a perspective camera. A camera move over an unchanged sheet adds 0 to each; a page that stays ortho derives and mips nothing.
     */
    prep: {
        fieldDraws: number;
        derives: number;
        mipGens: number;
    };
};
export type SheetSample = {
    height: number[];
    coverage: number[];
    ink: number[];
    slot: number[];
    /** The param channel at the same points, 0..1: 0 where no field wrote it, and everywhere on a page with no writer. */
    param: number[];
    /**
     * The direction image at the same points, when any field writes direction: (x right, y up) in sheet space.
     * Length 0 is "none"; a field may write a length under 1 to grade how strongly the surface runs that way
     * (the twill writes 1 on warp floats, 0.6 on weft).
     */
    dir?: [number, number][];
};
/** A light is on unless its `level` prop, as drawn now, is exactly 0. A light with no `level` is on. The one place this rule is written. */
export declare const lightOn: (l: {
    props: Record<string, unknown>;
}) => boolean;
/**
 * The sky's resolved data (spec, interface item 15, "Sky data for the grade"; `__paint.sky()`): plain linear numbers in
 * the sheet's frame, as the frame draws them now, for a host's grade, which never samples the sky on the GPU.
 * `sun`: the first `lights.sun` that is on and above the horizon (`dot(dir, up) > 0`), else null: `dir` its direction as
 * drawn (unit length, toward the sun), `colour` its colour as drawn (its kelvin tinted toward the palette, times its
 * level: the light a flat sheet gets from it, the key's units). `zenith` and `horizon`: the surround's two colours as
 * drawn (ramp positions times the sky's level), each [0, 0, 0] with no sky on the paint; a `lights.studio` reports its
 * walls' radiance (the walls' ramp position times its level) as both, the room's even wall.
 */
export type SkyData = {
    sun: {
        dir: [number, number, number];
        colour: [number, number, number];
    } | null;
    zenith: [number, number, number];
    horizon: [number, number, number];
};
