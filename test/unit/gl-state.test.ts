// src/engine/gl-state.ts (Phase 4 Task 18) on a fake WebGL2 context: a store of the state GL_STATE lists, with the
// calls gl-state.ts makes. The page rows (test/pages/host/gl-state.test.ts) run it on a real context.
import { describe, expect, it } from "vitest";
import { GL_STATE, restoreState, saveState, setBaseline, withHostState } from "../../src/engine/gl-state.ts";

const SWITCH_NAMES = ["BLEND", "CULL_FACE", "DEPTH_TEST", "STENCIL_TEST", "SCISSOR_TEST", "DITHER", "POLYGON_OFFSET_FILL", "SAMPLE_ALPHA_TO_COVERAGE", "SAMPLE_COVERAGE", "RASTERIZER_DISCARD"];
const PIXEL_NAMES = ["UNPACK_FLIP_Y_WEBGL", "UNPACK_PREMULTIPLY_ALPHA_WEBGL", "UNPACK_ALIGNMENT", "UNPACK_COLORSPACE_CONVERSION_WEBGL", "UNPACK_ROW_LENGTH", "UNPACK_SKIP_ROWS", "UNPACK_SKIP_PIXELS", "UNPACK_IMAGE_HEIGHT", "UNPACK_SKIP_IMAGES", "PACK_ALIGNMENT", "PACK_ROW_LENGTH", "PACK_SKIP_ROWS", "PACK_SKIP_PIXELS"];
const PLAIN = ["DRAW_FRAMEBUFFER_BINDING", "READ_FRAMEBUFFER_BINDING", "VIEWPORT", "SCISSOR_BOX", "CURRENT_PROGRAM", "VERTEX_ARRAY_BINDING", "ARRAY_BUFFER_BINDING", "PIXEL_PACK_BUFFER_BINDING", "PIXEL_UNPACK_BUFFER_BINDING", "ACTIVE_TEXTURE", "BLEND_SRC_RGB", "BLEND_DST_RGB", "BLEND_SRC_ALPHA", "BLEND_DST_ALPHA", "BLEND_EQUATION_RGB", "BLEND_EQUATION_ALPHA", "COLOR_WRITEMASK", "DEPTH_WRITEMASK", "COLOR_CLEAR_VALUE", ...PIXEL_NAMES];
const UNITS = 8;

/** A fake context: every enum a distinct number, a state store, and the calls gl-state.ts makes. */
function fakeGl() {
  const e: Record<string, number> = {};
  let n = 0x1000;
  for (const k of [...PLAIN, ...SWITCH_NAMES, "TEXTURE_BINDING_2D", "SAMPLER_BINDING", "FRAMEBUFFER", "DRAW_FRAMEBUFFER", "READ_FRAMEBUFFER", "ARRAY_BUFFER", "PIXEL_PACK_BUFFER", "PIXEL_UNPACK_BUFFER", "TEXTURE_2D", "ONE", "ZERO", "FUNC_ADD", "SRC_ALPHA", "ONE_MINUS_SRC_ALPHA", "FUNC_SUBTRACT", "MAX"]) e[k] = n++;
  e.TEXTURE0 = 0x84c0;
  const s: Record<number, unknown> = {};
  const on = new Map<number, boolean>(SWITCH_NAMES.map((k) => [e[k]!, k === "DITHER"]));
  const tex: unknown[] = Array(UNITS).fill(null);
  const smp: unknown[] = Array(UNITS).fill(null);
  const unit = () => (s[e.ACTIVE_TEXTURE!] as number) - e.TEXTURE0!;
  const set = (k: string, v: unknown) => (s[e[k]!] = v);
  for (const k of ["DRAW_FRAMEBUFFER_BINDING", "READ_FRAMEBUFFER_BINDING", "CURRENT_PROGRAM", "VERTEX_ARRAY_BINDING", "ARRAY_BUFFER_BINDING", "PIXEL_PACK_BUFFER_BINDING", "PIXEL_UNPACK_BUFFER_BINDING"]) set(k, null);
  set("VIEWPORT", new Int32Array([0, 0, 300, 150]));
  set("SCISSOR_BOX", new Int32Array([0, 0, 300, 150]));
  set("ACTIVE_TEXTURE", e.TEXTURE0);
  for (const k of ["BLEND_SRC_RGB", "BLEND_SRC_ALPHA"]) set(k, e.ONE);
  for (const k of ["BLEND_DST_RGB", "BLEND_DST_ALPHA"]) set(k, e.ZERO);
  for (const k of ["BLEND_EQUATION_RGB", "BLEND_EQUATION_ALPHA"]) set(k, e.FUNC_ADD);
  set("COLOR_WRITEMASK", [true, true, true, true]);
  set("DEPTH_WRITEMASK", true);
  set("COLOR_CLEAR_VALUE", new Float32Array([0, 0, 0, 0]));
  const pixelDefaults: Record<string, number | boolean> = { UNPACK_FLIP_Y_WEBGL: false, UNPACK_PREMULTIPLY_ALPHA_WEBGL: false, UNPACK_ALIGNMENT: 4, UNPACK_COLORSPACE_CONVERSION_WEBGL: 0x9244, PACK_ALIGNMENT: 4 };
  for (const k of PIXEL_NAMES) set(k, pixelDefaults[k] ?? 0);
  const copy = (v: unknown) => (v instanceof Int32Array ? new Int32Array(v) : v instanceof Float32Array ? new Float32Array(v) : Array.isArray(v) ? [...v] : v);
  const gl = {
    ...e,
    getParameter(p: number) {
      if (p === e.TEXTURE_BINDING_2D) return tex[unit()];
      if (p === e.SAMPLER_BINDING) return smp[unit()];
      if (!(p in s)) throw new Error(`fake gl: getParameter of an unknown name 0x${p.toString(16)}`);
      return copy(s[p]);
    },
    isEnabled: (c: number) => on.get(c)!,
    enable: (c: number) => void on.set(c, true),
    disable: (c: number) => void on.set(c, false),
    bindFramebuffer(t: number, fb: unknown) {
      if (t !== e.READ_FRAMEBUFFER) s[e.DRAW_FRAMEBUFFER_BINDING!] = fb;
      if (t !== e.DRAW_FRAMEBUFFER) s[e.READ_FRAMEBUFFER_BINDING!] = fb;
    },
    viewport: (...v: number[]) => void set("VIEWPORT", new Int32Array(v)),
    scissor: (...v: number[]) => void set("SCISSOR_BOX", new Int32Array(v)),
    useProgram: (p: unknown) => void set("CURRENT_PROGRAM", p),
    bindVertexArray: (v: unknown) => void set("VERTEX_ARRAY_BINDING", v),
    bindBuffer(t: number, b: unknown) {
      set(t === e.ARRAY_BUFFER ? "ARRAY_BUFFER_BINDING" : t === e.PIXEL_PACK_BUFFER ? "PIXEL_PACK_BUFFER_BINDING" : "PIXEL_UNPACK_BUFFER_BINDING", b);
    },
    activeTexture: (u: number) => void set("ACTIVE_TEXTURE", u),
    bindTexture: (_t: number, t: unknown) => void (tex[unit()] = t),
    bindSampler: (u: number, x: unknown) => void (smp[u] = x),
    blendFuncSeparate(a: number, b: number, c: number, d: number) {
      set("BLEND_SRC_RGB", a);
      set("BLEND_DST_RGB", b);
      set("BLEND_SRC_ALPHA", c);
      set("BLEND_DST_ALPHA", d);
    },
    blendEquationSeparate(a: number, b: number) {
      set("BLEND_EQUATION_RGB", a);
      set("BLEND_EQUATION_ALPHA", b);
    },
    colorMask: (...m: boolean[]) => void set("COLOR_WRITEMASK", m),
    depthMask: (m: boolean) => void set("DEPTH_WRITEMASK", m),
    clearColor: (...c: number[]) => void set("COLOR_CLEAR_VALUE", new Float32Array(c)),
    pixelStorei: (p: number, v: number | boolean) => void (s[p] = v),
  };
  /** Every listed state now, plain values (objects as themselves), on all UNITS units. */
  const read = () => {
    const out: Record<string, unknown> = {};
    for (const k of PLAIN) out[k] = copy(s[e[k]!]);
    for (const k of SWITCH_NAMES) out[k] = on.get(e[k]!);
    out["TEXTURE_BINDING_2D[unit]"] = [...tex];
    out["SAMPLER_BINDING[unit]"] = [...smp];
    return out;
  };
  /** Sets every listed state to a non-default value, with objects of the "host". */
  const dirty = () => {
    gl.bindFramebuffer(e.DRAW_FRAMEBUFFER!, { host: "draw" });
    gl.bindFramebuffer(e.READ_FRAMEBUFFER!, { host: "read" });
    gl.viewport(1, 2, 3, 4);
    gl.scissor(5, 6, 7, 8);
    gl.useProgram({ host: "program" });
    gl.bindVertexArray({ host: "vao" });
    gl.bindBuffer(e.ARRAY_BUFFER!, { host: "array" });
    gl.bindBuffer(e.PIXEL_PACK_BUFFER!, { host: "pack" });
    gl.bindBuffer(e.PIXEL_UNPACK_BUFFER!, { host: "unpack" });
    for (let u = 0; u < UNITS; u++) {
      gl.activeTexture(e.TEXTURE0! + u);
      gl.bindTexture(e.TEXTURE_2D!, { host: `tex ${u}` });
      gl.bindSampler(u, { host: `sampler ${u}` });
    }
    gl.activeTexture(e.TEXTURE0! + 5);
    for (const k of SWITCH_NAMES) (k === "DITHER" ? gl.disable : gl.enable)(e[k]!);
    gl.blendFuncSeparate(e.SRC_ALPHA!, e.ONE_MINUS_SRC_ALPHA!, e.ONE!, e.ONE_MINUS_SRC_ALPHA!);
    gl.blendEquationSeparate(e.FUNC_SUBTRACT!, e.MAX!);
    gl.colorMask(false, true, false, true);
    gl.depthMask(false);
    gl.clearColor(0.1, 0.2, 0.3, 0.4);
    PIXEL_NAMES.forEach((k, i) => gl.pixelStorei(e[k]!, k.endsWith("_WEBGL") && k !== "UNPACK_COLORSPACE_CONVERSION_WEBGL" ? true : i + 1));
  };
  return { gl: gl as unknown as WebGL2RenderingContext, e, read, dirty };
}

/** The keys of two reads whose values differ (objects by identity, arrays and typed arrays by value). */
const changed = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  Object.keys(a).filter((k) => {
    const x = a[k];
    const y = b[k];
    if (Array.isArray(x) || ArrayBuffer.isView(x)) return Array.from(x as ArrayLike<unknown>).some((v, i) => v !== (y as ArrayLike<unknown>)[i]);
    return x !== y;
  });

describe("gl-state: save, baseline, restore", () => {
  it("GL_STATE names every state the fake reads, and nothing else", () => {
    const { read } = fakeGl();
    expect([...GL_STATE].sort()).toEqual(Object.keys(read()).sort());
  });

  it("the baseline equals a fresh context's state, from any state", () => {
    const fresh = fakeGl();
    const f = fakeGl();
    f.dirty();
    setBaseline(f.gl, UNITS);
    // The viewport and scissor box are left as found (every pass sets its own); texture bindings too (every draw binds
    // what it samples). Samplers are unbound: a host sampler would override a texture's own filtering.
    const diff = changed(fresh.read(), f.read());
    expect(diff.sort()).toEqual(["SCISSOR_BOX", "TEXTURE_BINDING_2D[unit]", "VIEWPORT"]);
    expect(f.read()["SAMPLER_BINDING[unit]"]).toEqual(Array(UNITS).fill(null));
  });

  it("save, baseline, any change, restore: every listed state reads as saved", () => {
    const f = fakeGl();
    f.dirty();
    const before = f.read();
    const saved = saveState(f.gl, UNITS);
    expect(changed(before, f.read()), "saveState changed state").toEqual([]);
    setBaseline(f.gl, UNITS);
    // paint-kit's own changes: bindings, a texture on every unit, unit 3 active, blending its way.
    f.gl.bindFramebuffer(f.e.FRAMEBUFFER!, { kit: "fb" });
    for (let u = 0; u < UNITS; u++) {
      f.gl.activeTexture(f.e.TEXTURE0! + u);
      f.gl.bindTexture(f.e.TEXTURE_2D!, { kit: u });
    }
    f.gl.activeTexture(f.e.TEXTURE0! + 3);
    f.gl.enable(f.e.BLEND!);
    f.gl.viewport(0, 0, 9, 9);
    f.gl.pixelStorei(f.e.UNPACK_FLIP_Y_WEBGL!, true);
    expect(changed(before, f.read()).length).toBeGreaterThan(10);
    restoreState(f.gl, saved);
    expect(changed(before, f.read())).toEqual([]);
  });

  it("from a fresh context's state, the round trip is exact too", () => {
    const f = fakeGl();
    const before = f.read();
    const saved = saveState(f.gl, UNITS);
    setBaseline(f.gl, UNITS);
    f.gl.enable(f.e.SCISSOR_TEST!);
    f.gl.clearColor(1, 1, 1, 1);
    restoreState(f.gl, saved);
    expect(changed(before, f.read())).toEqual([]);
  });

  it("baseline and restore touch no texture unit past `units`", () => {
    const f = fakeGl();
    f.dirty();
    const before = f.read();
    const saved = saveState(f.gl, 3);
    setBaseline(f.gl, 3);
    restoreState(f.gl, saved);
    expect(changed(before, f.read())).toEqual([]);
    expect((f.read()["SAMPLER_BINDING[unit]"] as unknown[])[3], "a unit past `units` was touched").toEqual({ host: "sampler 3" });
  });

  it("the fault 'host-leaves-blend' leaves the blend switch at the baseline, and only it", () => {
    const f = fakeGl();
    f.dirty();
    const before = f.read();
    const saved = saveState(f.gl, UNITS);
    setBaseline(f.gl, UNITS);
    restoreState(f.gl, saved, true);
    expect(changed(before, f.read())).toEqual(["BLEND"]);
  });

  it("on a lost context, a host-mode call runs with no save, baseline or restore, and throws nothing of its own", () => {
    // A lost WebGL context: every call is a no-op, getParameter reads null (WebGL 1.0 spec 5.15.2), isContextLost()
    // is true. The engine stays quiet while the context is lost (gl.ts throws only when !gl.isContextLost()).
    const calls: string[] = [];
    const lost = new Proxy({} as Record<string | symbol, unknown>, {
      get(_t, k) {
        if (k === "isContextLost") return () => true;
        if (typeof k === "string" && /^[A-Z0-9_]+$/.test(k)) return 0x1000;
        return () => (calls.push(String(k)), null);
      },
    }) as unknown as WebGL2RenderingContext;
    expect(withHostState(lost, 3, false, () => 7)).toBe(7);
    // The call's own error reaches the caller, not one from the restore.
    expect(() =>
      withHostState(lost, 3, false, () => {
        throw new Error("the call's own error");
      }),
    ).toThrow("the call's own error");
    expect(calls, "GL calls made around the call on a lost context").toEqual([]);
  });
});

