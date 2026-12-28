// The class guard: nothing the gate runs says "pass" for a thing it did not measure. Each verdict gets one honest reading
// that passes, and is then given that reading with one number replaced by NaN or by Infinity, one size set to 0 or one list emptied, every
// one in turn. None of those may pass. A new law without a row here fails the first test.
// Kept apart from each law's own tests: those hold what a law says about a page, this holds what no law may say.
import { describe, expect, it } from "vitest";
import { LAWS } from "../../src/bar.ts";
import { exportVerdict, type ExportReading } from "../../src/checks/export.ts";
import { absorbVerdict, type AbsorbReading } from "../../src/checks/laws/absorb.ts";
import { bounceVerdict, type BounceReading } from "../../src/checks/laws/bounce.ts";
import { AZIMUTHS, FILL_TILTS, conserveVerdict, fresnelAt, SEAM_DEG, U_SET, type ConserveReading } from "../../src/checks/laws/conserve.ts";
import { fillVerdict, type FillReading } from "../../src/checks/laws/fill.ts";
import { footprintVerdict, type FootprintReading } from "../../src/checks/laws/footprint.ts";
import { goboVerdict, type GoboReading } from "../../src/checks/laws/gobo.ts";
import { haloVerdict, type HaloReading } from "../../src/checks/laws/halo.ts";
import { hazeVerdict, type HazeReading } from "../../src/checks/laws/haze.ts";
import { headroomVerdict, type HeadroomReading } from "../../src/checks/laws/headroom.ts";
import { highlightVerdict, type HighlightReading } from "../../src/checks/laws/highlight-verdict.ts";
import { mirrorGeometry, mirrorVerdict, TILTS, type MirrorReading } from "../../src/checks/laws/mirror.ts";
import { oceanVerdict, type OceanReading } from "../../src/checks/laws/ocean.ts";
import { reflectVerdict, type ReflectReading, type ReflectSlot } from "../../src/checks/laws/reflect.ts";
import { skyVerdict, type SkyReading } from "../../src/checks/laws/sky.ts";
import { transmitPaperVerdict, type PaperTransmitReading } from "../../src/checks/laws/transmit-paper.ts";
import { burnVerdict, type BurnReading } from "../../src/checks/laws/burn.ts";
import { causticVerdict, type CausticReading } from "../../src/checks/laws/caustic.ts";
import { filmVerdict, type FilmReading } from "../../src/checks/laws/film.ts";
import { iridescenceVerdict, type IridescenceReading } from "../../src/checks/laws/foil.ts";
import { reliefVerdict, type ReliefReading } from "../../src/checks/laws/relief.ts";
import { shadowVerdict, type ShadowReading } from "../../src/checks/laws/shadow.ts";
import { transmitVerdict, type TransmitReading } from "../../src/checks/laws/transmit.ts";
import { f0OfIor, schlick } from "../../src/engine/glsl/fresnel.ts";
import type { Vec3 } from "../../src/engine/palette.ts";

type Answer = { status: string; line: string };
/**
 * One verdict under the sweep. `mayBeNaN` names the paths where NaN is a declared answer of the reading ("this wave cannot be
 * split"), not a failed one. `mayBeZero` and `mayBeEmpty` name the sizes and lists whose 0 is a real answer (0 px changed).
 */
type Row<R> = { law: string; honest: R; verdict: (r: R) => Answer; mayBeNaN?: RegExp; mayBeZero?: RegExp; mayBeEmpty?: RegExp };
const row = <R>(r: Row<R>): Row<unknown> => r as Row<unknown>;

const F0 = f0OfIor(1.33);
const UP: Vec3 = [0, Math.sin((80 * Math.PI) / 180), Math.cos((80 * Math.PI) / 180)];
const times = (c: Vec3, k: number) => c.map((v) => v * k) as Vec3;
const S80 = schlick(F0, mirrorGeometry(TILTS.at(-1)!, UP).c);
const rows = () => AZIMUTHS.flatMap((az) => U_SET.map((deg) => ({ az, deg, hi: fresnelAt(deg), lo: fresnelAt(deg) })));
const slot = (k: number, rough: number, move: number, width: number): ReflectSlot => ({ slot: k, id: "sheen", rough, px: 50000, cols: 100, sum: [10, 10], centroid: [[100, 260], [100, 260 + move]], width: [width, width], peak: 20, fit: { fits: true, gap: 100, sigma: [40, 40], why: null } });
const band = (predicted: number) => ({ lo: 0.1, hi: 0.2, waves: 10, phaseErr: 1e-4, share: predicted, predicted });
const fit = (misfit: number) => ({ slope: -1, misfit, n: 1000 });
const airSlots = (misfit: number, more = {}) => [0, 1].map((k) => ({ slot: k, px: 1000, fit: fit(misfit), ...more }));
const highlight: HighlightReading = {
  specular: [[100, 50], [110, 50]],
  bright: [[100, 50], [110, 50]],
  read: 5760,
  dir: [[0, 0.5, 0.8], [1, 0.5, 0.8]],
  dull: [],
  offFrame: [],
  slots: [{ name: "sheen (slot 1)", slot: 1, px: 5760, specular: [[100, 50], [110, 50]], bright: [[100, 50], [110, 50]] }],
};

const ROWS: Row<unknown>[] = [
  row<ReliefReading>({ law: "relief", honest: { diff: 0.05, raw: 0.02, brightness: 0.4, range: 0.03 }, verdict: (r) => reliefVerdict(r, { diff: 0.013, raw: 0.001, range: 0.003 }) }),
  row<ReliefReading>({ law: "relief (a sea)", honest: { diff: 0.05, raw: 0.02, brightness: 0.4, range: 0, seaSlope: 0.17 }, verdict: (r) => reliefVerdict(r, { diff: 0.013, raw: 0.001, range: 0.003, seaSlope: 0.064 }) }),
  row<ReliefReading>({ law: "relief (a picture)", honest: { diff: 0.05, raw: 0.02, brightness: 0.4, range: 0, pictureSlope: 0.17 }, verdict: (r) => reliefVerdict(r, { diff: 0.013, raw: 0.001, range: 0.003, pictureSlope: 0.064 }) }),
  row<ReliefReading>({ law: "relief (a swatch)", honest: { diff: 0.05, raw: 0.02, brightness: 0.4, range: 0.001, slope: 0.17 }, verdict: (r) => reliefVerdict(r, { diff: 0.013, raw: 0.001, range: 0.003, slope: 0.02 }) }),
  row<HighlightReading>({ law: "highlight", honest: highlight, verdict: (r) => highlightVerdict(r, 3, 6), mayBeEmpty: /^(dull|offFrame)$/ }),
  row<CausticReading>({ law: "caustic", honest: { overlap: 0.02, concentration: [6, 6], px: 5000 }, verdict: (r) => causticVerdict(r, 1.5, 0.5) }),
  row<TransmitReading>({
    law: "transmit",
    honest: { share: 0.9, glassPx: 5000, grounds: [{ light: 0, outside: 0, px: 5000 }, { light: 1, outside: 0, px: 5000 }], peak: 1, moves: [0, 1].map((light) => ({ light, overlap: 0.2, gain: [1, 1], level: 0.5, clear: true })), tiles: [1, 2, 3].map((t) => ({ t, faces: [1, 0.8, 0.8, 0.85, 0.9].map((v) => ({ luma: v, white: v })) })) },
    verdict: (r) => transmitVerdict(r, 0.5, 0.5, 0.01, 0.05),
    mayBeZero: /^grounds\.\d+\.px$/, // glass to the page's edges has no ground to light
    mayBeEmpty: /^tiles\.\d+\.faces$/, // one moment of the three with no tile: the others decide
  }),
  row<PaperTransmitReading>({
    law: "transmit (paper)",
    honest: { level: 0.5, clear: true, barePx: 329301, inkPx: 19409, groundPx: 216428, gain: 0.372, gainAb: [0.06125, 0.13412], predictAb: [0.06126, 0.13412], tone: 0.0000066, inkGain: 0.0056, inkOffGain: 0.1, residual: 0, move: 0.011, front: 0, ground: 0, groundMean: 0 },
    verdict: (r) => transmitPaperVerdict(r, { gain: 0.089, tone: 0.001, ink: 0.31, residual: 0.174, ground: 0.033 }),
    mayBeZero: /^groundPx$/, // paper to the edges of the page: there is no ground, and the line says it is not judged
  }),
  row<ShadowReading>({
    law: "shadow",
    honest: { range: 0.03, frames: [{ mask: { share: 0.02, centroid: [520, 400], depth: 0.7 }, predicted: 0.02, raised: [400, 260], away: [0.74, 0.67] }, { mask: { share: 0.02, centroid: [560, 300], depth: 0.7 }, predicted: 0.02, raised: [400, 260], away: [0.95, 0.3] }], move: [-0.18, 0.79] },
    verdict: (r) => shadowVerdict(r, { dark: 0.3, shift: 4, none: 0.001, minRelief: 0.003 }),
  }),
  row<IridescenceReading>({
    law: "iridescence",
    honest: { foil: 151072, light: 0.0426, tilt: 0.0872, time: 0, still: 1, stillPx: 151072, match: { spread: 0.0004, groove: 60, u: 0.5, n: 552 }, apart: { dist: 0.199, grooves: [90, 60], angle: 30 }, spread: { dist: 0.05, du: 0.05, groove: 90 } },
    verdict: (r) => iridescenceVerdict(r, { shift: 0.006, match: 0.03, apart: 0.05, band: 0.01, spread: 0.02 }),
  }),
  row<FilmReading>({
    law: "iridescence (film)",
    honest: { film: 1000, turn: 30, key: 0.02, tilt: 0.02, time: 0, still: 1, stillPx: 1000, match: { spread: 0.01, raw: 0.02, split: "column", slot: 1, opd: 500, n: 800 }, apart: { dist: 0.3, pairs: 40, span: 600, d: 275 }, spread: { ratio: 0.2, denom: 0.05, step: 0.01, noise: 0.01, bins: 40, slot: 1, read: true }, bins: { a: 80, b: 70 }, step: 0.01 },
    verdict: (r) => filmVerdict(r, { shift: 0.01, match: 0.05, band: 0.01, apart: 0.1, spread: 0.5 }),
  }),
  row<BurnReading>({
    law: "burn",
    honest: { times: [1, 2, 3, 4, 5], shares: [0, 0.1, 0.2, 0.3, 0.4], scorch: { drop: 0.05, n: 5000 }, ember: { warmth: 0.01, near: 5000, diff: 0, beyond: 5000, inner: 0.1, innerN: 3000, outer: 0.01, outerN: 3000, fade: 0.1 } },
    verdict: (r) => burnVerdict(r, { jitter: 0.02, scorch: 0.01, band: 0.01, fade: 0.5 }),
  }),
  row<FillReading>({
    law: "fill",
    honest: { key: 0, sky: 1, slot: 0, shadowPx: 4000, slotPx: 400000, highPx: 40000, ref: [-0.03, -0.09], low: [-0.005, -0.02], high: [0, 0.03], bLow: -0.01, bHigh: 0.025, gone: { low: [0, 0.03], high: [0, 0.03] }, fillLow: [-0.02, -0.08], swap: { fill: [0, -0.03], ref: [-0.01, -0.03] } },
    verdict: (r) => fillVerdict(r, { shift: 0.01, gone: 0.004, move: 0.02 }),
  }),
  row<BounceReading>({
    law: "bounce",
    honest: { light: 0, level: 1, lUp: 0.55, px: 400000, turnedPx: 400000, xSpread: 0.3, on: 0.07, off: 0, tint: [0.02, 0.1], ground: [0.02, 0.1], swap: { tint: [-0.05, -0.04], ground: [-0.05, -0.04], with: "--accent" }, line: { a: 0, b: 0.07, meanX: 1, meanY: 0.07 } },
    verdict: (r) => bounceVerdict(r, { gone: 0.5, hue: 0.076, slope: 0.076 }),
  }),
  row<GoboReading>({
    law: "gobo",
    honest: { light: 0, height: 0.3, short: 600, dirA: [-0.6, 0.55, 0.65], dirB: [-0.776, -0.245, 0.65], expected: [48.8, -220], measured: [48.85, -219.9], px: 576000, darkPx: 485000, litPx: 91000, fill: { shadowed: 9000, open: 9001, px: 485000 }, spreadOff: 0, spreadOn: 0.22 },
    verdict: (r) => goboVerdict(r, { shift: 0.008, fill: 0.199, gone: 0.5 }),
  }),
  row<AbsorbReading>({
    law: "absorb",
    honest: { material: 0, field: 0, metres: 3, px: 4096, depthSpread: 0.26, depthMin: 0.1, depthMax: 1, lines: [-1.599, -0.339, -0.0607].map((b) => ({ a: 0, b, rms: 0.001, spread: 0.2 })) as never, floor: [0.4, 0.54, 0.6] },
    verdict: (r) => absorbVerdict(r, { fit: 0.525, order: 0.46, shallow: 0.065 }),
  }),
  row<MirrorReading>({
    law: "mirror",
    honest: {
      sky: 0, material: 0, f0: F0, ior: 1.33, px: 576000,
      tilts: TILTS.map((b) => {
        const g = mirrorGeometry(b, UP);
        return { b, c: g.c, u: g.u, sky: [0.3, 0.4, 0.6] as Vec3, reflection: times([0.3, 0.4, 0.6], schlick(F0, g.c)), left: { diff: 0, base: 230400, lit: 576000 } };
      }),
      swap: { reflection: times([0.6, 0.4, 0.3], S80), expected: { before: times([0.3, 0.4, 0.6], S80), after: times([0.6, 0.4, 0.3], S80) }, noiseVar: [1e-8, 1e-8, 1e-8] },
    },
    verdict: (r) => mirrorVerdict(r, { fit: 0.1, gone: 0.05, move: 0.5 }),
  }),
  row<HeadroomReading>({ law: "headroom", honest: { light: 0, id: "key", level: 4, declares: false, px: 576000, ratio: 0, ratioLeast: 1.999, ratioMost: 2.001, ratioSums: 2, bright: 2.5, finish: 1, finishAt: 2, screened: false }, verdict: (r) => headroomVerdict(r, { ratio: 0.5, white: 1, finish: 2 }) }),
  row<SkyReading>({
    law: "sky",
    honest: {
      sky: 2, level: 0.95,
      patches: { dome: { px: 142080, at1: 100, departure: 0 }, matte: { px: 210720, at1: 50, departure: 0.0005 }, pool: { px: 134880, at1: 20, departure: 0.0007 } },
      others: { lights: [0, 1], doubled: 0, off: 0 },
      sun: { light: 0, places: [799, 161].map((x) => ({ at: [x, 79], centroid: [x, 79], off: 0.1, px: 36 })) as never, highlight: { ...highlight, dir: [[600, -300], [900, -300]] } },
    },
    verdict: (r) => skyVerdict(r, { scale: 0.019, others: 0.001, place: 4, shift: 3, bright: 6 }),
    mayBeEmpty: /^sun\.highlight\.(dull|offFrame)$/,
  }),
  row<HazeReading>({
    law: "haze",
    honest: { sky: 2, near: airSlots(0.01), move: { share: 1, raw: 0.73, predicted: 0.73, px: 5000 }, dark: airSlots(0.001, { keepMax: 0.9 }), pitch: { camera: { kind: "ortho" }, deg: 4, slots: airSlots(0.015, { row: fit(0.18) }) } },
    verdict: (r) => hazeVerdict(r, { fit: 0.039, move: 0.5 }),
  }),
  row<HaloReading>({
    law: "halo",
    honest: { light: 0, places: [0, 1].map(() => ({ foot: [384, 60], centroid: [384, 60], off: 0, px: 756, peak: 0.52 })), profile: { row: 60, k: 1, misfit: 0.0004 }, bare: { least: 0.004, mean: 0.006, px: 50_000 }, zero: 0, band: { ratio: 1.53, run: 2, ideal: 1.307, px: 168 } },
    verdict: (r) => haloVerdict(r, { centre: 11, fit: 0.014, band: 3.499 }),
  }),
  row<FootprintReading>({
    law: "footprint",
    honest: { px: 1000, rows: { top: 150, cut: 300, bottom: 597 }, shimmer: { x: 0.5, y: 0.3, refX: 0.25, refY: 0.25 }, mean: { page: 1.01, ref: 1, instants: [2], pageEach: [1.01], refEach: [1] }, width: null, ref: { scale: 4, ms: 2000 } },
    verdict: (r) => footprintVerdict(r, { shimmer: 1, mean: 0.05 }),
  }),
  row<ReflectReading>({
    law: "reflect",
    honest: { surround: 0, panel: 0, tilts: [[0, -6], [0, 6]], want: [0, 76.5], slots: [slot(0, 0.1, 80, 38), slot(1, 0.4, 81, 46), slot(2, 0.7, 82, 62)], still: { px: 0, max: 0 }, gone: [{ diff: 0, base: 100, lit: 5000 }, { diff: 0, base: 100, lit: 5000 }] },
    verdict: (r) => reflectVerdict(r, { shift: 20, gone: 0.1, energy: 0.1 }),
    mayBeZero: /^still\.px$/, // no pixel moved with the clock
  }),
  row<OceanReading>({
    law: "ocean",
    honest: { size: 45, bands: [band(0.2), band(0.5), band(0.2), band(0.1)], seek: 0, along: 0.3, against: 1e-6, cut: [{ lambda: 3, band: 1, share: 0.01, against: 0.01 }], alone: [{ lambda: 30, band: 0, cut: false, against: 0.01 }], judged: [1, 1, 1, 1] },
    verdict: (r) => oceanVerdict(r, { dispersion: [0.0145, 0.0527, 0.187, 0.407], spectrum: 1.43, against: 5.6e-4, alone: 0.118 }),
    mayBeNaN: /^(cut|alone)\.\d+\.against$/, // a wave whose two ways of travel cannot be split; the line names it
    mayBeEmpty: /^(cut|alone|judged)$/,
  }),
  row<ConserveReading>({
    law: "conserve",
    honest: { furnace: rows(), directional: rows(), fill: AZIMUTHS.flatMap((az) => FILL_TILTS.map((tilt) => ({ az, tilt, hi: 0.9 }))), seam: AZIMUTHS.map((az) => ({ az, diff: 1 - fresnelAt(SEAM_DEG) })) },
    verdict: (r) => conserveVerdict(r, { bound: 0.01, fresnel: 0.05, seam: 0.02 }),
  }),
  row<ExportReading>({
    law: "the export check",
    honest: { meanDE: 0.3, worstTenthDE: 0.6, keyDrift: 0, size: 64, border: 0, px: 4096, positions: 2, seams: [{ name: "color", reading: { level: 1.5, axis: "x", at: 3 } }, { name: "normal", reading: { level: 0.01, axis: "y", at: 9 } }], relief: { status: "pass", line: "relief pass (x)", measured: {} }, plain: null },
    verdict: (r) => exportVerdict(r, { meanDE: 1, worstTenthDE: 2, keyDrift: 8, seam: { color: 4, normal: 4, height: 4, roughness: 4 } } as never),
  }),
];

/** Laws read by code that holds a page, with no verdict of its own to sweep: the page test plants their faults. */
const ON_A_PAGE = ["falloff", "tint"];

/** Every place in a reading: each number, and each list, by its path. */
function places(v: unknown, at: string[] = []): { path: string[]; kind: "number" | "list" }[] {
  if (typeof v === "number") return [{ path: at, kind: "number" }];
  if (typeof v !== "object" || v === null) return [];
  const inner = Object.entries(v).flatMap(([k, x]) => places(x, [...at, k]));
  return Array.isArray(v) ? [{ path: at, kind: "list" }, ...inner] : inner;
}
/** A copy of `v` with the value at `path` replaced. */
function put<T>(v: T, path: string[], to: unknown): T {
  const copy = structuredClone(v);
  let o = copy as Record<string, unknown>;
  for (const k of path.slice(0, -1)) o = o[k] as Record<string, unknown>;
  o[path.at(-1)!] = to;
  return copy;
}
/** A number that counts what was read: pixels, columns, samples. 0 of them is nothing measured. */
const SIZE = /(^|\.)(px|n|foil|film|near|beyond|cols|read|lit|pairs|[a-zA-Z]+(Px|N))$/;

describe("nothing passes unmeasured", () => {
  it("every law has a row, or is read on a page", () => {
    const swept = new Set(ROWS.map((r) => r.law.split(" (")[0]));
    expect(LAWS.filter((l) => !swept.has(l) && !ON_A_PAGE.includes(l))).toEqual([]);
  });

  describe.each(ROWS.map((r) => [r.law, r] as const))("%s", (_, r) => {
    const passing = (p: string[], to: unknown) => r.verdict(put(r.honest, p, to)).status === "pass";
    const named = (list: string[][]) => list.map((p) => p.join("."));

    it("passes its honest reading", () => {
      const v = r.verdict(r.honest);
      expect(v.status, v.line).toBe("pass");
    });
    it("never passes a value that is not a number", () => {
      const all = places(r.honest).filter((p) => p.kind === "number").map((p) => p.path);
      expect(all.length).toBeGreaterThan(0);
      expect(named(all.filter((p) => !r.mayBeNaN?.test(p.join(".")) && passing(p, NaN)))).toEqual([]);
    });
    it("never passes a number with no end", () => {
      const all = places(r.honest).filter((p) => p.kind === "number").map((p) => p.path);
      expect(named(all.filter((p) => !r.mayBeNaN?.test(p.join(".")) && (passing(p, Infinity) || passing(p, -Infinity))))).toEqual([]);
    });
    it("never passes a set of nothing", () => {
      const sizes = places(r.honest).filter((p) => p.kind === "number" && SIZE.test(p.path.join("."))).map((p) => p.path);
      expect(named(sizes.filter((p) => !r.mayBeZero?.test(p.join(".")) && passing(p, 0)))).toEqual([]);
    });
    it("never passes an empty list", () => {
      const lists = places(r.honest).filter((p) => p.kind === "list").map((p) => p.path);
      expect(named(lists.filter((p) => {
        if (r.mayBeEmpty?.test(p.join("."))) return false;
        // A verdict that throws on it does not pass: the gate says the check crashed.
        try { return passing(p, []); } catch { return false; }
      }))).toEqual([]);
    });
  });
});
