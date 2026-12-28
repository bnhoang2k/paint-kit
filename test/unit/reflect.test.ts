// The engine side of every glossy slot reflecting the surround (Phase 4 Task 32 part A): the roughness blur's taps
// against a brute-force integral of the same lobe over the sphere (ruling 1), each surround's brightest direction
// (ruling 4) and the `mirrorShift` oracle (ruling 6). Part B adds the `reflect` law's verdict rows.
import { describe, expect, it } from "vitest";
import { buildRamp, type Vec3 } from "../../src/engine/palette.ts";
import { blurFrame, blurGradient, blurRay, blurTaps, gaussPdf, lobeAt, phi, surroundBlur, surroundBlurClosed, surroundTerms, SURROUND_BLUR_TAPS, SURROUND_DIFFUSE, type BlurLobe } from "../../src/engine/lights/surround.ts";
import { VARNISH_ROUGH } from "../../src/engine/materials/paper.ts";
import { ANISO_ROUND } from "../../src/engine/shade.ts";
import { panelPixel, panelSolidAngle, studioBlur, studioBright, studioColours, studioRadiance, type StudioOptions } from "../../src/engine/lights/studio.ts";
import { skyBlur, skyBright, skyColours, skyGather, skyRadiance } from "../../src/engine/lights/sky.ts";
import { schlick } from "../../src/engine/glsl/fresnel.ts";
import { mirrorShift, turnOfTilt } from "../../src/checks/laws/ctx.ts";
import { bandMoments, blurSlopeSigma, brightestPanel, fitWhy, panelImage, REFLECT_FIT_K, reflectFits, reflectMeasured, reflectVerdict, roughGroups, type ReflectReading, type ReflectSlot } from "../../src/checks/laws/reflect.ts";
import { partText, partsAt } from "../verdict.ts";

const RAMP = buildRamp([0.8, 0.75, 0.6], [0.05, 0.12, 0.3], [[0.45, 0.6, 0.75]]);
// test/pages/studio's up and room (its notes.md), the room the tap count converged on.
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
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const lum = (c: Vec3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** The blur's definition by brute force: the integral of F(h.v) L(l) D(l) over the sphere over that of D(l), D specLobe's lobe (lobeAt). */
function bruteBlur(L: (l: Vec3) => Vec3, n: Vec3, v: Vec3, lobe: BlurLobe, f0: number): Vec3 {
  // Spherical coordinates about the mirror ray r, theta = pi u^2 (fine near r, where the lobe sits).
  const k = 2 * dot(v, n);
  const r = unit([k * n[0] - v[0], k * n[1] - v[1], k * n[2] - v[2]]);
  const a: Vec3 = Math.abs(r[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const e1 = unit([a[1] * r[2] - a[2] * r[1], a[2] * r[0] - a[0] * r[2], a[0] * r[1] - a[1] * r[0]]);
  const e2: Vec3 = [r[1] * e1[2] - r[2] * e1[1], r[2] * e1[0] - r[0] * e1[2], r[0] * e1[1] - r[1] * e1[0]];
  const NU = 900;
  const NP = 360;
  const sum: Vec3 = [0, 0, 0];
  let wsum = 0;
  for (let i = 0; i < NU; i++) {
    const u = (i + 0.5) / NU;
    const th = Math.PI * u * u;
    const dA = Math.sin(th) * 2 * Math.PI * u * (1 / NU) * ((2 * Math.PI) / NP);
    for (let j = 0; j < NP; j++) {
      const ph = ((j + 0.5) * 2 * Math.PI) / NP;
      const st = Math.sin(th);
      const l: Vec3 = [0, 1, 2].map((c) => Math.cos(th) * r[c]! + st * (Math.cos(ph) * e1[c]! + Math.sin(ph) * e2[c]!)) as Vec3;
      const d = lobeAt(n, v, l, lobe);
      if (d < 1e-12) continue;
      const h = unit([l[0] + v[0], l[1] + v[1], l[2] + v[2]]);
      const w = d * dA;
      const c = L(l);
      const f = schlick(f0, dot(h, v));
      for (let q = 0; q < 3; q++) sum[q] = sum[q]! + w * f * c[q]!;
      wsum += w;
    }
  }
  return [sum[0] / wsum, sum[1] / wsum, sum[2] / wsum];
}

const LOBES: [string, BlurLobe][] = [
  ["round, rough 0.2", { rough: 0.2, aniso: 0, grain: [1, 0, 0] }],
  ["round, rough 0.6", { rough: 0.6, aniso: 0, grain: [1, 0, 0] }],
  ["round, rough 1", { rough: 1, aniso: 0, grain: [1, 0, 0] }],
  ["streaked, rough 0.3, aniso 0.6", { rough: 0.3, aniso: 0.6, grain: [1, 0, 0] }],
  ["streaked, rough 0.15, aniso 0.9", { rough: 0.15, aniso: 0.9, grain: unit([1, 1, 0]) }],
];
const VIEWS: [string, Vec3, Vec3][] = [
  ["head-on", [0, 0, 1], [0, 0, 1]],
  ["40 degrees", [0, 0, 1], [Math.sin((40 * Math.PI) / 180), 0, Math.cos((40 * Math.PI) / 180)]],
  ["tilted card", unit([0.2, -0.15, 1]), [0, 0, 1]],
];

describe("the roughness blur's taps (lights/surround.ts, ruling 1)", () => {
  it(`${SURROUND_BLUR_TAPS} points of a unit Gaussian: equal-probability ring midpoints, each a different radius`, () => {
    const t = blurTaps();
    expect(t).toHaveLength(SURROUND_BLUR_TAPS);
    const r = t.map(([a, b]) => Math.hypot(a, b));
    r.forEach((v, j) => expect(1 - Math.exp(-0.5 * v * v)).toBeCloseTo((j + 0.5) / t.length, 12));
    // The second moment per axis is near the Gaussian's 1 (the strata are midpoints, so a little under).
    const m2 = t.reduce((s, [a, b]) => s + a * a + b * b, 0) / (2 * t.length);
    expect(m2).toBeGreaterThan(0.9);
    expect(m2).toBeLessThan(1.0);
  });

  it("the streaked lobe is exactly a Gaussian in slope: lobeAt at a tap's ray is exp(-|x|^2 / 2)", () => {
    const n: Vec3 = [0, 0, 1];
    const v: Vec3 = [0, 0, 1];
    const lobe: BlurLobe = { rough: 0.3, aniso: 0.6, grain: [1, 0, 0] };
    const ax = 0.3 * 1.6;
    const ay = 0.3 * (1 - 0.54);
    for (const [x1, x2] of blurTaps(16)) {
      const h = unit([(x1 * ax) / Math.SQRT2, (x2 * ay) / Math.SQRT2, 1]);
      const hv = dot(h, v);
      const l: Vec3 = [2 * hv * h[0] - v[0], 2 * hv * h[1] - v[1], 2 * hv * h[2] - v[2]];
      if (dot(n, l) <= 0) continue;
      expect(lobeAt(n, v, l, lobe)).toBeCloseTo(Math.exp(-0.5 * (x1 * x1 + x2 * x2)), 4);
    }
  });

  // A smooth surround: the twin must match the integral closely (no edge for the fixed taps to alias on).
  const smooth = (l: Vec3): Vec3 => [1 + 0.5 * l[0], 0.8 + 0.4 * l[1] * l[1], 0.6 + 0.3 * l[2]];
  for (const [ln, lobe] of LOBES)
    for (const [vn, n, v] of VIEWS)
      it(`a smooth surround: the twin is within 1% of the brute-force integral (${ln}, ${vn})`, () => {
        const twin = surroundBlur((d) => smooth(d), n, v, lobe, 0.05);
        const brute = bruteBlur(smooth, n, v, lobe, 0.05);
        for (let c = 0; c < 3; c++) expect(Math.abs(twin[c]! / brute[c]! - 1)).toBeLessThan(0.01);
      });

  // The studio page's room, read from three sheet points over its first panel's image. Its panels' edges are what the
  // fixed taps alias on; the tolerance is the convergence run's worst per-point error at 128 taps, 11.2% of the image's
  // peak (the part A report), rounded up: 12% of the room's brightest panel radiance.
  const room = studioColours(PAGE, RAMP);
  const peak = Math.max(...room.panels.map(lum));
  for (const [ln, lobe] of LOBES)
    for (const p of [[-0.25, 0.25, 0], [-0.15, 0.2, 0], [0, 0, 0]] as Vec3[])
      it(`the studio: the twin's luminance is within 12% of the room's peak of the integral (${ln}, sheet point ${p.join(", ")})`, () => {
        const twin = surroundBlur((d, cone) => studioRadiance(room, UP, p, d, cone), [0, 0, 1], [0, 0, 1], lobe, 0.05);
        const brute = bruteBlur((d) => studioRadiance(room, UP, p, d), [0, 0, 1], [0, 0, 1], lobe, 0.05);
        expect(Math.abs(lum(twin) - lum(brute)) / (0.05 * peak)).toBeLessThan(0.12);
      });

  it("an even surround keeps its light at every width: mean(F) x L, never more (the weights are normalised)", () => {
    for (const [, lobe] of LOBES) {
      const r = surroundBlur(() => [1, 1, 1], [0, 0, 1], [0, 0, 1], lobe, 0.05);
      expect(r[0]).toBeGreaterThanOrEqual(0.05);
      expect(r[0]).toBeLessThan(0.1);
    }
  });
});

// Part C (ruling 1): the blur in closed form, against part A's taps (kept as the TS reference, never compiled into a
// page). The bounds are the part C report's measured readings, rounded up; a wider gap is a regression to look at.
describe("the roughness blur in closed form (lights/surround.ts, part C ruling 1)", () => {
  it("phi is the standard normal's CDF to 2e-7 (Abramowitz and Stegun 7.1.26)", () => {
    for (const [x, p] of [[0, 0.5], [1, 0.8413447460685429], [-1.959963984540054, 0.025], [2.5, 0.9937903346742238], [-4, 3.167124183311992e-5]] as const)
      expect(Math.abs(phi(x) - p)).toBeLessThan(2e-7);
  });

  it("blurGradient is the clamped gradient's mean over a Gaussian u (against a numeric integral)", () => {
    const H: Vec3 = [0.9, 0.85, 0.7];
    const Z: Vec3 = [0.2, 0.35, 0.8];
    for (const [mu, su] of [[0.95, 0.05], [0.5, 0.2], [0.05, 0.1], [-0.1, 0.2], [1.1, 0.3]] as const) {
      const sum: Vec3 = [0, 0, 0];
      const N = 20000;
      for (let i = 0; i < N; i++) {
        const u = mu + su * (-8 + (16 * (i + 0.5)) / N);
        const w = gaussPdf((u - mu) / su) * (16 / N);
        const L = skyRadiance(Z, H, u);
        for (let c = 0; c < 3; c++) sum[c] = sum[c]! + w * L[c]!;
      }
      const g = blurGradient(mu, su, H, Z);
      for (let c = 0; c < 3; c++) expect(Math.abs(g[c]! - sum[c]!)).toBeLessThan(1e-5);
    }
  });

  it("a panel's cover keeps its light: summed across the panel's height it is the panel's 2 hh, whatever the blur", () => {
    const room = studioColours({ level: 1, walls: 0.5, distance: 0.3, panels: [{ dir: [0, 0, 1], size: [150, 8], kelvin: 6500, level: 3 }] }, RAMP);
    const room0 = studioColours({ level: 1, walls: 0.5, distance: 0.3, panels: [{ dir: [0, 0, 1], size: [150, 8], kelvin: 6500, level: 0 }] }, RAMP);
    const hh = 0.3 * Math.tan((4 * Math.PI) / 180);
    for (const rough of [0, 0.4, 0.7]) {
      const r = blurRay([0, 0, 1], [0, 0, 1], { rough, aniso: 0, grain: [1, 0, 0] });
      let s = 0;
      const dy = 0.0005;
      for (let y = -0.4; y < 0.4; y += dy) s += (lum(studioBlur(room, [0, 0, 1], [0, y, 0], r)) - lum(studioBlur(room0, [0, 0, 1], [0, y, 0], r))) * dy;
      // Head-on, sheet point y sees the face's height coordinate y. A panel at level 0 is black over the wall, so the
      // difference is P x the cover, and its integral is 2 hh x P.
      const P = lum(room.panels[0]!);
      expect(Math.abs(s / (2 * hh * P) - 1)).toBeLessThan(1e-3);
    }
  });

  // The reflect page's geometry (test/pages/reflect/notes.md), the three strips' centre columns, its two tilts: the
  // panel's image (the room minus the room with the panel at 0), closed form against part A's 128 taps. First the round
  // lobe (foil, film, ink, varnish), then the strips the page draws: sheen's, on the streaked lobe with its two widths
  // equal (ANISO_ROUND), at the same spreads. The sheen rows leave out the move against the taps. A blurred image is
  // pulled a little past the panel's centre, and the closed form leaves that pull out on either lobe: against 2048 taps
  // 3.1, 4.6 and 6.5 px on the round lobe, 2.8, 4.3 and 6.4 px on sheen's. At 128 taps the round lobe's widest row reads
  // 2 px of it too low (4.4), which is why it stays under 5; sheen's reads it in full (6.7). Both groups hold the move
  // to the panel's own image, the number the reflect law uses.
  const REFLECT: StudioOptions = { level: 1, walls: 0.5, distance: 0.3, panels: [{ dir: [0, 0, 1], size: [150, 8], kelvin: 6500, level: 3 }] };
  const moments = (img: [number, number][]) => {
    const s = img.reduce((a, [, v]) => a + v, 0);
    const c = img.reduce((a, [y, v]) => a + y * v, 0) / s;
    return { s, c, w: Math.sqrt(img.reduce((a, [y, v]) => a + v * (y - c) ** 2, 0) / s) };
  };
  const STRIPS: [string, number, BlurLobe][] = [
    ...[0.1, 0.4, 0.7].map((rough, k): [string, number, BlurLobe] => [`round lobe, rough ${rough}`, k, { rough, aniso: 0, grain: [1, 0, 0] }]),
    ...[0.13, 0.16, 0.21].map((rough, k): [string, number, BlurLobe] => [`the reflect page's sheen, roughness ${rough}`, k, { rough, aniso: ANISO_ROUND, grain: [1, 0, 0] }]),
  ];
  for (const [name, k, lobe] of STRIPS)
    it(`a strip of the reflect page, ${name}: closed form against 128 taps (sum 1%, width 5%, any point 9% of peak, move 1 px from the panel's image${lobe.aniso > 0 ? "" : " and 5 px from the taps'"})`, () => {
      const room = studioColours(REFLECT, RAMP);
      const room0 = studioColours({ ...REFLECT, panels: [{ ...REFLECT.panels[0]!, level: 0 }] }, RAMP);
      const read = (tilt: [number, number]) => {
        const T = turnOfTilt(tilt);
        const n: Vec3 = [T[0]![2]!, T[1]![2]!, T[2]![2]!];
        const taps: [number, number][] = [];
        const closed: [number, number][] = [];
        for (let py = 30; py < 570; py += 2) {
          const p: Vec3 = [[-0.45, -0.15, 0.15][k]!, (300 - (py + 0.5)) / 600, 0];
          const tap = (rm: typeof room) => lum(surroundBlur((d, cone) => studioRadiance(rm, [0, 0, 1], p, d, cone), n, [0, 0, 1], lobe, 0.14));
          const cl = (rm: typeof room) => lum(surroundBlurClosed((r) => studioBlur(rm, [0, 0, 1], p, r), n, [0, 0, 1], lobe, 0.14));
          taps.push([py, tap(room) - tap(room0)]);
          closed.push([py, cl(room) - cl(room0)]);
        }
        return { taps, closed };
      };
      const A = read([0, -6]);
      const B = read([0, 6]);
      const [ta, ca, tb, cb] = [moments(A.taps), moments(A.closed), moments(B.taps), moments(B.closed)];
      expect(Math.abs(ca.s / ta.s - 1)).toBeLessThan(0.01);
      if (lobe.aniso <= 0) expect(Math.abs(cb.c - ca.c - (tb.c - ta.c))).toBeLessThan(5);
      expect(Math.abs(ca.w / ta.w - 1)).toBeLessThan(0.05);
      const peak = Math.max(...A.taps.map(([, v]) => v));
      for (const [i, [, v]] of A.closed.entries()) expect(Math.abs(v - A.taps[i]![1]) / peak).toBeLessThan(0.09);
      // The closed form's image moves with the panel centre's own image (mirrorShift: 76.5 px between the tilts).
      expect(Math.abs(cb.c - ca.c - 76.53)).toBeLessThan(1);
    });

  // The studio page's room, head-on, over a 20 x 12 grid of sheet points: closed form against 1024 taps per point, as a
  // share of f0 x the room's brightest panel. Round lobes 4%; a streak along a panel axis 6%; a streak at 45 degrees to
  // the panels' axes 16% (the correlation the axes' projection drops: at a panel's corner up to asin(rho) / (2 pi)).
  const room = studioColours(PAGE, RAMP);
  const peak = Math.max(...room.panels.map(lum));
  const GRID_LOBES: [string, BlurLobe, number][] = [
    ["round, rough 0.2", { rough: 0.2, aniso: 0, grain: [1, 0, 0] }, 0.04],
    ["round, rough 0.5 (ink)", { rough: 0.5, aniso: 0, grain: [1, 0, 0] }, 0.04],
    ["round, rough 1", { rough: 1, aniso: 0, grain: [1, 0, 0] }, 0.04],
    ["streaked along x, rough 0.3, aniso 0.6", { rough: 0.3, aniso: 0.6, grain: [1, 0, 0] }, 0.06],
    ["streaked at 45 degrees, rough 0.15, aniso 0.9", { rough: 0.15, aniso: 0.9, grain: unit([1, 1, 0]) }, 0.16],
  ];
  const T1024 = blurTaps(1024);
  for (const [ln, lobe, bound] of GRID_LOBES)
    it(`the studio room: the closed form is within ${bound * 100}% of the peak of 1024 taps at every grid point (${ln})`, () => {
      for (let i = 0; i < 20; i++)
        for (let j = 0; j < 12; j++) {
          const p: Vec3 = [-0.8 + (i + 0.5) * 0.08, -0.5 + (j + 0.5) * (1 / 12), 0];
          const ref = lum(surroundBlur((d, c) => studioRadiance(room, UP, p, d, c), [0, 0, 1], [0, 0, 1], lobe, 0.05, T1024));
          const cl = lum(surroundBlurClosed((r) => studioBlur(room, UP, p, r), [0, 0, 1], [0, 0, 1], lobe, 0.05));
          expect(Math.abs(cl - ref) / (0.05 * peak)).toBeLessThan(bound);
        }
    });

  // The sky: closed form against 1024 taps, every channel, on a sky about +z and the studio page's tilted up.
  for (const [un, up] of [["up +z", [0, 0, 1]], ["the studio page's up", UP]] as [string, Vec3][])
    it(`the sky (${un}): within 6% of 1024 taps for roughness up to 0.7 and views up to 40 degrees`, () => {
      const Z: Vec3 = [0.2, 0.35, 0.8];
      const H: Vec3 = [0.9, 0.85, 0.7];
      for (const rough of [0.1, 0.4, 0.7])
        for (const deg of [0, 40]) {
          const v: Vec3 = [Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)];
          const lobe: BlurLobe = { rough, aniso: 0, grain: [1, 0, 0] };
          const taps = surroundBlur((d) => skyRadiance(Z, H, dot(d, up)), [0, 0, 1], v, lobe, 0.05, T1024);
          const cl = surroundBlurClosed((r) => skyBlur(Z, H, up, r), [0, 0, 1], v, lobe, 0.05);
          for (let c = 0; c < 3; c++) expect(Math.abs(cl[c]! / taps[c]! - 1)).toBeLessThan(0.06);
        }
    });

  it("an even surround keeps its light: an even sky reads F(n.v) x L at every width", () => {
    for (const rough of [0, 0.5, 1]) {
      const r = surroundBlurClosed((b) => skyBlur([1, 1, 1], [1, 1, 1], [0, 0, 1], b), [0, 0, 1], [0, 0, 1], { rough, aniso: 0, grain: [1, 0, 0] }, 0.05);
      expect(r[0]).toBeCloseTo(0.05, 6);
    }
  });
});

describe("each surround's brightest direction (ruling 4)", () => {
  it("the studio: the panel with the most luminance x solid angle, its direction and radiance x solid angle", () => {
    const room = studioColours(PAGE, RAMP);
    const e = PAGE.panels.map((p, k) => lum(room.panels[k]!) * panelSolidAngle(p.size));
    const k = e[0]! >= e[1]! ? 0 : 1;
    const b = studioBright(room, UP);
    expect(b.dir).toEqual(unit(PAGE.panels[k]!.dir));
    b.light.forEach((v, c) => expect(v).toBeCloseTo(room.panels[k]![c]! * panelSolidAngle(PAGE.panels[k]!.size), 12));
    expect(studioBright(studioColours({ ...PAGE, panels: [] }, RAMP), UP)).toEqual({ dir: UP, light: [0, 0, 0] });
  });

  it("the sky: up, with the length of its net flow of light (the vector irradiance), pi x the gather on a face square to up", () => {
    const z = skyColours({ level: 1.4, zenith: 0.9, horizon: 0.3 }, RAMP);
    const b = skyBright(z.zenith, z.horizon, UP);
    expect(b.dir).toEqual(UP);
    // Brute force: the integral of L(w) w over the sphere, about up.
    const flow: Vec3 = [0, 0, 0];
    const N = 400;
    const a: Vec3 = [1, 0, 0];
    const e2: Vec3 = unit([UP[1] * a[2] - UP[2] * a[1], UP[2] * a[0] - UP[0] * a[2], UP[0] * a[1] - UP[1] * a[0]]);
    const e1: Vec3 = [e2[1] * UP[2] - e2[2] * UP[1], e2[2] * UP[0] - e2[0] * UP[2], e2[0] * UP[1] - e2[1] * UP[0]];
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const th = ((i + 0.5) * Math.PI) / N;
        const ph = ((j + 0.5) * 2 * Math.PI) / N;
        const w: Vec3 = [0, 1, 2].map((c) => Math.cos(th) * UP[c]! + Math.sin(th) * (Math.cos(ph) * e1[c]! + Math.sin(ph) * e2[c]!)) as Vec3;
        const L = lum(skyRadiance(z.zenith, z.horizon, dot(w, UP)));
        const dA = Math.sin(th) * (Math.PI / N) * ((2 * Math.PI) / N);
        for (let c = 0; c < 3; c++) flow[c] = flow[c]! + L * w[c]! * dA;
      }
    const len = Math.hypot(...flow);
    expect(dot(unit(flow), UP)).toBeGreaterThan(0.99999);
    expect(len / lum(b.light) - 1).toBeLessThan(1e-3);
    expect(Math.abs(lum(b.light) - Math.PI * lum(skyGather(z.zenith, z.horizon, 1)))).toBeLessThan(1e-12);
  });
});

describe("mirrorShift: a reflection's move between two tilts (ruling 6)", () => {
  const sheet = { w: 960, h: 600 };
  it("an overhead panel under a turn about one axis moves by D tan(2a) short sides, against the tilt", () => {
    for (const D of [0.6, 1, 2]) {
      const s = mirrorShift([0, 0], [6, 0], { panel: { dir: [0, 0, 1] }, distance: D, ...sheet })!;
      expect(s[0]).toBeCloseTo(-D * Math.tan((12 * Math.PI) / 180) * 600, 9);
      expect(s[1]).toBeCloseTo(0, 9);
      const t = mirrorShift([0, 0], [0, 5], { panel: { dir: [0, 0, 1] }, distance: D, ...sheet })!;
      // The top goes away: the normal turns toward +y, the image slides toward -y on the sheet, +y in frame px (down).
      expect(t[1]).toBeCloseTo(D * Math.tan((10 * Math.PI) / 180) * 600, 9);
    }
  });

  it("the move is exactly linear in the panel's distance (p = D x a function of the tilt)", () => {
    const g = { panel: { dir: [0.1, 0.08, 1] as Vec3 }, ...sheet };
    const a = mirrorShift([2, -1], [5, 3], { ...g, distance: 0.5 })!;
    const b = mirrorShift([2, -1], [5, 3], { ...g, distance: 1.5 })!;
    expect(b[0] / a[0]).toBeCloseTo(3, 9);
    expect(b[1] / a[1]).toBeCloseTo(3, 9);
  });

  it("the panel-at-infinity limit: at D = 1000 the move is twice the tilt's change, in radians, times D d_z, on the sheet", () => {
    const d = unit([0, 0, 1]);
    const da = 0.004;
    const s = mirrorShift([0, 0], [da, 0], { panel: { dir: d }, distance: 1000, ...sheet })!;
    const plan = -2 * ((da * Math.PI) / 180) * 1000 * d[2] * 600;
    expect(Math.abs(s[0] / plan - 1)).toBeLessThan(1e-4);
  });

  it("null when the image leaves the sheet at either tilt", () => {
    expect(mirrorShift([0, 0], [20, 0], { panel: { dir: [0, 0, 1] }, distance: 1, ...sheet })).toBeNull();
  });
});

// The reflect law's verdict (part B): (a) the move against mirrorShift, (b) still with the clock, (c) gone with the
// mirror at 0, (d) wider with roughness and the light kept. Every number here is a made-up reading, not a page's.
describe("reflectVerdict", () => {
  const LIM = { shift: 20, gone: 0.1, energy: 0.1 };
  const slot = (k: number, rough: number, move: number, width: number, sum = 10, id = "sheen"): ReflectSlot => ({
    slot: k, id, rough, px: 50000, cols: 100, sum: [sum, sum], centroid: [[100, 260], [100, 260 + move]], width: [width, width], peak: 20,
    fit: { fits: true, gap: 100, sigma: [40, 40], why: null },
  });
  const honest = (): Exclude<ReflectReading, { notRead: string }> => ({
    surround: 0, panel: 0, tilts: [[0, -6], [0, 6]], want: [0, 76.5],
    slots: [slot(0, 0.1, 80, 38), slot(1, 0.4, 81, 46), slot(2, 0.7, 82, 62)],
    still: { px: 0, max: 0 },
    gone: [{ diff: 0, base: 100, lit: 5000 }, { diff: 0, base: 100, lit: 5000 }],
  });
  it("passes a reflection that moves as the mirror's, holds still, goes, widens and keeps its light", () => {
    const v = reflectVerdict(honest(), LIM);
    expect(v.status).toBe("pass");
    expect(v.measured["reflect.shift"]).toBeCloseTo(5.5, 6);
    expect(v.measured["reflect.rise"]).toBeCloseTo(46 / 38, 6);
  });
  it("(a) fails a reflection that stands still as the card tips (reflect-fixed)", () => {
    // Still to the last bit, or a hair either way: a drawn page's centroid keeps some rounding, and its sign says nothing.
    for (const hair of [0, 0.01, -0.01]) {
      const r = honest();
      r.slots = r.slots.map((s) => ({ ...s, centroid: [s.centroid[0], [s.centroid[0][0], s.centroid[0][1] + hair]] }));
      const v = reflectVerdict(r, LIM);
      expect(v.status).toBe("fail");
      expect(partText(v, "a", "fail")).toContain("the reflection does not move the mirror's way");
    }
  });
  it("(a) fails a reflection that moves the wrong way (reflect-with-tilt)", () => {
    const r = honest();
    r.slots = r.slots.map((s) => slot(s.slot, s.rough!, -78, s.width[0]));
    expect(partsAt(reflectVerdict(r, LIM), "fail", "a")).toEqual(["a"]);
    expect(reflectMeasured(r)["reflect.along"]).toBeLessThan(0);
  });
  it("(a) fails a move the right way but too far off", () => {
    const r = honest();
    r.slots[1] = slot(1, 0.4, 76.5 + 25, 46);
    expect(partText(reflectVerdict(r, LIM), "a", "fail")).toContain("the reflection does not move as a mirror's");
  });
  it("(a) fails a slot with no reflection at a tilt", () => {
    const r = honest();
    r.slots[0] = { ...r.slots[0]!, sum: [0, 10] };
    expect(reflectVerdict(r, LIM).line).toContain("shows no panel reflection");
  });
  it("(b) fails any pixel that changes with the clock", () => {
    const r = honest();
    r.still = { px: 1, max: 1 };
    expect(partText(reflectVerdict(r, LIM), "b", "fail")).toContain("the reflection moves with the clock");
  });
  it("(c) fails a reflection left with the mirror at 0 (reflect-painted), and is partial with too little lit", () => {
    const r = honest();
    r.gone = [{ diff: 0, base: 100, lit: 5000 }, { diff: 30, base: 100, lit: 5000 }];
    expect(partsAt(reflectVerdict(r, LIM), "fail", "c")).toEqual(["c"]);
    r.gone = [{ diff: 0, base: 100, lit: 5000 }, { diff: 0, base: 0, lit: 10 }];
    const v = reflectVerdict(r, LIM);
    expect(v.status).toBe("partial");
    expect(partsAt(v, "partial", "c")).toEqual(["c"]);
  });
  it("(c) is partial, with its reason, when no glossy texel is free of grooves", () => {
    const r = honest();
    r.gone = { notRead: "every glossy pixel is grooved" };
    expect(partText(reflectVerdict(r, LIM), "c", "partial")).toContain("every glossy pixel is grooved");
  });
  it("(d) fails a band that does not widen with roughness", () => {
    const r = honest();
    r.slots[2] = slot(2, 0.7, 82, 45);
    expect(partText(reflectVerdict(r, LIM), "d", "fail")).toContain("the band does not widen");
  });
  it("(d) fails a blur whose light grows with the spread (reflect-unkept)", () => {
    const r = honest();
    r.slots[2] = slot(2, 0.7, 82, 62, 13);
    expect(partText(reflectVerdict(r, LIM), "d", "fail")).toContain("the blur does not keep the reflected light");
    expect(reflectMeasured(r)["reflect.energy"]).toBeCloseTo(Math.log(1.3), 6);
  });
  it("(d) is partial when no material has two glossy slots; groups order by roughness", () => {
    const r = honest();
    r.slots = [slot(0, 0.1, 80, 38), slot(3, 0.3, 80, 40, 10, "foil")];
    expect(partsAt(reflectVerdict(r, LIM), "partial", "d")).toEqual(["d"]);
    expect(roughGroups([slot(1, 0.7, 0, 1), slot(0, 0.1, 0, 1)]).map((g) => g.map((s) => s.slot))).toEqual([[0, 1]]);
  });
  it("reads a grating slot as any glossy slot (its zeroth order mirrors: part C ruling 6), and is partial when nothing is read", () => {
    const r = honest();
    r.slots.push(slot(3, 0.3, 79, 50, 1, "foil"));
    const v = reflectVerdict(r, LIM);
    expect(v.status).toBe("pass");
    expect(v.line).toMatch(/\(a\) .*foil \(slot 3, roughness 0\.300\)/);
    expect(v.line).not.toContain("left out");
    expect(reflectVerdict({ notRead: "no glossy slot" }, LIM)).toEqual({ status: "partial", line: "reflect PARTIAL (no glossy slot)", measured: {} });
  });
  it("(a) reads only the slots that fit, and is partial with each slot's reason when none does", () => {
    const r = honest();
    // A slot that does not fit is left out of (a), even with a move that would fail it.
    r.slots[1] = { ...slot(1, 0.4, -78, 46), fit: { fits: false, gap: -30, sigma: [40, 40], why: "at [0,6] a hole in the slot lies on the path" } };
    const v = reflectVerdict(r, LIM);
    expect(v.status).toBe("pass");
    expect(v.line).toContain("not measurable on sheen (slot 1, roughness 0.400): at [0,6] a hole in the slot lies on the path");
    expect(v.measured["reflect.shift"]).toBeCloseTo(5.5, 6);
    expect(v.measured["reflect.fitGap1"]).toBe(-30);
    r.slots = r.slots.map((s) => ({ ...s, fit: { fits: false, gap: -5, sigma: [40, 40], why: "too long" } }));
    const w = reflectVerdict(r, LIM);
    expect(w.status).toBe("partial");
    expect(partText(w, "a", "partial")).toContain("not measurable here: no glossy slot holds the panel's image along the move at both tilts");
    expect(w.line).toContain("sheen (slot 2, roughness 0.700): too long");
    expect(w.measured["reflect.shift"]).toBeUndefined();
    expect(w.measured["reflect.along"]).toBeUndefined();
  });
  it("(a) fails a glossy slot with no reflection whether it fits or not, before the fit's partial (Task 33 fix 1)", () => {
    // Bar 10's shape: two slots, neither fits. A clip moves a centroid but cannot make a lit slot sum to 0.
    const unfit = { fits: false, gap: -300, sigma: [76.7, 76.7] as [number, number], why: "too long" };
    const r = honest();
    r.slots = [{ ...slot(1, 0.6, 0, 40, 0, "paper"), fit: unfit }, { ...slot(2, 0.3, 0, 40, 0, "foil"), fit: unfit }];
    const v = reflectVerdict(r, LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "a", "fail")).toContain("a glossy slot shows no panel reflection at a tilt (its image sums to 0 or less): paper (slot 1, roughness 0.600) sums [0.00000, 0.00000]");
    expect(partsAt(v, "partial", "a")).toEqual([]);
    // The same slots with light stay partial: the fit still decides where (a) reads a move.
    r.slots = r.slots.map((s) => ({ ...s, sum: [10, 10] as [number, number] }));
    expect(partText(reflectVerdict(r, LIM), "a", "partial")).toContain("not measurable here");
  });
  it("bandMoments: the signed centroid and the width along a direction", () => {
    const m = bandMoments([1, 2, 1], [0, 0, 0], [9, 10, 11], [0, 1]);
    expect(m.sum).toBe(4);
    expect(m.centroid).toEqual([0, 10]);
    expect(m.width).toBeCloseTo(Math.sqrt(0.5), 9);
    expect(bandMoments([1, -1], [0, 0], [0, 1], [0, 1]).centroid).toBeNull();
  });
  it("brightestPanel: the most luminance x solid angle, -1 when none is lit", () => {
    const cols: Vec3[] = [[0.8, 0.75, 0.6], [0.05, 0.12, 0.3], [0.45, 0.6, 0.75]];
    const room = (levels: number[], sizes: [number, number][]): StudioOptions => ({ level: 1, walls: 0.5, distance: 1, panels: levels.map((level, k) => ({ dir: [0, 0, 1], size: sizes[k]!, kelvin: 6500, level })) });
    expect(brightestPanel(room([1, 1], [[10, 10], [20, 20]]), cols)).toBe(1);
    expect(brightestPanel(room([3, 1], [[10, 10], [20, 20]]), cols)).toBe(1);
    expect(brightestPanel(room([5, 1], [[10, 10], [20, 20]]), cols)).toBe(0);
    expect(brightestPanel(room([0, 0], [[10, 10], [20, 20]]), cols)).toBe(-1);
  });
});

// The fit rule (Task 33 continuation, the driver's "fits along the move"): every line along the move that crosses the
// slot inside the grown image's across-extent holds the grown image's whole extent along the move.
describe("reflectFits: the panel's image fits a slot along the move", () => {
  // A 100 x 80 frame; the move straight down the frame (u = [0, 1]), so a line is a column.
  const frame = (inSlot: (i: number, j: number) => boolean) => {
    const data = new Uint8Array(100 * 80);
    for (let j = 0; j < 80; j++) for (let i = 0; i < 100; i++) data[j * 100 + i] = inSlot(i, j) ? 1 : 0;
    return { w: 100, h: 80, data };
  };
  const rect = (x0: number, x1: number, y0: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const strip = frame((i, j) => i >= 40 && i < 60 && j >= 10 && j < 70);
  it("fits an image inside a strip along the move, with its gap to the strip's end", () => {
    // Grown along: [30 - 4, 40 + 4] = [26, 44]; the strip runs rows 10 to 69, so the gap is 26 - 10 = 16 (and 70 - 44 = 26).
    const f = reflectFits(strip, [0, 1], rect(45, 55, 30, 40), 2, 2);
    // The grown across range [41, 59] holds columns 41 to 58.
    expect(f).toMatchObject({ fits: true, lines: 18, hole: false });
    expect(f.gap).toBeCloseTo(16, 9);
    expect(f.span).toBeCloseTo(18, 9);
  });
  it("fits a band far wider than the slot across the move (a clip across the move cuts both tilts alike)", () => {
    const f = reflectFits(strip, [0, 1], rect(-500, 600, 30, 40), 2, 2);
    expect(f.fits).toBe(true);
    expect(f.lines).toBe(20);
  });
  it("fails where the grown image crosses the slot's end along the move, by the overrun", () => {
    // Grown along [8 - 4, 20 + 4] = [4, 24]: 6 px past the strip's top edge at row 10.
    const f = reflectFits(strip, [0, 1], rect(45, 55, 8, 20), 2, 2);
    expect(f.fits).toBe(false);
    expect(f.gap).toBeCloseTo(-6, 9);
    expect(f.hole).toBe(false);
    expect(fitWhy(f, 2, [0, -6])).toBe("at [0,-6] the image grown by 2 sigma (sigma 2.0 px) crosses the slot's edge along the move by 6.0 px");
  });
  it("fails a ring whose hole lies on the image's path, and names the hole", () => {
    const ring = frame((i, j) => i >= 20 && i < 80 && j >= 5 && j < 75 && !(i >= 40 && i < 60 && j >= 30 && j < 50));
    const f = reflectFits(ring, [0, 1], rect(25, 75, 25, 55), 1, 2);
    expect(f.fits).toBe(false);
    expect(f.hole).toBe(true);
    expect(fitWhy(f, 1, [0, 6])).toMatch(/a hole in the slot lies on the path .* \(an off-slot pixel lies [\d.]+ px inside the grown image\)$/);
  });
  it("fails an image longer than the slot along the move, and names both lengths", () => {
    const f = reflectFits(strip, [0, 1], rect(45, 55, 0, 79), 2, 2);
    expect(f.fits).toBe(false);
    expect(f.span).toBeGreaterThan(f.slotSpan);
    expect(fitWhy(f, 2, [0, 6])).toBe("at [0,6] the image grown by 2 sigma (sigma 2.0 px) spans 87.0 px along the move, and the slot spans at most 60.0 px on any line");
  });
  it("fails when the image crosses no line of the slot, and reads the frame's edge as the slot's", () => {
    expect(reflectFits(strip, [0, 1], rect(5, 15, 30, 40), 2, 2)).toMatchObject({ fits: false, lines: 0 });
    const full = frame(() => true);
    expect(reflectFits(full, [0, 1], rect(45, 55, 2, 20), 2, 2)).toMatchObject({ fits: false });
    expect(reflectFits(full, [0, 1], rect(45, 55, 4, 20), 2, 2).gap).toBeCloseTo(0, 9);
  });
  it("grows by k sigma: a k that reaches past the end fails what a smaller one fits", () => {
    // k sigma = 20 reaches row 10, the strip's top edge, exactly; 22 passes it.
    expect(reflectFits(strip, [0, 1], rect(45, 55, 30, 40), 2, 10).fits).toBe(true);
    expect(reflectFits(strip, [0, 1], rect(45, 55, 30, 40), 2, 11).fits).toBe(false);
    expect(REFLECT_FIT_K).toBe(2);
  });
  it("reads lines along any move: a move across the frame makes a line a row", () => {
    // Grown along x: [39, 61] crosses the strip's columns 40 to 59; [42, 58] does not.
    const f = reflectFits(strip, [1, 0], rect(41, 59, 30, 40), 1, 2);
    expect(f.fits).toBe(false);
    expect(reflectFits(strip, [1, 0], rect(44, 56, 30, 40), 1, 2).fits).toBe(true);
  });
});

describe("blurSlopeSigma and panelImage: the fit's sigma and the image's corners", () => {
  it("reads the GLSL lobe's slope sigma: round by rough, the varnish by VARNISH_ROUGH, a streak by its wider axis", () => {
    expect(blurSlopeSigma({ id: "foil", rough: 0.4 })).toBeCloseTo(1 / Math.sqrt(80), 12);
    expect(blurSlopeSigma({ id: "paper", varnish: 0.5 })).toBeCloseTo(1 / Math.sqrt(38), 12);
    expect(blurSlopeSigma({ id: "paper" })).toBeNull();
    expect(blurSlopeSigma({ id: "sheen", rough: 0.28, aniso: 0.5 })).toBeCloseTo((0.28 * 1.5) / Math.SQRT2, 12);
  });
  it("the blur's round lobe reads MatOut.blurRough in place of rough, in the GLSL and in its TS twin the fit reads (Task 33 fix 1)", () => {
    // The GLSL: red if pkSurroundBlur's round branch reads m.rough alone (the varnish would blur at the paper's rough 1).
    expect(surroundTerms(SURROUND_DIFFUSE)).toContain("sig = vec2(inversesqrt(mix(8.0, 128.0, 1.0 - (m.blurRough < 0.0 ? m.rough : m.blurRough))));");
    // The twin: blurRough wins where set, rough where unset or below 0; blurSlopeSigma reads the varnish through it.
    const n: Vec3 = [0, 0, 1];
    expect(blurFrame(n, { rough: 1, aniso: 0, grain: [1, 0, 0], blurRough: VARNISH_ROUGH }).sig[0]).toBeCloseTo(1 / Math.sqrt(38), 12);
    expect(blurFrame(n, { rough: 1, aniso: 0, grain: [1, 0, 0], blurRough: -1 }).sig[0]).toBeCloseTo(1 / Math.sqrt(8), 12);
    expect(blurFrame(n, { rough: 1, aniso: 0, grain: [1, 0, 0] }).sig[0]).toBeCloseTo(1 / Math.sqrt(8), 12);
    expect(blurSlopeSigma({ id: "paper", rough: 1, varnish: 0.5 })).toBe(blurFrame(n, { rough: 1, aniso: 0, grain: [1, 0, 0], blurRough: VARNISH_ROUGH }).sig[0]);
  });
  it("carries the panel's corners along the mirror ray: head-on, an overhead panel's image is its own rectangle", () => {
    const im = panelImage({ dir: [0, 0, 1], size: [30, 20] }, 0.6, [0, 0, 1], [0, 0, 1], { w: 960, h: 600 })!;
    expect(im.t).toBeCloseTo(0.6, 12);
    const xs = im.corners.map((c) => c[0]);
    const ys = im.corners.map((c) => c[1]);
    expect(Math.max(...xs) - 480).toBeCloseTo(0.6 * Math.tan((15 * Math.PI) / 180) * 600, 6);
    expect(Math.max(...ys) - 300).toBeCloseTo(0.6 * Math.tan((10 * Math.PI) / 180) * 600, 6);
  });
  it("puts the image's centre where panelPixel puts it at a tilt", () => {
    const T = turnOfTilt([0, 6]);
    const n: [number, number, number] = [T[0]![2]!, T[1]![2]!, T[2]![2]!];
    const im = panelImage({ dir: [0, 0, 1], size: [30, 20] }, 0.6, [0, 0, 1], n, { w: 960, h: 600 })!;
    const c = panelPixel({ dir: [0, 0, 1] }, n, [0, 0, 1], { distance: 0.6, w: 960, h: 600 })!;
    const mid = [0, 1].map((q) => im.corners.reduce((a, k) => a + k[q]!, 0) / 4);
    // The mirror map is linear on the plane, so the corners' mean is the centre's image.
    expect(mid[0]).toBeCloseTo(c[0], 6);
    expect(mid[1]).toBeCloseTo(c[1], 6);
  });
});

describe("the reflect law's (d) groups", () => {
  const slot = (rough: number | null, id = "foil") => ({ id, rough }) as unknown as ReflectSlot;
  it("compares slots of different roughness only: two of one roughness widen nothing", () => {
    expect(roughGroups([slot(0.3), slot(0.3)])).toEqual([]);
    expect(roughGroups([slot(0.6), slot(0.3), slot(0.3)]).map((g) => g.map((s) => s.rough))).toEqual([[0.3, 0.6]]);
  });
});
