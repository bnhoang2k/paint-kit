// The lamp's halo (Phase 4 Task 27 part A, lights/lamp.ts header "The halo"): Step 1's derivation, `haloIntegral`
// against a 10 000-step numeric sum, for a finite ray (a perspective camera's, eye to hit point) and its ortho limit (a
// ray to infinity), with h near 0 and b of either sign; `haloLight` (the GLSL's twin) against a direct sum of the light
// along the ray; the option's refusals (`scatter` out of 0..1 or not finite, on a lamp behind, and on a paint with no
// air); and the shade text: a lamp with no scatter emits the text it did before the option, and the two faults' defines
// switch only the halo's own lines. Round 2: a camera's ray that misses the plane (the sky) runs from the eye to
// infinity, its limit against a sum to infinity; the halo is light in the air (Light.inAir, pkAirLight), so main()'s
// clearing of pkEmit on the sky does not take it, and it joins before the haze on the plane and after it on the sky.
// That a paint with no scatter draws exactly as before is the frame baseline's "01-lamp" rows and its quick set.
import { describe, expect, it } from "vitest";
import { threshold } from "../../src/checks/threshold.ts";
import { airLightsOff, airRule, LAW_TERMS, lightBack, restore, type Ctx } from "../../src/checks/laws/ctx.ts";
import { bandFloor, bareCase, barePixels, bareTexels, haloModelRow, haloVerdict, halfMaxCentroid, idealRunRatio, profileFit, type HaloReading } from "../../src/checks/laws/halo.ts";
import { CAMERA_MAPS } from "../../src/checks/relight.ts";
import { ambient } from "../../src/engine/lights/basic.ts";
import { HALO_BULB, HALO_PHASE, SCATTER_NEEDS_AIR, checkScatterAir, haloIntegral, haloLight, lamp, pageToSheet, type LampOptions } from "../../src/engine/lights/lamp.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import type { Vec3 } from "../../src/engine/palette.ts";
import { shadeSource } from "../../src/engine/shade.ts";
import { preprocess } from "./glsl-preprocess.ts";
import { partText } from "../verdict.ts";

const STEPS = 10_000;
const f = (h: number, b: number) => (s: number) => 1 / (h * h + (s + b) * (s + b));

/** The midpoint sum of `g` over [0, t] in STEPS steps. */
function sum(g: (s: number) => number, t: number): number {
  const ds = t / STEPS;
  let acc = 0;
  for (let i = 0; i < STEPS; i++) acc += g((i + 0.5) * ds) * ds;
  return acc;
}

/** The midpoint sum of `g` over [0, infinity) in STEPS steps, through s = u / (1 - u), ds = du / (1 - u)^2. */
function sumToInfinity(g: (s: number) => number): number {
  let acc = 0;
  for (let i = 0; i < STEPS; i++) {
    const u = (i + 0.5) / STEPS;
    acc += (g(u / (1 - u)) / ((1 - u) * (1 - u))) / STEPS;
  }
  return acc;
}

// Builder bound, set before any reading: the midpoint rule's error on a smooth integrand is about (t / STEPS)^2 / 24
// times the second derivative's mean; on these rows (h at least 0.05, t at most 2) that is under 1e-6 of the value.
const REL = 1e-6;

describe("haloIntegral: Step 1's derivation against a 10 000-step sum", () => {
  // (h, b, t): b < 0 puts the ray's closest point to the bulb ahead of its start, b > 0 behind it (the ray moves away).
  it.each([
    [0.3, -0.5, 1],
    [0.05, -0.3, 0.6],
    [0.2, 0.4, 1.5],
    [1, -1, 2],
    [0.1, 0, 0.5],
    [0.15, -0.9, 0.5],
  ])("a finite ray: h %f, b %f, t %f", (h, b, t) => {
    const want = sum(f(h, b), t);
    expect(Math.abs(haloIntegral(h, b, t) - want) / want).toBeLessThan(REL);
  });

  it.each([
    [0.3, -0.5],
    [0.05, -0.3],
    [0.2, 0.4],
    [1, 0],
  ])("the ortho limit (t infinity): h %f, b %f is (pi / 2 - atan(b / h)) / h", (h, b) => {
    const closed = (Math.PI / 2 - Math.atan(b / h)) / h;
    expect(haloIntegral(h, b, Infinity)).toBeCloseTo(closed, 12);
    const want = sumToInfinity(f(h, b));
    // The substitution's integrand is smooth but steeper near u 1; the same builder bound with 10x for its tail.
    expect(Math.abs(closed - want) / want).toBeLessThan(10 * REL);
    // And a long finite ray tends to it: the rest beyond t is under 1 / (t + b).
    expect(closed - haloIntegral(h, b, 1e6)).toBeLessThan(1e-5);
  });

  it("is odd-symmetric in b about the closest point: the ray across the bulb gathers twice the half", () => {
    // From s = 0 at the closest point (b 0) to t is half of the run from -t to t (b -t, length 2t).
    expect(haloIntegral(0.2, -0.7, 1.4)).toBeCloseTo(2 * haloIntegral(0.2, 0, 0.7), 12);
  });

  it("h near 0 with the closest point behind the ray (b > 0): the plain inverse square, 1 / b - 1 / (t + b)", () => {
    for (const h of [1e-3, 1e-5, 1e-7]) {
      const got = haloIntegral(h, 0.5, 1);
      expect(Number.isFinite(got)).toBe(true);
      expect(got).toBeCloseTo(1 / 0.5 - 1 / 1.5, 5);
    }
    expect(Math.abs(haloIntegral(1e-5, 0.5, 1) - sum(f(1e-5, 0.5), 1)) / sum(f(1e-5, 0.5), 1)).toBeLessThan(REL);
  });

  it("h near 0 with the ray through the bulb (b < 0 < t + b): pi / h less the two ends, finite at every h above 0", () => {
    for (const h of [1e-2, 1e-4, 1e-6]) {
      const got = haloIntegral(h, -0.4, 1);
      expect(Number.isFinite(got)).toBe(true);
      // atan(x) = pi / 2 - 1 / x + O(x^-3) for large x, at both ends: pi / h - 1 / (t + b) - 1 / |b|.
      const asym = Math.PI / h - 1 / 0.6 - 1 / 0.4;
      expect(Math.abs(got - asym) / asym).toBeLessThan(10 * h * h + 1e-9);
    }
  });
});

const LAMP: LampOptions = { at: [0.4, 0.1, 0.9], aim: [0.42, 0.45, 0], cone: 20, soft: 6, level: 1.1, kelvin: 3000 };
const AIR = { density: 0.05, metres: 2 };
const ASPECT = 1.6;
const COLOUR: Vec3 = [1.2, 0.9, 0.6];

/** The halo straight from its physics (lamp.ts header): sigma x phase x I x the sum of 1 / (r^2 + |X - L|^2) along the ray. */
function haloBySum(opts: LampOptions, point: Vec3, view: Vec3, t: number): number {
  const L = pageToSheet(opts.at, ASPECT);
  const A = pageToSheet(opts.aim, ASPECT);
  const da = [L[0] - A[0], L[1] - A[1], L[2] - A[2]];
  const ref = Math.hypot(da[0]!, da[1]!, da[2]!);
  const I = (ref * ref) / Math.max(da[2]! / ref, 0.2);
  const r = HALO_BULB / AIR.metres;
  const g = (s: number) => {
    const x = [point[0] + s * view[0] - L[0], point[1] + s * view[1] - L[1], point[2] + s * view[2] - L[2]];
    return 1 / (r * r + x[0]! * x[0]! + x[1]! * x[1]! + x[2]! * x[2]!);
  };
  const along = t === Infinity ? sumToInfinity(g) : sum(g, t);
  return (opts.scatter ?? 0) * AIR.density * AIR.metres * HALO_PHASE * I * along;
}

describe("haloLight: the GLSL's twin", () => {
  it.each([
    ["the ortho ray under the bulb's foot", [-0.16, 0.64, 0.002] as Vec3, [0, 0, 1] as Vec3, Infinity],
    ["the ortho ray a third of a short side away", [0.2, 0.3, 0] as Vec3, [0, 0, 1] as Vec3, Infinity],
    ["a camera ray from the hit point to the eye", [0.1, 0.2, 0] as Vec3, [0, -0.6, 0.8] as Vec3, 1.2],
  ])("matches the sum of its physics: %s", (_name, point, view, t) => {
    const opts = { ...LAMP, scatter: 0.6 };
    const want = haloBySum(opts, point, view, t);
    const got = haloLight(opts, COLOUR, AIR, ASPECT, point, view, t);
    for (let i = 0; i < 3; i++) expect(Math.abs(got[i]! - COLOUR[i]! * want) / (COLOUR[i]! * want)).toBeLessThan(10 * REL);
  });

  it("a camera's ray that misses the plane: from the eye outward to infinity, the integral's limit as t goes to infinity", () => {
    // The eye above the sheet and a ray rising past the bulb (z of the direction above 0: it never meets the plane).
    const eye: Vec3 = [0.3, -1.4, 0.66];
    const L = pageToSheet(LAMP.at, ASPECT);
    const to = [L[0] - eye[0] + 0.05, L[1] - eye[1], L[2] - eye[2] + 0.04];
    const n = Math.hypot(to[0]!, to[1]!, to[2]!);
    const dir: Vec3 = [to[0]! / n, to[1]! / n, to[2]! / n];
    expect(dir[2]).toBeGreaterThan(0);
    const opts = { ...LAMP, scatter: 0.6 };
    const want = haloBySum(opts, eye, dir, Infinity);
    const got = haloLight(opts, COLOUR, AIR, ASPECT, eye, dir, Infinity);
    for (let i = 0; i < 3; i++) expect(Math.abs(got[i]! - COLOUR[i]! * want) / (COLOUR[i]! * want)).toBeLessThan(10 * REL);
    // The limit: a long finite ray from the eye tends to it from below.
    const far = haloLight(opts, COLOUR, AIR, ASPECT, eye, dir, 1e6);
    expect(far[0]!).toBeLessThan(got[0]!);
    expect((got[0]! - far[0]!) / got[0]!).toBeLessThan(1e-5);
  });

  it("is finite on the ray through the bulb (the bulb's radius), the lamp's colour in proportion, and 0 at scatter 0 or null", () => {
    const foot: Vec3 = [pageToSheet(LAMP.at, ASPECT)[0], pageToSheet(LAMP.at, ASPECT)[1], 0];
    const at = haloLight({ ...LAMP, scatter: 1 }, COLOUR, AIR, ASPECT, foot);
    expect(at.every(Number.isFinite)).toBe(true);
    expect(at[0]! / COLOUR[0]!).toBeCloseTo(at[2]! / COLOUR[2]!, 12);
    expect(haloLight({ ...LAMP, scatter: 0 }, COLOUR, AIR, ASPECT, foot)).toEqual([0, 0, 0]);
    expect(haloLight({ ...LAMP, scatter: null }, COLOUR, AIR, ASPECT, foot)).toEqual([0, 0, 0]);
    // A lamp at level 0 has colour 0 (its uniform is the kelvin colour times the level).
    expect(haloLight({ ...LAMP, scatter: 1 }, [0, 0, 0], AIR, ASPECT, foot)).toEqual([0, 0, 0]);
    // Air with no scatter (metres 0, the bulb radius's floor in force) gives none and stays finite.
    expect(haloLight({ ...LAMP, scatter: 1 }, COLOUR, { density: 0.05, metres: 0 }, ASPECT, foot)).toEqual([0, 0, 0]);
  });
});

describe("lights.lamp's scatter: the option's refusals", () => {
  it.each([
    ["below 0", -0.1],
    ["above 1", 1.5],
    ["NaN", NaN],
    ["Infinity", Infinity],
    ["a string", "0.5"],
  ])("refuses a scatter %s with a named RangeError", (_name, v) => {
    expect(() => lamp({ ...LAMP, scatter: v as number })).toThrow(RangeError);
    expect(() => lamp({ ...LAMP, scatter: v as number })).toThrow("paint-kit: lights.lamp's scatter must be a finite number in 0..1 or null, got ");
  });

  it("refuses a scatter on a lamp behind the sheet", () => {
    expect(() => lamp({ ...LAMP, at: [0.4, 0.1, -0.9], behind: true, scatter: 0.5 })).toThrow("paint-kit: lights.lamp's scatter needs a lamp in front of the sheet");
  });

  it("refuses a scatter on a paint with no air (the check paint() and Painter.set run), and takes one with air or a scatter null", () => {
    const withHalo = [lamp({ ...LAMP, scatter: 0.5 }), ambient(0.1)];
    expect(() => checkScatterAir(null, withHalo)).toThrow(SCATTER_NEEDS_AIR);
    expect(() => checkScatterAir(AIR, withHalo)).not.toThrow();
    expect(() => checkScatterAir(null, [lamp({ ...LAMP, scatter: null }), ambient(0.1)])).not.toThrow();
    expect(() => checkScatterAir(null, [lamp(LAMP)])).not.toThrow();
    // A light changed through `with` (the hook's setLight) carries the scatter in its props, so set refuses it too.
    expect(() => checkScatterAir(null, [lamp(LAMP).with!({ scatter: 0.3 })])).toThrow(SCATTER_NEEDS_AIR);
  });

  it("is light in the air (inAir, not emits or dome), and carries its uniform, only with a scatter; the edges 0 and 1 are taken", () => {
    expect(lamp(LAMP).inAir).toBeUndefined();
    expect(lamp({ ...LAMP, scatter: null }).inAir).toBeUndefined();
    const l = lamp({ ...LAMP, scatter: 0 });
    expect(l.inAir).toBe(true);
    expect(l.emits).toBeUndefined();
    expect(l.dome).toBeUndefined();
    expect(l.uniforms["scatter"]).toBe(0);
    expect(lamp({ ...LAMP, scatter: 1 }).uniforms["scatter"]).toBe(1);
    expect(lamp(LAMP).uniforms["scatter"]).toBeUndefined();
  });
});

/** The shade source for `lights` on matte, ortho or perspective, with air, preprocessed under `defines`. */
const source = (lights: ReturnType<typeof lamp>[], camera: "ortho" | "perspective", defines = "", air = true) =>
  preprocess(shadeSource([matte()], [...lights, ambient(0.1)], { defines, camera, air }));
/** The halo's own function in a preprocessed source (the lamp's light_$ holds lines of the same text). */
const haloOf = (src: string) => {
  const i = src.indexOf("vec3 halo_lamp_0(Surf s) {");
  return i < 0 ? "" : src.slice(i, src.indexOf("\n}\n", i));
};

describe("the halo's shade text", () => {
  it("a lamp with no scatter emits the text it did before the option (scatter unset and null alike)", () => {
    const plain = lamp(LAMP).glsl;
    expect(lamp({ ...LAMP, scatter: null }).glsl).toBe(plain);
    expect(plain).not.toMatch(/halo_|pkEmit|pkAirLight|uAir|scatter/);
    expect(lamp({ ...LAMP, shadow: { soft: 0.02 } }).glsl).not.toMatch(/halo_|pkEmit|pkAirLight/);
    // And the paint's source with no scatter holds no PK_EMIT and none of the light in the air (no other light here
    // emits), in either output and under either camera, with air or without.
    for (const output of ["display", "linear"] as const)
      for (const camera of ["ortho", "perspective"] as const)
        for (const air of [false, true])
          expect(shadeSource([matte()], [lamp(LAMP), ambient(0.1)], { output, camera, air })).not.toMatch(/#define PK_EMIT|PK_AIR_LIGHT|pkAirLight|halo_/);
  });

  it("a lamp with scatter adds its halo to pkAirLight; ortho compiles the ray to infinity, a camera the ray to the eye or, off the plane, from the eye to infinity", () => {
    const l = lamp({ ...LAMP, scatter: 0.5 });
    const ortho = source([l], "ortho");
    expect(ortho).toContain("vec3 halo_lamp_0(Surf s) {");
    expect(ortho).toContain("pkAirLight += halo_lamp_0(s);");
    expect(ortho).not.toContain("pkEmit");
    expect(ortho).toContain("float g = (1.5707963 - atan(b / h)) / h;");
    expect(ortho).not.toMatch(/s\.dist \+ b|uEye|miss/);
    const cam = source([l], "perspective");
    expect(haloOf(cam)).toContain("vec3 p = (miss ? uEye : vec3(s.q, s.height)) - lp;");
    expect(haloOf(cam)).toContain("float b = dot(miss ? -s.view : s.view, p);");
    expect(haloOf(cam)).toContain("float g = ((miss ? 1.5707963 : atan((s.dist + b) / h)) - atan(b / h)) / h;");
    expect(haloOf(cam)).not.toContain("return vec3(0.0)");
  });

  it("main() adds the light in the air before the haze where the ray meets the plane and after it where the ray misses, in both outputs", () => {
    const l = lamp({ ...LAMP, scatter: 0.5 });
    const main = (src: string) => src.slice(src.indexOf("void main()"));
    const at = (src: string, line: string) => {
      const i = src.indexOf(line);
      expect(i, line).toBeGreaterThan(-1);
      expect(src.indexOf(line, i + 1), `${line} once`).toBe(-1);
      return i;
    };
    // The sky's clear of pkEmit does not touch pkAirLight.
    const cam = main(source([l], "perspective"));
    expect(cam).not.toMatch(/pkAirLight = vec3/);
    const plane = at(cam, "if (s.sky < 0.5) col += pkAirLight;");
    const haze = at(cam, "if (s.sky < 0.5) col = pkHaze(col, pkHazeKeep(s.dist), hit.dir);");
    const sky = at(cam, "if (s.sky > 0.5) col += pkAirLight;");
    // A halo alone emits nothing: no other light here does, so the paint has no pkEmit.
    expect(cam).not.toContain("pkEmit");
    expect(at(cam, "col = mix(uGround, col, s.coverage);")).toBeLessThan(plane);
    expect(plane).toBeLessThan(haze);
    expect(haze).toBeLessThan(sky);
    expect(sky).toBeLessThan(at(cam, "o = vec4(finish("));
    const lin = main(preprocess(shadeSource([matte()], [l, ambient(0.1)], { output: "linear", camera: "perspective", air: true })));
    const lPlane = at(lin, "if (s.sky < 0.5) col += pkAirLight;");
    const lUncovered = at(lin, "if (s.sky < 0.5) col += (1.0 - s.coverage) * pkAirLight;");
    const lHaze = at(lin, "float keep = pkHazeKeep(s.dist);");
    const lSky = at(lin, "if (s.sky > 0.5) col += pkAirLight;");
    expect(lPlane).toBeLessThan(at(lin, "col *= s.coverage;"));
    expect(at(lin, "col *= s.coverage;")).toBeLessThan(lUncovered);
    expect(lUncovered).toBeLessThan(lHaze);
    expect(lHaze).toBeLessThan(lSky);
    expect(lSky).toBeLessThan(at(lin, "o = pkLinearOut(col, pkAlpha);"));
    // Under the ortho camera no ray misses: the light in the air joins once, with no sky's part.
    const ortho = main(source([l], "ortho"));
    at(ortho, "col += pkAirLight;");
    expect(ortho).not.toContain("s.sky");
  });

  it("the fault halo-fixed reads the declared bulb from a uniform; the fault scatter-march-no-jitter swaps the closed form for an eight-step march", () => {
    const l = lamp({ ...LAMP, scatter: 0.5 });
    const honest = haloOf(source([l], "ortho"));
    expect(honest).toContain("vec3 lp = lamp_0_toSheet(u_lamp_0_at);");
    expect(honest).not.toContain("u_lamp_0_haloAt");
    const fixed = haloOf(source([l], "ortho", "#define PK_FAULT_HALO_FIXED\n"));
    expect(fixed).toContain("vec3 lp = lamp_0_toSheet(u_lamp_0_haloAt);");
    expect(fixed).not.toContain("vec3 lp = lamp_0_toSheet(u_lamp_0_at);");
    expect(l.uniforms.haloAt).toEqual(LAMP.at);
    // The lamp slid by the hook (`with`) keeps the bulb it was declared with in `haloAt`, not the slid one.
    const slid = l.with!(l.testPositions!(1));
    expect(slid.uniforms.at).not.toEqual(LAMP.at);
    expect(slid.uniforms.haloAt).toEqual(LAMP.at);
    // The GLSL text does not hold `at`: two halo lamps made fresh at different `at` (bar 01's frame loop) have equal
    // text, so the program cache key (shade.ts `ensure`) does not change and the moving lamp does not recompile.
    const moved = lamp({ ...LAMP, at: [0.7, 0.3, 0.8], scatter: 0.5 });
    expect(moved.glsl).toBe(l.glsl);
    expect(source([moved], "ortho", "#define PK_FAULT_HALO_FIXED\n")).toBe(source([l], "ortho", "#define PK_FAULT_HALO_FIXED\n"));
    expect(source([moved], "perspective")).toBe(source([l], "perspective"));
    const march = haloOf(source([l], "ortho", "#define PK_FAULT_SCATTER_MARCH_NO_JITTER\n"));
    expect(march).toContain("for (int i = 0; i < 8; i++) {");
    expect(march).toContain("float reach = 2.0 * max(-b, 0.0);");
    expect(march).not.toContain("atan(b / h)");
    expect(source([l], "perspective", "#define PK_FAULT_SCATTER_MARCH_NO_JITTER\n")).toContain("float reach = miss ? 2.0 * max(-b, 0.0) : s.dist;");
    // Neither define reaches a lamp with no scatter.
    expect(source([lamp(LAMP)], "ortho", "#define PK_FAULT_HALO_FIXED\n")).toBe(source([lamp(LAMP)], "ortho"));
  });
});

// Part B: the halo law's pure parts (src/checks/laws/halo.ts), the lamp declaring it, and the air rule that keeps the
// halo out of every other law's reading (ctx.ts `LAW_TERMS`, `airRule`, `airLightsOff`, `lightBack`, `restore`).

describe("the halo law (part B)", () => {
  it("bareTexels counts the sheet texels under the line before the erosion", () => {
    expect(bareTexels({ coverage: [1, 1, 1, 1], w: 2, h: 2 }, 0.99)).toBe(0);
    expect(bareTexels({ coverage: [0, 1, 0.5, 1], w: 2, h: 2 }, 0.99)).toBe(2);
  });

  it("bareCase: no bare texel skips, bare texels the erosion empties are partial, bare pixels are read", () => {
    expect(bareCase(0, 0)).toBe("skip");
    expect(bareCase(0, 500)).toBe("skip");
    // A 1-texel bare line: bareTexels counts it, the erosion (barePixels) leaves no pixel inside it.
    const g = { coverage: [1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], w: 16, h: 1 };
    expect(bareTexels(g, 0.99)).toBe(4);
    const eroded = barePixels({ coverage: [1, 1, 1, 0, 1, 1, 1], w: 7, h: 1 }, 7, 1, 0.99);
    expect(eroded.length).toBe(0);
    expect(bareCase(bareTexels({ coverage: [1, 1, 1, 0, 1, 1, 1], w: 7, h: 1 }, 0.99), eroded.length)).toBe("partial");
    expect(bareCase(30, 12)).toBe("read");
  });

  const LIM = { centre: threshold("relight.haloCentre", null), fit: threshold("relight.haloFit", null), band: threshold("relight.haloBand", null) };
  const place = (off: number) => ({ foot: [384, 60] as [number, number], centroid: [384 + off, 60] as [number, number], off, px: 756, peak: 0.52 });
  const good = (): Exclude<HaloReading, { notRead: string } | { broken: string }> => ({
    light: 0,
    places: [place(0), place(0)],
    profile: { row: 60, k: 1, misfit: 0.0004 },
    bare: { least: 0.004, mean: 0.006, px: 50_000 },
    zero: 0,
    band: { ratio: 1.53, run: 2, ideal: 1.307, px: 168 },
  });

  it("passes an honest reading, each part named", () => {
    const v = haloVerdict(good(), LIM);
    expect(v.status, v.line).toBe("pass");
    expect(v.line).toMatch(/^halo pass \(\(a\) .*; \(b\) .*; \(c\) .*; \(d\) .*2 px against a perfect ramp's 1\.31 px there, ratio 1\.530, at or under [\d.]+\)$/);
    expect(v.line.endsWith(`, at or under ${LIM.band})`), "the limit it names").toBe(true);
    expect(v.measured["halo.centre"]).toBe(0);
  });

  it.each([
    ["a", { places: [place(0), place(240)] }, /\(a\) FAIL: the halo is not centred on the lamp/],
    ["b", { profile: { row: 60, k: 1, misfit: 0.5 } }, /\(b\) FAIL: the halo's profile does not fit the closed form/],
    ["c (bare ground)", { bare: { least: 0, mean: 0, px: 10 } }, /\(c\) FAIL: the halo does not show over the bare ground/],
    ["c (lamp off)", { zero: 1e-3 }, /\(c\) FAIL: the halo stays with the lamp off/],
    ["d", { band: { ratio: 8, run: 8, ideal: 1, px: 100 } }, /\(d\) FAIL: the halo bands: .*8 px against a perfect ramp's 1\.00 px there, ratio 8\.000, over [\d.]+/],
  ])("fails (%s) alone", (_, patch, re) => {
    const v = haloVerdict({ ...good(), ...patch } as HaloReading, LIM);
    expect(v.status, v.line).toBe("fail");
    expect(v.line).toMatch(re);
    if ("band" in patch) expect(v.line, "the limit it names").toContain(`ratio 8.000, over ${LIM.band}`);
    expect((v.line.match(/FAIL:/g) ?? []).length).toBe(1);
  });

  it("(d) reads partial when its mask is under the shortest run that could fail, and passes at that floor", () => {
    // The shortest run over the limit against the 1 px least ideal run: a mask one px shorter can hold no run that fails.
    const least = Math.floor(LIM.band) + 1;
    expect(bandFloor(LIM.band)).toBe(least);
    const short = least - 1;
    const thin = haloVerdict({ ...good(), band: { ratio: short, run: short, ideal: 1, px: short } }, LIM);
    expect(thin.status, thin.line).toBe("partial");
    expect(partText(thin, "d", "partial")).toMatch(new RegExp(`^the closed form moves on ${short} px of the row, under the ${least} px the shortest run over [\\d.]+ needs`));
    expect(partText(thin, "d", "partial"), "the limit it names").toContain(`the shortest run over ${LIM.band} needs`);
    // The empty mask (a closed form everywhere flatter than the slope floor) reads partial, not a pass.
    expect(haloVerdict({ ...good(), band: { ratio: 0, run: 0, ideal: 0, px: 0 } }, LIM).status).toBe("partial");
    expect(haloVerdict({ ...good(), band: { ratio: 1, run: 1, ideal: 1, px: least } }, LIM).status).toBe("pass");
  });

  it("reads partial when it cannot read, and a fail outranks a partial", () => {
    // Task 29 owner ruling: a page with no bare ground skips (c)'s first half and names it; the level-0 half still judges.
    const none = haloVerdict({ ...good(), bare: { none: 4096 } }, LIM);
    expect(none.status).toBe("pass");
    expect(none.line).toContain("(c) bare ground: none on this page (none of its 4096 sheet texels has coverage 0); shown on test/pages/halo; with the lamp at level 0 the largest |halo alone| is 0");
    expect(none.measured["halo.barePx"]).toBeUndefined();
    const noneLit = haloVerdict({ ...good(), bare: { none: 4096 }, zero: 0.01 }, LIM);
    expect(noneLit.status).toBe("fail");
    expect(partText(noneLit, "c", "fail")).toMatch(/^the halo stays with the lamp off: bare ground: none on this page/);
    // Bare ground the erosion leaves no pixel inside is still partial.
    expect(haloVerdict({ ...good(), bare: { notRead: "no frame pixel lies 2 texels inside bare ground (coverage 0): 12 sheet texels are bare" } }, LIM).status).toBe("partial");
    expect(haloVerdict({ notRead: "x" }, LIM)).toMatchObject({ status: "partial", line: "halo PARTIAL (x)" });
    expect(haloVerdict({ broken: "y" }, LIM)).toMatchObject({ status: "fail", line: "halo FAIL (the reading throws: y)" });
    expect(haloVerdict({ ...good(), places: { notRead: "off" } }, LIM).status).toBe("partial");
    expect(haloVerdict({ ...good(), places: { notRead: "off" }, band: { ratio: 9, run: 9, ideal: 1, px: 9 } }, LIM).status).toBe("fail");
  });

  it("profileFit: the closed form fits itself at any scale, and a flat line does not", () => {
    const air = { density: 0.025, metres: 2 };
    const m = haloModelRow([0.4, 0.1, 0.9], 60, 960, 600, air);
    const y = Array.from(m, (v) => 0.003 * v);
    const f1 = profileFit(y, m);
    expect(f1.k).toBeCloseTo(0.003, 12);
    expect(f1.misfit).toBeLessThan(1e-12);
    expect(profileFit(y.map(() => 0.1), m).misfit).toBeGreaterThan(0.3);
    // The model peaks at the bulb's foot, x 0.4 of 960 (pixels 383 and 384 straddle it).
    expect(Math.max(m[383]!, m[384]!)).toBe(Math.max(...m));
  });

  it("idealRunRatio: a perfect ramp reads 1 within rounding; a flat top reads its width over the ideal run", () => {
    const FLOOR = 1 / (255 * 6);
    // A ramp of a level per 4 px (offset off the rounding ties): every run is 4 px, the ideal run 4 px, ratio 1.
    const ramp4 = Array.from({ length: 200 }, (_, x) => (x + 0.3) / (255 * 4));
    const r4 = idealRunRatio(ramp4, ramp4, FLOOR);
    expect(r4.ratio).toBeCloseTo(1, 9);
    expect(r4.run).toBe(4);
    expect(r4.px).toBe(198);
    // A level per 2.5 px: runs of 2 or 3 px, so at most ceil(2.5) / 2.5 = 1.2.
    const ramp25 = Array.from({ length: 200 }, (_, x) => (x + 0.3) / (255 * 2.5));
    expect(idealRunRatio(ramp25, ramp25, FLOOR).ratio).toBeCloseTo(1.2, 9);
    // Steeper than a level per px: runs of 1 px against an ideal floored at 1 px, ratio 1 (80 px stays under the clip).
    const steep = Array.from({ length: 80 }, (_, x) => (3 * x + 0.3) / 255);
    expect(idealRunRatio(steep, steep, FLOOR)).toMatchObject({ ratio: 1, run: 1, ideal: 1 });
    // A 16 px flat top on the level-per-2-px ramp reads 16 / 2 = 8.
    const ramp2 = Array.from({ length: 200 }, (_, x) => (x + 0.3) / (255 * 2));
    const flat = ramp2.map((v, x) => (x >= 81 && x < 97 ? ramp2[81]! : v)); // pixel 81 starts level 41, 97 is level 49
    const rf = idealRunRatio(flat, ramp2, FLOOR);
    expect(rf.run).toBe(16);
    expect(rf.ideal).toBeCloseTo(2, 9);
    expect(rf.ratio).toBeCloseTo(8, 9);
    // Off the mask (a closed form flatter than the floor) a flat counts nothing.
    expect(idealRunRatio(flat, ramp2.map(() => 0), FLOOR)).toEqual({ ratio: 0, run: 0, ideal: 0, px: 0 });
  });

  it("halfMaxCentroid: the core's centre, null on a black frame", () => {
    const w = 9;
    const v = new Float32Array(w * w);
    v[4 * w + 4] = 1;
    v[4 * w + 5] = 0.6;
    v[4 * w + 3] = 0.6;
    expect(halfMaxCentroid(v, w, w)).toEqual({ at: [4.5, 4.5], px: 3, peak: 1 });
    expect(halfMaxCentroid(new Float32Array(4), 2, 2)).toBeNull();
  });

  it("a lamp declares halo only when it sets scatter; the law reads partial under a camera ({ maps })", () => {
    const base: LampOptions = { at: [0.4, 0.1, 0.9], aim: [0.42, 0.45, 0], cone: 20, soft: 6, level: 1.1, kelvin: 3000 };
    expect(lamp(base).laws).toEqual(["falloff"]);
    expect(lamp({ ...base, scatter: null }).laws).toEqual(["falloff"]);
    expect(lamp({ ...base, scatter: 1 }).laws).toEqual(["falloff", "halo"]);
    expect(lamp({ ...base, scatter: 0.5, shadow: { soft: 0.5 } }).laws).toEqual(["falloff", "shadow", "halo"]);
    expect(CAMERA_MAPS.halo).toHaveProperty("maps");
  });

  it("the air rule: the halo law alone reads the light in the air; every other read sets scatter null on lights in the air only", async () => {
    expect(Object.entries(LAW_TERMS).filter(([, t]) => t.halo).map(([law]) => law)).toEqual(["halo"]);
    const calls: string[] = [];
    const h = { hook: async (s: string) => void calls.push(s) } as never;
    const lights = [{ id: "lamp", laws: [], props: {}, inAir: true as const }, { id: "ambient", laws: [], props: {} }];
    await airLightsOff({ h, lights });
    expect(calls).toEqual(["__paint.setLight(0, { scatter: null })"]);
    // A page with no light in the air makes no hook call.
    calls.length = 0;
    await airLightsOff({ h, lights: [lights[1]!] });
    expect(calls).toEqual([]);
    // restore() and lightBack keep it off while the law reads with it off, and leave it alone otherwise.
    await restore({ h, lights, off: ["halo"] });
    expect(calls.at(-1)).toBe('__paint.setLight(0, {"scatter":null})');
    calls.length = 0;
    await restore({ h, lights });
    expect(calls.some((s) => s.includes("scatter"))).toBe(false);
    await lightBack({ h, lights, off: ["halo"] }, 0);
    expect(calls.slice(-2)).toEqual(["__paint.setLight(0, null)", '__paint.setLight(0, {"scatter":null})']);
  });

  it("each law's terms are switched as the laws run one after another: what the next law reads comes back, the rest stays off", async () => {
    const calls: string[] = [];
    const h = { hook: async (s: string) => void calls.push(s) } as never;
    const lights = [{ id: "lamp", laws: [], props: { scatter: 1 }, inAir: true as const }, { id: "key", laws: [], props: { gobo: { kind: "window" } } }];
    const c = { h, lights } as unknown as Ctx;
    const air = (s: string) => s.includes("setAir");
    await airRule("shadow", c);
    expect(calls.slice(0, 2)).toEqual(['__paint.setLight(0, {"scatter":null})', '__paint.setLight(1, {"gobo":null})']);
    expect(calls.filter(air)).toHaveLength(1);
    expect(calls.find(air)).toContain("density: 0");
    // A restore inside the law keeps every one of them off.
    calls.length = 0;
    await restore(c);
    expect(calls.slice(-2)).toEqual(['__paint.setLight(0, {"scatter":null})', '__paint.setLight(1, {"gobo":null})']);
    // The gobo law reads the gobo and the haze; the halo stays off.
    calls.length = 0;
    await airRule("gobo", c);
    expect(calls.some((s) => s.includes("setLight(i, null)"))).toBe(true);
    expect(calls.some((s) => s.includes('"gobo":null'))).toBe(false);
    expect(calls.filter((s) => s.includes('"scatter":null'))).toHaveLength(1);
    expect(calls.find(air)).toContain("setAir(null)");
    // Two laws in a row with the haze on do not touch the air.
    calls.length = 0;
    await airRule("relief", c);
    expect(calls.some(air)).toBe(false);
  });
});
