// WebGL2 plumbing: programs, the full-screen triangle, render targets and uniform setting.
// Ported from lab/2026-11-wild-sampler/lib.js (program, quad, target).

export const HEADER = "#version 300 es\nprecision highp float;\nprecision highp int;\n";

/** Full-screen triangle with no buffers. Gives `vUv` in 0..1 (y up). Pair with `quad(gl)`. */
export const VS_FULLSCREEN = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const numbered = (src: string) =>
  src
    .split("\n")
    .map((l, i) => `${String(i + 1).padStart(4)}| ${l}`)
    .join("\n");

/** A program that is made and not built yet (`deferPrograms`): its sources, and the build. */
export type Deferred = { readonly vertex: string; readonly fragment: string; build(): void };
/** The programs made inside `deferPrograms`, per context, while its function runs. */
const deferring = new WeakMap<WebGL2RenderingContext, Deferred[]>();
/** Every program still to be built. A later painter on the context may share it (sheet.ts keeps its programs per context). */
const unbuilt = new WeakMap<WebGLProgram, Deferred>();

/** Compiles and links. On failure throws an Error carrying the info log and the numbered source. Inside `deferPrograms` that waits for `build`. */
export function program(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): WebGLProgram {
  const p = gl.createProgram()!;
  const compile = (type: number, src: string, label: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      const log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      gl.deleteProgram(p);
      throw new Error(`paint-kit: ${label} shader failed to compile:\n${log}\n${numbered(src)}`);
    }
    return s;
  };
  const link = () => {
    const vs = compile(gl.VERTEX_SHADER, vertexSource, "vertex");
    const fs = compile(gl.FRAGMENT_SHADER, fragmentSource, "fragment");
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      const log = gl.getProgramInfoLog(p);
      gl.deleteProgram(p);
      throw new Error(`paint-kit: program failed to link:\n${log}\n--- fragment ---\n${numbered(fragmentSource)}`);
    }
  };
  let failed: unknown;
  const build = () => {
    // two painters on one context may both have it listed, and a later one may find it broken in the cache (sheet.ts)
    if (failed) throw failed;
    if (!unbuilt.has(p)) return;
    try {
      link();
    } catch (e) {
      failed = e;
      throw e;
    }
    unbuilt.delete(p);
  };
  unbuilt.set(p, { vertex: vertexSource, fragment: fragmentSource, build });
  needs(gl, p);
  return p;
}

/** A painter takes `p` into use: a program that is still to be built is built now, or, inside `deferPrograms`, listed there. */
export function needs(gl: WebGL2RenderingContext, p: WebGLProgram): void {
  const d = unbuilt.get(p);
  if (!d) return;
  const list = deferring.get(gl);
  if (!list) d.build();
  else if (!list.includes(d)) list.push(d);
}

/** Runs `make` with no program built, and returns what it made with the programs it needs, for the caller to build before anything draws. */
export function deferPrograms<T>(gl: WebGL2RenderingContext, make: () => T): { made: T; programs: Deferred[] } {
  const programs: Deferred[] = [];
  deferring.set(gl, programs);
  try {
    return { made: make(), programs };
  } finally {
    deferring.delete(gl);
  }
}

/**
 * What paint-kit makes once per context and keeps there for the next painter: the sheet's programs (sheet.ts) and the empty
 * vertex array (`quad`), each by its name. `mark` is a shader with no text, the lightest object GL can answer for: it lives
 * as long as the context's objects do.
 */
type Kept = { readonly mark: WebGLShader | null; readonly made: Map<string, unknown> };
const kept = new WeakMap<WebGL2RenderingContext, Kept>();

/** `make`'s result, made once per context under `name`. */
export function keep<T>(gl: WebGL2RenderingContext, name: string, make: () => T): T {
  let k = kept.get(gl);
  if (!k) kept.set(gl, (k = { mark: gl.createShader(gl.VERTEX_SHADER), made: new Map() }));
  if (!k.made.has(name)) k.made.set(name, make());
  return k.made.get(name) as T;
}

/**
 * A program that every owner of the same shaders on a context draws with. `use` makes it the current one, with this owner's
 * uniforms as it left them or all at 0: never what another owner set. `release` gives it back: call it once, on dispose.
 */
export type SharedProgram = { readonly loc: ReturnType<typeof locations>; use(): void; release(): void };
type SharedEntry = { readonly prog: WebGLProgram; readonly loc: ReturnType<typeof locations>; users: number; last?: SharedProgram; clear?: () => void };
/** Programs nobody draws with that stay built, so a field made again (new options, a new seed) compiles nothing. */
const SPARE_PROGRAMS = 8;
const sharedPrograms = (gl: WebGL2RenderingContext) => keep(gl, "shared programs", () => new Map<string, SharedEntry>());

/**
 * What puts the uniforms of the program in use back to 0, as they are in one just linked. It clears what `setUniform` can set,
 * floats and bools alone or in a vector (GL takes `uniform1f` to `uniform4f` for no other type). A field sets its textures and
 * whole numbers itself on every draw.
 */
function clearing(gl: WebGL2RenderingContext, prog: WebGLProgram): () => void {
  const sizes = new Map<number, 1 | 2 | 3 | 4>([
    [gl.FLOAT, 1], [gl.FLOAT_VEC2, 2], [gl.FLOAT_VEC3, 3], [gl.FLOAT_VEC4, 4],
    [gl.BOOL, 1], [gl.BOOL_VEC2, 2], [gl.BOOL_VEC3, 3], [gl.BOOL_VEC4, 4],
  ]);
  const all = Array.from({ length: gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number }, (_, i) => {
    const { name, type, size } = gl.getActiveUniform(prog, i)!;
    const n = sizes.get(type);
    return n ? [{ loc: gl.getUniformLocation(prog, name), set: `uniform${n}fv` as const, zero: new Float32Array(n * size) }] : [];
  }).flat();
  return () => all.forEach(({ loc, set, zero }) => gl[set](loc, zero));
}

/** The program of these shaders, compiled once per context however many fields draw with it. */
export function sharedProgram(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): SharedProgram {
  const all = sharedPrograms(gl);
  const key = `${vertexSource}\0${fragmentSource}`;
  let e = all.get(key);
  if (e) needs(gl, e.prog);
  else {
    const prog = program(gl, vertexSource, fragmentSource);
    e = { prog, loc: locations(gl, prog), users: 0 };
  }
  e.users++;
  all.delete(key); // laid last again: the spares go oldest first
  all.set(key, e);
  const entry = e;
  let held = true;
  const mine: SharedProgram = {
    loc: entry.loc,
    use() {
      gl.useProgram(entry.prog);
      if (entry.last && entry.last !== mine) (entry.clear ??= clearing(gl, entry.prog))();
      entry.last = mine;
    },
    release() {
      if (!held) return;
      held = false;
      entry.users--;
      dropSpares(gl, all, SPARE_PROGRAMS);
    },
  };
  return mine;
}

/** Deletes the shared programs nobody draws with, but for the `most` used last. A painter that goes leaves none behind. */
export function dropSpares(gl: WebGL2RenderingContext, all = sharedPrograms(gl), most = 0): void {
  const spare = [...all].filter(([, e]) => e.users === 0);
  for (const [key, e] of spare.slice(0, Math.max(0, spare.length - most))) {
    all.delete(key);
    gl.deleteProgram(e.prog);
  }
}

/**
 * Forgets what was kept on a context that was lost and came back: the context object is the same one, but everything
 * made on it before is dead, and a painter that used it would draw nothing. Each painter calls this once, at the start.
 */
export function dropDead(gl: WebGL2RenderingContext): void {
  const k = kept.get(gl);
  if (k && !(k.mark && gl.isShader(k.mark))) kept.delete(gl);
}

/**
 * Draws one full-screen triangle with the current program. It binds its own empty vertex array (one per context) on
 * every call, so it assumes nothing about the vertex array bound on entry: a host's in host mode, or the one a field's
 * own pass left bound (fields.halftone's).
 */
export function quad(gl: WebGL2RenderingContext): void {
  gl.bindVertexArray(keep(gl, "vertex array", () => gl.createVertexArray()!));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** Uniform locations by name, looked up once per program. */
export function locations(gl: WebGL2RenderingContext, prog: WebGLProgram): (name: string) => WebGLUniformLocation | null {
  const cache = new Map<string, WebGLUniformLocation | null>();
  return (name) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(prog, name));
    return cache.get(name)!;
  };
}

/** Sets a float uniform: a number is a float, an array of 2..4 a vector, any other length a float array. */
export function setUniform(gl: WebGL2RenderingContext, loc: WebGLUniformLocation | null, v: number | number[]): void {
  if (!loc) return;
  if (typeof v === "number") gl.uniform1f(loc, v);
  else if (v.length === 2) gl.uniform2fv(loc, v);
  else if (v.length === 3) gl.uniform3fv(loc, v);
  else if (v.length === 4) gl.uniform4fv(loc, v);
  else gl.uniform1fv(loc, v);
}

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
export function target(gl: WebGL2RenderingContext, w: number, h: number, float: boolean, rg = false): Target {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (float && rg) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.HALF_FLOAT, null);
  else if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    throw new Error(`paint-kit: render target ${w}x${h} is incomplete (status 0x${status.toString(16)})`);
  }
  return {
    tex,
    fbo,
    w,
    h,
    float,
    bind() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, w, h);
    },
    mips() {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.generateMipmap(gl.TEXTURE_2D);
    },
    mipped(on) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, on ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
    },
    dispose() {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
    },
  };
}

/** Binds `tex` to texture unit `unit` and points the sampler uniform at it. */
export function bindTexture(gl: WebGL2RenderingContext, loc: WebGLUniformLocation | null, unit: number, tex: WebGLTexture): void {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (loc) gl.uniform1i(loc, unit);
}
