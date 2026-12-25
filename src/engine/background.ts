// Shaders built beside the page (paint.ts `prepare`).
//
// Why a worker. Building a program on the page's own context holds the page, also when nobody asks how it went: Safari runs
// the GL of every context in one queue, so the next call that needs an answer (a uniform's place, a framebuffer's status,
// even "are you done?" by KHR_parallel_shader_compile) waits for all of it. A worker can wait instead. What it builds is
// kept by the browser under the program's text and the format it draws into, for every context, so the page's own build of
// the same text then takes a few milliseconds. The part made at a program's first draw is kept too, so the worker draws each
// one once, into the formats the kit draws most programs into (a rest image or a reaction-diffusion plate has one of its own).
//
// Why turns. While the worker builds, a GL call on the page still waits for the program at hand. So the worker's builds and
// the page's own steps take turns in one line, one step to a task: painters asked for together are all made first, then all
// their programs are built, and only then does the first of them come back to the page and start to draw.
import type { Deferred } from "./gl.ts";

let line: Promise<unknown> = Promise.resolve();
/** Runs `step` in a task of its own when every step before it is done. */
export function inTurn<T>(step: () => T | Promise<T>): Promise<T> {
  const mine = line.then(() => new Promise((next) => setTimeout(next))).then(step);
  line = mine.catch(() => {});
  return mine;
}

/** The worker: builds the program it is sent, draws it once per format (the default framebuffer, RGBA8, RGBA16F), and answers whether its context still lives. */
const WORKER = /* js */ `
let gl, into;
const open = () => {
  gl = new OffscreenCanvas(4, 4).getContext("webgl2", { alpha: false, antialias: false, depth: false, premultipliedAlpha: false });
  if (!gl) throw new Error("no WebGL2 in a worker");
  const float = gl.getExtension("EXT_color_buffer_float");
  const target = (format) => {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, 4, 4);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return fb;
  };
  into = [null, target(gl.RGBA8), ...(float ? [target(gl.RGBA16F)] : [])];
  gl.bindVertexArray(gl.createVertexArray());
};
onmessage = ({ data: [vertex, fragment] }) => {
  if (!gl) open();
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (gl.getProgramParameter(p, gl.LINK_STATUS)) {
    gl.useProgram(p);
    for (const fb of into) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // any answer means the draws before it are through
    gl.getError();
    gl.useProgram(null);
  }
  gl.deleteProgram(p);
  postMessage(!gl.isContextLost());
};`;

/** The worker goes this long after its last program, ms: it holds one of the page's few WebGL contexts. */
const IDLE_MS = 2000;
let worker: Worker | null = null;
let idle: ReturnType<typeof setTimeout> | undefined;
/** A worker that has not answered for this long, ms, is given up. The slowest program took an iPhone well under a second. */
const LIMIT_MS = 10_000;
/** The page cannot have the worker (no OffscreenCanvas, no WebGL2 in it, a policy that refuses it, a lost context, or no answer): it builds alone from here on. */
let alone = false;
/** What the browser already keeps. */
const kept = new Set<string>();

const close = () => {
  worker?.terminate();
  worker = null;
};

/** Has the worker build `d`, unless it did before. Resolves in any case: with no worker, the page's own build does all of it. */
export async function buildBeside(d: Deferred): Promise<void> {
  const key = d.vertex + d.fragment;
  if (alone || kept.has(key)) return;
  clearTimeout(idle);
  try {
    if (!worker) {
      const url = URL.createObjectURL(new Blob([WORKER], { type: "text/javascript" }));
      worker = new Worker(url);
      URL.revokeObjectURL(url);
    }
    const w = worker;
    let limit: ReturnType<typeof setTimeout> | undefined;
    await new Promise<void>((ok, fail) => {
      limit = setTimeout(() => fail(new Error("no answer")), LIMIT_MS);
      w.onmessage = (e) => (e.data ? ok() : fail(new Error("context lost")));
      w.onerror = (e) => {
        e.preventDefault();
        fail(new Error(e.message));
      };
      w.postMessage([d.vertex, d.fragment]);
    }).finally(() => clearTimeout(limit));
    kept.add(key);
    idle = setTimeout(close, IDLE_MS);
  } catch {
    alone = true;
    close();
  }
}
