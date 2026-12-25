// `prepare(host, opts, d)`: a host painter whose shaders are built beside the page (src/engine/paint.ts `prepare`).
//   (a) the worker has built every program before the page asks for one of its own, the page builds one to a task, and the
//       first draw builds nothing more: building on the page first, or in the draw, is what holds a page still on a first
//       visit. Painters asked for together are all built before the first of them comes back;
//   (b) the first frame is the one `paint` and `draw` give, to the pixel, and the host's GL state is as it was;
//   (c) a shader that does not compile rejects with the error `paint` and `draw` throw, and leaves no program behind; a
//       broken program that painters share is refused each time, never drawn with;
//   (w) the worker links every program and draws it into three formats with no GL error;
//   (d) where the page may have no worker, or the worker fails, loses its context or falls silent partway, it still resolves, one page build to a task, and draws the same frame;
//   (e) a context that is lost while the shaders build resolves, and a refused camera or gl rejects before any GL.
// The planted fault host-prepare-waits (paint.ts) must fail (a).
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/host/prepare.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cameraMatrices } from "../../../src/engine/camera.ts";
import { closeBrowsers, openPage, type PageHandle } from "../../../src/checks/harness.ts";
import { serveRoot } from "../../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const W = 160;
const H = 100;
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

const withPage = async <T>(fn: (h: PageHandle) => Promise<T>, folder = "test/pages/host"): Promise<T> => {
  const h = await openPage(`${server.url}/${folder}/index.html`, { dpr: 1, width: W, height: H });
  try {
    await h.page.waitForFunction("window.T?.ready === true");
    const r = await fn(h);
    expect(h.errors).toEqual([]);
    return r;
  } finally {
    await h.close();
  }
};

// The page's helpers (host.js, scenes.js, paint, prepare) as `window.T`, untyped in the test.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const CAMERA = {
  eye: [0, -1.1, 1.2],
  invViewProj: cameraMatrices({ kind: "perspective", eye: [0, -1.1, 1.2], target: [0, 0, 0], up: [0, 0, 1], fovY: 40, near: 0.1, far: 20 } as Any, W / H).invViewProj,
  model: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
};
/** Every kit part that builds programs of its own: fields (shape, burn, water, text, halftone, reaction-diffusion), the sheet, the camera's derived images, both outputs. */
const SCENES: [name: string, camera: boolean, float: boolean][] = [
  ["timeline", false, false],
  ["timeline", true, true],
  ["printed", false, true],
  ["grown", false, true],
  ["halftone", false, false],
  ["boxedText", false, false],
  ["water", true, false],
  ["cloth", true, true],
  ["burn", false, false],
  ["burn", true, false],
  // a field that keeps state beside the page's words: the words' own observers must not start it over before the first draw
  ["grownText", false, false],
];

/** Prepares `scene` and draws it once with every build call logged, then draws the same frame through `paint`. */
const run = (h: PageHandle, [scene, camera, float]: (typeof SCENES)[number], worker = true) =>
  h.page.evaluate(
    async ({ W, H, scene, cam, float, worker }) => {
      const T = (window as Any).T;
      const call = () => (scene === "water" ? T.scenes.water(W, H) : /Text$/.test(scene) ? T.scenes[scene]({ left: 0, top: 0, width: W, height: H }) : T.scenes[scene]());
      const d = cam ? { camera: cam } : undefined;
      const place = () => T.scenes.placed("div", { left: 0, top: 0, width: W, height: H });
      const make = () => {
        const { gl } = T.createContext(W, H);
        const target = T.createTarget(gl, W, H, float);
        target.clear([0, 0, 0, 0]);
        const el = place();
        return { gl, target, host: T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }, { surface: () => el.getBoundingClientRect(), pointerElement: el }) };
      };
      if (/Text$/.test(scene)) {
        call();
        await document.fonts.ready;
      }
      const a = make();
      const { gl } = a;
      if (!worker) (window as Any).Worker = class { constructor() { throw new Error("refused"); } };
      const log = { beside: 0, unasked: 0, tasks: new Set<number>(), links: 0, late: 0, frames: 0 };
      const sent = new Set<string>();
      const post = Worker.prototype.postMessage;
      if (worker) Worker.prototype.postMessage = function (this: Worker, m: Any) {
        this.addEventListener("message", () => (log.beside++, sent.add(m[1])), { once: true });
        return (post as Any).call(this, m);
      };
      let drawing = false;
      let task = 0;
      const chan = new MessageChannel();
      const next = () => chan.port2.postMessage(0);
      chan.port1.onmessage = () => (task++, next());
      next();
      const { linkProgram, shaderSource, drawArrays } = gl;
      gl.shaderSource = (sh: WebGLShader, text: string) => {
        if (gl.getShaderParameter(sh, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER && !sent.has(text)) log.unasked++;
        shaderSource.call(gl, sh, text);
      };
      gl.linkProgram = (p: WebGLProgram) => (log.links++, log.tasks.add(task), drawing && log.late++, linkProgram.call(gl, p));
      gl.drawArrays = (...x: number[]) => (drawing || log.frames++, drawArrays.apply(gl, x));
      const names = new Map();
      const before = JSON.stringify(T.readState(gl, names));
      const p = await T.prepare(a.host, call(), d);
      // the words' observers report after this
      await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok)));
      const after = JSON.stringify(T.readState(gl, names));
      drawing = true;
      p.draw(0.5, d);
      const compiles = (window as Any).__paint.stats?.compiles;
      const got = a.target.read();
      p.dispose();
      chan.port1.close();
      const b = make();
      const q = T.paint(b.host, call());
      q.draw(0.5, d);
      const want = b.target.read();
      q.dispose();
      return { ...log, tasks: log.tasks.size, state: before === after, compiles, diff: T.diff(got, want) as { count: number; max: number }, lit: want.some((v: number, i: number) => i % 4 !== 3 && v > 0) };
    },
    { W, H, scene, cam: camera ? CAMERA : null, float, worker },
  );

describe("prepare: a host painter built beside the page", () => {
  it.each(SCENES)("(a, b) %s (camera %s, float %s): all built beside the page first, no build in the draw, the same frame", async (...scene) => {
    const r = await withPage((h) => run(h, scene));
    console.log(`PREPARE ${scene.join(" ")}: ${JSON.stringify(r)}`);
    expect(r.links).toBeGreaterThan(4);
    expect(r.beside).toBe(r.links);
    expect(r.unasked).toBe(0);
    expect(r.tasks).toBe(r.links);
    expect(r.late).toBe(0);
    expect(r.frames).toBe(0);
    expect(r.state).toBe(true);
    expect(r.lit).toBe(true);
    expect(r.diff.count).toBe(0);
  });

  it("(a) painters asked for together are all built before the first comes back, also on one context", async () => {
    const order = await withPage((h) =>
      h.page.evaluate(
        async ({ W, H }) => {
          const T = (window as Any).T;
          const log: string[] = [];
          const post = Worker.prototype.postMessage;
          Worker.prototype.postMessage = function (this: Worker, m: Any) {
            this.addEventListener("message", () => log.push("built"), { once: true });
            return (post as Any).call(this, m);
          };
          const { gl } = T.createContext(W, H);
          const other = T.createContext(W, H).gl;
          const host = (g: Any) => T.hostOn(g, T.createTarget(g, W, H, false), { x: 0, y: 0, w: W, h: H });
          const one = async (g: Any, scene: string) => {
            const p = await T.prepare(host(g), T.scenes[scene]());
            log.push("back");
            p.draw(0.5);
            log.push(`error ${g.getError()}`);
          };
          await Promise.all([one(gl, "timeline"), one(gl, "burn"), one(other, "halftone")]);
          return log;
        },
        { W, H },
      ),
    );
    console.log(`PREPARE together: ${order.join(" ")}`);
    expect(order.filter((x) => x === "built").length).toBeGreaterThan(8);
    expect(order.lastIndexOf("built")).toBeLessThan(order.indexOf("back"));
    expect(order.filter((x) => x === "error 0")).toHaveLength(3);
  });

  it("(c) a broken program that painters share is refused every time", async () => {
    const said = await withPage((h) =>
      h.page.evaluate(
        async ({ W, H }) => {
          const T = (window as Any).T;
          const { gl } = T.createContext(W, H);
          const { shaderSource } = gl;
          let first = true;
          // the first fragment shader a painter makes is the sheet's, which its context keeps
          gl.shaderSource = (s: WebGLShader, text: string) => {
            const bad = first && gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER;
            if (bad) first = false;
            shaderSource.call(gl, s, bad ? "broken" : text);
          };
          const host = T.hostOn(gl, T.createTarget(gl, W, H, false), { x: 0, y: 0, w: W, h: H });
          const go = () => T.prepare(host, T.scenes.timeline()).then(() => "painter", (e: Error) => e.message.split("\n")[0]);
          return [await go(), await go()];
        },
        { W, H },
      ),
    );
    expect(said).toEqual(Array(2).fill("paint-kit: fragment shader failed to compile:"));
  });

  it("(c) a shader that does not compile rejects with paint's own error, and every program is given back", async () => {
    const r = await withPage((h) =>
      h.page.evaluate(
        async ({ W, H }) => {
          const T = (window as Any).T;
          const make = () => {
            const { gl } = T.createContext(W, H);
            return { gl, host: T.hostOn(gl, T.createTarget(gl, W, H, false), { x: 0, y: 0, w: W, h: H }) };
          };
          const said = async (fn: () => unknown) => {
            try {
              await fn();
              return "nothing";
            } catch (e) {
              return (e as Error).message;
            }
          };
          const a = make();
          const made: WebGLProgram[] = [];
          const { createProgram } = a.gl;
          a.gl.createProgram = () => (made.push(createProgram.call(a.gl)), made.at(-1));
          const prepared = await said(() => T.prepare(a.host, T.scenes.broken()));
          const kept = made.filter((p) => a.gl.isProgram(p)).length;
          // the sheet's programs belong to the context, and the next painter on it uses them
          const again = await said(async () => (await T.prepare(a.host, T.scenes.timeline())).draw(0.5));
          const b = make();
          const painted = await said(() => T.paint(b.host, T.scenes.broken()).draw(0));
          return { prepared, painted, made: made.length, kept, again };
        },
        { W, H },
      ),
    );
    console.log(`PREPARE c: ${JSON.stringify({ ...r, prepared: r.prepared.slice(0, 160), painted: "" })}`);
    expect(r.prepared).toMatch(/^paint-kit: fragment shader failed to compile:\n[\s\S]*nothing/);
    expect(r.prepared).toBe(r.painted);
    expect(r.kept).toBe(3);
    expect(r.again).toBe("nothing");
  });

  it("(d) where the page may have no worker it builds one to a task, and draws the same frame", async () => {
    const r = await withPage((h) => run(h, ["burn", true, false], false));
    console.log(`PREPARE d: ${JSON.stringify(r)}`);
    expect(r.beside).toBe(0);
    expect(r.tasks).toBe(r.links);
    expect(r.late).toBe(0);
    expect(r.diff.count).toBe(0);
  });

  /** Runs `prepare` with `code` put before the worker's own, and counts what the worker did. */
  const inWorker = (h: PageHandle, code: string) =>
    h.page.evaluate(
      async ({ W, H, code }) => {
        const T = (window as Any).T;
        const make = URL.createObjectURL.bind(URL);
        URL.createObjectURL = (b: Any) => make(new Blob([code, b], { type: "text/javascript" }));
        const seen: Any[] = [];
        new BroadcastChannel("worker").onmessage = (e) => seen.push(e.data);
        let links = 0;
        const go = async () => {
          const { gl } = T.createContext(W, H);
          const target = T.createTarget(gl, W, H, false);
          const { linkProgram } = gl;
          gl.linkProgram = (p: WebGLProgram) => (links++, linkProgram.call(gl, p));
          return { gl, target, host: T.hostOn(gl, target, { x: 0, y: 0, w: W, h: H }) };
        };
        const a = await go();
        const p = await T.prepare(a.host, T.scenes.timeline());
        p.draw(0.5);
        const got = a.target.read();
        const programs = links;
        const b = await go();
        T.paint(b.host, T.scenes.timeline()).draw(0.5);
        await new Promise((r) => setTimeout(r, 200));
        return { seen, programs, diff: T.diff(got, b.target.read()).count as number };
      },
      { W, H, code },
    );

  it("(w) the worker links every program and draws it into three formats, with no GL error", async () => {
    const r = await withPage((h) =>
      inWorker(
        h,
        `{ const say = new BroadcastChannel("worker"), P = WebGL2RenderingContext.prototype, { getProgramParameter, drawArrays, getError } = P;
        P.getProgramParameter = function (p, k) { const v = getProgramParameter.call(this, p, k); if (k === this.LINK_STATUS) say.postMessage(["linked", v]); return v; };
        P.drawArrays = function (...x) { const fb = this.getParameter(this.FRAMEBUFFER_BINDING), whole = this.checkFramebufferStatus(this.FRAMEBUFFER) === this.FRAMEBUFFER_COMPLETE; drawArrays.apply(this, x); say.postMessage(["drawn", whole, getError.call(this)]); }; }\n`,
      ),
    );
    const linked = r.seen.filter((x) => x[0] === "linked");
    expect(linked).toEqual(Array(r.programs).fill(["linked", true]));
    expect(r.seen.filter((x) => x[0] === "drawn")).toEqual(Array(3 * r.programs).fill(["drawn", true, 0]));
    expect(r.diff).toBe(0);
  });

  const THIRD = (then: string) => `{ let n = 0; addEventListener("message", (e) => { if (++n === 3) { ${then} } }); }\n`;
  it.each([
    ["throws", THIRD('e.stopImmediatePropagation(); throw new Error("no");')],
    ["falls silent", THIRD("e.stopImmediatePropagation();")],
    ["loses its context", THIRD('gl.getExtension("WEBGL_lose_context").loseContext();')],
  ])("(d) a worker that %s at its third program: the page builds the rest and draws the same frame", async (_, code) => {
    const r = await withPage((h) => inWorker(h, code));
    expect(r.programs).toBeGreaterThan(4);
    expect(r.diff).toBe(0);
  });

  it("(e) a context lost meanwhile resolves; a bad gl and a bad camera reject before any GL", async () => {
    const r = await withPage((h) =>
      h.page.evaluate(
        async ({ W, H, cam }) => {
          const T = (window as Any).T;
          const { gl } = T.createContext(W, H);
          const host = T.hostOn(gl, T.createTarget(gl, W, H, false), { x: 0, y: 0, w: W, h: H });
          const said = (p: Promise<Any>) => p.then(() => "painter", (e: Error) => e.message);
          let links = 0;
          const { linkProgram } = gl;
          gl.linkProgram = (p: WebGLProgram) => (links++, linkProgram.call(gl, p));
          const noGl = await said(T.prepare({ ...host, gl: {} }, T.scenes.timeline()));
          const badCamera = await said(T.prepare(host, T.scenes.timeline(), { camera: { ...cam, eye: [NaN, 0, 1] } }));
          const early = links;
          const wait = said(T.prepare(host, T.scenes.timeline()));
          gl.getExtension("WEBGL_lose_context").loseContext();
          return { noGl, badCamera, early, lost: await wait };
        },
        { W, H, cam: CAMERA },
      ),
    );
    console.log(`PREPARE e: ${JSON.stringify(r)}`);
    expect(r.noGl).toBe("paint-kit: PaintHost.gl must be a WebGL2 context");
    expect(r.badCamera).toMatch(/^paint-kit: .*eye/);
    expect(r.early).toBe(0);
    expect(r.lost).toBe("painter");
  });

  it("host-prepare-waits fails (a)", async () => {
    const r = await withPage((h) => run(h, SCENES[0]!), "test/faults/host-prepare-waits");
    console.log(`PREPARE fault: ${JSON.stringify(r)}`);
    expect(r.unasked).toBeGreaterThan(0);
  });
});
