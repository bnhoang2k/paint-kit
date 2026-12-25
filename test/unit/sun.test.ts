// lights.sun (Phase 4 Task 25 part A): the light's shape, where its disc lands (camera.ts sunDiscPixel), the disc and
// glow's closed form (lights/sun.ts sunDome, glowPeak), the sun below the horizon, and the sky's resolved data (skyData).
import { describe, expect, it } from "vitest";
import { cameraRay, sheetToPixel, sunDiscPixel } from "../../src/engine/camera.ts";
import { key } from "../../src/engine/lights/basic.ts";
import { sky } from "../../src/engine/lights/sky.ts";
import { SUN_DISC, SUN_DISC_GAIN, SUN_GLOW, glowPeak, skyData, sun, sunDome } from "../../src/engine/lights/sun.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { buildRamp, luminance, oklchToLinear, type Vec3 } from "../../src/engine/palette.ts";
import { paletteLight } from "../../src/engine/lights/basic.ts";
import { shadeSource } from "../../src/engine/shade.ts";
import type { Camera } from "../../src/engine/types.ts";

const D2R = Math.PI / 180;
const VIEW = { w: 960, h: 600 };
// The sun page's camera (test/pages/sun/notes.md) and a second, turned one, so the rows hold off the page's own numbers.
const CAMERAS: Camera[] = [
  { kind: "perspective", eye: [0, -0.64941, 0.13222], target: [0, 0, 0], up: [0, 0, 1], fovY: 60 },
  { kind: "perspective", eye: [0.4, -0.9, 0.5], target: [-0.1, 0.2, 0], up: [0, 0, 1], fovY: 35 },
];
const sunAt = (azDeg: number, elDeg: number): Vec3 => [Math.sin(azDeg * D2R) * Math.cos(elDeg * D2R), Math.cos(azDeg * D2R) * Math.cos(elDeg * D2R), Math.sin(elDeg * D2R)];
const DIRS: Vec3[] = [sunAt(30, 10), sunAt(-30, 10), sunAt(0, 25), sunAt(12, 3)];
const UP: Vec3 = [0, 0, 1];
const OPTS = { dir: sunAt(30, 10), level: 0.85, kelvin: 3500 };

describe("sunDiscPixel: where the sun's direction lands", () => {
  it("is the limit of sheetToPixel along the direction from the eye, and the ray through it runs along the direction", () => {
    let worstPx = 0;
    let worstCos = 0;
    for (const c of CAMERAS) {
      if (c.kind !== "perspective") continue;
      for (const d of DIRS) {
        const p = sunDiscPixel(c, d, VIEW);
        if (!p) continue;
        const far = sheetToPixel(c, [c.eye[0] + 1e7 * d[0], c.eye[1] + 1e7 * d[1], c.eye[2] + 1e7 * d[2]], VIEW)!;
        worstPx = Math.max(worstPx, Math.hypot(far[0] - p[0], far[1] - p[1]));
        const ray = cameraRay(c, [(2 * p[0]) / VIEW.w - 1, 1 - (2 * p[1]) / VIEW.h], VIEW.w / VIEW.h);
        const n = Math.hypot(...d);
        worstCos = Math.max(worstCos, 1 - (ray.dir[0] * d[0] + ray.dir[1] * d[1] + ray.dir[2] * d[2]) / n);
      }
    }
    console.log(`sunDiscPixel: against sheetToPixel 1e7 out, worst ${worstPx.toExponential(2)} px; the ray through it, 1 - cos ${worstCos.toExponential(2)}`);
    // A point 1e7 out sits 1e-7 of its distance off the direction's limit: under 1e-3 px at these views. The ray's
    // cosine to the direction is 1 within float64 rounding of the camera's maths (1e-12, builder: far under any pixel).
    expect(worstPx).toBeLessThan(1e-3);
    expect(worstCos).toBeLessThan(1e-12);
  });

  it("is null under the ortho camera and for a direction behind the eye", () => {
    expect(sunDiscPixel({ kind: "ortho" }, DIRS[0]!, VIEW)).toBeNull();
    const back = DIRS[0]!.map((v) => -v) as Vec3;
    expect(sunDiscPixel(CAMERAS[0]!, back, VIEW)).toBeNull();
  });
});

describe("the disc and the glow (sunDome)", () => {
  const colour: Vec3 = [0.85, 0.6, 0.35];
  const l = sunAt(30, 10);
  const S = colour.map((v) => v / Math.max(l[2], 0.2));

  it("reads SUN_DISC_GAIN times the light on a face square to the sun at the disc's centre, plus the glow's peak", () => {
    const at = sunDome(colour, l, l, UP);
    at.forEach((v, k) => expect(v).toBeCloseTo(S[k]! * (SUN_DISC_GAIN + glowPeak()), 9));
    expect(SUN_DISC_GAIN * Math.min(...S)).toBeGreaterThan(1);
  });

  it("has a disc of the declared radius and nothing past the glow's radius", () => {
    // A direction turned from the sun by angle a about the axis l x up.
    const turned = (a: number): Vec3 => {
      const ax = [l[1], -l[0], 0];
      const n = Math.hypot(...ax);
      const k = ax.map((v) => v / n);
      const kxl = [k[1]! * l[2] - k[2]! * l[1], k[2]! * l[0] - k[0]! * l[2], k[0]! * l[1] - k[1]! * l[0]];
      return [0, 1, 2].map((i) => l[i]! * Math.cos(a) + kxl[i]! * Math.sin(a)) as Vec3;
    };
    const inside = sunDome(colour, l, turned(SUN_DISC * 0.99 * D2R), UP)[0];
    const outside = sunDome(colour, l, turned(SUN_DISC * 1.01 * D2R), UP)[0];
    expect(inside).toBeGreaterThan(SUN_DISC_GAIN * S[0]!);
    expect(outside).toBeLessThan(glowPeak() * S[0]!);
    expect(sunDome(colour, l, turned(SUN_GLOW.radius * 1.001 * D2R), UP)).toEqual([0, 0, 0]);
    expect(sunDome(colour, l, turned(SUN_GLOW.radius * 0.5 * D2R), UP)[0]).toBeGreaterThan(0);
  });

  it("keeps the glow's total light at its share of the light on a face square to the sun, at any radius", () => {
    // The glow alone over the sphere, numerically: integral of A S ((c - C) / (1 - C))^2 2 pi dc over (C, 1), against
    // k pi S (sun.ts header). Two radii, so the normalisation is not tuned to one.
    for (const radius of [SUN_GLOW.radius, 25]) {
      const g = { share: SUN_GLOW.share, radius };
      const C = Math.cos(radius * D2R);
      const N = 20000;
      let sum = 0;
      for (let j = 0; j < N; j++) {
        const c = C + ((j + 0.5) / N) * (1 - C);
        sum += glowPeak(g) * ((c - C) / (1 - C)) ** 2 * 2 * Math.PI * ((1 - C) / N);
      }
      expect(sum / (g.share * Math.PI)).toBeCloseTo(1, 6);
    }
  });

  it("gives nothing at or below the horizon, finite there, and reads the horizon off up", () => {
    for (const z of [0, -1e-9, -0.3, -1]) {
      const d: Vec3 = [0.4, 0.9, z];
      const out = sunDome(colour, d, [0.4, 0.9, 0.01], UP);
      expect(out).toEqual([0, 0, 0]);
    }
    // With up at +y, a sun with z above 0 but y below 0 is below that horizon; one with y above 0 is above it.
    const n = Math.hypot(0.2, 0.9);
    expect(sunDome(colour, [0, -0.2, 0.9], [0, -0.2 / n, 0.9 / n], [0, 1, 0])).toEqual([0, 0, 0]);
    expect(sunDome(colour, [0, 0.2, 0.9], [0, 0.2 / n, 0.9 / n], [0, 1, 0])[0]).toBeGreaterThan(0);
  });
});

describe("lights.sun", () => {
  it("is the key's light under id sun, with the key's test positions, its laws plus headroom, and it emits into the dome", () => {
    const s = sun(OPTS);
    const k = key(OPTS);
    expect(s.id).toBe("sun");
    expect(s.laws).toEqual([...k.laws, "headroom"]);
    expect(s.emits).toBe(true);
    expect(s.dome).toBe(true);
    for (const step of [0, 1] as const) expect(s.testPositions!(step)).toEqual(k.testPositions!(step));
    const moved = s.with!(s.testPositions!(1));
    expect(moved.id).toBe("sun");
    // A moved sun keeps its declared place for its test positions, as a moved key does.
    expect(moved.testPositions!(0)).toEqual(k.testPositions!(0));
    expect(s.uniforms["discCos"]).toBeCloseTo(Math.cos(SUN_DISC * D2R), 15);
    expect(sun({ ...OPTS, disc: 2 }).uniforms["discCos"]).toBeCloseTo(Math.cos(2 * D2R), 15);
  });

  it("refuses a sun behind the sheet, a zero or broken dir, and a disc outside (0, 90) degrees", () => {
    expect(() => sun({ ...OPTS, behind: true })).toThrow(/lights\.sun takes no behind/);
    expect(() => sun({ ...OPTS, dir: [0, 0, 0] })).toThrow(/lights\.sun's dir/);
    expect(() => sun({ ...OPTS, dir: [0, Number.NaN, 1] })).toThrow(/lights\.sun's dir/);
    for (const disc of [0, -1, 90, Number.NaN]) expect(() => sun({ ...OPTS, disc })).toThrow(/lights\.sun's disc/);
  });

  it("compiles its disc only under a perspective camera; under ortho it adds no PK_EMIT and no PK_DOME", () => {
    const ms = [matte({ tone: 0 })];
    for (const out of ["display", "linear"] as const) {
      const ortho = shadeSource(ms, [sun(OPTS)], { output: out });
      const persp = shadeSource(ms, [sun(OPTS)], { output: out, camera: "perspective" });
      expect(ortho).not.toMatch(/#define PK_(EMIT|DOME)\n/);
      expect(persp).toMatch(/#define PK_EMIT\n/);
      expect(persp).toMatch(/#define PK_DOME\n/);
      expect(persp).toMatch(/vec3 pkDome\(Surf s\) \{ return dome_sun_0\(s\); \}/);
      // The key's own source does not carry the sun's lines.
      expect(shadeSource(ms, [key(OPTS)], { output: out, camera: "perspective" })).not.toMatch(/#define PK_DOME\n|vec3 dome_/);
    }
  });
});

describe("skyData: the sky's resolved data", () => {
  const s = sun(OPTS);
  const k = sky({ level: 0.9, zenith: 1, horizon: 0.5 });
  it("publishes the first sun that is on and above the horizon, as drawn, and the sky's two colours", () => {
    const moved = { ...s.uniforms, dir: [-0.2, 0.5, 0.4] };
    const d = skyData([s, k], [moved, k.uniforms], UP)!;
    const n = Math.hypot(-0.2, 0.5, 0.4);
    expect(d.sun!.dir.map((v) => +v.toFixed(12))).toEqual([-0.2 / n, 0.5 / n, 0.4 / n].map((v) => +v.toFixed(12)));
    expect(d.sun!.colour).toEqual(s.uniforms["colour"]);
    expect(d.zenith).toEqual(k.uniforms["zenith"]);
    expect(d.horizon).toEqual(k.uniforms["horizon"]);
  });
  it("is null with no sun and no sky; sun null below or at the horizon and at level 0; the sky [0, 0, 0] with none", () => {
    expect(skyData([key(OPTS)], [key(OPTS).uniforms], UP)).toBeNull();
    for (const z of [0, -0.4]) expect(skyData([s, k], [{ ...s.uniforms, dir: [0.3, 0.8, z] }, k.uniforms], UP)!.sun).toBeNull();
    const off = sun({ ...OPTS, level: 0 });
    expect(skyData([off], [off.uniforms], UP)!.sun).toBeNull();
    const alone = skyData([s], [s.uniforms], UP)!;
    expect(alone.zenith).toEqual([0, 0, 0]);
    expect(alone.horizon).toEqual([0, 0, 0]);
  });
});

describe("lights.sun: hue and glow", () => {
  const GROUND = oklchToLinear(0.95, 0.025, 80);
  const ramp = (named: Record<string, Vec3>) => buildRamp(GROUND, oklchToLinear(0.22, 0.04, 255), [oklchToLinear(0.8, 0.12, 65)], named);
  const GOLD = oklchToLinear(0.9, 0.11, 87);
  const kelvinY = (r: ReturnType<typeof ramp>) => luminance(paletteLight(OPTS.kelvin, 0.15, r)) * OPTS.level;
  const colourOf = (l: ReturnType<typeof sun>, r: ReturnType<typeof ramp>) => (l.resolve!(r) as { colour: number[] }).colour;
  const unitOf = (v: Vec3): Vec3 => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };

  it("with hue, the colour has the kelvin colour's luminance and the token's hue", () => {
    const r = ramp({ sol: GOLD });
    const c = colourOf(sun({ ...OPTS, hue: "sol" }), r);
    expect(luminance(c)).toBeCloseTo(kelvinY(r), 12);
    expect(c[0]! / c[1]!).toBeCloseTo(GOLD[0] / GOLD[1], 12);
    expect(c[2]! / c[1]!).toBeCloseTo(GOLD[2] / GOLD[1], 12);
    expect(colourOf(sun(OPTS), r)).toEqual(colourOf(key(OPTS), r));
  });

  it("follows the token on every resolve (a stale hue is the palette-named-stale class)", () => {
    const l = sun({ ...OPTS, hue: "sol" });
    const a = colourOf(l, ramp({ sol: GOLD }));
    const b = colourOf(l, ramp({ sol: oklchToLinear(0.7, 0.12, 250) }));
    expect(b[2]! / b[0]!).toBeGreaterThan((a[2]! / a[0]!) * 2);
    expect(luminance(b)).toBeCloseTo(luminance(a), 12);
  });

  it("throws naming the key when the page has no such token, or the token is black; refuses a bad hue or glow", () => {
    expect(() => sun({ ...OPTS, hue: "sol" }).resolve!(ramp({}))).toThrow(/no named token "sol"/);
    expect(() => sun({ ...OPTS, hue: "sol" }).resolve!(ramp({ sol: [0, 0, 0] }))).toThrow(/token "sol" has luminance 0/);
    expect(() => sun({ ...OPTS, hue: "" })).toThrow(/lights\.sun's hue/);
    expect(() => sun({ ...OPTS, glow: 0 as unknown as boolean })).toThrow(/lights\.sun's glow/);
  });

  it("glow false sets the glow's peak to 0 and leaves the disc; the shade text is the same either way", () => {
    expect(sun(OPTS).uniforms["glowPeak"]).toBe(glowPeak());
    expect(sun({ ...OPTS, glow: true }).uniforms["glowPeak"]).toBe(glowPeak());
    const off = sun({ ...OPTS, glow: false });
    expect(off.uniforms["glowPeak"]).toBe(0);
    expect(off.uniforms["discGain"]).toBe(SUN_DISC_GAIN);
    const ms = [matte({ tone: 0 })];
    const text = (l: ReturnType<typeof sun>) => shadeSource(ms, [l], { camera: "perspective" });
    expect(text(off)).toBe(text(sun(OPTS)));
    const colour: Vec3 = [1, 1, 1];
    const dir = OPTS.dir;
    const w = unitOf(sunAt(30, 14));
    expect(sunDome(colour, dir, w, UP, SUN_DISC, false)[0]).toBe(0);
    expect(sunDome(colour, dir, w, UP, SUN_DISC, true)[0]).toBeGreaterThan(0);
    expect(sunDome(colour, dir, unitOf(dir), UP, SUN_DISC, false)[0]).toBeCloseTo(SUN_DISC_GAIN / Math.max(dir[2], 0.2), 9);
  });
});
