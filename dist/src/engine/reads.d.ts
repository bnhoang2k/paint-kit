/**
 * Runs `f` with a float framebuffer of its own (`w` x `h` drawing px, `format`), then binds the canvas again and drops it.
 * Its texture is made on the active unit, whose binding is put back at once: a draw binds every texture it reads. An
 * incomplete target throws `incomplete` with its status before `f` runs: the draw and the read would fail as GL errors
 * and give zeros, which read as no light.
 */
export declare function withFloatTarget<T>(gl: WebGL2RenderingContext, format: "RGBA16F" | "RGBA32F", w: number, h: number, incomplete: string, f: (fb: WebGLFramebuffer) => T): T;
/** The bound framebuffer's pixels as floats, `w` x `h` from (x, y), rows bottom up as GL gives them. */
export declare function readFloats(gl: WebGL2RenderingContext, x: number, y: number, w: number, h: number): Float32Array;
/** RGBA rows from GL's order (bottom up) to the page's (top down), as a new array. */
export declare function topDown(rows: Float32Array, w: number, h: number): Float32Array;
