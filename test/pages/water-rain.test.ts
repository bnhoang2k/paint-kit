// The raindrop rings of fields.water (glsl/water.ts GLSL_WATER_RING, GLSL_WATER_RAIN), read from the shader itself on the GPU: the slope and
// the second derivatives it returns are the height's own (a wrong one bends the mirror or the caustic by rings that are
// not there), the slope variance it keeps for undrawn rings is the one they hold, and the rings spread and fade.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { canvasToSheet } from "../../src/engine/camera.ts";
import { GLSL_WATER, GLSL_WATER_RAIN, GLSL_WATER_RING, WATER_RING_LIFE } from "../../src/engine/glsl/water.ts";
import type { Camera } from "../../src/engine/types.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
let page: Awaited<ReturnType<typeof openPage>>;

beforeAll(async () => {
  server = await serveRoot(ROOT);
  page = await openPage(`${server.url}/test/pages/water-rain/index.html`, { dpr: 1, width: 320, height: 200, seed: 1, t: 1 });
}, 120_000);

afterAll(async () => {
  await page?.close();
  await server?.close();
  await closeBrowsers();
});

const N = 256;
/** Runs `body` (it sets vec4 o from q, short-side units, and t) on an N x N grid over `span` units; returns the floats. */
const run = (body: string, t: number, span: number, ring = GLSL_WATER_RING): Promise<number[]> =>
  page.page.evaluate(
    ({ src, n }) => {
      const gl = document.createElement("canvas").getContext("webgl2")!;
      if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("no float targets");
      const p = gl.createProgram()!;
      for (const [type, text] of [[gl.VERTEX_SHADER, "#version 300 es\nvoid main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }"], [gl.FRAGMENT_SHADER, src]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, text);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)!);
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      gl.useProgram(p);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, n, n);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, (gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture), 0);
      gl.viewport(0, 0, n, n);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const out = new Float32Array(n * n * 4);
      gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, out);
      return Array.from(out);
    },
    {
      n: N,
      src: `#version 300 es
precision highp float;
out vec4 o;
${GLSL_WATER}${ring}${GLSL_WATER_RAIN}
Water rainAt(vec2 q, float t) {
  Water w;
  w.h = 0.0; w.g = vec2(0.0); w.hess = vec3(0.0);
  waterRain(w, q, t, 1.0, 1.0, 1.0);
  return w;
}
void main() {
  vec2 q = (gl_FragCoord.xy / ${N}.0 - 0.5) * ${span.toFixed(3)};
  float t = ${t.toFixed(4)};
  ${body}
}`,
    },
  );
const rms = (v: number[]) => Math.sqrt(v.reduce((s, x) => s + x * x, 0) / v.length);
const channel = (v: number[], c: number) => v.filter((_, i) => i % 4 === c);

// Central differences of the height, and of the slope, at E: the shader's own values less them, over the same values.
const E = "0.002";
const SLOPE = `Water w = rainAt(q, t);
  vec2 fd = vec2(rainAt(q + vec2(${E}, 0.0), t).h - rainAt(q - vec2(${E}, 0.0), t).h, rainAt(q + vec2(0.0, ${E}), t).h - rainAt(q - vec2(0.0, ${E}), t).h) / (2.0 * ${E});
  o = vec4(w.g - fd, w.g);`;
const CURVE = `Water w = rainAt(q, t);
  vec2 gx = (rainAt(q + vec2(${E}, 0.0), t).g - rainAt(q - vec2(${E}, 0.0), t).g) / (2.0 * ${E});
  float gyy = (rainAt(q + vec2(0.0, ${E}), t).g.y - rainAt(q - vec2(0.0, ${E}), t).g.y) / (2.0 * ${E});
  o = vec4(length(w.hess - vec3(gx.x, gyy, gx.y)), length(w.hess), 0.0, 0.0);`;
const slopeMiss = async (ring?: string) => {
  const v = await run(SLOPE, 0.7, 4, ring);
  return rms([...channel(v, 0), ...channel(v, 1)]) / rms([...channel(v, 2), ...channel(v, 3)]);
};

describe("raindrop rings", () => {
  it("their slope is the height's slope, and a slope with the mirrored crest's sign lost is not", async () => {
    const honest = await slopeMiss();
    const broken = GLSL_WATER_RING.replace("vec3(1.0, -1.0, 1.0); // not-colour", "vec3(1.0, 1.0, 1.0); // not-colour");
    expect(broken).not.toBe(GLSL_WATER_RING);
    const fault = await slopeMiss(broken);
    console.log(`rain slope miss: honest ${honest}, fault ${fault}`);
    expect(honest).toBeLessThan(0.02);
    expect(fault).toBeGreaterThan(0.04);
  }, 60_000);

  it("their second derivatives are the slope's", async () => {
    const v = await run(CURVE, 0.7, 4);
    const miss = rms(channel(v, 0)) / rms(channel(v, 1));
    console.log(`rain curve miss: ${miss}`);
    expect(miss).toBeLessThan(0.04);
  }, 60_000);

  it("WATER_RAIN_VAR is the slope variance a layer of rings holds, per axis", async () => {
    const stated = Number(/WATER_RAIN_VAR = ([\d.]+);/.exec(GLSL_WATER_RAIN)![1]);
    const vars: number[] = [];
    for (let k = 0; k < 12; k++) {
      const v = await run("o = vec4(rainAt(q, t).g, 0.0, 0.0);", 0.31 + k * 1.37, 24);
      vars.push(rms(channel(v, 0)) ** 2 / 2, rms(channel(v, 1)) ** 2 / 2); // two layers, each the same slope variance
    }
    const mean = vars.reduce((a, b) => a + b, 0) / vars.length;
    console.log(`rain slope variance per layer per axis: ${mean}`);
    expect(Math.abs(stated / mean - 1)).toBeLessThan(0.1);
  }, 120_000);

  it("they move and never pop: the surface changes over a tenth of a second and barely over a 240th", async () => {
    const H = (dt: string) => `o = vec4(rainAt(q, t + ${dt}).h - rainAt(q, t).h, rainAt(q, t).h, 0.0, 0.0);`;
    const slow = await run(H("0.00417"), 0.7, 8);
    const fast = await run(H("0.1"), 0.7, 8);
    const rel = (v: number[]) => rms(channel(v, 0)) / rms(channel(v, 1));
    console.log(`rain change: 1/240 s ${rel(slow)}, 1/10 s ${rel(fast)}`);
    expect(rel(slow)).toBeLessThan(0.25);
    expect(rel(fast)).toBeGreaterThan(0.5);
  }, 60_000);
});

describe("soft water", () => {
  /** The lamps' pixels in one shot of the page with no rain: their total light, and how many hold a middle tone. */
  const lamps = async (soft: number) => {
    const h = await openPage(`${server.url}/test/pages/water-rain/index.html?rain=0&soft=${soft}`, { dpr: 1, width: 720, height: 450, seed: 1, t: 1 });
    try {
      await h.hook("__paint.setGrain(0)");
      const s = await h.shot();
      const red: number[] = [];
      for (let i = 0; i < s.data.length; i += 4) red.push(s.data[i]!);
      const top = Math.max(...red.filter((_, i) => i % 7 === 0));
      const lit = red.filter((v) => v > 0.25 * top).length;
      return { lit, middle: red.filter((v) => v > 0.25 * top && v < 0.75 * top).length / lit };
    } finally {
      await h.close();
    }
  };
  it("gives a lamp's reflection middle tones; sharp water shows it as one flat tone", async () => {
    const sharp = await lamps(0);
    const soft = await lamps(0.1);
    console.log(`lamp middle tones: sharp ${JSON.stringify(sharp)}, soft ${JSON.stringify(soft)}`);
    expect(sharp.lit).toBeGreaterThan(1000);
    expect(soft.middle).toBeGreaterThan(1.5 * sharp.middle);
  }, 60_000);
});

describe("a touch", () => {
  const SIZE = { w: 720, h: 450 };
  const AT = [600, 100] as const;
  const CAMERA: Camera = { kind: "perspective", eye: [0, -0.75, 0.95], target: [0, 0.02, 0], up: [0, 0, 1], fovY: 44 }; // the page's
  // The ring's outer edge 0.4 s after a press of size 0.3: its radius then, and 3 W (WATER_RING_WIDTH), where its height is
  // e^-9 of its crest. Nothing outside it may change.
  const EDGE = 0.3 * (0.4 / WATER_RING_LIFE) + 3 * 0.15 * 0.3;
  /** How a touch at canvas point AT changes the sharp page at `t`: how many pixels, and how far the farthest is on the water. */
  const change = async (query: string, touch: string, t: number) => {
    const h = await openPage(`${server.url}/test/pages/water-rain/index.html?touch=1&soft=0&${query}`, { dpr: 1, width: SIZE.w, height: SIZE.h, seed: 1, t });
    try {
      await h.hook("__paint.setGrain(0)");
      const programs = () => h.page.evaluate(() => (window as unknown as { compiled: number }).compiled);
      const before = await h.shot();
      const made = await programs();
      await h.page.evaluate((src) => { (window as unknown as { touches: unknown[] }).touches.push(...(0, eval)(src)); }, touch);
      await h.hook(`__paint.setTime(${t})`);
      const after = await h.shot();
      // The changed pixels, each taken back to the water: how far the farthest lies from the pressed point's place there.
      const centre = canvasToSheet(CAMERA, AT, SIZE)!;
      let [n, far] = [0, 0];
      for (let i = 0; i < before.data.length; i += 4)
        if (Math.abs(before.data[i]! - after.data[i]!) > 1) {
          const q = canvasToSheet(CAMERA, [((i / 4) % before.w) + 0.5, Math.floor(i / 4 / before.w) + 0.5], SIZE)!;
          n++;
          far = Math.max(far, Math.hypot(q[0] - centre[0], q[1] - centre[1]));
        }
      return { n, far, compiled: (await programs()) - made };
    } finally {
      await h.close();
    }
  };
  const press = (extra = "", through = "camera") => `[{ at: canvasToSheet(${through}, [${AT}], { w: 720, h: 450 }), start: 1, size: 0.3 ${extra} }]`;
  it("rings the water round the pressed point, with rain on or off, and compiles nothing", async () => {
    for (const rain of ["rain=0", "rain=0.6"]) {
      const b = await change(rain, press(), 1.4);
      console.log(`touch, ${rain}: ${JSON.stringify(b)}`);
      expect(b.n).toBeGreaterThan(300);
      expect(b.compiled).toBe(0);
      expect(b.far).toBeLessThan(EDGE);
    }
  }, 120_000);
  it("lands elsewhere when the press is not taken through the camera (the planted fault)", async () => {
    const b = await change("rain=0", press("", "null"), 1.4);
    console.log(`touch, no camera: ${JSON.stringify(b)}, edge ${EDGE}`);
    expect(b.far).toBeGreaterThan(1.2 * EDGE);
  }, 60_000);
  it("draws nothing before its start, after its life, or with a bad number", async () => {
    expect((await change("rain=0", press(), 0.9)).n).toBe(0);
    expect((await change("rain=0", press(), 2.2)).n).toBe(0);
    expect((await change("rain=0", press(", strength: NaN"), 1.4)).n).toBe(0);
  }, 120_000);
});
