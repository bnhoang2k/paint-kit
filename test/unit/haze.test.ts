// The air and the haze (Phase 4 Task 26 part A, glsl/air.ts): `PaintOptions.air` checked by `checkAir`; the CPU twins
// of `pkAirKeep` and `horizonDirOf`, with the edge where the view runs straight along up; the haze's sky read a hair
// above the horizon (`HORIZON_LIFT`); and the shade source with and without air, under each camera, with and without a
// surround. That a paint with no air draws exactly as before is the frame baseline's quick set (its pages have no air).
// Part B: the haze law's pure parts (src/checks/laws/haze.ts): `lineFit`, `hazePitched`, `hazeLight`, `moveShare`,
// `lnTo` and the verdict `hazeVerdict` on built readings.
import { describe, expect, it } from "vitest";
import { cameraRay } from "../../src/engine/camera.ts";
import { HAZE_MIN_SHARE, HAZE_PITCH, hazeLight, hazeLightFn, hazeMeasured, hazePitched, fitKeep, HAZE_MIN_CONTRAST, HALF_MIN_NORMAL, hazeTestDensity, hazeTestSpan, hazeVerdict, keepHatLn, lineFit, lnTo, moveOfAir, moveShare, type HazeReading, type SlotFit } from "../../src/checks/laws/haze.ts";
import { buildRamp } from "../../src/engine/palette.ts";
import { artistColours, artistRadiance, artistSky, type ArtistSkyOptions } from "../../src/engine/lights/artist-sky.ts";
import { skyColours } from "../../src/engine/lights/sky.ts";
import { HORIZON_EPS, HORIZON_LIFT, airKeep, checkAir, hazeDisplay, hazeOver, horizonDirOf, horizonFallback } from "../../src/engine/glsl/air.ts";
import { ambient, key } from "../../src/engine/lights/basic.ts";
import { sky, skyRadiance } from "../../src/engine/lights/sky.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import type { Vec3 } from "../../src/engine/palette.ts";
import { shadeSource } from "../../src/engine/shade.ts";
import type { Light } from "../../src/engine/types.ts";
import { preprocess } from "./glsl-preprocess.ts";
import { partText, partsAt } from "../verdict.ts";

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Vec3): Vec3 => {
  const l = len(a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

describe("PaintOptions.air: checkAir", () => {
  it("unset or null is no air; a valid air is copied", () => {
    expect(checkAir(undefined)).toBeNull();
    expect(checkAir(null)).toBeNull();
    const a = { density: 0.002, metres: 400 };
    const got = checkAir(a);
    expect(got).toEqual(a);
    expect(got).not.toBe(a);
    expect(checkAir({ density: 0, metres: 0 })).toEqual({ density: 0, metres: 0 });
  });

  it.each([
    ["a negative density", { density: -0.1, metres: 10 }, "paint-kit: air's density must be a finite number at or above 0, got -0.1"],
    ["a NaN density", { density: NaN, metres: 10 }, "paint-kit: air's density must be a finite number at or above 0, got NaN"],
    ["an infinite density", { density: Infinity, metres: 10 }, "paint-kit: air's density must be a finite number at or above 0, got Infinity"],
    ["a density that is a string", { density: "1", metres: 10 }, "paint-kit: air's density must be a finite number at or above 0, got 1"],
    ["a missing density", { metres: 10 }, "paint-kit: air's density must be a finite number at or above 0, got undefined"],
    ["a negative metres", { density: 0.1, metres: -1 }, "paint-kit: air's metres must be a finite number at or above 0, got -1"],
    ["an infinite metres", { density: 0.1, metres: -Infinity }, "paint-kit: air's metres must be a finite number at or above 0, got -Infinity"],
    ["a NaN metres", { density: 0.1, metres: NaN }, "paint-kit: air's metres must be a finite number at or above 0, got NaN"],
    ["a missing metres", { density: 0.1 }, "paint-kit: air's metres must be a finite number at or above 0, got undefined"],
  ])("refuses %s with a named RangeError", (_name, air, message) => {
    expect(() => checkAir(air)).toThrow(RangeError);
    expect(() => checkAir(air)).toThrow(message);
  });

  it.each([
    ["a number", 0.5],
    ["an array", [0.1, 10]],
    ["a string", "thick"],
  ])("refuses %s in place of { density, metres }", (_name, air) => {
    expect(() => checkAir(air)).toThrow(RangeError);
    expect(() => checkAir(air)).toThrow(/^paint-kit: air must be \{ density, metres \} or null, got /);
  });
});

describe("pkAirKeep's twin: airKeep", () => {
  it("is exp(-density x dist x metres): 1 at no distance or no density, e^-1 at one extinction length", () => {
    const a = { density: 0.002, metres: 400 };
    expect(airKeep(a, 0)).toBe(1);
    expect(airKeep({ density: 0, metres: 400 }, 7)).toBe(1);
    expect(airKeep({ density: 0.002, metres: 0 }, 7)).toBe(1);
    // 0.002 per metre x 400 metres per short side = 0.8 per short side: one extinction length is 1.25 short sides.
    expect(airKeep(a, 1.25)).toBeCloseTo(Math.exp(-1), 15);
    expect(airKeep(a, 2.5)).toBeCloseTo(Math.exp(-2), 15);
    // ln keep is a line in the distance (the haze law's (a) reads this form off the frame).
    for (const d of [0.3, 1, 4, 9]) expect(Math.log(airKeep(a, d))).toBeCloseTo(-0.8 * d, 12);
  });
});

describe("horizonDirOf's twin", () => {
  const UPS: Vec3[] = [[0, 0, 1], [0, 1, 0], [1, 0, 0], unit([0.3, -0.4, 0.86]), unit([-0.95, 0.2, 0.1])];
  const DIRS: Vec3[] = [unit([0, 0.9, -0.3]), unit([0.5, -0.2, -0.8]), unit([-0.7, 0.1, 0.7]), unit([0.01, 0.02, -1]), unit([1, 1, 0])];

  it("is the view projected onto the plane across up, normalised: unit, across up, toward the view", () => {
    for (const up of UPS)
      for (const d of DIRS) {
        const h = horizonDirOf(d, up);
        expect(len(h)).toBeCloseTo(1, 12);
        expect(Math.abs(dot(h, up))).toBeLessThan(1e-12);
        // The projection's direction: d's part across up, scaled up to unit length.
        const u = dot(d, up);
        const p: Vec3 = [d[0] - u * up[0], d[1] - u * up[1], d[2] - u * up[2]];
        if (len(p) < 1e-9) continue;
        expect(dot(h, unit(p))).toBeCloseTo(1, 12);
      }
  });

  it("reads up, not +z: with up +y a view down -z has a horizon along -z", () => {
    expect(horizonDirOf(unit([0, -0.5, -1]), [0, 1, 0]).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, 0, -1]);
    expect(horizonDirOf(unit([0, -0.5, -1]), [0, 0, 1]).map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, -1, 0]);
  });

  it("at a view straight along up (or within HORIZON_EPS of it) returns the fixed direction: up crossed with +x (+y near x)", () => {
    expect(horizonFallback([0, 0, 1])).toEqual([0, 1, 0]);
    for (const up of UPS) {
      const f = horizonFallback(up);
      expect(len(f)).toBeCloseTo(1, 12);
      expect(Math.abs(dot(f, up))).toBeLessThan(1e-12);
      for (const along of [up, up.map((v) => -v) as Vec3]) {
        const h = horizonDirOf(along, up);
        expect(h.every(Number.isFinite)).toBe(true);
        expect(h).toEqual(f);
      }
      // A view off up by under HORIZON_EPS takes the fallback too, so the divide never meets a rounding error's length.
      const side = horizonFallback(up);
      const near = unit([up[0] + 0.5 * HORIZON_EPS * side[0], up[1] + 0.5 * HORIZON_EPS * side[1], up[2] + 0.5 * HORIZON_EPS * side[2]]);
      expect(horizonDirOf(near, up)).toEqual(f);
    }
    // Up along x: crossed with +y, since x crossed with x is zero.
    expect(horizonFallback([1, 0, 0])).toEqual([0, 0, 1]);
  });
});

describe("the haze's light: the sky a hair above the horizon", () => {
  const Z: Vec3 = [0.2, 0.35, 0.8];
  const H: Vec3 = [0.7, 0.75, 0.8];
  it("pkSurround's twin gives nothing exactly at the horizon, so the haze reads HORIZON_LIFT above it: the horizon's colour", () => {
    for (const up of [[0, 0, 1], [0, 1, 0], unit([0.3, -0.4, 0.86])] as Vec3[]) {
      const h = horizonDirOf(unit([0.4, -0.6, -0.5]), up);
      // At the horizon itself the sky's gradient meets its cut (u <= 0 gives 0): a rounding error picks the side.
      expect(skyRadiance(Z, H, 0)).toEqual([0, 0, 0]);
      const lifted = unit([h[0] + HORIZON_LIFT * up[0], h[1] + HORIZON_LIFT * up[1], h[2] + HORIZON_LIFT * up[2]]);
      const u = dot(lifted, up);
      expect(u).toBeGreaterThan(0.99 * HORIZON_LIFT);
      // Far above float32's rounding of a unit dot product (2^-23, about 1.2e-7), so the sign never flips.
      expect(u).toBeGreaterThan(500 * 2 ** -23);
      const got = skyRadiance(Z, H, u);
      for (let k = 0; k < 3; k++) expect(Math.abs(got[k]! - H[k]!)).toBeLessThanOrEqual(HORIZON_LIFT * Math.abs(Z[k]! - H[k]!) + 1e-15);
    }
  });
});

describe("the shade source with air", () => {
  const m = [matte()];
  const withSky: Light[] = [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 }), sky({ level: 0.6, zenith: 1, horizon: 0.3 })];
  const noSky: Light[] = [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 }), ambient(0.2)];
  const src = (l: Light[], camera: "ortho" | "perspective", air: boolean, defines = "", output: "display" | "linear" = "display") =>
    shadeSource(m, l, { defines, output, camera, air });

  it("no air: no PK_AIR and no air code, under each camera and output; the option's default is no air", () => {
    for (const l of [withSky, noSky])
      for (const camera of ["ortho", "perspective"] as const)
        for (const output of ["display", "linear"] as const) {
          const s = src(l, camera, false, "", output);
          expect(shadeSource(m, l, { output, camera })).toBe(s);
          expect(s).not.toContain("#define PK_AIR");
          const kept = preprocess(s);
          for (const t of ["uAir", "pkAirKeep", "horizonDirOf", "pkHaze"]) expect(kept).not.toContain(t);
        }
  });

  it("under the ortho camera air defines PK_AIR and compiles uAir and pkAirKeep, but no haze term", () => {
    for (const l of [withSky, noSky]) {
      const s = src(l, "ortho", true);
      expect(s.split("#define PK_AIR\n").length).toBe(2);
      const kept = preprocess(s);
      expect(kept).toContain("uniform vec2 uAir;");
      expect(kept).toContain("float pkAirKeep(float dist)");
      for (const t of ["horizonDirOf", "pkHazeLight", "pkHaze(", "PK_HORIZON_LIFT"]) expect(kept).not.toContain(t);
      // main() is the ortho source's main() with no air: the haze's line is not in it.
      const main = (t: string) => t.slice(t.indexOf("void main()"));
      expect(main(kept)).toBe(main(preprocess(src(l, "ortho", false))));
    }
  });

  it("under a perspective camera with a surround the haze adds pkSurround toward the horizon, on surfaces only", () => {
    const kept = preprocess(src(withSky, "perspective", true));
    expect(kept).toContain("if (s.sky < 0.5) col = pkHaze(col, pkHazeKeep(s.dist), hit.dir);");
    expect(kept).toContain("return pkSurround(normalize(horizonDirOf(dir) + PK_HORIZON_LIFT * uUp));");
    expect(kept).toContain("return pkAirKeep(dist);");
    expect(kept).toContain("vec3 pkHaze(vec3 col, float keep, vec3 dir) { return col * keep + pkHazeLight(dir) * (1.0 - keep); }");
    // The constants are the twins'.
    expect(kept).toContain(`const float PK_HORIZON_EPS = ${HORIZON_EPS.toExponential(7)};`);
    expect(kept).toContain(`const float PK_HORIZON_LIFT = ${HORIZON_LIFT.toExponential(7)};`);
  });

  it("display: the haze is the last step before the finish, after the coverage mix, pkEmit and the screen", () => {
    // A screened paint, so the screen's lines are in the source; the visible sky makes pkEmit join.
    const s = preprocess(shadeSource(m, withSky, { screen: true, camera: "perspective", air: true }));
    const main = s.slice(s.indexOf("void main()"));
    const at = main.indexOf("if (s.sky < 0.5) col = pkHaze(col, pkHazeKeep(s.dist), hit.dir);");
    expect(at).toBeGreaterThan(-1);
    expect(main.split("pkHaze(").length).toBe(2);
    for (const before of ["vec3 col = m.albedo * L.diffuse + L.spec;", "col = mix(uGround, col, s.coverage);", "col += pkEmit;", "col = onScreen >= 1.0 ? scr : onScreen > 0.0 ? mix(col, scr, onScreen) : col;"]) {
      expect(main.indexOf(before)).toBeGreaterThan(-1);
      expect(main.indexOf(before)).toBeLessThan(at);
    }
    expect(main.indexOf("o = vec4(finish(col, pkFrag()), 1.0);")).toBeGreaterThan(at);
  });

  it("linear: the haze is an over layer after the premultiply and before the last line, and moves alpha", () => {
    const s = preprocess(shadeSource(m, withSky, { screen: true, output: "linear", camera: "perspective", air: true }));
    const main = s.slice(s.indexOf("void main()"));
    const at = main.indexOf("float keep = pkHazeKeep(s.dist);");
    expect(at).toBeGreaterThan(-1);
    const body = main.slice(at, main.indexOf("}", at));
    expect(body).toContain("col = pkHaze(col, keep, hit.dir);");
    expect(body).toContain("pkAlpha = keep * pkAlpha + (1.0 - keep);");
    expect(main.slice(main.lastIndexOf("if (s.sky < 0.5)", at), at)).toContain("if (s.sky < 0.5) {");
    for (const before of ["col *= s.coverage;", "col += (1.0 - s.coverage) * pkEmit;", "col = onScreen >= 1.0 ? scr : onScreen > 0.0 ? mix(col, scr, onScreen) : col;"]) {
      expect(main.indexOf(before)).toBeGreaterThan(-1);
      expect(main.indexOf(before)).toBeLessThan(at);
    }
    expect(main.indexOf("o = pkLinearOut(col, pkAlpha);")).toBeGreaterThan(at);
  });

  it("under a perspective camera with no surround the haze dims and adds no light", () => {
    const kept = preprocess(src(noSky, "perspective", true));
    expect(kept).toContain("if (s.sky < 0.5) col = pkHaze(col, pkHazeKeep(s.dist), hit.dir);");
    expect(kept).not.toContain("pkSurround");
    const light = kept.slice(kept.indexOf("vec3 pkHazeLight(vec3 dir) {"), kept.indexOf("float pkHazeKeep(float dist)"));
    expect(light).toContain("return vec3(0.0);");
  });

  it("the two faults compile only under their defines", () => {
    const grey = preprocess(src(withSky, "perspective", true, "#define PK_FAULT_FOG_CONSTANT_GREY\n"));
    expect(grey).toContain("return vec3(dot(uGround, vec3(0.2126, 0.7152, 0.0722)));");
    expect(grey.slice(grey.indexOf("vec3 pkHazeLight"))).not.toContain("pkSurround(normalize(horizonDirOf");
    const row = preprocess(src(withSky, "perspective", true, "#define PK_FAULT_HAZE_SCREEN_GRADIENT\n"));
    // The screen fault reads distance through the kept camera, cast as pkCameraHit casts its ray.
    expect(row).toContain("uniform vec3 uFaultEye;");
    expect(row).toContain("uniform mat4 uFaultInvViewProj;");
    expect(row).toContain("vec4 fa = uFaultInvViewProj * vec4(fndc, -1.0, 1.0);");
    expect(row).toContain("return pkAirKeep(-uFaultEye.z / fdir.z);");
    expect(row).not.toContain("return pkAirKeep(dist);");
    const honest = preprocess(src(withSky, "perspective", true));
    expect(honest).not.toContain("uGround, vec3(0.2126");
    expect(honest).not.toContain("uFault");
    expect(honest).toContain("return pkAirKeep(dist);");
  });
});

// The tail of main() on one pixel, as the CPU twin of the shade source's order (shade.ts): the display mixes the lit
// colour onto the page's ground by coverage, adds the emitted light, then hazes (DISPLAY_GROUND, DISPLAY_ADDED,
// DISPLAY_HAZE; no screen here). The linear output premultiplies (with no screen, lit x coverage + emit), then lays the
// haze over (LINEAR_PREMULTIPLY, LINEAR_HAZE). A sky pixel (the ray misses the plane) takes no haze in either.
type Px = { lit: Vec3; ground: Vec3; coverage: number; emit: Vec3; sky: boolean };
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale3 = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const tailDisplay = (p: Px, keep: number, H: Vec3): Vec3 => {
  const col = add3(mix3(p.ground, p.lit, p.coverage), p.emit);
  return p.sky ? col : hazeDisplay(col, keep, H);
};
const tailLinear = (p: Px, keep: number, H: Vec3): { rgb: Vec3; a: number } => {
  const rgb = add3(scale3(p.lit, p.coverage), p.emit);
  return p.sky ? { rgb, a: p.coverage } : hazeOver(rgb, p.coverage, keep, H);
};
const close3 = (a: Vec3, b: Vec3, eps = 1e-12) => a.forEach((v, k) => expect(Math.abs(v - b[k]!)).toBeLessThanOrEqual(eps));

describe("the haze covers everything the ray meets on the plane (CPU twin of main()'s tail)", () => {
  const H: Vec3 = [0.62, 0.68, 0.76];
  const ground: Vec3 = [0.9, 0.88, 0.84];
  const none: Vec3 = [0, 0, 0];
  const keep = airKeep({ density: 0.004, metres: 400 }, 1.013);

  it("display: bare ground (coverage 0) reads mix(ground, H, 1 - keep)", () => {
    const got = tailDisplay({ lit: [0.3, 0.2, 0.1], ground, coverage: 0, emit: none, sky: false }, keep, H);
    close3(got, mix3(ground, H, 1 - keep));
    // And a covered pixel next to it fades by the same share, so the sheet's edge has no seam in the air.
    const lit: Vec3 = [0.3, 0.2, 0.1];
    close3(tailDisplay({ lit, ground, coverage: 1, emit: none, sky: false }, keep, H), mix3(lit, H, 1 - keep));
  });

  it("linear: the over layer composited over any scene B is the display's haze of the whole composite", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let i = 0; i < 50; i++) {
      const a = rnd(), k = rnd();
      const straight: Vec3 = [rnd(), rnd(), rnd()];
      const rgb = scale3(straight, a);
      const B: Vec3 = [rnd(), rnd(), rnd()];
      const Hi: Vec3 = [rnd(), rnd(), rnd()];
      const o = hazeOver(rgb, a, k, Hi);
      // Premultiplied over: out = rgb' + (1 - a') x B.
      const out = add3(o.rgb, scale3(B, 1 - o.a));
      close3(out, hazeDisplay(add3(rgb, scale3(B, 1 - a)), k, Hi), 1e-12);
      expect(o.a).toBeGreaterThanOrEqual(a - 1e-15);
      expect(o.a).toBeLessThanOrEqual(1);
    }
    // Bare ground (rgb 0, a 0) becomes the air itself: alpha 1 - keep, colour (1 - keep) x H.
    const bare = tailLinear({ lit: [0.3, 0.2, 0.1], ground, coverage: 0, emit: none, sky: false }, keep, H);
    expect(bare.a).toBeCloseTo(1 - keep, 14);
    close3(bare.rgb, scale3(H, 1 - keep));
    // With no surround H is 0: the haze only dims, and the scene behind is dimmed by keep.
    const dim = hazeOver([0.2, 0.1, 0.05], 0.5, keep, none);
    close3(dim.rgb, [0.2 * keep, 0.1 * keep, 0.05 * keep]);
  });

  it("emitted light on a pixel whose ray meets the plane is dimmed by keep, in both outputs", () => {
    const E: Vec3 = [1.5, 0.6, 0.1];
    for (const coverage of [1, 0]) {
      const p = { lit: none, ground: none, coverage, emit: E, sky: false };
      close3(tailDisplay(p, keep, none), scale3(E, keep));
      close3(tailLinear(p, keep, none).rgb, scale3(E, keep));
    }
  });

  it("a sky pixel (the ray misses the plane) is unchanged, in both outputs", () => {
    const sky: Vec3 = [0.5, 0.6, 0.9];
    const p = { lit: none, ground, coverage: 0, emit: sky, sky: true };
    close3(tailDisplay(p, 0, H), add3(ground, sky));
    const lin = tailLinear(p, 0, H);
    close3(lin.rgb, sky);
    expect(lin.a).toBe(0);
  });
});


describe("the haze law (part B): pure parts", () => {
  it("lineFit: misfit 0 on a line, its slope; near 1 with no relation; null with no spread in x", () => {
    const x = Array.from({ length: 50 }, (_, i) => 0.7 + i * 0.01);
    const f = lineFit(x, x.map((d) => 0.3 - 1.0 * d))!;
    expect(f.slope).toBeCloseTo(-1, 12);
    expect(f.misfit).toBeLessThan(1e-6);
    // y = (x - mean)^2 is symmetric about the mean: x explains none of it.
    const m = x.reduce((a, b) => a + b) / x.length;
    expect(lineFit(x, x.map((d) => (d - m) ** 2))!.misfit).toBeGreaterThan(0.999);
    // y that does not change: misfit 1 (the ground does not fade).
    expect(lineFit(x, x.map(() => 2))!.misfit).toBe(1);
    expect(lineFit([1, 1, 1], [1, 2, 3])).toBeNull();
    expect(lineFit([1], [1])).toBeNull();
  });

  it("lineFit: a line in the row is off a line in distance by the camera's curve (the screen fault's (a))", () => {
    const d = Array.from({ length: 100 }, (_, i) => 0.7 / Math.cos((20 + 0.4 * i) * Math.PI / 180));
    const row = d.map((_, i) => i);
    const ln = row.map((r) => -0.01 * r);
    expect(lineFit(row, ln)!.misfit).toBeLessThan(1e-6);
    expect(lineFit(d, ln)!.misfit).toBeGreaterThan(0.1);
  });

  it("hazePitched: keeps the eye and the fov, and turns the view up by HAZE_PITCH degrees toward up", () => {
    const steep = { kind: "perspective" as const, eye: [0, -0.68944, 0.65786] as [number, number, number], target: [0, -0.13743, 0] as [number, number, number], up: [0, 0, 1] as [number, number, number], fovY: 40 };
    const t = hazePitched(steep, HAZE_PITCH);
    expect(t.eye).toEqual(steep.eye);
    expect(t.fovY).toBe(40);
    const angle = (c: typeof steep) => {
      const f = [c.target[0] - c.eye[0], c.target[1] - c.eye[1], c.target[2] - c.eye[2]];
      return (Math.acos(-f[2]! / Math.hypot(f[0]!, f[1]!, f[2]!)) * 180) / Math.PI;
    };
    expect(angle(steep)).toBeCloseTo(40, 3);
    expect(angle(t) - angle(steep)).toBeCloseTo(HAZE_PITCH, 9);
    // The middle column's top row looks 80 degrees off the sheet's normal after the tip.
    const r = cameraRay(t, [0, 1], 960 / 600);
    expect((Math.acos(-r.dir[2] / Math.hypot(...r.dir)) * 180) / Math.PI).toBeCloseTo(80, 3);
  });

  it("hazeLight: the sky a hair above the horizon from the tokens, HORIZON_LIFT of the way to the zenith", () => {
    const cols: Vec3[] = [[0.8, 0.78, 0.7], [0.1, 0.2, 0.5], [0.5, 0.6, 0.7]];
    const props = { level: 0.95, zenith: 1, horizon: 0.5 };
    const z = skyColours(props, buildRamp(cols[0]!, cols[1]!, cols.slice(2)));
    const h = hazeLight(cols, props);
    for (let k = 0; k < 3; k++) {
      expect(Math.abs(h[k]! - z.horizon[k]!)).toBeLessThanOrEqual(1.0001 * HORIZON_LIFT * Math.abs(z.zenith[k]! - z.horizon[k]!) + 1e-15);
    }
  });

  it("lnTo and moveShare: an honest haze gives ln |C - H| a line in d of slope -density x metres, and a move of 1 - keep", () => {
    const H: Vec3 = [0.4, 0.5, 0.6];
    const H2: Vec3 = [0.2, 0.3, 0.9];
    const C0: Vec3 = [0.7, 0.6, 0.3];
    const n = 500;
    const d = Float32Array.from({ length: n }, (_, i) => 0.7 + (0.8 * i) / n);
    const keep = Array.from(d, (x) => Math.exp(-1 * x));
    const frame = (f: (i: number, k: number) => number) => Float32Array.from({ length: 4 * n }, (_, j) => ((j & 3) === 3 ? 1 : f(j >> 2, j & 3)));
    const declared = frame((i, k) => C0[k]! * keep[i]! + H[k]! * (1 - keep[i]!));
    const set = { slot: 0, p: Int32Array.from({ length: n }, (_, i) => i), d, row: Float32Array.from({ length: n }, (_, i) => i) };
    const l = lnTo(declared, set, H);
    const f = lineFit(l.d, l.ln)!;
    expect(f.slope).toBeCloseTo(-1, 4);
    expect(f.misfit).toBeLessThan(1e-3);
    // (b1): on = C0 keep + H (1 - keep), off = C0 keep; after the swap the same with H2.
    const off = frame((i, k) => C0[k]! * keep[i]!);
    const onS = frame((i, k) => C0[k]! * keep[i]! + H2[k]! * (1 - keep[i]!));
    const share = moveShare(set.p, declared, off, onS, off, [H2[0] - H[0], H2[1] - H[1], H2[2] - H[2]]);
    expect(share).toBeCloseTo(keep.reduce((a, k) => a + (1 - k), 0) / n, 5);
    // A grey that does not come from the sky: D and D' are 0.
    expect(moveShare(set.p, off, off, off, off, [1, 0, 0])).toBe(0);
  });

  it("moveOfAir: two densities give the same normalised move, about 1 when honest and 0 for a grey not from the sky", () => {
    const H: Vec3 = [0.4, 0.5, 0.6];
    const H2: Vec3 = [0.2, 0.3, 0.9];
    const C0: Vec3 = [0.7, 0.6, 0.3];
    const n = 400;
    const d = Float64Array.from({ length: n }, (_, i) => 1.2 + (0.3 * i) / n);
    const p = Int32Array.from({ length: n }, (_, i) => i);
    const frame = (f: (i: number, k: number) => number) => Float32Array.from({ length: 4 * n }, (_, j) => ((j & 3) === 3 ? 1 : f(j >> 2, j & 3)));
    const dH = [H2[0] - H[0], H2[1] - H[1], H2[2] - H[2]];
    const shares = [{ density: 0.0025, metres: 400 }, { density: 0.0004, metres: 400 }].map((air) => {
      const keep = Array.from(d, (x) => airKeep(air, x));
      const off = frame((i, k) => C0[k]! * keep[i]!);
      const on = frame((i, k) => C0[k]! * keep[i]! + H[k]! * (1 - keep[i]!));
      const onS = frame((i, k) => C0[k]! * keep[i]! + H2[k]! * (1 - keep[i]!));
      const m = moveOfAir(moveShare(p, on, off, onS, off, dH), d, air);
      if ("notRead" in m) throw new Error(m.notRead);
      // A grey not from the sky reads 0 at this density as well.
      expect(moveOfAir(moveShare(p, off, off, off, off, dH), d, air)).toMatchObject({ share: 0 });
      return m;
    });
    // The raw shares differ almost fourfold (the far ground's 1 - keep, 0.741 against 0.194), the normalised ones do not.
    expect(shares[0]!.raw / shares[1]!.raw).toBeGreaterThan(3.5);
    for (const m of shares) expect(m.share).toBeCloseTo(1, 6);
    expect(shares[0]!.share).toBeCloseTo(shares[1]!.share, 6);
    // Too little haze to divide by, or no air: not judged, with the reason.
    const thin = { density: 1e-6, metres: 400 };
    expect(1 - airKeep(thin, 1.5)).toBeLessThan(HAZE_MIN_SHARE);
    expect(moveOfAir(0, d, thin)).toMatchObject({ notRead: expect.stringMatching(/under 0.02, too little haze/) });
    expect(moveOfAir(0, d, null)).toMatchObject({ notRead: expect.stringMatching(/no air/) });
  });
});

describe("the haze law (part B): hazeVerdict", () => {
  const lim = { fit: 0.039, move: 0.5 };
  const fit = (misfit: number, slope = -1): SlotFit["fit"] => ({ slope, misfit, n: 1000 });
  const slotsOf = (misfit: number, slope = -1, row?: number): SlotFit[] => [0, 1].map((slot) => ({ slot, px: 1000, fit: fit(misfit, slope), ...(row === undefined ? {} : { row: fit(row) }) }));
  const honest = (): Extract<HazeReading, { sky: number }> => ({ sky: 2, near: slotsOf(0.01), move: { share: 1, raw: 0.73, predicted: 0.73, px: 5000 }, dark: slotsOf(0.001), pitch: { camera: { kind: "ortho" }, deg: HAZE_PITCH, slots: slotsOf(0.015, -1, 0.18) } });

  it("an honest reading passes, each part named", () => {
    const v = hazeVerdict(honest(), lim);
    expect(v.status, v.line).toBe("pass");
    expect(v.line).toMatch(/^haze pass \(\(a\) .*; \(b\) .*; \(b\) .*; \(c\) .*\)$/);
    expect(v.measured).toEqual(hazeMeasured(honest()));
    expect(v.measured["haze.rowFit"]).toBe(0.18);
  });

  it("(a) fails on a misfit at or over the limit", () => {
    const v = hazeVerdict({ ...honest(), near: slotsOf(0.039) }, lim);
    expect(v.status).toBe("fail");
    expect(partText(v, "a", "fail")).toMatch(/^the ground does not fade/);
  });

  it("(b1) fails on a move at or under the limit (a grey not from the sky reads 0)", () => {
    const v = hazeVerdict({ ...honest(), move: { share: 0, raw: 0, predicted: 0.73, px: 5000 } }, lim);
    expect(v.status).toBe("fail");
    expect(partText(v, "b", "fail")).toMatch(/^the haze does not follow the sky's tokens/);
    expect(partsAt(v, "fail", "ac")).toEqual([]);
    // The move is judged as a share of the haze the page's own air predicts: a thin air's honest haze passes too.
    const thin = hazeVerdict({ ...honest(), move: { share: 0.999, raw: 0.19, predicted: 0.1902, px: 5000 } }, lim);
    expect(thin.status, thin.line).toBe("pass");
    expect(thin.line).toMatch(/moves 0\.1900 of the sky's own change, 0\.9990 of the 0\.1902 the page's air predicts there, over 0\.5/);
    expect(thin.measured).toMatchObject({ "haze.move": 0.999, "haze.moveRaw": 0.19, "haze.movePredicted": 0.1902 });
  });

  it("(b2) fails when the far ground brightens with the sky at level 0 (a rising slope), even on a line", () => {
    const v = hazeVerdict({ ...honest(), dark: slotsOf(0.001, 0.4) }, lim);
    expect(v.status).toBe("fail");
    expect(partText(v, "b", "fail")).toMatch(/^with the sky at level 0 the air adds light/);
  });

  it("(c) fails when the row fits (a haze on the screen), and when the distance fit breaks after the tip", () => {
    const screen = hazeVerdict({ ...honest(), pitch: { camera: { kind: "ortho" }, deg: HAZE_PITCH, slots: slotsOf(0.015, -1, 0.0005) } }, lim);
    expect(screen.status).toBe("fail");
    expect(partText(screen, "c", "fail")).toMatch(/^.*the fit against the screen row holds/);
    const frozen = hazeVerdict({ ...honest(), pitch: { camera: { kind: "ortho" }, deg: HAZE_PITCH, slots: slotsOf(0.2, -1, 0.18) } }, lim);
    expect(partText(frozen, "c", "fail")).toMatch(/^.*the fit against distance does not hold/);
    expect(frozen.line).not.toMatch(/screen row holds/);
  });

  it("partial parts and whole-law partials; a fail outranks a partial; broken fails", () => {
    expect(hazeVerdict({ notRead: "no sky" }, lim)).toMatchObject({ status: "partial", line: "haze PARTIAL (no sky)" });
    expect(hazeVerdict({ broken: "boom" }, lim).status).toBe("fail");
    const part = hazeVerdict({ ...honest(), move: { notRead: "one token" } }, lim);
    expect(part.status).toBe("partial");
    expect(partText(part, "b", "partial")).toMatch(/^one token/);
    expect(hazeVerdict({ ...honest(), move: { notRead: "one token" }, near: slotsOf(0.5) }, lim).status).toBe("fail");
  });
});

describe("the haze law reads an artist sky per pixel (Phase 4 Task 2 part B)", () => {
  const cols: Vec3[] = [[0.8, 0.78, 0.7], [0.1, 0.2, 0.5], [0.5, 0.6, 0.7]];
  const named = { zenith: [0.2, 0.3, 0.6] as Vec3, haze: [0.7, 0.45, 0.25] as Vec3, warm: [0.8, 0.5, 0.2] as Vec3, sol: [0.9, 0.8, 0.5] as Vec3 };
  const shape = { uB: 0.035, uW: 0.078, q: 143, gc: 0.021 };
  const sun: Vec3 = [0.087, 0.995, 0.052];
  const artist = artistSky({
    zenith: { token: "zenith", strength: 0.1 },
    haze: { token: "haze", strength: 0.4 },
    warm: { token: "warm", strength: 0.5 },
    sol: { token: "sol", strength: 0.8 },
    sun,
    shape,
  });
  const info = { id: artist.id, props: artist.props };
  const UP: Vec3 = [0, 0, 1];

  it("hazeLightFn: lights.sky gives one colour at every direction, hazeLight bit for bit", () => {
    const props = { level: 0.95, zenith: 1, horizon: 0.5 };
    const f = hazeLightFn({ id: "sky", props }, cols, {}, UP);
    expect(f([0, 1, -0.3])).toEqual(hazeLight(cols, props));
    expect(f([1, 0, -0.3])).toEqual(f([0, 1, -0.3]));
  });

  it("hazeLightFn: an artist sky's is its radiance at the lifted horizon direction, which changes with the azimuth", () => {
    const f = hazeLightFn(info, cols, named, UP);
    const c = artistColours(artist.props as unknown as ArtistSkyOptions, { named });
    const dir: Vec3 = [0.3, 0.9, -0.2];
    const h = horizonDirOf(dir, UP);
    const lifted = unit([h[0] + HORIZON_LIFT * UP[0], h[1] + HORIZON_LIFT * UP[1], h[2] + HORIZON_LIFT * UP[2]]);
    expect(f(dir)).toEqual(artistRadiance(c, shape, sun, UP, "none", lifted));
    // The view's elevation does not matter (only its horizon azimuth does); another azimuth reads a different light.
    expect(f([0.3, 0.9, -0.7])).toEqual(f(dir));
    const other = f([-0.9, 0.3, -0.2]);
    expect(Math.abs(other[0] - f(dir)[0]) / f(dir)[0]).toBeGreaterThan(0.01);
  });

  it("moveShare: a per-pixel dH (3 numbers a pixel) reads the same as one dH repeated, and each pixel against its own", () => {
    const far = Int32Array.from([0, 1]);
    const off = new Float32Array(8);
    const on = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1]);
    // Pixel 0's red moved 0.5, pixel 1's red moved 0.5.
    const onS = new Float32Array([0.5, 0, 0, 1, 0.5, 0, 0, 1]);
    expect(moveShare(far, on, off, onS, off, [1, 0, 0, 1, 0, 0])).toBeCloseTo(moveShare(far, on, off, onS, off, [1, 0, 0]), 12);
    // Against dH 1 and dH 2: shares 0.5 and 0.25, mean 0.375.
    expect(moveShare(far, on, off, onS, off, [1, 0, 0, 2, 0, 0])).toBeCloseTo(0.375, 12);
  });

  it("lnTo: per-pixel colours (3 numbers a pixel) measure each pixel against its own", () => {
    const s = { slot: 0, p: Int32Array.from([0, 1]), d: Float32Array.from([1, 2]), row: Float32Array.from([0, 1]) };
    const data = [1, 1, 1, 1, 3, 3, 3, 1];
    const l = lnTo(data, s, [0, 1, 1, 1, 3, 3]);
    expect(l.ln[0]).toBeCloseTo(Math.log(1), 12);
    expect(l.ln[1]).toBeCloseTo(Math.log(2), 12);
  });
});

describe("the haze law reads any surface: keepHat", () => {
  const H: Vec3 = [0.4, 0.5, 0.6];
  const n = 600;
  const d = Float32Array.from({ length: n }, (_, i) => 0.7 + (0.8 * i) / n);
  const set = { slot: 0, p: Int32Array.from({ length: n }, (_, i) => i), d, row: Float32Array.from({ length: n }, (_, i) => i) };
  const frame = (f: (i: number, k: number) => number) => Float32Array.from({ length: 4 * n }, (_, j) => ((j & 3) === 3 ? 1 : f(j >> 2, j & 3)));
  // Waves: C_off differs by pixel in colour and brightness (no two pixels alike).
  const waves = (i: number, k: number) => 0.15 + 0.5 * Math.abs(Math.sin(0.37 * i + 1.3 * k)) + 0.1 * k;

  it("a surface with a different colour at every pixel recovers keep(d), a line of slope -density x metres", () => {
    const keep = Array.from(d, (x) => Math.exp(-1.2 * x));
    const off = frame(waves);
    const on = frame((i, k) => H[k]! + (waves(i, k) - H[k]!) * keep[i]!);
    const l = keepHatLn(on, off, set, H);
    expect(l.ln.length).toBe(n);
    for (let i = 0; i < n; i++) expect(Math.exp(l.ln[i]!)).toBeCloseTo(keep[i]!, 6);
    const f = lineFit(l.d, l.ln)!;
    expect(f.slope).toBeCloseTo(-1.2, 4);
    expect(f.misfit).toBeLessThan(1e-4);
    // The old reading (ln |C - H| against d) does not fit the same frame: the surface's own spread is in it.
    const old = lnTo(on, set, H);
    expect(lineFit(old.d, old.ln)!.misfit).toBeGreaterThan(0.3);
  });

  it("a grey haze does not fit: its keepHat is no exponential of d", () => {
    const keep = Array.from(d, (x) => Math.exp(-1.2 * x));
    const G = 0.9;
    const off = frame(waves);
    const on = frame((i, k) => waves(i, k) * keep[i]! + G * (1 - keep[i]!));
    const f = fitKeep(on, off, [set], H, false)[0]!;
    expect(f.fit!.misfit).toBeGreaterThan(0.039);
  });

  it("a pixel whose air-off colour is the haze's light is left out (no haze to read)", () => {
    const keep = Array.from(d, (x) => Math.exp(-1.2 * x));
    const off = frame((i, k) => (i < 100 ? H[k]! : waves(i, k)));
    const on = frame((i, k) => H[k]! + (off[4 * i + k]! - H[k]!) * keep[i]!);
    const l = keepHatLn(on, off, set, H);
    expect(l.ln.length).toBe(n - 100);
    expect(l.offered).toBe(n);
    // Just under the contrast: left out; just over: kept.
    const one = { ...set, p: Int32Array.from([0]), d: d.slice(0, 1), row: set.row.slice(0, 1) };
    const near = (m: number) => {
      const c = m * HAZE_MIN_CONTRAST * (Math.hypot(...H) + Math.hypot(H[0]! + m * 0, ...H.slice(1)));
      const o = Float32Array.from([H[0]! + c, H[1]!, H[2]!, 1]);
      return keepHatLn(o, o, one, H).ln.length;
    };
    expect(near(0.5)).toBe(0);
    expect(near(2)).toBe(1);
  });

  it("(b2): with H = 0, pixels under half float's smallest normal value (2^-14) are left out; the honest line above it fits", () => {
    const keep = Array.from(d, (x) => Math.exp(-1.2 * x));
    const STEP = 2 ** -24; // half float's subnormal step
    const dark = (i: number) => i % 6 === 0; // every sixth pixel: all three channels under 2^-14, in multiples of 2^-24
    const offV = (i: number, k: number) => (dark(i) ? STEP * (150 + ((i * 37 + k * 11) % 400)) : 0.05 + 0.4 * Math.abs(Math.sin(0.37 * i + 1.3 * k)));
    const off = frame(offV);
    const on = frame((i, k) => (dark(i) ? Math.round((offV(i, k) * keep[i]!) / STEP) * STEP : offV(i, k) * keep[i]!));
    const l = keepHatLn(on, off, set, [0, 0, 0]);
    expect(l.ln.length).toBe(n - Math.ceil(n / 6));
    const f = lineFit(l.d, l.ln)!;
    expect(f.slope).toBeCloseTo(-1.2, 3);
    expect(f.misfit).toBeLessThan(0.033); // relight.hazeFit
    expect(HALF_MIN_NORMAL).toBe(2 ** -14);
  });

  it("a slot offering MIN_SET_PX that counts fewer is short (partial); one offering fewer is left out", () => {
    const off = frame((i, k) => H[k]!);
    const f = fitKeep(off, off, [set, { ...set, slot: 1, p: set.p.slice(0, 10), d: d.slice(0, 10), row: set.row.slice(0, 10) }], H, false);
    expect(f.map((x) => x.slot)).toEqual([0]);
    expect(f[0]).toMatchObject({ short: true, fit: null });
    const v = hazeVerdict({ sky: 0, near: f, move: { notRead: "x" }, dark: { notRead: "x" }, pitch: { notRead: "x" } }, { fit: 0.039, move: 0.5 });
    expect(v.status).toBe("partial");
    expect(partText(v, "a", "partial")).toMatch(/^slot 0 counts under/);
  });

  it("(b2): with H = 0 keepHat is C_on . C_off / |C_off|^2; light the air adds reads over 1", () => {
    const keep = Array.from(d, (x) => Math.exp(-1.2 * x));
    const off = frame(waves);
    const honest = fitKeep(frame((i, k) => waves(i, k) * keep[i]!), off, [set], [0, 0, 0], false)[0]!;
    expect(honest.fit!.slope).toBeCloseTo(-1.2, 4);
    expect(honest.keepMax!).toBeLessThanOrEqual(1);
    const lit = fitKeep(frame((i, k) => waves(i, k) * keep[i]! + 0.8 * (1 - keep[i]!)), off, [set], [0, 0, 0], false)[0]!;
    expect(lit.keepMax!).toBeGreaterThan(1 + 2 ** -9);
    const lim = { fit: 0.5, move: 0.5 };
    const ok = hazeVerdict({ sky: 0, near: [honest], move: { notRead: "x" }, dark: [honest], pitch: { notRead: "x" } }, lim);
    expect(ok.line).toMatch(/\(b\) .*none over 1\.002/);
    expect(partText(hazeVerdict({ sky: 0, near: [honest], move: { notRead: "x" }, dark: [{ ...honest, keepMax: 1.01 }], pitch: { notRead: "x" } }, lim), "b", "fail")).toMatch(/^with the sky at level 0 the air adds light/);
  });

  it("(c) names a tip down when the tip up had no slot", () => {
    const f = [{ slot: 0, px: 1000, fit: { slope: -1, misfit: 0.01, n: 1000 }, row: { slope: -1, misfit: 0.2, n: 1000 } }];
    const v = hazeVerdict({ sky: 0, near: [], move: { notRead: "x" }, dark: { notRead: "x" }, pitch: { camera: { kind: "ortho" }, deg: -HAZE_PITCH, slots: f } }, { fit: 0.039, move: 0.5 });
    expect(v.line).toMatch(/camera tipped down 20 degrees/);
    expect(v.measured["haze.pitchDeg"]).toBe(-HAZE_PITCH);
  });

  it("the (c) test span and density follow from the read error, the limit and the view's farthest distance", () => {
    // 1.5 x sqrt(12) x 2^-9 / 0.039
    expect(hazeTestSpan(0.039)).toBeCloseTo((1.5 * Math.sqrt(12) * 2 ** -9) / 0.039, 12);
    expect(hazeTestSpan(0.039)).toBeCloseTo(0.26, 2);
    // keep falls to 0.5 at the farthest read distance
    const d = 0.235;
    const metres = 400;
    expect(airKeep({ density: hazeTestDensity(d, metres), metres }, d)).toBeCloseTo(0.5, 12);
  });
});
