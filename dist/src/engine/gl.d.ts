export declare const HEADER = "#version 300 es\nprecision highp float;\nprecision highp int;\n";
/** Full-screen triangle with no buffers. Gives `vUv` in 0..1 (y up). Pair with `quad(gl)`. */
export declare const VS_FULLSCREEN = "#version 300 es\nout vec2 vUv;\nvoid main() {\n  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));\n  vUv = p;\n  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);\n}";
/** A program that is made and not built yet (`deferPrograms`): its sources, and the build. */
export type Deferred = {
    readonly vertex: string;
    readonly fragment: string;
    build(): void;
};
/** Compiles and links. On failure throws an Error carrying the info log and the numbered source. Inside `deferPrograms` that waits for `build`. */
export declare function program(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): WebGLProgram;
/** A painter takes `p` into use: a program that is still to be built is built now, or, inside `deferPrograms`, listed there. */
export declare function needs(gl: WebGL2RenderingContext, p: WebGLProgram): void;
/** Runs `make` with no program built, and returns what it made with the programs it needs, for the caller to build before anything draws. */
export declare function deferPrograms<T>(gl: WebGL2RenderingContext, make: () => T): {
    made: T;
    programs: Deferred[];
};
/** `make`'s result, made once per context under `name`. */
export declare function keep<T>(gl: WebGL2RenderingContext, name: string, make: () => T): T;
/**
 * A program that every owner of the same shaders on a context draws with. `use` makes it the current one, with this owner's
 * uniforms as it left them or all at 0: never what another owner set. `release` gives it back: call it once, on dispose.
 */
export type SharedProgram = {
    readonly loc: ReturnType<typeof locations>;
    use(): void;
    release(): void;
};
type SharedEntry = {
    readonly prog: WebGLProgram;
    readonly loc: ReturnType<typeof locations>;
    users: number;
    last?: SharedProgram;
    clear?: () => void;
};
/** The program of these shaders, compiled once per context however many fields draw with it. */
export declare function sharedProgram(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): SharedProgram;
/** Deletes the shared programs nobody draws with, but for the `most` used last. A painter that goes leaves none behind. */
export declare function dropSpares(gl: WebGL2RenderingContext, all?: Map<string, SharedEntry>, most?: number): void;
/**
 * Forgets what was kept on a context that was lost and came back: the context object is the same one, but everything
 * made on it before is dead, and a painter that used it would draw nothing. Each painter calls this once, at the start.
 */
export declare function dropDead(gl: WebGL2RenderingContext): void;
/**
 * Draws one full-screen triangle with the current program. It binds its own empty vertex array (one per context) on
 * every call, so it assumes nothing about the vertex array bound on entry: a host's in host mode, or the one a field's
 * own pass left bound (fields.halftone's).
 */
export declare function quad(gl: WebGL2RenderingContext): void;
/** Uniform locations by name, looked up once per program. */
export declare function locations(gl: WebGL2RenderingContext, prog: WebGLProgram): (name: string) => WebGLUniformLocation | null;
/** Sets a float uniform: a number is a float, an array of 2..4 a vector, any other length a float array. */
export declare function setUniform(gl: WebGL2RenderingContext, loc: WebGLUniformLocation | null, v: number | number[]): void;
export type Target = {
    tex: WebGLTexture;
    fbo: WebGLFramebuffer;
    w: number;
    h: number;
    /** RGBA16F (RG16F for a two-channel target) when true, RGBA8 otherwise. */
    float: boolean;
    /** Binds the framebuffer and sets the viewport. */
    bind(): void;
    /**
     * The mip option (Phase 4 Task 28 part D1, perspective only: derive.ts). `mips()` builds the level chain from level 0
     * (`generateMipmap`, which allocates levels 1 and up the first time); `mipped(on)` sets the min filter to trilinear
     * (`LINEAR_MIPMAP_LINEAR`) or back to the target's own `NEAREST`. The mag filter stays `NEAREST`, so a magnified read
     * is level 0's texel. A target nobody calls these on keeps the one level and the nearest filters it was made with.
     * Both leave TEXTURE_2D on the active unit bound to this texture.
     */
    mips(): void;
    mipped(on: boolean): void;
    dispose(): void;
};
/**
 * An RGBA render target, nearest-sampled and clamped. `rg` makes the float form two channels (RG16F, half the
 * memory; renderable under the same EXT_color_buffer_float); the 8-bit form stays RGBA8.
 */
export declare function target(gl: WebGL2RenderingContext, w: number, h: number, float: boolean, rg?: boolean): Target;
/** Binds `tex` to texture unit `unit` and points the sampler uniform at it. */
export declare function bindTexture(gl: WebGL2RenderingContext, loc: WebGLUniformLocation | null, unit: number, tex: WebGLTexture): void;
export {};
