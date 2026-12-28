// Host mode's quality (Phase 4 Task 20; spec behaviour 11, "Interface with stage-kit" row 9), on the test host
// (test/pages/host/host.js). `HostDraw.quality` (0..1, default 1, clamped) lowers the shadow march's samples (never under
// a quarter of SHADOW_MARCH.steps) and the water's ripples, by an early loop exit; macro relief and every law hold.
//   (a) quality 1 equals no quality given, pixel for pixel: display output into an RGBA8 target and linear output into
//       an RGBA16F target, on the water copy and on the shadowGround scene (the two loops quality shortens);
//   (a2) a host painter at quality 1 (and with none given) draws the standalone painter's frame, pixel for pixel, on
//       shadowGround and water: the PK_QUALITY program at 1 is the standalone program's light;
//   (b) at quality 0.3 the relief, shadow and caustic laws read as at quality 1 on the host copy of
//       test/pages/water.html, and the shadow law passes on shadowGround (a card that casts on bare ground). The law
//       functions run through the hook on the host page: each frame a law takes is a host draw at the hook's time at
//       that quality, read back from the target (display output, RGBA8, rows top down), in place of the page
//       screenshot a standalone page gives. The plan also named test/pages/lights-shadow.html; quality cannot change
//       that page (its lamp blocks nothing, so the march's samples change nothing, and it has no water): row (d0)
//       measures its frame unchanged at 0.3, so it carries no law row here;
//   (b2) the shadow keeps its reach at 0.3 on shadowGround: the march's fewer samples spread over the whole run, so
//       the mask's far extent along the light's way falls by at most `quality.shadowReachLoss` px;
//   (c) the sheet's height is the same at quality 0.3 and 1 (its range and every texel);
//   (d) quality is not a no-op: at 0.3 the frame differs from quality 1 on the water copy and on shadowGround;
//   (e) quality is clamped: 2 draws as 1 (on shadowGround, where an unclamped 2 halves the march's run) and -1 as 0,
//       pixel for pixel, the uniform gets the clamped value, and a uQuality past 1 that reached the GLSL still draws as
//       1 (pkQualityCount's own cap); NaN throws by name;
//   (f) the counts' floor and rounding: quality 0 draws as 0.25 (both the floor, 10 of 40 samples) and 0.31, the
//       value just above 0.3, as 0.3 (both 12: the nearest whole count, where ceil would give 0.31 13), on shadowGround.
// Expected law statuses, stated before any reading: water relief partial (its key is a light through water, not a key
// or a lamp), shadow partial (none casts), caustic pass; shadowGround shadow pass. Every equality is exact
// (difference 0): both sides run the same program on the same inputs.
// The planted fault quality-flattens-relief (test/faults/quality-flattens-relief/index.html: the swell's steepness
// scaled by the quality) must fail (b): its caustic law fails at 0.3. HOST_FAULT=<name> runs every row on that copy.
// Frames are 960 x 600 at dpr 1, the checks' VIEW, so the laws' thresholds read the size they were set at; (a2) reads
// 320 x 200.
// Run alone: npx vitest run -c vitest.pages.config.ts test/pages/host/quality.test.ts -t "<row name>"
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { VIEW } from "../../../src/checks/frames.ts";
import { closeBrowsers, openPage, type PageHandle, type Rgba } from "../../../src/checks/harness.ts";
import { LAWS } from "../../../src/checks/relight.ts";
import { RELIGHT_T, restore, type Ctx, type LawResult, type LightInfo } from "../../../src/checks/laws/ctx.ts";
import { shadowReach } from "../../../src/checks/laws/shadow.ts";
import { serveRoot } from "../../../src/checks/serve.ts";
import { threshold } from "../../../src/checks/threshold.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const pageOf = (fault?: string) => (fault ? `test/faults/${fault}/index.html` : "test/pages/host/index.html");
const PAGE = pageOf(process.env.HOST_FAULT);
let server: { url: string; close(): Promise<void> };

beforeAll(async () => {
  server = await serveRoot(ROOT);
});

afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});

// The page's helpers (host.js, scenes.js, paint) as `window.T`, untyped in the test.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
type Diff = { count: number; max: number };
type Scene = "water" | "lightsShadow" | "shadowGround";
/** Which page's tokens a scene copies (scenes.js `useTokens`); shadowGround keeps the host page's own. */
const COPY: Record<Scene, string | null> = { water: "water", lightsShadow: "lights-shadow", shadowGround: null };
/** The quality the plan's rows read the laws at. */
const LOW = 0.3;

const withPage = async <T>(rel: string, fn: (h: PageHandle) => Promise<T>, size: { width: number; height: number } = VIEW): Promise<T> => {
  const h = await openPage(`${server.url}/${rel}`, { dpr: VIEW.dpr, width: size.width, height: size.height });
  try {
    await h.page.waitForFunction("window.T?.ready === true");
    const r = await fn(h);
    expect(h.errors).toEqual([]);
    return r;
  } finally {
    await h.close();
  }
};

/**
 * Makes a host painter of `scene` over a whole VIEW-sized target (RGBA16F when `float`, else RGBA8) and draws it once at
 * RELIGHT_T, as a law page opens frozen there. `window.__q` holds it for the frame reads.
 */
const setUp = (h: PageHandle, scene: Scene, float = false) =>
  h.page.evaluate(
    async ({ scene, copy, float, t }) => {
      const T = (window as Any).T;
      if (copy) await T.scenes.useTokens(copy);
      const w = innerWidth;
      const hh = innerHeight;
      const { gl, floatOk } = T.createContext(w, hh);
      if (float && !floatOk) throw new Error("the test host needs float targets for this row");
      const target = T.createTarget(gl, w, hh, float);
      // Row (e): the values the painter sends to uQuality (sent), and force, a value sent in their place.
      const spy = { names: new WeakMap(), sent: [] as number[], force: undefined as number | undefined };
      const loc = gl.getUniformLocation.bind(gl);
      const u1f = gl.uniform1f.bind(gl);
      gl.getUniformLocation = (p: WebGLProgram, name: string) => {
        const l = loc(p, name);
        if (l && name === "uQuality") spy.names.set(l, name);
        return l;
      };
      gl.uniform1f = (l: WebGLUniformLocation | null, v: number) => {
        if (l && spy.names.has(l)) {
          spy.sent.push(v);
          if (spy.force !== undefined) v = spy.force;
        }
        return u1f(l, v);
      };
      const host = T.hostOn(gl, target, { x: 0, y: 0, w, h: hh });
      const painter = T.paint(host, scene === "water" ? T.scenes.water(w, hh) : T.scenes[scene]());
      painter.draw(t);
      const q = { painter, target, quality: undefined, t, spy };
      (window as Any).__q = q;
      // The hook has no time read: the frame reads draw at the time the hook's setTime last drew (a law's seek).
      const hook = (window as Any).__paint;
      const seek = hook.setTime;
      hook.setTime = (to: number) => {
        q.t = to;
        return seek(to);
      };
    },
    { scene, copy: COPY[scene], float, t: RELIGHT_T },
  );

/**
 * The frames of one painter at RELIGHT_T, one per entry of `qualities` (undefined: no quality given), each drawn on a
 * cleared target (a linear draw lays its light over what is there), and each frame's difference from the first.
 */
const framesAt = (h: PageHandle, qualities: (number | undefined)[]) =>
  h.page.evaluate(
    ({ qualities, t }) => {
      const T = (window as Any).T;
      const q = (window as Any).__q;
      const read = (quality: number | undefined) => {
        q.target.clear([0, 0, 0, 0]);
        if (quality === undefined) q.painter.draw(t);
        else q.painter.draw(t, { quality });
        return q.target.read();
      };
      const frames = qualities.map(read);
      return frames.map((f: ArrayLike<number>) => T.diff(frames[0], f) as Diff);
    },
    { qualities, t: RELIGHT_T },
  );

/**
 * The page handle the laws read through on the host page: the hook is the page's own (`window.__paint`, the host
 * painter's), and `shot()` is a host draw at the hook's last seek (`setUp`) at `window.__q.quality`, read back from the RGBA8 target
 * with its rows flipped top down. The hook's setters show at that draw, as they show at a standalone frame.
 */
const hostHandle = (h: PageHandle): PageHandle => ({
  ...h,
  async shot(): Promise<Rgba> {
    const r = await h.page.evaluate(() => {
      const q = (window as Any).__q;
      if (q.quality === undefined) q.painter.draw(q.t);
      else q.painter.draw(q.t, { quality: q.quality });
      const { w, h } = q.target;
      const d = q.target.read() as Uint8Array;
      const top = new Uint8Array(d.length);
      for (let y = 0; y < h; y++) top.set(d.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      let s = "";
      for (let i = 0; i < top.length; i += 0x8000) s += String.fromCharCode(...top.subarray(i, i + 0x8000));
      return { w, h, b64: btoa(s) };
    });
    return { w: r.w, h: r.h, data: new Uint8ClampedArray(Buffer.from(r.b64, "base64")) };
  },
});

type LawName = "relief" | "shadow" | "caustic";
/** Runs `laws` on the host copy of `scene` at `quality` (undefined: none given), each after the page's lights are put back, as relight's checkScheme does. */
const lawsAt = (scene: Scene, quality: number | undefined, laws: LawName[], page = PAGE) =>
  withPage(page, async (raw) => {
    await setUp(raw, scene);
    await raw.page.evaluate((quality) => ((window as Any).__q.quality = quality), quality);
    const h = hostHandle(raw);
    const lights = await h.hook<LightInfo[]>("__paint.lights()");
    const ctx: Ctx = { h, target: { url: `${server.url}/${page}`, bar: null, control: false }, lights, th: (n) => threshold(n, null) };
    const out: Partial<Record<LawName, LawResult>> = {};
    for (const law of laws) {
      out[law] = await LAWS[law](ctx);
      await restore(ctx);
    }
    for (const law of laws) console.log(`QUALITY b ${scene} q=${quality ?? "none"} ${out[law]!.line}`);
    return out as Record<LawName, LawResult>;
  });

const EXPECTED: Record<LawName, LawResult["status"]> = { relief: "partial", shadow: "partial", caustic: "pass" };
const statuses = (r: Record<string, LawResult>) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.status]));

/**
 * (b2) The shadow's reach (laws/shadow.ts `shadowReach`, px along the screen direction away from the key) on shadowGround
 * at each of the shadow law's two test positions, at quality 1 and at `quality`, with the frames the law reads (shadow
 * on and off, the hook's moves). Also the share of pixels the shadow changes at all, for the report. The loss is how much less far it reaches.
 */
const reachAt = (quality: number) =>
  withPage(PAGE, async (raw) => {
    await setUp(raw, "shadowGround");
    const h = hostHandle(raw);
    const lights = await h.hook<LightInfo[]>("__paint.lights()");
    const i = lights.findIndex((l) => l.props.shadow);
    const declared = JSON.stringify(lights[i]!.props.shadow);
    const dark = threshold("relight.shadowDark", null);
    const out: { step: number; full: number; low: number; changedFull: number; changedLow: number }[] = [];
    for (const step of [0, 1]) {
      await h.hook(`__paint.moveLight(${i}, ${step})`);
      const dir = (await h.hook<LightInfo[]>("__paint.lights()"))[i]!.props.dir as number[];
      const l = Math.hypot(dir[0]!, dir[1]!);
      const away: [number, number] = [-dir[0]! / l, dir[1]! / l];
      const read = async (q: number) => {
        await raw.page.evaluate((q) => ((window as Any).__q.quality = q), q);
        const on = await h.shot();
        await h.hook(`__paint.setLight(${i}, { shadow: null })`);
        const off = await h.shot();
        await h.hook(`__paint.setLight(${i}, { shadow: ${declared} })`);
        let n = 0;
        for (let o = 0; o < on.data.length; o += 4) if (on.data[o] !== off.data[o] || on.data[o + 1] !== off.data[o + 1] || on.data[o + 2] !== off.data[o + 2]) n++;
        return { reach: shadowReach(on, off, dark, away), changed: n / (on.w * on.h) };
      };
      const full = await read(1);
      const low = await read(quality);
      if (full.reach === null || low.reach === null) throw new Error(`no shadow mask at test position ${step}`);
      out.push({ step, full: full.reach, low: low.reach, changedFull: full.changed, changedLow: low.changed });
    }
    return out;
  });

/** (a2) A host painter's frame (RGBA8, no quality, then quality 1) and a standalone painter's on a placed canvas, both 320 x 200 at `t`. */
const hostAndStandalone = (h: PageHandle, scene: "water" | "shadowGround", t: number) =>
  h.page.evaluate(
    async ({ scene, copy, t }) => {
      const T = (window as Any).T;
      if (copy) await T.scenes.useTokens(copy);
      const [w, hh] = [320, 200];
      const call = () => (scene === "water" ? T.scenes.water(w, hh) : T.scenes.shadowGround());
      const { gl } = T.createContext(w, hh);
      const target = T.createTarget(gl, w, hh, false);
      const host = T.paint(T.hostOn(gl, target, { x: 0, y: 0, w, h: hh }), call());
      host.draw(t);
      const none = target.read() as Uint8Array;
      host.draw(t, { quality: 1 });
      const one = target.read() as Uint8Array;
      host.draw(t, { quality: 0.3 });
      const low = target.read() as Uint8Array;
      const canvas = document.createElement("canvas");
      canvas.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${hh}px`;
      document.body.append(canvas);
      T.paint(canvas, call());
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const hook = (window as Any).__paint;
      hook.setTime(t);
      hook.setGrain(hook.grain());
      const sgl = canvas.getContext("webgl2")!;
      const alone = new Uint8Array(w * hh * 4);
      sgl.readPixels(0, 0, w, hh, sgl.RGBA, sgl.UNSIGNED_BYTE, alone);
      // RGB only: the canvas's alpha is the page's, not the light's.
      const rgb = (d: Uint8Array) => d.filter((_, k) => k % 4 !== 3);
      return { none: T.diff(rgb(alone), rgb(none)) as Diff, one: T.diff(rgb(alone), rgb(one)) as Diff, low: T.diff(rgb(alone), rgb(low)) as Diff };
    },
    { scene, copy: COPY[scene], t },
  );

describe("host mode: the quality scalar", () => {
  it.each([
    { scene: "water" as Scene, float: false },
    { scene: "water" as Scene, float: true },
    { scene: "shadowGround" as Scene, float: false },
    { scene: "shadowGround" as Scene, float: true },
  ])("(a) quality 1 equals no quality given, pixel for pixel ($scene, float $float)", async ({ scene, float }) => {
    const d = await withPage(PAGE, async (h) => {
      await setUp(h, scene, float);
      return framesAt(h, [undefined, 1]);
    });
    console.log(`QUALITY a ${scene} float=${float}: ${JSON.stringify(d[1])}`);
    expect(d[1]).toEqual({ count: 0, max: 0 });
  });

  it.each(["shadowGround", "water"] as const)("(a2) a host painter at quality 1 draws the standalone frame, pixel for pixel (%s)", async (scene) => {
    const d = await withPage(PAGE, (h) => hostAndStandalone(h, scene, RELIGHT_T), { width: 320, height: 200 });
    console.log(`QUALITY a2 ${scene}: ${JSON.stringify(d)}`);
    // Sensitivity: the same comparison at quality 0.3 must differ, else the two frames were not both read.
    expect(d.low.count).toBeGreaterThan(0);
    expect([d.none, d.one]).toEqual([
      { count: 0, max: 0 },
      { count: 0, max: 0 },
    ]);
  });

  it.each([1, LOW])("(b) the relief, shadow and caustic laws read as expected (water, quality %s)", async (quality) => {
    const r = await lawsAt("water", quality, ["relief", "shadow", "caustic"]);
    expect(statuses(r)).toEqual(EXPECTED);
  });

  it.each([1, LOW])("(b) the shadow law passes on a card that casts on the ground (shadowGround, quality %s)", async (quality) => {
    const r = await lawsAt("shadowGround", quality, ["shadow"]);
    expect(r.shadow.status).toBe("pass");
  });

  it("(b2) the shadow keeps its reach at quality 0.3 (shadowGround)", async () => {
    const r = await reachAt(LOW);
    console.log(`QUALITY b2: ${JSON.stringify(r)}`);
    const loss = Math.max(...r.map((p) => p.full - p.low));
    console.log(`QUALITY b2 loss ${loss}`);
    expect(loss).toBeLessThanOrEqual(threshold("quality.shadowReachLoss", null));
  });

  // Plan row (c). This task's spends sit in the shade pass, which never writes the sheet: the fields' programs, which
  // do, never define PK_QUALITY, so this row is true by their construction here. It guards later spends: Task 28
  // (glitter cells) must add its scene to it if its spend sits in a chunk a field program also compiles.
  it.each(["water", "lightsShadow"] as Scene[])("(c) the sheet's height is the same at quality 0.3 and 1 (%s)", async (scene) => {
    const r = await withPage(PAGE, async (h) => {
      await setUp(h, scene);
      return h.page.evaluate(
        ({ low, t }) => {
          const q = (window as Any).__q;
          const heightAt = (quality: number) => {
            q.painter.draw(t, { quality });
            return Array.from((window as Any).__paint.sheet().height as number[]);
          };
          const a = heightAt(low);
          const b = heightAt(1);
          const range = (v: number[]) => Math.max(...v) - Math.min(...v);
          return { rangeLow: range(a), rangeFull: range(b), differ: a.filter((v, i) => v !== b[i]).length, n: a.length };
        },
        { low: LOW, t: RELIGHT_T },
      );
    });
    console.log(`QUALITY c ${scene}: ${JSON.stringify(r)}`);
    expect(r.rangeLow).toBeGreaterThan(0);
    expect(r.rangeLow).toBe(r.rangeFull);
    expect(r.differ).toBe(0);
  });

  it("(d0) quality cannot change lights-shadow's frame: its lamp blocks nothing and it has no water", async () => {
    const d = await withPage(PAGE, async (h) => {
      await setUp(h, "lightsShadow");
      return framesAt(h, [1, LOW, 0]);
    });
    console.log(`QUALITY d0 lightsShadow: ${JSON.stringify(d.slice(1))}`);
    expect(d.slice(1)).toEqual([
      { count: 0, max: 0 },
      { count: 0, max: 0 },
    ]);
  });

  it.each(["water", "shadowGround"] as Scene[])("(d) quality 0.3 changes the frame: the scalar is not a no-op (%s)", async (scene) => {
    const d = await withPage(PAGE, async (h) => {
      await setUp(h, scene);
      const diff = await framesAt(h, [1, LOW]);
      // For the eye (out/host/quality-<scene>-<quality>.png, not tracked): each frame shown on the page's 2D view.
      for (const quality of [1, LOW]) {
        await h.page.evaluate(
          ({ quality, t }) => {
            const q = (window as Any).__q;
            q.painter.draw(t, { quality });
            (window as Any).T.show(q.target, (window as Any).T.view);
          },
          { quality, t: RELIGHT_T },
        );
        await h.shot(`host/quality-${scene}-${quality}`);
      }
      return diff;
    });
    console.log(`QUALITY d ${scene}: ${JSON.stringify(d[1])}`);
    expect(d[1]!.count).toBeGreaterThan(0);
  });

  it("(e) quality is clamped: 2 draws as 1 and -1 as 0, the uniform gets the clamped value, and uQuality past 1 draws as 1; NaN throws by name", async () => {
    const r = await withPage(PAGE, async (h) => {
      await setUp(h, "shadowGround");
      const sent = () => h.page.evaluate(() => (window as Any).__q.spy.sent.splice(0) as number[]);
      await sent();
      // The high half: an unclamped 2 spreads 40 samples over 79 gaps (half the march's run), which 1 does not.
      const high = await framesAt(h, [1, 2]);
      const highSent = await sent();
      // The low half: the floor (10 of 40 samples) makes -1 and 0 draw alike even unclamped, until a spend with no
      // floor reads a negative count; the uniform shows the clamp.
      const low = await framesAt(h, [0, -1]);
      const lowSent = await sent();
      // The GLSL cap: draw at 1 but send 2 to uQuality, past the TypeScript clamp; pkQualityCount still caps at full.
      const capped = await h.page.evaluate(
        async ({ t }) => {
          const T = (window as Any).T;
          const q = (window as Any).__q;
          q.target.clear([0, 0, 0, 0]);
          q.painter.draw(t, { quality: 1 });
          const one = q.target.read();
          q.spy.force = 2;
          q.target.clear([0, 0, 0, 0]);
          q.painter.draw(t, { quality: 1 });
          const two = q.target.read();
          q.spy.force = undefined;
          return T.diff(one, two) as Diff;
        },
        { t: RELIGHT_T },
      );
      const nan = await h.page.evaluate(() => {
        try {
          (window as Any).__q.painter.draw(2, { quality: NaN });
          return "no throw";
        } catch (e) {
          return String((e as Error).message);
        }
      });
      return { high: high[1], highSent, low: low[1], lowSent, capped, nan };
    });
    console.log(`QUALITY e: ${JSON.stringify(r)}`);
    expect(r.high).toEqual({ count: 0, max: 0 });
    expect(r.highSent).toEqual([1, 1]);
    expect(r.low).toEqual({ count: 0, max: 0 });
    expect(r.lowSent).toEqual([0, 0]);
    expect(r.capped).toEqual({ count: 0, max: 0 });
    expect(r.nan).toMatch(/draw's quality is a number from 0 to 1/);
  });

  it.each([
    { a: 0, b: 0.25, why: "the floor: 10 of 40 samples at both" },
    { a: 0.31, b: LOW, why: "the nearest whole count: 12 of 40 at both (ceil would give 0.31 13)" },
  ])("(f) quality $a draws as $b on shadowGround ($why)", async ({ a, b }) => {
    const d = await withPage(PAGE, async (h) => {
      await setUp(h, "shadowGround");
      return framesAt(h, [b, a, 1]);
    });
    console.log(`QUALITY f ${a} vs ${b}: ${JSON.stringify(d[1])}, against 1 ${JSON.stringify(d[2])}`);
    // Sensitivity: both differ from quality 1, so the march's count is what is compared.
    expect(d[2]!.count).toBeGreaterThan(0);
    expect(d[1]).toEqual({ count: 0, max: 0 });
  });

  it("quality-flattens-relief fails (b): its caustic law fails at quality 0.3", async () => {
    const r = await lawsAt("water", LOW, ["caustic"], pageOf("quality-flattens-relief"));
    expect(r.caustic.status).toBe("fail");
  });
});
