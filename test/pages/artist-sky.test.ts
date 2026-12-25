// lights.artistSky (Phase 4 Task 2, part A): the probe pass reads the engine's own GLSL `pkSurround`, and the TS twin
// (`artistRadiance`, through `surroundOf`) must equal it within 1e-5 relative at 64 directions, 32 above and 32 below the
// horizon, under both `below` values. The page is test/pages/artist-sky.html. No bound is chosen after a reading: the circumsolar
// term exp(-gamma / gc) is steep near the sun and the GPU's float32 acos differs from JS (Task 0 measured about 1.2e-4 relative in
// the fill gather), so a row near the sun may fail; the report names each such direction's error and its angle to the sun.
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle } from "../../src/checks/harness.ts";
import { resolveTarget } from "../../src/checks/gate.ts";
import { hazeLightFn } from "../../src/checks/laws/haze.ts";
import { tokenColours } from "../../src/checks/laws/ctx.ts";
import { frameRay, type LawView } from "../../src/checks/laws/view.ts";
import { checkScheme } from "../../src/checks/relight.ts";
import { threshold } from "../../src/checks/threshold.ts";
import { serveRoot } from "../../src/checks/serve.ts";
import { horizonDirOf } from "../../src/engine/glsl/air.ts";
import { buildRamp, type Vec3 } from "../../src/engine/palette.ts";
import type { Camera } from "../../src/engine/types.ts";
import { surroundOf, type SurroundInfo } from "../../src/engine/lights/surround-twin.ts";
import { partText, partsAt } from "../verdict.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
let server: { url: string; close(): Promise<void> };
beforeAll(async () => {
  server = await serveRoot(ROOT);
});
afterAll(async () => {
  await server?.close();
  await closeBrowsers();
});
const open = (below: "none" | "bounce") => openPage(`${server.url}/test/pages/artist-sky.html?below=${below}`, { dpr: 1, width: 480, height: 300, seed: 1, t: 2 });

/** n unit vectors over the upper (sign 1) or lower (sign -1) half of the sphere (a golden-angle spiral), none on the horizon. */
const half = (n: number, sign: 1 | -1): Vec3[] =>
  Array.from({ length: n }, (_, i) => {
    const z = sign * (1 - (i + 0.5) / n);
    const r = Math.sqrt(1 - z * z);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    return [r * Math.cos(a), r * Math.sin(a), z] as Vec3;
  });

const SUN: Vec3 = [0.08704, 0.99483, 0.05234];
const angleToSun = (d: Vec3) => (Math.acos(Math.min(1, Math.max(-1, d[0] * SUN[0] + d[1] * SUN[1] + d[2] * SUN[2]) / Math.hypot(...SUN))) * 180) / Math.PI;

type Probe = { radiance: Vec3[]; fill: Vec3[] };

describe("lights.artistSky, probe against twin", () => {
  const dirs = [...half(32, 1), ...half(32, -1)];
  const normals: Vec3[] = dirs.map((_, i) => dirs[(i + 7) % dirs.length]!);
  for (const below of ["none", "bounce"] as const) {
    it(`surroundProbe's radiance at 64 directions equals artistRadiance within 1e-5 relative (below: ${below})`, async () => {
      const h: PageHandle = await open(below);
      try {
        const p = await h.hook<Probe>(`__paint.surroundProbe(${JSON.stringify(dirs)}, ${JSON.stringify(normals)})`);
        const lights = await h.hook<{ id: string; props: Record<string, unknown>; surround?: true }[]>("__paint.lights()");
        const light: SurroundInfo = lights.find((l) => l.surround)!;
        expect(light.id).toBe("artistSky");
        expect(light.props["below"]).toBe(below);
        const up = await h.hook<Vec3>("__paint.up()");
        const tok = await tokenColours({ h, target: { bar: null } } as Parameters<typeof tokenColours>[0]);
        if ("unset" in tok) throw new Error(`unset tokens: ${tok.unset.join(", ")}`);
        const twin = surroundOf(light, buildRamp(tok.colours[0]!, tok.colours[1]!, tok.colours.slice(2), tok.named), up);
        const want = dirs.map((d) => twin([0, 0, 0], d));
        // The page has some sky above, and below the horizon nothing under none, something under bounce.
        expect(want.slice(0, 32).every((v) => v[0] > 0)).toBe(true);
        expect(want.slice(32).every((v) => (below === "none" ? v[0] === 0 : v[0] > 0))).toBe(true);
        const rows = dirs.map((d, i) => ({ i, deg: angleToSun(d), rel: Math.max(...p.radiance[i]!.map((x, k) => Math.abs(x - want[i]![k]!) / Math.max(Math.abs(want[i]![k]!), 1e-3))) }));
        const bad = rows.filter((r) => !(r.rel < 1e-5));
        expect(bad.map((r) => `dir ${r.i}: relative ${r.rel.toExponential(2)} at ${r.deg.toFixed(1)} deg from the sun`)).toEqual([]);
        expect(h.errors).toEqual([]);
      } finally {
        await h.close();
      }
    }, 100000);
  }
});

// Near the sun the circumsolar term exp(-gamma / gc) is steep and the GPU's float32 acos differs from JS, which the 64 spiral
// directions above never reach (every one is over 21 degrees from the sun, gc 1.204 degrees). The directions here were fixed by the
// controller before any reading: gamma = 0.5, 1, 2 and 4 times gc from the sun, on the two opposite sides of the sun along the
// horizon-parallel tangent (up x sun), 8 directions, the same 1e-5 relative bound against artistRadiance.
describe("lights.artistSky, probe against twin near the sun", () => {
  const gc = (1.204 * Math.PI) / 180;
  const sun = ((): Vec3 => {
    const l = Math.hypot(...SUN);
    return [SUN[0] / l, SUN[1] / l, SUN[2] / l];
  })();
  // up = +z: up x sun, normalised: horizontal and across the sun's horizontal direction.
  const tangent = ((): Vec3 => {
    const t: Vec3 = [-sun[1], sun[0], 0];
    const l = Math.hypot(...t);
    return [t[0] / l, t[1] / l, 0];
  })();
  const rows = [0.5, 1, 2, 4].flatMap((k) => [1, -1].map((side) => ({ k, side })));
  const dirs: Vec3[] = rows.map(({ k, side }) => {
    const g = k * gc;
    return [0, 1, 2].map((i) => Math.cos(g) * sun[i]! + side * Math.sin(g) * tangent[i]!) as Vec3;
  });
  // The bound here is NOT 1e-5. The first run at 1e-5 failed seven of eight rows (0.5 gc 2.00e-5 and 2.00e-5 on the two sides, 1 gc
  // 8.80e-5 and 8.80e-5, 2 gc 1.45e-5 and 1.45e-5, 4 gc 1.74e-5 and 5.11e-6), and the controller ruled that float32 cannot hold
  // 1e-5 near the sun. The bound was then set by float32 reasoning, not from the readings:
  //   relErr <= 1e-5 + 3 * 2^-24 / (sin(gamma) * gc)
  // gamma is the angle to the sun, from the dot product of two unit vectors, which carries up to 3 units of rounding at 2^-24;
  // d(gamma) = d(dot) / sin(gamma), and the circumsolar term exp(-gamma / gc) moves by d(gamma) / gc in relative terms. The factor 3
  // is not to be changed after seeing a result. The 1e-5 bound of the other rows is unchanged.
  const NEAR_BOUND = (k: number) => 1e-5 + (3 * 2 ** -24) / (Math.sin(k * gc) * gc);
  // GC_SCALE is 1 in the committed test; a planted fault sets it to 1.05 (a twin whose gc is 5 percent off must fail the rows).
  const GC_SCALE = 1;
  it("surroundProbe's radiance at 8 directions near the sun equals artistRadiance within 1e-5 + 3 * 2^-24 / (sin(gamma) gc)", async () => {
    const h: PageHandle = await open("none");
    try {
      const p = await h.hook<Probe>(`__paint.surroundProbe(${JSON.stringify(dirs)}, ${JSON.stringify(dirs.map(() => [0, 0, 1]))})`);
      const lights = await h.hook<{ id: string; props: Record<string, unknown>; surround?: true }[]>("__paint.lights()");
      const up = await h.hook<Vec3>("__paint.up()");
      const tok = await tokenColours({ h, target: { bar: null } } as Parameters<typeof tokenColours>[0]);
      if ("unset" in tok) throw new Error(`unset tokens: ${tok.unset.join(", ")}`);
      const light = lights.find((l) => l.surround)!;
      const scaled = { id: light.id, props: { ...light.props, shape: { ...(light.props["shape"] as object), gc: (light.props["shape"] as { gc: number }).gc * GC_SCALE } } };
      const twin = surroundOf(scaled, buildRamp(tok.colours[0]!, tok.colours[1]!, tok.colours.slice(2), tok.named), up);
      const err = dirs.map((d, i) => {
        const want = twin([0, 0, 0], d);
        return Math.max(...p.radiance[i]!.map((x, c) => Math.abs(x - want[c]!) / Math.max(Math.abs(want[c]!), 1e-3)));
      });
      console.log(`NEAR-SUN ${rows.map((r, i) => `${r.k}gc side ${r.side}: ${err[i]!.toExponential(2)} (bound ${NEAR_BOUND(r.k).toExponential(2)})`).join("; ")}`);
      expect(err.map((e, i) => `${rows[i]!.k} gc side ${rows[i]!.side}: ${e.toExponential(2)}`).filter((_, i) => !(err[i]! <= NEAR_BOUND(rows[i]!.k)))).toEqual([]);
    } finally {
      await h.close();
    }
  }, 100000);
});

// Opposite the sun's azimuth the cosine `a` is -1 and the warm band's base 0.5 (1 + a) is 0, which float32 rounding can push just
// under 0 (a float32 simulation gave -1.00000012 at the page's sun); GLSL pow of a negative base is undefined, so the base is clamped
// at 0 (GLSL pkSkyAbove, TS `above`). Directions exactly opposite the sun's azimuth, 5 elevations above and 5 below the horizon (the
// below ones read their mirror above), must come back finite and equal the twin within the same 1e-5 relative bound.
describe("lights.artistSky, probe at the azimuth opposite the sun", () => {
  const sun = ((): Vec3 => {
    const l = Math.hypot(SUN[0], SUN[1]);
    return [SUN[0] / l, SUN[1] / l, 0];
  })();
  const dirs: Vec3[] = [1, -1].flatMap((sign) =>
    [0.25, 1, 3.6, 10, 40].map((deg) => {
      const e = (sign * deg * Math.PI) / 180;
      return [-Math.cos(e) * sun[0], -Math.cos(e) * sun[1], Math.sin(e)] as Vec3;
    }),
  );
  it("surroundProbe's radiance is finite and equals artistRadiance within 1e-5 relative (below: bounce)", async () => {
    const h: PageHandle = await open("bounce");
    try {
      const p = await h.hook<Probe>(`__paint.surroundProbe(${JSON.stringify(dirs)}, ${JSON.stringify(dirs.map(() => [0, 0, 1]))})`);
      const lights = await h.hook<{ id: string; props: Record<string, unknown>; surround?: true }[]>("__paint.lights()");
      const up = await h.hook<Vec3>("__paint.up()");
      const tok = await tokenColours({ h, target: { bar: null } } as Parameters<typeof tokenColours>[0]);
      if ("unset" in tok) throw new Error(`unset tokens: ${tok.unset.join(", ")}`);
      const twin = surroundOf(lights.find((l) => l.surround)!, buildRamp(tok.colours[0]!, tok.colours[1]!, tok.colours.slice(2), tok.named), up);
      expect(p.radiance.flat().every(Number.isFinite), "every channel is finite").toBe(true);
      const bad = dirs
        .map((d, i) => ({ i, rel: Math.max(...p.radiance[i]!.map((x, k) => Math.abs(x - twin([0, 0, 0], d)[k]!) / Math.max(Math.abs(twin([0, 0, 0], d)[k]!), 1e-3))) }))
        .filter((r) => !(r.rel < 1e-5));
      expect(bad.map((r) => `dir ${r.i}: relative ${r.rel.toExponential(2)}`)).toEqual([]);
    } finally {
      await h.close();
    }
  }, 100000);
});

// Part B: the sky, haze and mirror laws read the artist sky. Each row opens the page (no bar.json: the laws read its tokens
// through `__paint.tokens()`) and asserts what the brief names: no "no twin" and no "not on a token's ramp stop" line.
// What a law reports otherwise is printed and recorded in the part B report. Readings at seed 1, light: the sky law reads (a) under
// its limit in the dome, the matte's fill and the pool, and (b), (c) partial (the page has no light that is not the sun or the sky
// and no highlight material); the mirror law passes; the haze law (the page's `air=1` view) passes all of (a), (b) and (c): it reads
// the share of its own colour each pixel keeps (the air's frame against the air-off frame, Task 2c), so the artist sky's
// per-pixel haze light reads as a line in distance (misfit 0.0073 in (a) at seed 1 light against a limit of 0.033).
const LAW_PAGE = (query = "") => {
  const t = resolveTarget(path.join(ROOT, "test/pages/artist-sky.html"), {}, server.url);
  return query ? { ...t, url: `${t.url}?${query}` } : t;
};
const STALE = /no twin|not on a token's ramp stop/;

describe("lights.artistSky, the laws read it", () => {
  it.each([
    { law: "sky" as const, query: "" },
    { law: "haze" as const, query: "air=1" },
    { law: "mirror" as const, query: "" },
  ])("the $law law reads the artist-sky page with no 'no twin' or 'ramp stop' line", async ({ law, query }) => {
    const part = await checkScheme(LAW_PAGE(query), { seed: 1 }, "light", [law]);
    console.log(`artist-sky ${law} light: ${part.status} ${part.line}`);
    expect(part.line).not.toMatch(STALE);
    expect(part.line).not.toMatch(/the surround is lights\.artistSky/);
    // The law must have read the page, not nothing: each law's own reading.
    if (law === "haze") expect(part.status, part.line).toBe("pass");
    if (law === "mirror") expect(part.status, part.line).toBe("pass");
    if (law === "sky") {
      expect(part.status, part.line).not.toBe("fail");
      expect(part.line, "(a) was read in the dome, the matte and the pool").toMatch(/\(a\) doubling.*dome.*\(a\) doubling.*matte.*\(a\) doubling.*pool/);
      expect(partsAt(part, "pass", "a"), part.line).toEqual(["a"]);
    }
    if (law === "haze") {
      const b1 = /\(b\)(?: FAIL: the haze does not follow the sky's tokens)?:? with the sky's zenith and horizon tokens swapped.*? moves [\d.]+ of the sky's own change, ([\d.]+) of the [\d.]+ the page's air predicts there/.exec(part.line);
      expect(b1, `(b1) was read: ${part.line}`).not.toBeNull();
      expect(Number(b1![1])).toBeGreaterThan(threshold("relight.hazeMove", null));
    }
  }, 120_000);

  // The engine fault 'artist-sky-stale' (the sky keeps its first named colours): the laws that swap a named token must catch it.
  it("the mirror law's (c) fails under artist-sky-stale", async () => {
    const part = await checkScheme(LAW_PAGE("fault=artist-sky-stale"), { seed: 1 }, "light", ["mirror"]);
    console.log(`artist-sky mirror stale: ${part.status} ${part.line}`);
    expect(part.status, part.line).toBe("fail");
    expect(partsAt(part, "fail", "c")).toEqual(["c"]);
  }, 120_000);

  // The three haze faults (src/engine/paint.ts TEST_FAULTS) on the artist-sky page's air view: each is caught where the haze page catches it.
  it.each([
    { fault: "fog-constant-grey", part: /\(b\) FAIL/ },
    { fault: "haze-screen-gradient", part: /\(c\) FAIL: the haze does not move with the distance when the camera tips/ },
    { fault: "haze-screen-row", part: /\(c\) FAIL/ },
  ])("the haze law fails under $fault on the air view", async ({ fault, part: want }) => {
    const part = await checkScheme(LAW_PAGE(`air=1&fault=${fault}`), { seed: 1 }, "light", ["haze"]);
    console.log(`artist-sky haze ${fault}: ${part.status} ${part.line}`);
    expect(part.status, part.line).toBe("fail");
    expect(part.line).toMatch(want);
  }, 120_000);

  it("the haze law's (b1) fails under artist-sky-stale", async () => {
    const part = await checkScheme(LAW_PAGE("air=1&fault=artist-sky-stale"), { seed: 1 }, "light", ["haze"]);
    console.log(`artist-sky haze stale: ${part.status} ${part.line}`);
    expect(partText(part, "b", "fail")).toMatch(/^the haze does not follow the sky's tokens/);
  }, 120_000);

  it("the haze's per-pixel H differs from a single-H reading in the sun's column", async () => {
    const h: PageHandle = await open("none");
    try {
      const up = await h.hook<Vec3>("__paint.up()");
      const tok = await tokenColours({ h, target: { bar: null } } as Parameters<typeof tokenColours>[0]);
      if ("unset" in tok) throw new Error(`unset tokens: ${tok.unset.join(", ")}`);
      const lights = await h.hook<{ id: string; props: Record<string, unknown>; surround?: true }[]>("__paint.lights()");
      const Hf = hazeLightFn(lights.find((l) => l.surround)!, tok.colours, tok.named, up);
      const camera = (await h.hook<Camera>("__paint.camera()")) as Camera;
      const w = 480;
      const v: LawView = { camera, w, h: 300 };
      // One row of ground pixels below the horizon (a frame row at 0.8 of the height); the sun's column is the pixel whose
      // horizon direction lies nearest the sun's horizon direction.
      const row = 0.8;
      const sunH = horizonDirOf(SUN, up);
      const cols = Array.from({ length: w }, (_, x) => {
        const ray = frameRay(v, [(x + 0.5) / w, row])!;
        const hd = horizonDirOf(ray.dir, up);
        return { x, ray, cosToSun: hd[0] * sunH[0] + hd[1] * sunH[1] + hd[2] * sunH[2] };
      });
      const sunCol = cols.reduce((a, b) => (b.cosToSun > a.cosToSun ? b : a));
      const mid = cols[w / 2]!;
      const perPixel = Hf(sunCol.ray.dir);
      const single = Hf(mid.ray.dir); // one H for the whole frame: the view's middle column
      const rel = Math.max(...perPixel.map((x, k) => Math.abs(x - single[k]!) / Math.abs(single[k]!)));
      console.log(`sun's column x=${sunCol.x} (middle ${w / 2}): per-pixel H ${perPixel.map((x) => x.toFixed(4))} single H ${single.map((x) => x.toFixed(4))} relative gap ${rel.toExponential(2)}`);
      // 1e-2 was fixed before any reading: a visible share of the haze's colour, far over float noise.
      expect(rel).toBeGreaterThan(1e-2);
    } finally {
      await h.close();
    }
  }, 100000);
});
