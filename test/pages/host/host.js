// The test host (Phase 4 Task 17; Tasks 18 to 20 use it too). It stands in for stage-kit: a WebGL2 context of its own,
// render targets of a given size and float-ness, a plain `PaintHost` object on one of them, and pixel reads. paint-kit
// draws into the target through `paint(host, opts)` and `painter.draw(t)`; the host never draws into it itself, except
// to clear it. Plain JavaScript: the test server serves no .ts and the build leaves test/ out.
//
// Frames: a target's pixels are read in GL order (rows from the bottom up), x and y in buffer px from its bottom-left
// corner, as `PaintHost.rect` counts them.

/**
 * A WebGL2 context on a canvas of its own, w x h buffer px. The drawing buffer is kept (`preserveDrawingBuffer`), so a
 * test can read the default framebuffer in a later task and see that paint-kit left it alone. `floatOk`: the context
 * has EXT_color_buffer_float (switched on here, as a host that wants float targets must).
 */
export function createContext(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error("test host: WebGL2 is not available");
  const floatOk = gl.getExtension("EXT_color_buffer_float") !== null;
  return { canvas, gl, floatOk };
}

/** The reads a target or the default framebuffer gives: Float32Array for a float target, Uint8Array otherwise. */
function readFrom(gl, fb, float, x, y, w, h) {
  // A read into memory: no pack buffer, the default pack flags (a row of Task 18 leaves them changed on purpose).
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
  gl.pixelStorei(gl.PACK_ROW_LENGTH, 0);
  gl.pixelStorei(gl.PACK_SKIP_ROWS, 0);
  gl.pixelStorei(gl.PACK_SKIP_PIXELS, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const data = float ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4);
  gl.readPixels(x, y, w, h, gl.RGBA, float ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return data;
}

function clearOn(gl, fb, rgba) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.disable(gl.SCISSOR_TEST);
  gl.clearColor(rgba[0], rgba[1], rgba[2], rgba[3]);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}

/** A render target of w x h buffer px: RGBA16F when `float` (the stage's HDR view target), else RGBA8. */
export function createTarget(gl, w, h, float) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, float ? gl.RGBA16F : gl.RGBA8, w, h);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`test host: the ${float ? "RGBA16F" : "RGBA8"} target is incomplete (0x${status.toString(16)})`);
  return {
    w,
    h,
    float,
    fb,
    tex,
    /** Fills the whole target with one value (linear for a float target, 0..1 for RGBA8). */
    clear: (rgba) => clearOn(gl, fb, rgba),
    /** A region of the target, default the whole of it. */
    read: (x = 0, y = 0, rw = w, rh = h) => readFrom(gl, fb, float, x, y, rw, rh),
    dispose() {
      gl.deleteFramebuffer(fb);
      gl.deleteTexture(tex);
    },
  };
}

/** The default framebuffer: clear it, read it (8-bit). */
export const clearDefault = (gl, rgba) => clearOn(gl, null, rgba);
export const readDefault = (gl, x, y, w, h) => readFrom(gl, null, false, x, y, w, h);

/**
 * A plain `PaintHost` object on `target` (or the default framebuffer for null) at `rect`, pixel ratio 1. The test may
 * change `host.rect`, `host.dpr` or `host.framebuffer` between draws: paint-kit reads them on every draw.
 */
export function hostOn(gl, target, rect, extra = {}) {
  return { gl, framebuffer: target ? target.fb : null, rect: { ...rect }, dpr: 1, float: target ? target.float : false, ...extra };
}

/** Channels of `a` and `b` (same length) that differ, and the largest difference. */
export function diff(a, b) {
  let count = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > 0) count++;
    if (d > max) max = d;
  }
  return { count, max };
}

/**
 * Splits a whole-target comparison (`before`, `after`, both `read()` of a target `w` wide) by a rect: channels that
 * changed outside it and inside it, with the largest change outside.
 */
export function changedByRect(before, after, w, rect) {
  let outside = 0;
  let inside = 0;
  let maxOutside = 0;
  for (let i = 0; i < before.length; i++) {
    const p = i >> 2;
    const x = p % w;
    const y = (p - x) / w;
    const d = Math.abs(before[i] - after[i]);
    if (d === 0) continue;
    if (x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h) inside++;
    else {
      outside++;
      if (d > maxOutside) maxOutside = d;
    }
  }
  return { outside, inside, maxOutside };
}

/** The sRGB encode, for viewing a linear target only. */
const encode = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** Shows a target on a 2D canvas for a screenshot (rows flipped to top down; a float target clamped to 0..1 and encoded). */
export function show(target, canvas2d) {
  const data = target.read();
  canvas2d.width = target.w;
  canvas2d.height = target.h;
  const ctx = canvas2d.getContext("2d");
  const img = ctx.createImageData(target.w, target.h);
  for (let y = 0; y < target.h; y++)
    for (let x = 0; x < target.w * 4; x++) {
      const v = data[(target.h - 1 - y) * target.w * 4 + x];
      img.data[y * target.w * 4 + x] = target.float ? Math.round(encode(Math.min(1, Math.max(0, v))) * 255) : v;
    }
  ctx.putImageData(img, 0, 0);
}

// GL state (Task 18): the host's side of paint-kit's save, baseline and restore. Written apart from
// src/engine/gl-state.ts, so a state that file forgets still shows here.

/** The switches the host sets the other way round from their defaults (DITHER is on by default, the rest off). */
const SWITCHES = ["BLEND", "CULL_FACE", "DEPTH_TEST", "STENCIL_TEST", "SCISSOR_TEST", "DITHER", "POLYGON_OFFSET_FILL", "SAMPLE_ALPHA_TO_COVERAGE", "SAMPLE_COVERAGE", "RASTERIZER_DISCARD"];
/** Pixel store flags and the non-default value the host leaves in each. */
const PIXEL_STORE = { UNPACK_FLIP_Y_WEBGL: true, UNPACK_PREMULTIPLY_ALPHA_WEBGL: true, UNPACK_ALIGNMENT: 1, UNPACK_COLORSPACE_CONVERSION_WEBGL: 0, UNPACK_ROW_LENGTH: 7, UNPACK_SKIP_ROWS: 1, UNPACK_SKIP_PIXELS: 2, UNPACK_IMAGE_HEIGHT: 3, UNPACK_SKIP_IMAGES: 1, PACK_ALIGNMENT: 2, PACK_ROW_LENGTH: 5, PACK_SKIP_ROWS: 1, PACK_SKIP_PIXELS: 1 };
/** Every state the host reads back, by GL parameter name (`[unit]`: on every texture unit). */
export const STATE_NAMES = ["DRAW_FRAMEBUFFER_BINDING", "READ_FRAMEBUFFER_BINDING", "VIEWPORT", "SCISSOR_BOX", "CURRENT_PROGRAM", "VERTEX_ARRAY_BINDING", "ARRAY_BUFFER_BINDING", "PIXEL_PACK_BUFFER_BINDING", "PIXEL_UNPACK_BUFFER_BINDING", "ACTIVE_TEXTURE", "TEXTURE_BINDING_2D[unit]", "SAMPLER_BINDING[unit]", ...SWITCHES, "BLEND_SRC_RGB", "BLEND_DST_RGB", "BLEND_SRC_ALPHA", "BLEND_DST_ALPHA", "BLEND_EQUATION_RGB", "BLEND_EQUATION_ALPHA", "COLOR_WRITEMASK", "DEPTH_WRITEMASK", "COLOR_CLEAR_VALUE", ...Object.keys(PIXEL_STORE)];

const VS_TRI = `#version 300 es
in vec3 aPos;
void main() { gl_Position = vec4(aPos, 1.0); }`;
const FS_TRI = `#version 300 es
precision highp float;
uniform vec4 uColour;
out vec4 o;
void main() { o = uColour; }`;
function hostProgram(gl) {
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`test host: ${gl.getShaderInfoLog(s)}`);
    return s;
  };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, VS_TRI));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS_TRI));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`test host: ${gl.getProgramInfoLog(p)}`);
  return p;
}

/**
 * Sets every state on STATE_NAMES to a value other than its default, with objects of the host's own: two framebuffers
 * (one bound to draw, one to read), a program, a vertex array, three buffers, and a texture and a sampler on every
 * texture unit, with unit 5 active. Returns `names`, the host's objects by name, for `readState`.
 */
export function dirtyState(gl) {
  const names = new Map();
  const own = (name, obj) => (names.set(obj, name), obj);
  const units = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, own("draw fb", gl.createFramebuffer()));
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, own("read fb", gl.createFramebuffer()));
  gl.viewport(3, 5, 17, 11);
  gl.scissor(2, 4, 13, 7);
  gl.useProgram(own("program", hostProgram(gl)));
  gl.bindVertexArray(own("vertex array", gl.createVertexArray()));
  for (const [target, name] of [[gl.ARRAY_BUFFER, "array buffer"], [gl.PIXEL_PACK_BUFFER, "pack buffer"], [gl.PIXEL_UNPACK_BUFFER, "unpack buffer"]]) {
    gl.bindBuffer(target, own(name, gl.createBuffer()));
    gl.bufferData(target, 64, gl.STATIC_DRAW);
  }
  for (let u = 0; u < units; u++) {
    gl.activeTexture(gl.TEXTURE0 + u);
    const tex = own(`texture ${u}`, gl.createTexture());
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, 1, 1);
    gl.bindSampler(u, own(`sampler ${u}`, gl.createSampler()));
  }
  gl.activeTexture(gl.TEXTURE5);
  for (const s of SWITCHES) (s === "DITHER" ? gl.disable : gl.enable).call(gl, gl[s]);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.blendEquationSeparate(gl.FUNC_SUBTRACT, gl.MAX);
  gl.colorMask(true, false, true, false);
  gl.depthMask(false);
  gl.clearColor(0.25, 0.5, 0.75, 1);
  for (const [k, v] of Object.entries(PIXEL_STORE)) gl.pixelStorei(gl[k], v);
  return names;
}

/** Every state on STATE_NAMES now, objects by their `names` (from `dirtyState`; null reads "none"), on every unit. */
export function readState(gl, names = new Map()) {
  const label = (v) => (v === null ? "none" : names.get(v) ?? (typeof v === "object" && !ArrayBuffer.isView(v) && !Array.isArray(v) ? "paint-kit's object" : v));
  const plain = (v) => (ArrayBuffer.isView(v) || Array.isArray(v) ? Array.from(v) : label(v));
  const out = {};
  const active = gl.getParameter(gl.ACTIVE_TEXTURE);
  const units = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
  for (const name of STATE_NAMES) {
    if (name.endsWith("[unit]")) {
      const pname = gl[name.slice(0, -"[unit]".length)];
      const per = [];
      for (let u = 0; u < units; u++) {
        gl.activeTexture(gl.TEXTURE0 + u);
        per.push(label(gl.getParameter(pname)));
      }
      gl.activeTexture(active);
      out[name] = per;
    } else out[name] = SWITCHES.includes(name) ? gl.isEnabled(gl[name]) : plain(gl.getParameter(gl[name]));
  }
  out.ACTIVE_TEXTURE = active - gl.TEXTURE0;
  return out;
}

/**
 * The host's own drawing, as three.js draws: a framebuffer of its own with a depth buffer, its program, a vertex array
 * over its buffer, depth test and blending on. `begin()` sets that state once; each `tri(z, colour)` after it sets
 * only the colour uniform and draws, trusting the state it left (three.js keeps a cache of it and sets only what it
 * thinks changed). The triangle's depth runs from z at its left to -z at its right.
 */
export function hostScene(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("test host: the scene framebuffer is incomplete");
  const prog = hostProgram(gl);
  const loc = gl.getUniformLocation(prog, "uColour");
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  let z = NaN;
  const shape = (zz) => {
    if (zz === z) return;
    z = zz;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.9, -0.8, zz, 0.9, -0.6, -zz, 0.1, 0.9, 0]), gl.DYNAMIC_DRAW);
  };
  return {
    begin() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, w, h);
      gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const at = gl.getAttribLocation(prog, "aPos");
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0.1, 0.2, 0.3, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    tri(zz, colour) {
      shape(zz);
      gl.uniform4fv(loc, colour);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    read: () => readFrom(gl, fb, false, 0, 0, w, h),
  };
}
