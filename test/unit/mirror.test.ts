// The mirror law's verdict (Phase 4 Task 11; src/checks/laws/mirror.ts), on hand-built readings: a pass, each part's
// fail, and the partials; the tilt geometry the reading stands on; and the water's f0 and mirror share in the shade
// source, with the four fault switches only under their defines. The limits are the ones in src/checks/thresholds.json.
import { describe, expect, it } from "vitest";
import TH from "../../src/checks/thresholds.json" with { type: "json" };
import { f0OfIor, schlick } from "../../src/engine/glsl/fresnel.ts";
import type { Vec3 } from "../../src/engine/palette.ts";
import { water as waterField } from "../../src/engine/fields/water.ts";
import { water } from "../../src/engine/materials/water.ts";
import { sky } from "../../src/engine/lights/sky.ts";
import { mixUniforms, PART_STALE, TEST_FAULTS } from "../../src/engine/faults.ts";
import { fieldChunks, shadeSource } from "../../src/engine/shade.ts";
import { mirrorGeometry, mirrorNumbers, mirrorVerdict, MOVE_STEPS, moveShare, normalInv, ditherVar, SEA_TAPS, seaFacets, seaMeans, seaNodes, TILTS, waterIor, type MirrorReading } from "../../src/checks/laws/mirror.ts";
import { SURROUND_DIFFUSE, surroundTerms } from "../../src/engine/lights/surround.ts";
import { LIN8 } from "../../src/checks/laws/ctx.ts";
import { partText, partsAt } from "../verdict.ts";

const LIM = { fit: TH["relight.mirrorFit"].value, gone: TH["relight.mirrorGone"].value, move: TH["relight.mirrorMove"].value };
const F0 = f0OfIor(1.33);
// A blue sky in the mirror direction at every tilt, a warm floor under a plain light.
const SKY: Vec3 = [0.3, 0.4, 0.6];
const FLOOR: Vec3 = [0.4, 0.35, 0.25];
const UP: Vec3 = [0, Math.sin((80 * Math.PI) / 180), Math.cos((80 * Math.PI) / 180)];

/**
 * An honest reading: the reflection is schlick(f0, c) times the sky at each tilt, the floor the same at every tilt, and
 * the frame with the sky's mirror at 0 the frame with no sky (`left`: no difference over 576000 lit px of luminance 0.4).
 */
const LEFT = { diff: 0, base: 0.4 * 576000, lit: 576000 };
function honest(scale = (_k: number) => 1, rest = (_k: number): Vec3 => FLOOR, left = (_k: number) => LEFT): Exclude<MirrorReading, { notRead: string }> {
  return {
    sky: 0,
    material: 0,
    f0: F0,
    ior: 1.33,
    px: 576000,
    tilts: TILTS.map((b, k) => {
      const g = mirrorGeometry(b, UP);
      const s = schlick(F0, g.c) * scale(k);
      return { b, ...g, sky: SKY, reflection: SKY.map((v) => v * s) as Vec3, rest: rest(k), left: left(k) };
    }),
    // The swap: a warmer sky; the reflection follows it. Expected: Schlick at the last tilt times the sky, before and after.
    swap: { reflection: WARM.map((v) => v * S80) as Vec3, expected: { before: SKY.map((v) => v * S80) as Vec3, after: WARM.map((v) => v * S80) as Vec3 }, noiseVar: [1e-8, 1e-8, 1e-8] },
  };
}
const WARM: Vec3 = [0.6, 0.4, 0.3];
type SwapRead = { reflection: Vec3; expected: { before: Vec3; after: Vec3 }; noiseVar: Vec3 };
const S80 = schlick(F0, mirrorGeometry(80, UP).c);

describe("waterIor: where the law reads the water's index from", () => {
  const pool = { kind: "water" as const, floor: 0, ior: 1.5, metres: null, depths: [] };
  const sea = { kind: "ocean" as const, seed: 1, ior: 1.33, metres: 100, wind: { speed: 10, heading: 0 } };
  it("takes the first water field's index, even when an ocean is also on the page", () => {
    expect(waterIor([sea, pool])).toEqual({ ior: 1.5 });
  });
  it("takes the first ocean field's report when the page has no water field", () => {
    expect(waterIor([{ kind: "shape" } as never, sea])).toEqual({ ior: 1.33 });
  });
  it("is not read, naming both fields, when the page has neither (or an ocean report with no index)", () => {
    expect(waterIor([])).toEqual({ notRead: expect.stringMatching(/no water field \(fields\.water\) or ocean field \(fields\.ocean\)/) });
    expect(waterIor([{ ...sea, ior: undefined as never }])).toHaveProperty("notRead");
  });
});

describe("mirrorGeometry: the tilt [0, b] the law turns by", () => {
  it("gives the view's cosine cos b and the mirror direction's cosine to up cos(2b - 80) for up 80 degrees toward +y", () => {
    for (const b of TILTS) {
      const g = mirrorGeometry(b, UP);
      expect(g.c).toBeCloseTo(Math.cos((b * Math.PI) / 180), 12);
      expect(g.u).toBeCloseTo(Math.cos(((2 * b - 80) * Math.PI) / 180), 12);
      expect(g.u).toBeGreaterThan(0.17);
    }
  });
  it("puts the mirror direction past 45 degrees below the horizon when up is +z (why pool-mirror leans up)", () => {
    expect(mirrorGeometry(60, [0, 0, 1]).u).toBeLessThan(0);
  });
});

describe("mirrorVerdict", () => {
  it("passes a reflection that follows Schlick's curve, goes with the sky's mirror and follows the tokens", () => {
    const r = honest();
    const v = mirrorVerdict(r, LIM);
    expect(v.status, v.line).toBe("pass");
    expect(v.line).toMatch(/^mirror pass \(\(a\) .*; \(b\) .*; \(c\) .*\)$/);
    expect(mirrorNumbers(r).fit).toBeLessThan(1e-12);
    expect(v.measured["mirror.share80"]).toBeCloseTo(schlick(F0, Math.cos((80 * Math.PI) / 180)), 12);
  });

  it("fails (a) on the near misses: f0 from a fixed index 1.5, and Schlick with exponent 3", () => {
    const f0b = f0OfIor(1.5);
    const fixed = honest((k) => schlick(f0b, mirrorGeometry(TILTS[k]!, UP).c) / schlick(F0, mirrorGeometry(TILTS[k]!, UP).c));
    expect(partsAt(mirrorVerdict(fixed, LIM), "fail", "a")).toEqual(["a"]);
    const cube = (c: number) => F0 + (1 - F0) * (1 - c) ** 3;
    const exp3 = honest((k) => cube(mirrorGeometry(TILTS[k]!, UP).c) / schlick(F0, mirrorGeometry(TILTS[k]!, UP).c));
    expect(partsAt(mirrorVerdict(exp3, LIM), "fail", "a")).toEqual(["a"]);
  });

  it("fails (a) on a share fixed at 0.5 (fresnel-constant)", () => {
    const r = honest((k) => 0.5 / schlick(F0, mirrorGeometry(TILTS[k]!, UP).c));
    const v = mirrorVerdict(r, LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "a", "fail")).toMatch(/^the reflection does not follow Schlick's curve/);
    expect(partsAt(v, "fail", "bc")).toEqual([]);
  });

  it("fails (a) on no reflection at all (an infinite log, not a capped relative error)", () => {
    const r = honest(() => 0);
    expect(mirrorNumbers(r).fit).toBe(Infinity);
    expect(partsAt(mirrorVerdict(r, LIM), "fail", "a")).toEqual(["a"]);
  });

  it("fails (b) on a sky painted into the floor by angle (fresnel-albedo): B is not the frame with no sky", () => {
    // B = mix(floor, sky, s) against C = floor (1 - s): a share s of the sky's luminance per pixel is left over.
    const r = honest(() => 1, () => FLOOR, (k) => ({ ...LEFT, diff: schlick(F0, mirrorGeometry(TILTS[k]!, UP).c) * 0.4 * 576000 }));
    const v = mirrorVerdict(r, LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "b", "fail")).toMatch(/^the reflection stays with the sky's mirror off/);
    expect(partsAt(v, "fail", "ac")).toEqual([]);
  });

  it("fails (b) on a colourless residual that does not change with the tilt (what the old chromaticity proxy missed)", () => {
    const r = honest(() => 1, () => FLOOR, () => ({ ...LEFT, diff: 0.3 * LEFT.base }));
    expect(partsAt(mirrorVerdict(r, LIM), "fail", "b")).toEqual(["b"]);
  });

  it("is partial on (b), not a pass, when the frame with no sky lights too few pixels (a black B)", () => {
    const r = honest(() => 1, () => [0, 0, 0], (k) => (k === 2 ? { diff: 0, base: 0, lit: 0 } : LEFT));
    const v = mirrorVerdict(r, LIM);
    expect(v.status).toBe("partial");
    expect(partText(v, "b", "partial")).toMatch(/^with the sky off, only 0 px of the water are lit/);
    expect(v.measured["mirror.gone"]).toBeUndefined();
    expect(v.measured["mirror.goneLit"]).toBe(0);
  });

  it("reads (c) as a share of the expected reflection's change: 1 when the reflection follows it", () => {
    const v = mirrorVerdict(honest(), LIM);
    expect(v.measured["mirror.move"]).toBeCloseTo(1, 12);
    expect(v.measured["mirror.moveKappa"]).toBeCloseTo(1, 12);
    expect(v.measured["mirror.moveRaw"]).toBeCloseTo(v.measured["mirror.moveWant"]!, 12);
    expect(v.line).toMatch(/\(c\) with the surround's two tokens swapped .* divided by its \(a\) factor 1\.0000, moves [0-9.]+ along the expected reflection's change of [0-9.]+ \(linear RGB; dither noise [0-9.]+\): 1\.0000 of it, over /);
  });

  it("keeps (c) at 1 when the reflection is too bright or too dim by a factor: the share's size is (a)'s", () => {
    const h = honest();
    const swap = { ...h.swap, reflection: WARM.map((v) => v * S80 * 0.5) as Vec3 } as typeof h.swap;
    const r = { ...honest((k) => (k === TILTS.length - 1 ? 0.5 : 1)), swap };
    expect(mirrorNumbers(r).move).toBeCloseTo(1, 12);
    expect(mirrorNumbers(r).moveKappa).toBeCloseTo(0.5, 12);
    expect(partsAt(mirrorVerdict(r, LIM), "fail", "c")).toEqual([]);
  });

  it("fails (c) on a reflection that does not follow the swapped tokens (a stale palette)", () => {
    const h = honest();
    const r = { ...h, swap: { ...h.swap, reflection: h.tilts.at(-1)!.reflection } };
    const v = mirrorVerdict(r, LIM);
    expect(v.status).toBe("fail");
    expect(partText(v, "c", "fail")).toMatch(/^the reflection does not follow the sky's tokens/);
    expect(v.measured["mirror.move"]).toBe(0);
  });

  it("fails (c) alone on a sky mixed two thirds stale (surround-part-stale), reading 1 - w whatever the swap's brightness", () => {
    for (const k of [0.45, 1, 3.5, 5]) {
      // The swapped sky k times as bright as WARM; the drawn sky a linear mix, PART_STALE of the first palette's.
      const warm = WARM.map((v) => v * k) as Vec3;
      const h = honest();
      const mixed = SKY.map((v, i) => S80 * (PART_STALE * v + (1 - PART_STALE) * warm[i]!)) as Vec3;
      const r = { ...h, swap: { ...h.swap, reflection: mixed, expected: { before: (h.swap as SwapRead).expected.before, after: warm.map((v) => v * S80) as Vec3 } } };
      const v = mirrorVerdict(r, LIM);
      expect(v.measured["mirror.move"], `k ${k}`).toBeCloseTo(1 - PART_STALE, 12);
      expect(v.status).toBe("fail");
      expect(partText(v, "c", "fail")).toMatch(/^the reflection does not follow the sky's tokens/);
      expect(partsAt(v, "fail", "ab")).toEqual([]);
    }
  });

  it("is partial on (c) when the expected change is under MOVE_STEPS times the dither noise (the noise floor)", () => {
    const h = honest();
    // The largest channel's dither standard deviation of R' - R: sqrt(1e-4) = 0.01 (kappa 1).
    const noiseVar: Vec3 = [1e-4, 4e-6, 9e-6];
    // |E' - E| = 0.05, under 10 x 0.01 (kappa 1): one code would move the share by a fifth.
    const after: Vec3 = [(h.swap as SwapRead).expected.before[0] + 0.03, (h.swap as SwapRead).expected.before[1] + 0.04, (h.swap as SwapRead).expected.before[2]];
    const r = { ...h, swap: { reflection: after, expected: { before: (h.swap as SwapRead).expected.before, after }, noiseVar } };
    const v = mirrorVerdict(r, LIM);
    expect(v.status).toBe("partial");
    expect(partText(v, "c", "partial")).toMatch(/^the expected reflection changes by 0\.050000 under the swap \(linear RGB\), under 10 times the dither noise 0\.0100000, so its share cannot be read above the noise/);
    expect(v.measured["mirror.move"]).toBeUndefined();
    expect(v.measured["mirror.moveNoise"]).toBeCloseTo(0.01, 12);
  });

  it("fails (c) when the reflection is black (no (a) factor to divide by)", () => {
    const r = honest((k) => (k === TILTS.length - 1 ? 0 : 1));
    expect(partText(mirrorVerdict(r, LIM), "c", "fail")).toMatch(/^the reflection at 80 deg is black/);
  });

  it("is partial on (c) when the swap cannot reach the sky, and a fail outranks it", () => {
    const r = { ...honest(), swap: { notRead: "the sky's zenith and horizon sit on one token" } };
    expect(mirrorVerdict(r, LIM).status).toBe("partial");
    expect(mirrorVerdict({ ...r, tilts: honest(() => 0).tilts }, LIM).status).toBe("fail");
  });

  it("is partial when the page cannot be read (no tilt option)", () => {
    const v = mirrorVerdict({ notRead: "the page has no tilt option" }, LIM);
    expect(v.status).toBe("partial");
    expect(v.line).toBe("mirror PARTIAL (the page has no tilt option)");
    expect(v.measured).toEqual({});
  });
});

describe("the water's mirror in the shade source", () => {
  const src = (defines = "") => shadeSource([water({ under: {} as HTMLCanvasElement })], [sky({ level: 1, zenith: 1, horizon: 0.5 })], { chunks: fieldChunks([waterField({ waves: 6, speed: 0, depth: 0 })]), defines });
  it("sets f0 from the field's ior and a full mirror share", () => {
    expect(src()).toMatch(/#ifdef PK_FAULT_FRESNEL_F0_FIXED\n[^\n]*\n\s*m\.f0 = pkF0\(1\.5\);\n#else\n\s*m\.f0 = pkF0\(uWaterIor\);\n#endif\n\s*m\.mirror = 1\.0;/);
  });
  it("lists the four faults, each behind its own define", () => {
    for (const f of ["fresnel-constant", "fresnel-albedo", "fresnel-f0-fixed", "fresnel-exponent"]) expect(TEST_FAULTS).toContain(f);
    expect(src()).toMatch(/#if defined\(PK_FAULT_FRESNEL_CONSTANT\)[\s\S]*0\.5 \* pkSurround[\s\S]*#elif defined\(PK_FAULT_FRESNEL_EXPONENT\)[\s\S]*k3 \* k3 \* k3/);
    expect(src()).toMatch(/#if defined\(PK_SURROUND\) && defined\(PK_FAULT_FRESNEL_ALBEDO\)\s*\/\/[^\n]*\n\s*m\.albedo = pkFresnelAlbedo\(s, m\);/);
    expect(src()).toMatch(/#ifdef PK_FAULT_FRESNEL_ALBEDO\n[\s\S]*vec3 pkFresnelAlbedo\(Surf s, MatOut m\)/);
  });
});

// Task 2d (Decision 7): the expected share on a sea is Schlick's curve averaged over the sea's own normals.
describe("the sea's expected curve", () => {
  const PHI = (30 * Math.PI) / 180;
  // A ray from the eye looking along +y, 30 degrees under the plane's horizon: the view (to the eye) is (0, -cos, sin).
  const D: Vec3 = [0, Math.cos(PHI), -Math.sin(PHI)];
  const nodes = seaNodes();

  it("inverts the normal CDF (its median, one sigma and a tail)", () => {
    expect(normalInv(0.5)).toBeCloseTo(0, 12);
    expect(normalInv(0.8413447460685429)).toBeCloseTo(1, 7);
    expect(normalInv(0.001)).toBeCloseTo(-3.090232306167813, 7);
  });
  it("makes nodes of unit variance and zero mean", () => {
    expect(nodes).toHaveLength(SEA_TAPS);
    expect(nodes.reduce((a, v) => a + v, 0)).toBeCloseTo(0, 12);
    expect(nodes.reduce((a, v) => a + v * v, 0) / nodes.length).toBeCloseTo(1, 12);
  });
  it("gives the flat-water curve for no slope and no spread: every facet is Schlick at the view's cosine and mirrors as the flat plane", () => {
    const fc = seaFacets({ slope: [0, 0], spread: [0, 0] }, D, F0, nodes);
    for (let j = 0; j < nodes.length; j++) {
      expect(fc.f[j]).toBeCloseTo(schlick(F0, Math.sin(PHI)), 12);
      expect(fc.r[j * 3]).toBeCloseTo(D[0], 12);
      expect(fc.r[j * 3 + 1]).toBeCloseTo(D[1], 12);
      expect(fc.r[j * 3 + 2]).toBeCloseTo(-D[2], 12);
    }
  });
  it("gives the known mean over a known slope spread: the Gaussian integral of Schlick over facets tilted along the view", () => {
    const v = 0.04; // the slope variance along the view (the view's heading is along -y on the plane)
    const fc = seaFacets({ slope: [0, 0], spread: [0, v] }, D, F0, nodes);
    const mean = fc.f.reduce((a, b) => a + b, 0) / fc.f.length;
    // The reference: a facet tilted by slope s along the view has n = (0, -s, 1) / sqrt(1 + s^2) for the heading vd = (0, -1)
    // (the tap adds z sz vd to b = -slope), so n . view = (s cos + sin) / sqrt(1 + s^2); s is N(0, v), integrated at 400001 points.
    const sd = Math.sqrt(v);
    const N = 400001;
    let num = 0;
    let den = 0;
    for (let i = 0; i < N; i++) {
      const z = -8 + (16 * i) / (N - 1);
      const w = Math.exp(-(z * z) / 2);
      const s = z * sd;
      num += w * schlick(F0, (s * Math.cos(PHI) + Math.sin(PHI)) / Math.sqrt(1 + s * s));
      den += w;
    }
    expect(Math.abs(mean / (num / den) - 1)).toBeLessThan(0.004);
    // The spread raises the mean over the flat curve: Schlick is convex at a grazing view.
    expect(mean).toBeGreaterThan(schlick(F0, Math.sin(PHI)));
  });
  it("tilts the facets along the view only: a spread across the view changes nothing", () => {
    const a = seaFacets({ slope: [0.05, 0.02], spread: [0, 0] }, D, F0, nodes);
    const b = seaFacets({ slope: [0.05, 0.02], spread: [0.09, 0] }, D, F0, nodes);
    expect(Array.from(b.f)).toEqual(Array.from(a.f));
  });
  it("means a constant radiance bit for bit and takes each facet's reflectance into the reflected share", () => {
    const fc = [seaFacets({ slope: [0.03, -0.02], spread: [0.01, 0.02] }, D, F0, nodes), seaFacets({ slope: [0, 0.04], spread: [0, 0.01] }, D, F0, nodes)];
    const L: Vec3 = [0.3, 0.2, 0.1];
    const m = seaMeans(fc, [[0, 0, 0], [0.1, 0.2, 0]], () => L);
    expect(m.sky).toEqual(L);
    const fbar = fc.flatMap((c) => Array.from(c.f)).reduce((a, b) => a + b, 0) / (2 * nodes.length);
    expect(m.refl[0]! / L[0]).toBeCloseTo(fbar, 12);
  });
  it("names the sea in the verdict's line and judges it by the same limits", () => {
    const v = mirrorVerdict({ ...honest(), sea: { probed: 32333, t: 2 } }, LIM);
    expect(v.status).toBe("pass");
    expect(v.line).toContain("Schlick averaged over the sea's normals at t 2.000, 32333 px probed");
    expect(v.line).toContain("(sea ");
  });
  it("lists the sea-fresnel-flat fault behind its own define in the spread's reflection, in both of its branches", () => {
    expect(TEST_FAULTS).toContain("sea-fresnel-flat");
    expect(surroundTerms(SURROUND_DIFFUSE).match(/#ifdef PK_FAULT_SEA_FRESNEL_FLAT/g)).toHaveLength(2);
  });
});

describe("moveShare: (c)'s share of the expected change, in linear RGB", () => {
  const E: Vec3 = [0.1, 0.1, 0.1];
  const E2: Vec3 = [0.16, 0.18, 0.1];
  it("divides the measured change by kappa = Y(R) / Y(E), projects it on E' - E and divides by |E' - E|^2", () => {
    const R = E.map((v) => v * 2) as Vec3;
    const half = R.map((v, k) => v + (E2[k]! - E[k]!)) as Vec3;
    const m = moveShare({ R, R2: half, E, E2, noiseVar: [0, 0, 0] });
    expect(m.kappa).toBeCloseTo(2, 12);
    expect(m.want).toBeCloseTo(0.1, 12);
    expect(m.share).toBeCloseTo(0.5, 12);
    expect(m.raw).toBeCloseTo(0.05, 12);
  });
  it("counts nothing across the expected change, and below 0 against it", () => {
    expect(moveShare({ R: E, R2: [0.18, 0.04, 0.1], E, E2, noiseVar: [0, 0, 0] }).share).toBeCloseTo(0, 12);
    expect(moveShare({ R: E, R2: [0.04, 0.02, 0.1], E, E2, noiseVar: [0, 0, 0] }).share).toBeCloseTo(-1, 12);
  });
  it("reads the noise as the largest channel's standard deviation over kappa, and gives no share under MOVE_STEPS of it", () => {
    const m = moveShare({ R: E, R2: E2, E, E2, noiseVar: [4e-6, 0.011 ** 2, 1e-6] });
    expect(m.noise).toBeCloseTo(0.011, 12);
    expect(MOVE_STEPS).toBe(10);
    expect(m.share).toBeNull();
    expect(moveShare({ R: E, R2: E2, E, E2, noiseVar: [4e-6, 0.0099 ** 2, 1e-6] }).share).toBeCloseTo(1, 12);
  });
  it("is dark when the reflection is black", () => {
    expect(moveShare({ R: [0, 0, 0], R2: E2, E, E2, noiseVar: [0, 0, 0] }).dark).toBe(true);
  });
});

describe("ditherVar: (c)'s dither noise of one frame's mean", () => {
  it("is the sum over the set of (half a code's linear width at each pixel's code)^2, over N^2; the top code takes 254's width", () => {
    const a = { w: 2, h: 1, data: new Uint8ClampedArray([10, 128, 255, 255, 20, 128, 255, 255]) } as never;
    const d = ditherVar(a, Int32Array.from([0, 1]));
    const h = (v: number) => ((LIN8[v + 1]! - LIN8[v]!) / 2) ** 2;
    expect(d[0]).toBeCloseTo((h(10) + h(20)) / 4, 18);
    expect(d[1]).toBeCloseTo((2 * h(128)) / 4, 18);
    expect(d[2]).toBeCloseTo((2 * h(254)) / 4, 18);
  });
});

describe("the surround-part-stale fault's mix", () => {
  it("is a listed fault, two thirds stale", () => {
    expect(TEST_FAULTS).toContain("surround-part-stale");
    expect(PART_STALE).toBeCloseTo(2 / 3, 15);
  });
  it("mixes what the palette moves and keeps what the two resolves share, bit for bit", () => {
    const first = { zenith: [0.3, 0.6, 0.9], fill: 1, sunDir: [0.1, 0.2, 0.97] };
    const now = { zenith: [0.9, 0.6, 0.3], fill: 1, sunDir: [0.1, 0.2, 0.97] };
    const m = mixUniforms(first, now, PART_STALE);
    expect(m["zenith"]).toEqual([0.3 * PART_STALE + 0.9 * (1 - PART_STALE), 0.6, 0.9 * PART_STALE + 0.3 * (1 - PART_STALE)]);
    expect(m["fill"]).toBe(1);
    expect(m["sunDir"]).toEqual([0.1, 0.2, 0.97]);
  });
});
