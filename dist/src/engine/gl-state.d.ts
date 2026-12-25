/** The pixel store flags, each with its WebGL2 default (the baseline). */
declare const PIXEL_STORE: {
    readonly UNPACK_FLIP_Y_WEBGL: false;
    readonly UNPACK_PREMULTIPLY_ALPHA_WEBGL: false;
    readonly UNPACK_ALIGNMENT: 4;
    readonly UNPACK_COLORSPACE_CONVERSION_WEBGL: 37444;
    readonly UNPACK_ROW_LENGTH: 0;
    readonly UNPACK_SKIP_ROWS: 0;
    readonly UNPACK_SKIP_PIXELS: 0;
    readonly UNPACK_IMAGE_HEIGHT: 0;
    readonly UNPACK_SKIP_IMAGES: 0;
    readonly PACK_ALIGNMENT: 4;
    readonly PACK_ROW_LENGTH: 0;
    readonly PACK_SKIP_ROWS: 0;
    readonly PACK_SKIP_PIXELS: 0;
};
type PixelStore = keyof typeof PIXEL_STORE;
/**
 * What a host-mode call saves and restores, by GL parameter name. `[unit]` entries are saved on every texture unit
 * paint-kit uses in the call (`saveState`'s `units`). The plan's list (framebuffers to the unpack flags), plus what the
 * grep of every `gl.` call under src/engine added (Task 18 report): the sampler object on each unit (a host sampler
 * overrides a texture's own filtering), the pack and unpack buffer bindings (a bound unpack buffer makes a
 * `texImage2D` from memory or a canvas fail), the other pixel store flags (they reshape every upload and read), and the
 * switches a draw obeys (dither, polygon offset, alpha to coverage, sample coverage, rasterizer discard).
 */
export declare const GL_STATE: readonly string[];
export type Saved = {
    units: number;
    draw: WebGLFramebuffer | null;
    read: WebGLFramebuffer | null;
    viewport: Int32Array;
    scissorBox: Int32Array;
    program: WebGLProgram | null;
    vao: WebGLVertexArrayObject | null;
    arrayBuffer: WebGLBuffer | null;
    packBuffer: WebGLBuffer | null;
    unpackBuffer: WebGLBuffer | null;
    active: number;
    textures: (WebGLTexture | null)[];
    samplers: (WebGLSampler | null)[];
    switches: boolean[];
    /** srcRGB, dstRGB, srcAlpha, dstAlpha. */
    blendFunc: [number, number, number, number];
    /** rgb, alpha. */
    blendEquation: [number, number];
    colorMask: boolean[];
    depthMask: boolean;
    clearColor: Float32Array;
    pixelStore: Record<PixelStore, number | boolean>;
};
/** Reads every GL_STATE entry; `units` is how many texture units (from 0) paint-kit's call will touch. */
export declare function saveState(gl: WebGL2RenderingContext, units: number): Saved;
/**
 * paint-kit's baseline: the state a fresh context starts in, which every standalone pass assumes. Nothing bound (no
 * framebuffer, program, vertex array, buffers, and no sampler object on units 0 to `units` - 1), unit 0 active, every
 * switch off but dither, blending "replace" (ONE, ZERO, FUNC_ADD), colour and depth writes on, clear colour 0, the
 * pixel store flags at their defaults. The scissor stays off: field passes and the sheet draw into paint-kit's own
 * targets at (0, 0), which a scissor at the rect would cut; the shade pass sets the rect's scissor around its one draw
 * into the host's framebuffer (shade.ts). The viewport and scissor box are left as found: every pass sets its own.
 */
export declare function setBaseline(gl: WebGL2RenderingContext, units: number): void;
/**
 * Puts every saved value back. `leavesBlend` is the test fault 'host-leaves-blend' (paint.ts): the blend switch is not
 * put back, so a host that had blending on finds it off.
 */
export declare function restoreState(gl: WebGL2RenderingContext, s: Saved, leavesBlend?: boolean): void;
/**
 * Runs `fn` on the host's context between a save of its GL state, paint-kit's baseline, and the restore. On a lost
 * context it runs `fn` alone: every GL call is a no-op there and `getParameter` reads null, so there is no state to
 * keep, and a restore from those nulls would throw over the call's own result. The engine stays quiet while the context
 * is lost (gl.ts names a failure only when `!gl.isContextLost()`), so a host's loop can go on until the context is back.
 */
export declare function withHostState<T>(gl: WebGL2RenderingContext, units: number, leavesBlend: boolean, fn: () => T): T;
export {};
