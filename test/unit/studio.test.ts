// lights.studio's pure parts (Phase 4 Task 31): the fill's closed form against a brute-force sphere integral of the same
// radiance (driver's ruling 2), panelPixel against a brute-force march (ruling 3), the option checks (ruling 8), and
// the twins against each other.
import { describe, expect, it } from "vitest";
import { buildRamp, type Vec3 } from "../../src/engine/palette.ts";
import { checkStudioUp, panelPixel, panelSolidAngle, studio, studioColours, studioGather, studioRadiance, type StudioOptions } from "../../src/engine/lights/studio.ts";
import { surroundAt } from "../../src/engine/lights/surround-twin.ts";
import { fillGreyUniforms, sky, skyColours, skyRadiance } from "../../src/engine/lights/sky.ts";
import { skyData } from "../../src/engine/lights/sun.ts";
import { key } from "../../src/engine/lights/basic.ts";
import { lightOn } from "../../src/engine/types.ts";
import { readFill } from "../../src/checks/laws/fill.ts";
import { readHaze } from "../../src/checks/laws/haze.ts";
import { readSky } from "../../src/checks/laws/sky.ts";
import type { Ctx } from "../../src/checks/laws/ctx.ts";

// A ramp from three plain colours (any three serve: the twins only carry them).
const RAMP = buildRamp([0.8, 0.75, 0.6], [0.05, 0.12, 0.3], [[0.45, 0.6, 0.75]]);
// test/pages/studio's up and studio (notes.md).
const UP: Vec3 = [0, 0.98481, 0.17365];
const PAGE: StudioOptions = {
  level: 2.5,
  walls: 1,
  distance: 1,
  panels: [
    { dir: [-0.25, 0.25, 0.93541], size: [20, 14], hue: 0.5, level: 4.8 },
    { dir: [0.5, 0.3, 0.8124], size: [16, 16], kelvin: 5000, level: 2.4 },
  ],
};
// The other sizes the pages use (test/pages/studio/studio.test.ts rows (f) and (g)), one room each.
const WIDE: StudioOptions = { ...PAGE, panels: [{ dir: [0, 0.9, 0.44], size: [30, 20], hue: 0.5, level: 12 }, { dir: [0, 0.6, 0.8], size: [10, 30], kelvin: 3200, level: 4 }] };
const SMALL: StudioOptions = { ...PAGE, panels: [{ dir: [0.3, 0.1, 0.95], size: [5, 5], hue: 0, level: 2 }] };

const rad = (d: number) => (d * Math.PI) / 180;
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The brute-force sphere: the radiance from the sheet's centre at the midpoints of an equal-area grid (cos theta about
 * +z in NU even steps, phi in NP), each cell 4 pi / (NU NP) steradians. Computed once per room, read at every tilt.
 */
const NU = 1200;
const NP = 2400;
function sphere(room: ReturnType<typeof studioColours>): { w: Float64Array; L: Float64Array } {
  const w = new Float64Array(NU * NP * 3);
  const L = new Float64Array(NU * NP * 3);
  let i = 0;
  for (let a = 0; a < NU; a++) {
    const z = -1 + (2 * (a + 0.5)) / NU;
    const s = Math.sqrt(1 - z * z);
    for (let b = 0; b < NP; b++, i++) {
      const ph = (2 * Math.PI * (b + 0.5)) / NP;
      const d: Vec3 = [s * Math.cos(ph), s * Math.sin(ph), z];
      const r = studioRadiance(room, UP, [0, 0, 0], d);
      for (let k = 0; k < 3; k++) [w[i * 3 + k], L[i * 3 + k]] = [d[k]!, r[k]!];
    }
  }
  return { w, L };
}
const brute = (s: { w: Float64Array; L: Float64Array }, n: Vec3): Vec3 => {
  const E: Vec3 = [0, 0, 0];
  const dw = (4 * Math.PI) / (NU * NP) / Math.PI;
  for (let i = 0; i < NU * NP; i++) {
    const c = s.w[i * 3]! * n[0] + s.w[i * 3 + 1]! * n[1] + s.w[i * 3 + 2]! * n[2];
    if (c <= 0) continue;
    for (let k = 0; k < 3; k++) E[k] = E[k]! + s.L[i * 3 + k]! * c * dw;
  }
  return E;
};

/**
 * The point-panel cosine's relative error on a panel's term, for a panel wholly in front of the face: Omega / |V| - 1,
 * where |V| is the integral over the rectangle of the cosine to its axis (the vector solid angle's length; the form
 * factor of a rectangle seen on its axis, four corner rectangles of X = tan alpha, Y = tan beta).
 */
function pointError(size: [number, number]): number {
  const X = Math.tan(rad(size[0] / 2));
  const Y = Math.tan(rad(size[1] / 2));
  const V = 2 * ((X / Math.sqrt(1 + X * X)) * Math.atan(Y / Math.sqrt(1 + X * X)) + (Y / Math.sqrt(1 + Y * Y)) * Math.atan(X / Math.sqrt(1 + Y * Y)));
  return panelSolidAngle(size) / V - 1;
}

/** Nine tilts of the face from up, 0 to 180 degrees, turning toward +x (perpendicular to the page's up). */
const TILTS = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180];
const normalAt = (deg: number): Vec3 => {
  const e: Vec3 = [1, 0, 0];
  return unit([Math.cos(rad(deg)) * UP[0] + Math.sin(rad(deg)) * e[0], Math.cos(rad(deg)) * UP[1] + Math.sin(rad(deg)) * e[1], Math.cos(rad(deg)) * UP[2] + Math.sin(rad(deg)) * e[2]]);
};

/** The grid's own error bound (builder): 0.2% of the face's light. The walls-only room (closed form exact) proves the grid holds it. */
const GRID = 0.002;

describe("the studio's fill: the closed form against a brute-force sphere", () => {
  it("the point-panel cosine reads under 1% high on a panel up to 22 x 16 degrees (and 19 degrees square); 23 x 16.4 is over", () => {
    expect(pointError([22, 22 / 1.4])).toBeLessThan(0.01);
    expect(pointError([23, 23 / 1.4])).toBeGreaterThan(0.01);
    expect(pointError([19, 19])).toBeLessThan(0.01);
    expect(pointError([20, 20])).toBeGreaterThan(0.01);
    for (const s of [[20, 14], [16, 16], [30, 20], [10, 30], [5, 5]] as [number, number][]) console.log(`point-panel cosine error, ${s[0]} x ${s[1]} deg: ${(pointError(s) * 100).toFixed(3)}%`);
  });

  it("walls alone: the closed form W (1 + c) / 2 matches the grid within GRID at nine tilts (the grid's own check)", () => {
    const room = studioColours({ ...PAGE, panels: [] }, RAMP);
    const s = sphere(room);
    for (const t of TILTS) {
      const n = normalAt(t);
      const want = studioGather(room, UP, n);
      const got = brute(s, n);
      for (let k = 0; k < 3; k++) expect(Math.abs(want[k]! - got[k]!)).toBeLessThanOrEqual(GRID * Math.max(room.walls[k]!, 1e-9));
    }
  });

  it.each([
    ["the studio page's room (20 x 14 and 16 x 16)", PAGE],
    ["row (g)'s and (f)'s sizes (30 x 20 and 10 x 30)", WIDE],
    ["row (f)'s smallest (5 x 5)", SMALL],
  ] as const)("%s: within the point-panel bound at the tilts where every panel is wholly in front, and within the clipping bound elsewhere", (_name, opts) => {
    const room = studioColours(opts, RAMP);
    const s = sphere(room);
    for (const t of TILTS) {
      const n = normalAt(t);
      const want = studioGather(room, UP, n);
      const got = brute(s, n);
      let bound = 0;
      let front = true;
      for (const [k, p] of opts.panels.entries()) {
        const d = unit(p.dir);
        const halfDiag = Math.atan(Math.hypot(Math.tan(rad(p.size[0] / 2)), Math.tan(rad(p.size[1] / 2))));
        const c = dot(n, d);
        const term = (Math.hypot(...room.panels[k]!.map((v, j) => v - room.walls[j]!)) * panelSolidAngle(p.size)) / Math.PI;
        // Wholly in front: the panel's farthest corner is within 90 degrees of n. Then the error is the point-panel
        // cosine's (pointError x the term); else the clipping adds up to the term times the sine of the half diagonal.
        if (Math.acos(Math.min(1, c)) + halfDiag < Math.PI / 2) bound += pointError(p.size) * term * c;
        else {
          front = false;
          bound += term * Math.sin(halfDiag);
        }
      }
      const err = Math.hypot(...want.map((v, k) => v - got[k]!));
      const scale = Math.hypot(...got);
      console.log(`fill ${_name} tilt ${t}: |closed - brute| ${err.toExponential(3)} of ${scale.toFixed(4)}; bound ${(bound + GRID * scale).toExponential(3)} (${front ? "every panel in front" : "a panel clipped"})`);
      expect(err).toBeLessThanOrEqual(bound + GRID * scale);
    }
  });
});

describe("panelPixel against a brute-force march", () => {
  // A 960 x 600 frame (the studio page's), the page's distance.
  const F = { distance: 1, w: 960, h: 600 };
  /** Every pixel centre's sheet point; its mirror ray's closest approach to the panel's centre; the nearest pixel. */
  function march(dir: Vec3, normal: Vec3): [number, number] | null {
    const n = unit(normal);
    const r: Vec3 = [2 * n[2] * n[0], 2 * n[2] * n[1], 2 * n[2] * n[2] - 1];
    const C: Vec3 = unit(dir);
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let y = 0; y < F.h; y++)
      for (let x = 0; x < F.w; x++) {
        const p: Vec3 = [(x + 0.5 - F.w / 2) / F.h, (F.h / 2 - y - 0.5) / F.h, 0];
        const t = dot([C[0] - p[0], C[1] - p[1], C[2] - p[2]], r);
        if (t <= 0) continue;
        const dd = Math.hypot(p[0] + t * r[0] - C[0], p[1] + t * r[1] - C[1], p[2] + t * r[2] - C[2]);
        if (dd < bestD) [bestD, best] = [dd, [x + 0.5, y + 0.5]];
      }
    // A march that only reaches the frame's edge has not found the panel.
    return best && bestD < 2 / F.h ? best : null;
  }
  it.each([
    [[-0.25, 0.25, 0.93541], 0],
    [[-0.25, 0.25, 0.93541], 15],
    [[0.5, 0.3, 0.8124], 0],
    [[0.5, 0.3, 0.8124], -5],
    [[0, 0, 1], 5],
  ] as [Vec3, number][])("panel %j at tilt %i: within one pixel of the march", (dir, b) => {
    const normal: Vec3 = [0, Math.sin(rad(b)), Math.cos(rad(b))];
    const want = march(dir, normal);
    const got = panelPixel({ dir }, normal, [0, 0, 1], F);
    expect(want).not.toBeNull();
    expect(got).not.toBeNull();
    expect(Math.hypot(got![0] - want![0], got![1] - want![1])).toBeLessThanOrEqual(1);
  });
  it("null when the mirror ray points into the sheet, the panel is behind it, or the spot is off the sheet", () => {
    expect(panelPixel({ dir: [0, 0, 1] }, [0, Math.sin(rad(60)), Math.cos(rad(60))], [0, 0, 1], F)).toBeNull();
    expect(panelPixel({ dir: [0, 0.3, -1] }, [0, 0, 1], [0, 0, 1], F)).toBeNull();
    expect(panelPixel({ dir: [0.9, 0, 0.3] }, [0, 0, 1], [0, 0, 1], F)).toBeNull();
  });
});

describe("the studio's radiance and options", () => {
  const room = studioColours(PAGE, RAMP);
  it("a ray from a sheet point through a panel's centre reads the panel; one beside it reads the walls; below the horizon 0", () => {
    const C = unit(PAGE.panels[0]!.dir);
    const p: Vec3 = [0.3, -0.2, 0];
    expect(studioRadiance(room, UP, p, [C[0] - p[0], C[1] - p[1], C[2] - p[2]])).toEqual(room.panels[0]);
    expect(studioRadiance(room, UP, p, [0, 0.3, 1])).toEqual(room.walls);
    expect(studioRadiance(room, UP, p, [0, -1, 0])).toEqual([0, 0, 0]);
    // The sky and the studio through surroundAt (lights/surround-twin.ts): the studio's twin, from the light's props.
    expect(surroundAt({ id: "studio", props: PAGE as unknown as Record<string, unknown> }, RAMP, UP, p, [0, 0.3, 1])).toEqual(room.walls);
  });
  it("the uniforms hold four slots; an unused slot has level 0 and no extent", () => {
    const u = studio({ ...PAGE, panels: [PAGE.panels[0]!] }).resolve!(RAMP);
    expect(u["col1"]).toEqual([0, 0, 0]);
    expect(u["s3"]).toEqual([-1, -1]);
    expect(u["om2"]).toBe(0);
    expect(u["om0"]).toBeCloseTo(panelSolidAngle([20, 14]), 12);
  });
  const p0 = PAGE.panels[0]!;
  it.each([
    ["five panels", { ...PAGE, panels: [p0, p0, p0, p0, p0] }, /panels hold at most 4, got 5/],
    ["kelvin and hue both", { ...PAGE, panels: [{ ...p0, kelvin: 5000 }] }, /exactly one of kelvin and hue, got both/],
    ["neither kelvin nor hue", { ...PAGE, panels: [{ dir: p0.dir, size: p0.size, level: 1 }] }, /exactly one of kelvin and hue, got neither/],
    ["a negative level", { ...PAGE, level: -1 }, /level must be a number at or above 0/],
    ["a non-finite level", { ...PAGE, level: Number.NaN }, /level must be a number at or above 0/],
    ["a negative panel level", { ...PAGE, panels: [{ ...p0, level: -0.5 }] }, /panel 0's level must be a number at or above 0/],
    ["a distance of 0", { ...PAGE, distance: 0 }, /distance must be a number above 0/],
    ["a non-finite distance", { ...PAGE, distance: Number.POSITIVE_INFINITY }, /distance must be a number above 0/],
    ["a size of 0", { ...PAGE, panels: [{ ...p0, size: [0, 10] }] }, /size must be \[width, height\] in degrees, each above 0 and under 180/],
    ["a size of 180", { ...PAGE, panels: [{ ...p0, size: [20, 180] }] }, /size must be \[width, height\] in degrees/],
    ["a dir of zero length", { ...PAGE, panels: [{ ...p0, dir: [0, 0, 0] }] }, /dir must be a direction of length above 0/],
  ] as [string, StudioOptions, RegExp][])("%s throws a RangeError", (_n, opts, msg) => {
    expect(() => studio(opts)).toThrow(RangeError);
    expect(() => studio(opts)).toThrow(msg);
  });
  it("a panel at or below the horizon about up throws a RangeError (paint's check, where up is known)", () => {
    const below = studio({ ...PAGE, panels: [{ ...p0, dir: [0, -0.5, 0.1] }] });
    expect(() => checkStudioUp([below], UP)).toThrow(RangeError);
    expect(() => checkStudioUp([below], UP)).toThrow(/panel 0 is at or below the horizon about up/);
    expect(() => checkStudioUp([studio(PAGE)], UP)).not.toThrow();
  });
});

// Ruling 7: the readers of "the surround" on a studio page. None may throw or read NaN.
describe("the surround's readers on a studio", () => {
  it("surroundAt reads the sky at dot(dir, up) for a unit dir, as the mirror law did before (bit for bit)", () => {
    const props = { level: 1, zenith: 0.4, horizon: 0.1 };
    const z = skyColours(props, RAMP);
    const r: Vec3 = unit([0.1, 0.7, 0.3]);
    expect(surroundAt({ id: "sky", props }, RAMP, UP, [0.3, 0.1, 0], r)).toEqual(skyRadiance(z.zenith, z.horizon, r[0] * UP[0] + r[1] * UP[1] + r[2] * UP[2]));
  });
  it("__paint.sky() (skyData) reports a studio's walls as its zenith and horizon, finite", () => {
    const l = studio(PAGE);
    const u = l.resolve!(RAMP);
    const d = skyData([l], [u], UP)!;
    expect(d.zenith).toEqual(u["walls"]);
    expect(d.horizon).toEqual(u["walls"]);
    expect([...d.zenith, ...d.horizon].every(Number.isFinite)).toBe(true);
  });
  it("the fault 'fill-grey' (fillGreyUniforms) recolours a sky and leaves a studio as it is", () => {
    const k = key({ dir: [0.3, 0.4, 1], kelvin: 3200 } as Parameters<typeof key>[0]);
    const st = studio(PAGE);
    const su = st.resolve!(RAMP);
    expect(fillGreyUniforms([k, st], [k.uniforms, su], RAMP)[1]).toBe(su);
    const sk = sky({ level: 1, zenith: 0.4, horizon: 0.1 });
    const skU = sk.resolve!(RAMP);
    expect(fillGreyUniforms([k, sk], [k.uniforms, skU], RAMP)[1]).not.toBe(skU);
  });
});

// Fix round 1, ruling 1: the studio's `level` scales the whole room, so level 0 is off like every light.
describe("the studio's level scales the whole room", () => {
  const off = { ...PAGE, level: 0 };
  const roomOff = studioColours(off, RAMP);
  it("a studio at level 0 gives 0 radiance in every direction (the panels' own levels do not keep it lit)", () => {
    for (const dir of [[0, 0, 1], [0, 0.3, 1], [-0.25, 0.25, 0.93541], [0.5, 0.3, 0.8124], [0, -1, 0], [1, 0, 0]] as Vec3[])
      expect(studioRadiance(roomOff, UP, [0.1, -0.2, 0], unit(dir))).toEqual([0, 0, 0]);
  });
  it("a studio at level 0 gives 0 fill, and its uniforms are all zero light", () => {
    for (const n of [[0, 0, 1], [0, 1, 0], [0, -1, 0], unit([-0.25, 0.25, 0.93541])] as Vec3[]) expect(studioGather(roomOff, UP, n)).toEqual([0, 0, 0]);
    const u = studio(off).resolve!(RAMP);
    for (const k of ["walls", "col0", "col1", "col2", "col3"]) expect(u[k]).toEqual([0, 0, 0]);
  });
  it("lightOn reads a studio at level 0 as off, and the live one as on", () => {
    expect(lightOn(studio(off))).toBe(false);
    expect(lightOn(studio(PAGE))).toBe(true);
  });
  it("a panel's level is relative to the studio's: radiance = colour x panel level x studio level", () => {
    const a = studioColours({ ...PAGE, level: 2.5 }, RAMP);
    const b = studioColours({ ...PAGE, level: 5 }, RAMP);
    const c = studioColours({ ...PAGE, level: 2.5, panels: PAGE.panels.map((p) => ({ ...p, level: p.level * 2 })) }, RAMP);
    for (let j = 0; j < 3; j++) {
      expect(b.walls[j]).toBeCloseTo(a.walls[j]! * 2, 12);
      expect(b.panels[0]![j]).toBeCloseTo(a.panels[0]![j]! * 2, 12);
      expect(c.panels[1]![j]).toBeCloseTo(a.panels[1]![j]! * 2, 12);
    }
  });
  it("the page's re-expressed panel levels (4.8, 2.4 at 2.5) are the radiance the old units gave (12, 6 at walls-only 2.5)", () => {
    const now = studioColours(PAGE, RAMP);
    const before = studioColours({ ...PAGE, level: 1, panels: [{ ...PAGE.panels[0]!, level: 12 }, { ...PAGE.panels[1]!, level: 6 }] }, RAMP);
    for (let j = 0; j < 3; j++) {
      expect(now.panels[0]![j]).toBeCloseTo(before.panels[0]![j]!, 12);
      expect(now.panels[1]![j]).toBeCloseTo(before.panels[1]![j]!, 12);
    }
  });
});

// Fix round 1, Minor 3: the studio's partial lines of the three readers run (each returns before any hook call).
describe("the readers on a studio return their studio notRead", () => {
  const c = { lights: [studio(PAGE), key({ dir: [0.3, 0.4, 1], kelvin: 3200 } as Parameters<typeof key>[0])] } as unknown as Ctx;
  it("readFill, readHaze and readSky each say the surround is lights.studio", async () => {
    const f = await readFill(c);
    const h = await readHaze(c);
    const k = await readSky(c);
    for (const r of [f, h, k]) expect("notRead" in r).toBe(true);
    expect((f as { notRead: string }).notRead).toMatch(/the surround is lights\.studio: the law reads the sky light's colour from lights\.sky's zenith and horizon \(skyGather\)/);
    expect((h as { notRead: string }).notRead).toMatch(/the surround is lights\.studio: the law reads the haze's colour from lights\.sky's zenith and horizon \(hazeLight\)/);
    expect((k as { notRead: string }).notRead).toMatch(/the surround is lights\.studio: the law reads lights\.sky's visible dome/);
  });
});
