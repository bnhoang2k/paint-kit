// A painter's life outside the happy path: a paint that fails, a `set` that is refused, a call after `dispose`, a lost
// context, and what a page finds when the painter has gone. Each row makes its own painter on test/pages/lifecycle.
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle } from "../../src/checks/harness.ts";
import { serveRoot } from "../../src/checks/serve.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
let h: PageHandle;
beforeAll(async () => {
  server = await serveRoot(ROOT);
  h = await openPage(`${server.url}/test/pages/lifecycle/index.html`, { dpr: 1, width: 800, height: 600, t: 1 });
});
afterEach(async () => {
  await h.hook("(() => { T.painter?.dispose(); T.painter = null; for (const el of document.querySelectorAll('.stage')) el.remove(); document.documentElement.removeAttribute('style'); })()");
});
afterAll(async () => {
  await h?.close();
  await server?.close();
  await closeBrowsers();
});

/** Runs `body` in the page as an async function and gives what it returns. */
const run = <T>(body: string) => h.hook<T>(`(async () => { ${body} })()`);
const settle = "await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));";
type Live = { Texture: number; Framebuffer: number; listeners: number };

describe("a paint that fails leaves nothing behind", () => {
  // The commonest mistake on a page: a colour token that is not set.
  const cases: [string, string, RegExp][] = [
    ["a colour token the page does not set", "{ palette: T.palette('--missing') }", /--missing/],
    ["a field that refuses to start", "{ fields: [T.kit.fields.text(), T.broken] }", /refuses to start/],
  ];
  for (const [what, opts, message] of cases)
    it(what, async () => {
      const r = await run<{ message: string; before: Live; after: Live; hook: boolean }>(
        `const c = T.stage('<p class="words" data-paint-ink>Words</p>').querySelector("canvas"); const before = { ...live };
         const message = T.refused(() => T.paint(c, ${opts})); return { message, before, after: { ...live }, hook: window.__paint !== undefined };`,
      );
      expect(r.message).toMatch(message);
      expect(r.after).toEqual(r.before);
      expect(r.hook, "no test hook of a painter that is not there").toBe(false);
    });

  it("a painter that is disposed gives back all it made", async () => {
    const r = await run<{ before: Live; during: Live; after: Live }>(
      `const c = T.stage('<p class="words" data-paint-ink>Words</p>').querySelector("canvas"); const before = { ...live };
       T.paint(c, { fields: [T.kit.fields.sheet({}), T.kit.fields.text()] }); const during = { ...live }; T.painter.dispose(); return { before, during, after: { ...live } };`,
    );
    expect(r.during.Texture).toBeGreaterThan(r.before.Texture);
    expect(r.after).toEqual(r.before);
  });
});

describe("a set that is refused", () => {
  const cases: [string, string, RegExp][] = [
    ["a field that refuses to start", "{ fields: [T.broken] }", /refuses to start/],
    ["a palette with a token that is not set", "{ palette: T.palette('--missing') }", /--missing/],
    ["a material with an option left out", "{ materials: [T.kit.materials.sheen({})] }", /sheen material's "rough" is NaN/],
    ["a light with a level that is not a number", "{ lights: [T.kit.lights.ambient(NaN)] }", /ambient light's level is NaN/],
  ];
  for (const [what, opts, message] of cases)
    it(`leaves the painter drawing as it was: ${what}`, async () => {
      const r = await run<{ message: string; same: boolean; goes: boolean }>(
        `T.paint(T.stage().querySelector("canvas")); const shot = () => __paint.stats().p50 + " " + Array.from(new Uint8Array(__paint.linear(0, 0, 40, 40).data.buffer)).join();
         const was = shot(); const message = T.refused(() => T.painter.set(${opts})); const same = shot() === was;
         T.painter.set({ lights: [T.kit.lights.ambient(0.5)] }); return { message, same, goes: shot() !== was };`,
      );
      expect(r.message).toMatch(message);
      expect(r.same, "the picture after the refusal").toBe(true);
      expect(r.goes, "a good set still works").toBe(true);
    });
});

describe("a set that is refused under reduced motion", () => {
  it("rests on the settled frame again: the fields it starts again are stepped to it", async () => {
    const still = await openPage(`${server.url}/test/pages/lifecycle/index.html`, { dpr: 1, width: 400, height: 300, reduced: true });
    try {
      // A field that holds after 30 ticks and counts the ticks each start of it was given.
      const r = await still.hook<{ first: number[]; again: number[]; message: string }>(
        `(async () => { const ticks = []; const sheet = T.kit.fields.sheet({});
         const grows = { ...sheet, init(gl, ctx) { const rt = sheet.init(gl, ctx); const i = ticks.push(0) - 1; return { ...rt, stateful: true, settleTicks: 30, settled: () => ticks[i] >= 30, draw: (s, t, dt) => ((ticks[i] += dt > 0 ? 1 : 0), rt.draw(s, t, dt)) }; } };
         T.paint(T.stage().querySelector("canvas"), { fields: [grows] }); ${settle} const first = [...ticks];
         const message = T.refused(() => T.painter.set({ fields: [T.broken] })); ${settle} return { first, again: ticks.slice(first.length).slice(-1), message }; })()`,
      );
      expect(r.message).toMatch(/refuses to start/);
      expect(r.first.at(-1)).toBe(30);
      expect(r.again).toEqual([30]);
    } finally {
      await still.close();
    }
  });
});

describe("after dispose", () => {
  it("a late set does nothing: a page may still have a frame of its own pending", async () => {
    const r = await run<{ before: Live; after: Live; message: string | null }>(
      `T.paint(T.stage().querySelector("canvas")); const p = T.painter; p.dispose(); const before = { ...live };
       const message = T.refused(() => { p.set({ fields: [T.kit.fields.sheet({ warp: 0 })] }); p.set({ lights: [T.kit.lights.ambient(1)] }); p.set({ palette: T.palette() }); });
       return { before, message, after: { ...live } };`,
    );
    expect(r.message).toBeNull();
    expect(r.after).toEqual(r.before);
  });

  it("a page that lost its context looks as it did before the painter", async () => {
    const r = await run<{ during: string[]; after: string[] }>(
      `const el = T.stage(); const c = el.querySelector("canvas"); T.paint(c);
       const look = () => [document.documentElement.dataset.paint ?? "none", c.style.display, el.style.backgroundColor];
       c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext(); await new Promise((r) => setTimeout(r, 50)); const during = look();
       T.painter.dispose(); return { during, after: look() };`,
    );
    expect(r.during[0]).toBe("fallback");
    expect(r.during[1]).toBe("none");
    expect(r.after).toEqual(["none", "", ""]);
  });
});

describe("two painters on one page", () => {
  it("share the look of the fallback: it goes when the last of them does", async () => {
    const r = await run<{ both: string[]; one: string[]; none: string[] }>(
      `const el = T.stage("<canvas></canvas>"); el.style.backgroundColor = "rgb(1, 2, 3)"; const own = [...el.querySelectorAll("canvas")];
       const ps = own.map((c) => T.paint(c)); own.forEach((c) => c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()); await new Promise((r) => setTimeout(r, 50));
       const look = () => [document.documentElement.dataset.paint ?? "none", el.style.backgroundColor === "rgb(1, 2, 3)" ? "the page's" : "the ground"];
       const both = look(); ps[0].dispose(); ps[0].dispose(); const one = look(); ps[1].dispose(); return { both, one, none: look() };`,
    );
    expect(r).toEqual({ both: ["fallback", "the ground"], one: ["fallback", "the ground"], none: ["none", "the page's"] });
  });

  it("ink the same words: neither asks the other for a draw, and the words show again when the last lets go", async () => {
    const r = await run<{ frames: number; one: string; none: string }>(
      `const el = T.stage('<canvas></canvas><p class="words" style="color: rgb(10, 20, 30)" data-paint-ink>Words</p>'); const p = el.querySelector("p");
       const ps = [...el.querySelectorAll("canvas")].map((c) => T.paint(c, { fields: [T.kit.fields.sheet({}), T.kit.fields.text()] }));
       ${settle} ${settle} const f0 = __paint.stats().frames; ${settle} ${settle} const frames = __paint.stats().frames - f0;
       ps[0].dispose(); const one = p.style.color; ps[1].dispose(); return { frames, one, none: p.style.color };`,
    );
    expect(r).toEqual({ frames: 0, one: "transparent", none: "rgb(10, 20, 30)" });
  });
});

describe("a frame with no size yet", () => {
  it("paints though a part's place is a division by 0, and the page puts it right when it has a size", async () => {
    const r = await run<{ hidden: string | null; first: string | null; shown: string | null }>(
      `const f = document.createElement("iframe"); f.style.display = "none"; f.src = location.pathname; const loaded = new Promise((r) => (f.onload = r)); T.stage().append(f); await loaded;
       const W = f.contentWindow; const lamp = () => W.T.kit.lights.lamp({ at: [0.5, 0 / W.innerHeight + 0.2, 0.8], aim: [0.5, 0.5, 0], cone: 30, soft: 8, level: 1, kelvin: 3000 });
       const hidden = W.T.refused(() => W.T.paint(W.T.stage().querySelector("canvas"), { lights: [lamp()] })); f.style.display = "block"; await new Promise((r) => setTimeout(r, 50));
       const first = W.T.refused(() => W.T.painter.set({ detail: 0.4 }));
       const shown = W.T.refused(() => W.T.painter.set({ lights: [lamp()] })); W.T.painter?.dispose(); return { hidden, first, shown };`,
    );
    // `first`: a change of something else, before the lamp is put right, is not refused for the lamp.
    expect(r).toEqual({ hidden: null, first: null, shown: null });
  });
});

describe("one change, one draw", () => {
  it("a palette set through the hook is drawn once, not again when the page's own watcher sees it", async () => {
    const r = await run<{ once: number; later: number }>(
      `T.paint(T.stage().querySelector("canvas")); const f0 = __paint.stats().frames; __paint.setPalette({ "--ground": "rgb(60, 80, 120)" });
       const once = __paint.stats().frames - f0; ${settle} return { once, later: __paint.stats().frames - f0 };`,
    );
    expect(r).toEqual({ once: 1, later: 1 });
  });

  it("a set that names a detail of undefined keeps the detail in force", async () => {
    const r = await run<number>(`T.paint(T.stage().querySelector("canvas"), { detail: 0.9 }); T.painter.set({ detail: undefined, lights: [T.kit.lights.ambient(0.5)] }); return __paint.detail();`);
    expect(r).toBe(0.9);
  });

  it("a read of a few pixels in linear light gives what a read of the whole picture holds there", async () => {
    const r = await run<{ part: number[]; whole: number[] }>(
      `T.paint(T.stage().querySelector("canvas")); const part = __paint.linear(100, 60, 16, 12); const all = __paint.linear(0, 0, 320, 200);
       const whole = []; for (let y = 60; y < 72; y++) for (let x = 100; x < 116; x++) for (let k = 0; k < 4; k++) whole.push(all.data[(y * 320 + x) * 4 + k]);
       return { part: Array.from(part.data), whole };`,
    );
    expect(r.part).toHaveLength(16 * 12 * 4);
    expect(r.part).toEqual(r.whole);
  });
});

describe("a sheet nothing changed is not drawn again", () => {
  // Live frames on a page whose clock runs: the frames go on (a light may move), the fields draw only when a layer would differ.
  const COUNT = `const prep = () => ({ frames: __paint.info().frames, draws: __paint.info().prep.fieldDraws, derives: __paint.info().prep.derives });
    const run = async (n = 12) => { const f0 = __paint.info().frames; while (__paint.info().frames < f0 + n) await new Promise((r) => requestAnimationFrame(r)); };`;
  const DOMES = `T.kit.fields.shape({ writes: ["height", "coverage"], uniforms: U, glsl: "uniform float uDome; vec4 field(vec2 uv, vec2 q) { return vec4(uDome * sin(uv.x * 40.0), 1.0, 0.0, 0.0); }" })`;
  type Prep = { frames: number; draws: number; derives: number };
  let live: PageHandle;
  beforeAll(async () => void (live = await openPage(`${server.url}/test/pages/lifecycle/index.html`, { dpr: 1, width: 400, height: 300 })));
  afterAll(() => live?.close());
  /** Paints `fields` on a live page, lets it run, does `change`, lets it run on: the counts at each step. */
  const watch = (fields: string, change = "", more = "") =>
    live.hook<{ start: Prep; before: Prep; after: Prep; same: boolean }>(
      `(async () => { ${COUNT} const U = { uDome: 0.01 }; const el = T.stage('<p class="words" data-paint-ink>Words</p>'); T.paint(el.querySelector("canvas"), { fields: ${fields} ${more} });
       const look = () => Array.from(new Uint32Array(__paint.linear(0, 0, 320, 200).data.buffer)).join();
       await run(4); const start = prep(); await run(); const before = prep(); const was = look(); ${change} await run(); const after = prep(); const same = look() === was;
       T.painter.dispose(); T.painter = null; el.remove(); return { start, before, after, same }; })()`,
    );

  it.each([
    ["a shape that reads no time", `[${DOMES}]`],
    ["inked words and a printed picture", `[T.kit.fields.halftone({ source: Object.assign(document.createElement("canvas"), { width: 8, height: 8 }), cell: 9 }), T.kit.fields.text()]`],
  ])("%s", async (_, fields) => {
    const r = await watch(fields);
    expect(r.before.frames - r.start.frames).toBeGreaterThanOrEqual(12);
    expect(r.before.draws).toBe(r.start.draws);
  });

  it("nor is what a camera reads of it", async () => {
    const camera = `, camera: { kind: "perspective", eye: [0, -1, 1.6], target: [0, 0, 0], up: [0, 1, 0], fovY: 45 }`;
    const still = await watch(`[${DOMES}]`, "", camera);
    expect(still.start.derives).toBeGreaterThanOrEqual(1);
    expect(still.before.derives).toBe(still.start.derives);
    const moving = await watch("[T.kit.fields.sheet({ warp: 0.6 })]", "", camera);
    expect(moving.before.derives).toBeGreaterThan(moving.start.derives);
  });

  it.each([
    ["a field that reads the clock", "[T.kit.fields.sheet({ warp: 0.6 })]"],
    ["a cell size that follows the clock", `[T.kit.fields.halftone({ source: Object.assign(document.createElement("canvas"), { width: 8, height: 8 }), cell: (t) => 9 + t })]`],
    ["a page's own field, which says nothing of itself", `[(() => { const f = ${DOMES}; return { ...f, init(gl, c) { const rt = f.init(gl, c); return { draw: rt.draw, resize: rt.resize, dispose: rt.dispose }; } }; })()]`],
    ["a wrapper that spreads a kit field and moves something in a draw of its own", `[(() => { const f = ${DOMES}; return { ...f, init(gl, c) { const rt = f.init(gl, c); return { ...rt, draw(s, t, dt) { U.uDome = 0.02 * t; rt.draw(s, t, dt); } }; } }; })()]`],
  ])("but it is, on every frame, for %s", async (_, fields) => {
    const r = await watch(fields);
    expect(r.before.draws - r.start.draws).toBeGreaterThanOrEqual(r.before.frames - r.start.frames);
  });

  // A `frame` that steps something would run at twice its speed if both the question and the draw called it, and a rest
  // pass and a main pass that each called it would not agree. `n` counts the calls, `UP` draws what the function gives.
  const UP = (more: string, gives = "0.01") => `T.kit.fields.shape({ ${more}, frame: () => (n++, { uUp: ${gives} }), glsl: "uniform float uUp; vec4 field(vec2 uv, vec2 q) { return vec4(uUp, 1.0, 0.0, 0.0); } vec2 fieldRest(vec2 uv, vec2 q) { return uv + uUp; }" })`;
  it.each([
    ["when it draws nothing", `[${UP('writes: ["height"]')}]`],
    ["when it draws", `[${UP('writes: ["height"]', "n * 0.0001")}]`],
    ["when only the field after it draws", `[${UP('writes: ["height"]')}, T.kit.fields.sheet({ warp: 0.6 })]`],
    ["when only the field before it draws", `[T.kit.fields.sheet({ warp: 0.6 }), ${UP('writes: ["height"]')}]`],
    ["for a rest pass and a main pass", `[${UP('writes: ["height", "rest"]', "Math.min(0.1, n * 0.0001)")}]`],
    ["for both passes when the field before them draws", `[T.kit.fields.sheet({ warp: 0.6 }), ${UP('writes: ["height", "rest"]')}]`],
    ["for a printed picture's cell", `[T.kit.fields.halftone({ source: Object.assign(document.createElement("canvas"), { width: 8, height: 8 }), cell: () => (n++, 9) }), T.kit.fields.sheet({ warp: 0.6 })]`],
  ])("and a page's own function is called once a frame %s", async (_, fields) => {
    const r = await live.hook<{ frames: number; calls: number }>(
      `(async () => { let n = 0; ${COUNT} const el = T.stage(); T.paint(el.querySelector("canvas"), { fields: ${fields} }); await run(3);
       const f0 = __paint.info().frames, c0 = n; await run(); const r = { frames: __paint.info().frames - f0, calls: n - c0 }; T.painter.dispose(); T.painter = null; el.remove(); return r; })()`,
    );
    expect(r.calls).toBe(r.frames);
  });

  it("on a frozen page too: both passes of a jump to another time take one answer", async () => {
    const calls = await run<number[]>(`let n = 0; T.paint(T.stage().querySelector("canvas"), { fields: ${`[${UP('writes: ["height", "rest"]')}]`} }); const at = (t) => { const n0 = n; __paint.setTime(t); return n - n0; }; return [at(4), at(2)];`);
    expect(calls, "calls for a step forward, and for one back").toEqual([1, 1]);
  });

  it("and two fields whose functions fill one object of the page each draw their own numbers", async () => {
    const height = await run<number>(
      `const mine = {}; const up = (v) => T.kit.fields.shape({ writes: ["height"], frame: () => ((mine.uUp = v), (mine.uList ??= [0, 0]).fill(v), mine), glsl: "uniform float uUp; uniform vec2 uList; vec4 field(vec2 uv, vec2 q) { return vec4(uUp + uList.y); }" });
       T.paint(T.stage().querySelector("canvas"), { fields: [up(0.01), up(0.03)] }); return __paint.sheetRegion(0, 0, 4, 4).height[0];`,
    );
    expect(height).toBeCloseTo(0.08, 3);
  });

  it("nor does it stop for a function that writes into the field's own uniforms", async () => {
    const r = await live.hook<{ frames: number; draws: number }>(
      `(async () => { ${COUNT} const U = { uUp: 0 }; const el = T.stage(); T.paint(el.querySelector("canvas"), { fields: [T.kit.fields.shape({ writes: ["height"], uniforms: U, frame: (t) => ((U.uUp = 0.01 * t), {}), glsl: "uniform float uUp; vec4 field(vec2 uv, vec2 q) { return vec4(uUp); }" })] });
       await run(3); const a = prep(); await run(); const b = prep(); T.painter.dispose(); T.painter = null; el.remove(); return { frames: b.frames - a.frames, draws: b.draws - a.draws }; })()`,
    );
    expect(r.draws).toBeGreaterThanOrEqual(r.frames);
  });

  it.each([
    ["the page writes a number into the field's uniforms", `[${DOMES}]`, "U.uDome = 0.03;"],
    ["the words change", "[T.kit.fields.sheet({ warp: 0 }), T.kit.fields.text()].slice(1)", "el.querySelector('p').firstChild.data = 'i';"],
    ["a field asks for it", `[(() => { const f = ${DOMES}; return { ...f, init(gl, c) { window.ask = () => c.invalidate(); return f.init(gl, c); } }; })()]`, "ask();"],
    ["the detail dial turns", `[${DOMES}]`, "__paint.setDetail(0.9);"],
    ["the canvas gets another size", `[${DOMES}]`, "el.style.width = '300px';"],
    ["the page sets another field", `[${DOMES}]`, `T.painter.set({ fields: [T.kit.fields.shape({ writes: ["height"], glsl: "vec4 field(vec2 uv, vec2 q) { return vec4(0.02 * uv.y); }" })] });`],
  ])("and it is once when %s", async (what, fields, change) => {
    const r = await watch(fields, change);
    const drawn = r.after.draws - r.before.draws;
    expect(drawn).toBeGreaterThanOrEqual(1);
    expect(drawn, "draws, over twelve frames").toBeLessThanOrEqual(3);
    if (!/asks|dial|size/.test(what)) expect(r.same, "the picture after it").toBe(false);
  });
});

describe("a field's shaders are compiled once", () => {
  type Built = { first: number; again: number; two: number };
  it("a field made again, and a second one like it, compile nothing", async () => {
    const r = await run<Built>(
      `const dots = (cell) => T.kit.fields.halftone({ source: Object.assign(document.createElement("canvas"), { width: 8, height: 8 }), cell });
       const c0 = compiled; T.paint(T.stage().querySelector("canvas"), { fields: [dots(9)] }); const first = compiled - c0;
       const c1 = compiled; T.painter.set({ seed: 2 }); T.painter.set({ fields: [dots(12)] }); const again = compiled - c1;
       const c2 = compiled; T.painter.set({ fields: [dots(9), dots(20)] }); return { first, again, two: compiled - c2 };`,
    );
    expect(r.first).toBeGreaterThan(0);
    expect(r.again).toBe(0);
    expect(r.two).toBe(0);
  });

  // Every type a page can set: a number for a float or a bool, a list for a vector of either.
  it.each([["float", 1], ["vec2", 2], ["vec3", 3], ["vec4", 4], ["bool", 1], ["bvec2", 2], ["bvec3", 3], ["bvec4", 4]] as const)("a %s one field sets does not reach another with the same shader", async (type, n) => {
    const last = n === 1 ? "uUp" : `uUp.${"xyzw"[n - 1]}`;
    const r = await run<{ alone: number[]; beside: number[] }>(
      `const up = (more) => T.kit.fields.shape({ writes: ["height"], ...more, glsl: "uniform ${type} uUp; vec4 field(vec2 uv, vec2 q) { return vec4(0.05 * float(${last})); }" });
       const height = () => __paint.sheetRegion(0, 0, 4, 4).height.slice(0, 4); const on = { uniforms: { uUp: ${n === 1 ? "1" : `Array(${n}).fill(1)`} } };
       T.paint(T.stage().querySelector("canvas"), { fields: [up(on)] }); const alone = height();
       T.painter.set({ fields: [up(on), up()] }); return { alone, beside: height() };`,
    );
    expect(r.alone[0]).toBeCloseTo(0.05, 3);
    expect(r.beside).toEqual(r.alone);
  });

  it("a list one field sets longer than the next leaves nothing of itself behind", async () => {
    const r = await run<{ long: number; short: number; beside: number }>(
      `const sum = (n) => T.kit.fields.shape({ writes: ["height"], uniforms: { uPts: Array(n).fill(0.01) }, glsl: "uniform float uPts[8]; vec4 field(vec2 uv, vec2 q) { float s = 0.0; for (int i = 0; i < 8; i++) s += uPts[i]; return vec4(s); }" });
       const height = () => __paint.sheetRegion(0, 0, 4, 4).height[0];
       T.paint(T.stage().querySelector("canvas"), { fields: [sum(8)] }); const long = height(); T.painter.set({ fields: [sum(5)] }); const short = height();
       T.painter.set({ fields: [sum(8), sum(5)] }); return { long, short, beside: height() };`,
    );
    expect(r.long).toBeCloseTo(0.08, 3);
    expect(r.short).toBeCloseTo(0.05, 3);
    expect(r.beside).toBeCloseTo(0.13, 3);
  });

  it("nor does a uniform a field sets only now and then, which keeps its value in the field that set it", async () => {
    const r = await run<{ off: number; on: number; kept: number; next: number }>(
      `let on = false; const now = () => T.kit.fields.shape({ writes: ["height"], frame: () => (on ? { uUp: 0.05 } : {}), glsl: "uniform float uUp; vec4 field(vec2 uv, vec2 q) { return vec4(uUp); }" });
       const height = () => (__paint.setTime(window.at = (window.at ?? 1) + 1), __paint.sheetRegion(0, 0, 4, 4).height[0]);
       T.paint(T.stage().querySelector("canvas"), { fields: [now()] }); const off = height(); on = true; const lit = height(); on = false; const kept = height();
       T.painter.set({ fields: [now()] }); return { off, on: lit, kept, next: height() };`,
    );
    expect(r.off).toBe(0);
    expect(r.on).toBeCloseTo(0.05, 3);
    expect(r.kept, "GL keeps a uniform until it is set again").toBeCloseTo(0.05, 3);
    expect(r.next).toBe(0);
  });

  it("nor does a list that grows on every draw compile anything", async () => {
    const r = await run<{ more: number; sum: number }>(
      `const pts = [0.001]; T.paint(T.stage().querySelector("canvas"), { fields: [T.kit.fields.shape({ writes: ["height"], uniforms: { uPts: pts }, glsl: "uniform float uPts[8]; vec4 field(vec2 uv, vec2 q) { float s = 0.0; for (int i = 0; i < 8; i++) s += uPts[i]; return vec4(s); }" })] });
       const c0 = compiled; for (let k = 2; k <= 8; k++) { pts.push(0.001); __paint.setTime(k); } return { more: compiled - c0, sum: __paint.sheetRegion(0, 0, 4, 4).height[0] };`,
    );
    expect(r.more).toBe(0);
    expect(r.sum).toBeCloseTo(0.008, 4);
  });

  it("and every one of them goes with the painter, however many fields it had", async () => {
    const r = await run<{ before: number; during: number; after: number }>(
      `const el = T.stage(); const c = el.querySelector("canvas"); T.paint(c); T.painter.dispose(); const before = programs.Program;
       const one = (k) => T.kit.fields.shape({ writes: ["height"], glsl: "vec4 field(vec2 uv, vec2 q) { return vec4(" + k + ".0 * 0.001); }" });
       T.paint(c, { fields: [one(0)] }); for (let k = 1; k <= 20; k++) T.painter.set({ fields: [one(k)] }); const during = programs.Program; T.painter.dispose(); return { before, during, after: programs.Program };`,
    );
    expect(r.during - r.before, "programs kept for twenty fields that came and went").toBeLessThan(20);
    expect(r.after).toBe(r.before);
  });
});

describe("inked words follow the page", () => {
  // Each change leaves the element's box as it was, so no resize is seen. The first `settle` lets the resize observer
  // report the box it starts with, which lays the words out once more.
  const INK = "const ink = () => __paint.sheetRegion(0, 0, 320, 100).ink.reduce((a, b) => a + b, 0);";
  const words = '<p class="words" data-paint-ink>Words</p>';
  const cases: [string, string, string][] = [
    ["other words in the same box", words, "el.querySelector('p').firstChild.data = 'i';"],
    ["a class that makes them light", `<style>.thin { font-weight: 400 !important; }</style>${words}`, "el.querySelector('p').classList.add('thin');"],
    ["a move by an inline style", words, "el.querySelector('p').style.transform = 'translateY(300px)';"],
    ["a scroll of an element inside the page", '<div class="scroller"><p data-paint-ink>Words</p></div>', "el.querySelector('.scroller').scrollTop = 60;"],
  ];
  for (const [what, html, change] of cases)
    it(what, async () => {
      const r = await run<{ before: number; after: number; colour: string }>(
        `const el = T.stage(${JSON.stringify(html)}); T.paint(el.querySelector("canvas"), { fields: [T.kit.fields.sheet({}), T.kit.fields.text()] }); ${INK}
         ${settle} const before = ink(); ${change} ${settle} const after = ink(); return { before, after, colour: getComputedStyle(el.querySelector("[data-paint-ink]")).color };`,
      );
      expect(r.before, "ink at first").toBeGreaterThan(50);
      expect(Math.abs(r.after - r.before) / r.before, "the ink's share that changed").toBeGreaterThan(0.1);
      expect(r.colour, "the page's own text stays hidden under the ink").toBe("rgba(0, 0, 0, 0)");
    });

  it("a colour the page sets while they are inked is the one they get back", async () => {
    const r = await run<string>(
      `const el = T.stage(${JSON.stringify(words)}); T.paint(el.querySelector("canvas"), { fields: [T.kit.fields.sheet({}), T.kit.fields.text()] });
       el.querySelector("p").style.color = "rgb(10, 20, 30)"; ${settle} T.painter.dispose(); return el.querySelector("p").style.color;`,
    );
    expect(r).toBe("rgb(10, 20, 30)");
  });

  it("a page scroll that moves none of them lays nothing out again", async () => {
    const r = await run<{ frames: number }>(
      `const el = T.stage('<p class="words" style="position: fixed" data-paint-ink>Words</p>'); el.style.position = "fixed"; document.body.insertAdjacentHTML("beforeend", '<div class="stage" style="height: 3000px"></div>');
       T.paint(el.querySelector("canvas"), { fields: [T.kit.fields.sheet({}), T.kit.fields.text()] }); ${settle} const f0 = __paint.stats().frames;
       scrollTo(0, 500); ${settle} const frames = __paint.stats().frames - f0; scrollTo(0, 0); return { frames };`,
    );
    expect(r.frames).toBe(0);
  });
});

describe("a host's painter", () => {
  const HOST = `const c = T.stage().querySelector("canvas"); c.width = 320; c.height = 200; const gl = c.getContext("webgl2", { preserveDrawingBuffer: true });`;

  it("draws again on a context that was lost and came back", async () => {
    const r = await run<{ first: number[]; again: number[]; errors: number }>(
      `${HOST} T.painter = T.kit.paint(T.host(gl), T.options()); T.painter.draw(0); const first = T.mean(gl);
       const x = gl.getExtension("WEBGL_lose_context"); const wait = (e) => new Promise((r) => c.addEventListener(e, (ev) => { ev.preventDefault(); r(); }, { once: true }));
       let w = wait("webglcontextlost"); x.loseContext(); await w; T.painter.dispose(); await new Promise((r) => setTimeout(r, 0));
       w = wait("webglcontextrestored"); x.restoreContext(); await w;
       T.painter = T.kit.paint(T.host(gl), T.options()); T.painter.draw(0); return { first, again: T.mean(gl), errors: gl.getError() };`,
    );
    expect(Math.max(...r.first), "a lit sheet").toBeGreaterThan(20);
    expect(r.again).toEqual(r.first);
    expect(r.errors).toBe(0);
  });

  it("draws every field again after a draw that threw partway", async () => {
    // The host catches the error and draws the same moment again. The sheet is half drawn, though each field's last draw was a good one.
    const r = await run<{ before: number; threw: string; after: number; same: number }>(
      `${HOST} let fail = false; const U = { uUp: 0.01 };
       const up = (uniforms) => T.kit.fields.shape({ writes: ["height"], glsl: "uniform float uUp; vec4 field(vec2 uv, vec2 q) { return vec4(uUp); }", uniforms });
       const own = (f) => ({ ...f, init(gl, c) { const rt = f.init(gl, c); return { ...rt, still: () => true, draw(...a) { if (fail) throw new Error("no picture"); rt.draw(...a); } }; } });
       T.painter = T.kit.paint(T.host(gl), T.options({ fields: [up(U), own(up({ uUp: 0.04 }))] }));
       const height = () => __paint.sheetRegion(0, 0, 4, 4).height[0];
       T.painter.draw(1); const before = height(); fail = true; U.uUp = 0.02; const threw = T.refused(() => T.painter.draw(1.1)); fail = false;
       T.painter.draw(1.1); const after = height(); U.uUp = 0.03; T.painter.draw(1.1); return { before, threw, after, same: height() };`,
    );
    expect(r.before).toBeCloseTo(0.05, 3);
    expect(r.threw).toMatch(/no picture/);
    expect(r.after).toBeCloseTo(0.06, 3);
    expect(r.same, "the page wrote a number since, at the same moment").toBeCloseTo(0.07, 3);
  });

  it("keeps the visitor's pointer where it is when a field is made again", async () => {
    const r = await run<{ moved: number[]; kept: number[]; back: number[] }>(
      `${HOST} T.painter = T.kit.paint(T.host(gl, { surface: () => c.getBoundingClientRect(), pointerElement: c }), T.options({ pointer: { ease: 1 }, lights: [T.kit.lights.key({ dir: [0, 0, 1], level: 0.9, follow: 2 })] }));
       const dir = () => { const s = __paint.lights()[0]; return T.mean(gl); };
       T.painter.draw(0); const b = c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent("pointermove", { clientX: b.left + 300, clientY: b.top + 20, bubbles: true }));
       T.painter.draw(1); const moved = dir(); T.painter.set({ detail: 0.5 }); T.painter.draw(1); const kept = dir(); T.painter.draw(0); return { moved, kept, back: dir() };`,
    );
    expect(r.kept).toEqual(r.moved);
    expect(r.back, "a draw back in time starts the pointer again").not.toEqual(r.moved);
  });

  it("leaves the host's textures bound after a probe, on the unit past its own too", async () => {
    const r = await run<{ lost: number[]; read: boolean }>(
      `${HOST} T.painter = T.kit.paint(T.host(gl), T.options({ lights: [T.kit.lights.sky({ level: 1, zenith: 1, horizon: 0.5 })] })); T.painter.draw(0);
       const mine = Array.from({ length: 16 }, (_, i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); return t; });
       const read = __paint.surroundProbe([[0, 0, 1]], [[0, 0, 1]]) !== null;
       return { read, lost: mine.flatMap((t, i) => (gl.activeTexture(gl.TEXTURE0 + i), gl.getParameter(gl.TEXTURE_BINDING_2D) === t ? [] : [i])) };`,
    );
    expect(r.read, "the probe ran").toBe(true);
    expect(r.lost).toEqual([]);
  });
});
