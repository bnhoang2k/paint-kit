// Reading pixels back: a float target drawn once and dropped, and rows turned the page's way up.

/**
 * Runs `f` with a float framebuffer of its own (`w` x `h` drawing px, `format`), then binds the canvas again and drops it.
 * Its texture is made on the active unit, whose binding is put back at once: a draw binds every texture it reads. An
 * incomplete target throws `incomplete` with its status before `f` runs: the draw and the read would fail as GL errors
 * and give zeros, which read as no light.
 */
export function withFloatTarget<T>(gl: WebGL2RenderingContext, format: "RGBA16F" | "RGBA32F", w: number, h: number, incomplete: string, f: (fb: WebGLFramebuffer) => T): T {
  const was = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture | null;
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl[format], w, h);
  gl.bindTexture(gl.TEXTURE_2D, was);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  try {
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`${incomplete} (status 0x${status.toString(16)})`);
    return f(fb);
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
  }
}

/** The bound framebuffer's pixels as floats, `w` x `h` from (x, y), rows bottom up as GL gives them. */
export function readFloats(gl: WebGL2RenderingContext, x: number, y: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h * 4);
  gl.readPixels(x, y, w, h, gl.RGBA, gl.FLOAT, out);
  return out;
}

/** RGBA rows from GL's order (bottom up) to the page's (top down), as a new array. */
export function topDown(rows: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(rows.length);
  for (let r = 0; r < h; r++) out.set(rows.subarray((h - 1 - r) * w * 4, (h - r) * w * 4), r * w * 4);
  return out;
}
