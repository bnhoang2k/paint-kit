// Host mode's GL state (Phase 4 Task 18, spec behaviour 6): paint-kit draws on the host's context, whose state the host
// (three.js in stage-kit) caches. Every host-mode call that issues GL saves the state on GL_STATE, sets paint-kit's own
// baseline (the state a fresh standalone context starts in, which the standalone path has always relied on), runs, and
// puts every saved value back before it returns. The standalone path never calls these.

/** The on/off switches saved and set off (DITHER: set on, its default). */
const SWITCHES = ["BLEND", "CULL_FACE", "DEPTH_TEST", "STENCIL_TEST", "SCISSOR_TEST", "DITHER", "POLYGON_OFFSET_FILL", "SAMPLE_ALPHA_TO_COVERAGE", "SAMPLE_COVERAGE", "RASTERIZER_DISCARD"] as const;
/** The pixel store flags, each with its WebGL2 default (the baseline). */
const PIXEL_STORE = {
  UNPACK_FLIP_Y_WEBGL: false,
  UNPACK_PREMULTIPLY_ALPHA_WEBGL: false,
  UNPACK_ALIGNMENT: 4,
  UNPACK_COLORSPACE_CONVERSION_WEBGL: 0x9244, // BROWSER_DEFAULT_WEBGL
  UNPACK_ROW_LENGTH: 0,
  UNPACK_SKIP_ROWS: 0,
  UNPACK_SKIP_PIXELS: 0,
  UNPACK_IMAGE_HEIGHT: 0,
  UNPACK_SKIP_IMAGES: 0,
  PACK_ALIGNMENT: 4,
  PACK_ROW_LENGTH: 0,
  PACK_SKIP_ROWS: 0,
  PACK_SKIP_PIXELS: 0,
} as const;
type PixelStore = keyof typeof PIXEL_STORE;
const PIXEL_NAMES = Object.keys(PIXEL_STORE) as PixelStore[];

/**
 * What a host-mode call saves and restores, by GL parameter name. `[unit]` entries are saved on every texture unit
 * paint-kit uses in the call (`saveState`'s `units`). The plan's list (framebuffers to the unpack flags), plus what the
 * grep of every `gl.` call under src/engine added (Task 18 report): the sampler object on each unit (a host sampler
 * overrides a texture's own filtering), the pack and unpack buffer bindings (a bound unpack buffer makes a
 * `texImage2D` from memory or a canvas fail), the other pixel store flags (they reshape every upload and read), and the
 * switches a draw obeys (dither, polygon offset, alpha to coverage, sample coverage, rasterizer discard).
 */
export const GL_STATE: readonly string[] = [
  "DRAW_FRAMEBUFFER_BINDING",
  "READ_FRAMEBUFFER_BINDING",
  "VIEWPORT",
  "SCISSOR_BOX",
  "CURRENT_PROGRAM",
  "VERTEX_ARRAY_BINDING",
  "ARRAY_BUFFER_BINDING",
  "PIXEL_PACK_BUFFER_BINDING",
  "PIXEL_UNPACK_BUFFER_BINDING",
  "ACTIVE_TEXTURE",
  "TEXTURE_BINDING_2D[unit]",
  "SAMPLER_BINDING[unit]",
  ...SWITCHES,
  "BLEND_SRC_RGB",
  "BLEND_DST_RGB",
  "BLEND_SRC_ALPHA",
  "BLEND_DST_ALPHA",
  "BLEND_EQUATION_RGB",
  "BLEND_EQUATION_ALPHA",
  "COLOR_WRITEMASK",
  "DEPTH_WRITEMASK",
  "COLOR_CLEAR_VALUE",
  ...PIXEL_NAMES,
];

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
export function saveState(gl: WebGL2RenderingContext, units: number): Saved {
  const p = (name: number) => gl.getParameter(name);
  const active = p(gl.ACTIVE_TEXTURE) as number;
  const textures: (WebGLTexture | null)[] = [];
  const samplers: (WebGLSampler | null)[] = [];
  for (let u = 0; u < units; u++) {
    gl.activeTexture(gl.TEXTURE0 + u);
    textures.push(p(gl.TEXTURE_BINDING_2D));
    samplers.push(p(gl.SAMPLER_BINDING));
  }
  gl.activeTexture(active);
  return {
    units,
    draw: p(gl.DRAW_FRAMEBUFFER_BINDING),
    read: p(gl.READ_FRAMEBUFFER_BINDING),
    viewport: p(gl.VIEWPORT),
    scissorBox: p(gl.SCISSOR_BOX),
    program: p(gl.CURRENT_PROGRAM),
    vao: p(gl.VERTEX_ARRAY_BINDING),
    arrayBuffer: p(gl.ARRAY_BUFFER_BINDING),
    packBuffer: p(gl.PIXEL_PACK_BUFFER_BINDING),
    unpackBuffer: p(gl.PIXEL_UNPACK_BUFFER_BINDING),
    active,
    textures,
    samplers,
    switches: SWITCHES.map((s) => gl.isEnabled(gl[s])),
    blendFunc: [p(gl.BLEND_SRC_RGB), p(gl.BLEND_DST_RGB), p(gl.BLEND_SRC_ALPHA), p(gl.BLEND_DST_ALPHA)],
    blendEquation: [p(gl.BLEND_EQUATION_RGB), p(gl.BLEND_EQUATION_ALPHA)],
    colorMask: p(gl.COLOR_WRITEMASK),
    depthMask: p(gl.DEPTH_WRITEMASK),
    clearColor: p(gl.COLOR_CLEAR_VALUE),
    pixelStore: Object.fromEntries(PIXEL_NAMES.map((n) => [n, p(gl[n])])) as Record<PixelStore, number | boolean>,
  };
}

/**
 * paint-kit's baseline: the state a fresh context starts in, which every standalone pass assumes. Nothing bound (no
 * framebuffer, program, vertex array, buffers, and no sampler object on units 0 to `units` - 1), unit 0 active, every
 * switch off but dither, blending "replace" (ONE, ZERO, FUNC_ADD), colour and depth writes on, clear colour 0, the
 * pixel store flags at their defaults. The scissor stays off: field passes and the sheet draw into paint-kit's own
 * targets at (0, 0), which a scissor at the rect would cut; the shade pass sets the rect's scissor around its one draw
 * into the host's framebuffer (shade.ts). The viewport and scissor box are left as found: every pass sets its own.
 */
export function setBaseline(gl: WebGL2RenderingContext, units: number): void {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.useProgram(null);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
  for (let u = 0; u < units; u++) gl.bindSampler(u, null);
  gl.activeTexture(gl.TEXTURE0);
  for (const s of SWITCHES) (s === "DITHER" ? gl.enable : gl.disable).call(gl, gl[s]);
  gl.blendFuncSeparate(gl.ONE, gl.ZERO, gl.ONE, gl.ZERO);
  gl.blendEquationSeparate(gl.FUNC_ADD, gl.FUNC_ADD);
  gl.colorMask(true, true, true, true);
  gl.depthMask(true);
  gl.clearColor(0, 0, 0, 0);
  for (const n of PIXEL_NAMES) gl.pixelStorei(gl[n], PIXEL_STORE[n] as GLint);
}

/**
 * Puts every saved value back. `leavesBlend` is the test fault 'host-leaves-blend' (paint.ts): the blend switch is not
 * put back, so a host that had blending on finds it off.
 */
export function restoreState(gl: WebGL2RenderingContext, s: Saved, leavesBlend = false): void {
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, s.draw);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, s.read);
  gl.viewport(s.viewport[0]!, s.viewport[1]!, s.viewport[2]!, s.viewport[3]!);
  gl.scissor(s.scissorBox[0]!, s.scissorBox[1]!, s.scissorBox[2]!, s.scissorBox[3]!);
  gl.useProgram(s.program);
  gl.bindVertexArray(s.vao);
  // ARRAY_BUFFER is context state, not the vertex array's: bound after the vertex array, as the host left it.
  gl.bindBuffer(gl.ARRAY_BUFFER, s.arrayBuffer);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.packBuffer);
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, s.unpackBuffer);
  for (let u = 0; u < s.units; u++) {
    gl.activeTexture(gl.TEXTURE0 + u);
    gl.bindTexture(gl.TEXTURE_2D, s.textures[u]!);
    gl.bindSampler(u, s.samplers[u]!);
  }
  gl.activeTexture(s.active);
  SWITCHES.forEach((name, i) => {
    if (leavesBlend && name === "BLEND") return;
    (s.switches[i] ? gl.enable : gl.disable).call(gl, gl[name]);
  });
  gl.blendFuncSeparate(...s.blendFunc);
  gl.blendEquationSeparate(...s.blendEquation);
  gl.colorMask(s.colorMask[0]!, s.colorMask[1]!, s.colorMask[2]!, s.colorMask[3]!);
  gl.depthMask(s.depthMask);
  gl.clearColor(s.clearColor[0]!, s.clearColor[1]!, s.clearColor[2]!, s.clearColor[3]!);
  for (const n of PIXEL_NAMES) gl.pixelStorei(gl[n], s.pixelStore[n] as GLint);
}

/**
 * Runs `fn` on the host's context between a save of its GL state, paint-kit's baseline, and the restore. On a lost
 * context it runs `fn` alone: every GL call is a no-op there and `getParameter` reads null, so there is no state to
 * keep, and a restore from those nulls would throw over the call's own result. The engine stays quiet while the context
 * is lost (gl.ts names a failure only when `!gl.isContextLost()`), so a host's loop can go on until the context is back.
 */
export function withHostState<T>(gl: WebGL2RenderingContext, units: number, leavesBlend: boolean, fn: () => T): T {
  if (gl.isContextLost()) return fn();
  const saved = saveState(gl, units);
  setBaseline(gl, units);
  try {
    return fn();
  } finally {
    restoreState(gl, saved, leavesBlend);
  }
}
