// Host mode's quality in the shade source (Phase 4 Task 20): every quality spend is an inline `#ifdef PK_QUALITY`
// block in the shared GLSL (shade.ts GLSL_QUALITY and the shadow march, glsl/water.ts GLSL_WATER's ripple loop), and
// `shadeSource(..., quality)` only adds `#define PK_QUALITY`. A standalone source never defines it, so the blocks are
// inert there. What a standalone page compiles is pinned in
// shader-text.test.ts; the pixels of a host source are test/pages/host/quality.test.ts's.
import { describe, expect, it } from "vitest";
import { water } from "../../src/engine/fields/water.ts";
import { ambient, key } from "../../src/engine/lights/basic.ts";
import { throughWater } from "../../src/engine/lights/through-water.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { paper } from "../../src/engine/materials/paper.ts";
import { water as waterMaterial } from "../../src/engine/materials/water.ts";
import { fieldChunks, shadeSource } from "../../src/engine/shade.ts";
import { preprocess } from "./glsl-preprocess.ts";

const pool = water({ waves: 6, speed: 1, depth: 0.6 });
// The floor picture is never read here (no upload): a stand-in, as test/unit/absorb.test.ts uses.
const under = {} as HTMLCanvasElement;
// The first three are linear-output.test.ts's CONFIGS; the last two hold the march with no ground and the water.
const CONFIGS = [
  { name: "matte under a key", m: [matte()], l: [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 }), ambient(0.2)], chunks: [] as string[] },
  { name: "a card casting on the ground", m: [matte({ tone: 0 }), paper({ tone: 0.5 })], l: [key({ dir: [-0.6, 0.55, 0.65], level: 0.85, shadow: { soft: 0.8, ground: true } }), ambient(0.2)], chunks: [] as string[] },
  { name: "paper lit from behind", m: [paper({ transmit: 0.7 })], l: [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 }), key({ dir: [0, 0, -1], level: 0.9 })], chunks: [] as string[] },
  { name: "a key that casts", m: [matte()], l: [key({ dir: [-0.6, 0.55, 0.65], level: 0.85, shadow: { soft: 0.8 } }), ambient(0.2)], chunks: [] as string[] },
  { name: "a pool under a key through water", m: [waterMaterial({ under })], l: [throughWater(key({ dir: [-0.35, 0.45, 0.82], level: 0.85 })), ambient(0.3)], chunks: fieldChunks([pool]) },
];
type Config = (typeof CONFIGS)[number];
const sources = (c: Config, quality: boolean) => [
  shadeSource(c.m, c.l, { chunks: c.chunks, quality }),
  shadeSource(c.m, c.l, { float: false, chunks: c.chunks, rest: true, screen: true, tilt: true, quality }),
];

/**
 * The source with every `#ifdef PK_QUALITY` block taken out, line by line: the lines up to its `#else` (or its
 * `#endif`) go, an `#else` body stays, and conditionals nested inside count toward the block's own `#endif`.
 */
function withoutQuality(s: string): string {
  const out: string[] = [];
  // One entry per open conditional: a PK_QUALITY block is "drop" before its #else and "keep" after; any other is "other".
  const open: ("drop" | "keep" | "other")[] = [];
  const dropping = () => open.includes("drop");
  for (const line of s.split("\n")) {
    const t = line.trim();
    if (t === "#ifdef PK_QUALITY") {
      open.push("drop");
      continue;
    }
    if (/^#if/.test(t)) {
      if (!dropping()) out.push(line);
      open.push("other");
      continue;
    }
    const top = open[open.length - 1];
    if (t === "#else" && (top === "drop" || top === "keep")) {
      open[open.length - 1] = top === "drop" ? "keep" : "drop";
      continue;
    }
    if (t === "#endif" && open.length) {
      open.pop();
      if (top === "other" && !dropping()) out.push(line);
      continue;
    }
    if (!dropping()) out.push(line);
  }
  return out.join("\n");
}

describe("shadeSource: host mode's quality", () => {
  it.each(CONFIGS)("the standalone source never defines PK_QUALITY, and names uQuality and pkQualityCount only inside its blocks ($name)", (c) => {
    for (const s of sources(c, false)) {
      expect(s).not.toContain("#define PK_QUALITY");
      const out = withoutQuality(s);
      for (const t of ["PK_QUALITY", "uQuality", "pkQualityCount", "ripples"]) expect(out).not.toContain(t);
    }
  });

  it.each(CONFIGS)("the host source differs from the standalone source only by the #define PK_QUALITY line ($name)", (c) => {
    const [host, standalone] = [sources(c, true), sources(c, false)];
    host.forEach((s, k) => {
      expect(s.split("#define PK_QUALITY\n").length).toBe(2);
      expect(s.replace("#define PK_QUALITY\n", "")).toBe(standalone[k]);
    });
  });

  it.each(CONFIGS)("the host source's spends keep their loops' constant bounds, so a driver can unroll them ($name)", (c) => {
    const s = sources(c, true)[0]!;
    expect(s).toContain("int pkQualityCount(int full, int least) { return clamp(int(float(full) * uQuality + 0.5), least, full); }");
    expect(s).toContain("for (int k = 0; k < SHADOW_STEPS; k++) {\n#ifdef PK_QUALITY\n    if (k >= steps) break;");
    // Re-pinned once by Task 28 fix round 1 (review-task-28.md, Minor 11; was "...i++) {\n#ifdef PK_QUALITY\n    if (i >=
    // ripples) break;"): the early break now sits in the `#else` of an `#ifdef PK_CAMERA`, and the perspective path's skip
    // comes after the ripple's heading (the next row). The bound is still the constant.
    if (c.chunks.length) expect(s).toContain("for (int i = 0; i < WATER_RIPPLE; i++) {\n#ifdef PK_QUALITY\n#ifdef PK_CAMERA\n");
    if (c.chunks.length) expect(s).toContain("#else\n    if (i >= ripples) break;\n#endif\n#endif\n    float fi = float(i);");
  });

  it("under the perspective camera a ripple host quality skips adds its slope variance to the spread (drawn 0); under the ortho camera the loop breaks there as before", () => {
    const c = CONFIGS.find((x) => x.chunks.length)!;
    const at = (camera: "ortho" | "perspective") => preprocess(shadeSource(c.m, c.l, { chunks: c.chunks, quality: true, camera }));
    const p = at("perspective");
    // The skipped ripple: no wave drawn, its whole variance (1 - 0^2) kept as spread, then the next ripple.
    expect(p).toContain("    if (i >= ripples) {\n      waterUndrawn(w, dir, steep, 0.0);\n      continue;\n    }");
    expect(p).not.toContain("if (i >= ripples) break;");
    // It comes after the ripple's heading and steepness, so it adds the very terms a drawn ripple's waterUndrawn would.
    expect(p.indexOf("waterUndrawn(w, dir, steep, 0.0);")).toBeGreaterThan(p.indexOf("float steep = detail * depth * WATER_RIPPLE_STEEP"));
    const o = at("ortho");
    expect(o).toContain("    if (i >= ripples) break;");
    expect(o).not.toContain("waterUndrawn");
  });

  it("withoutQuality drops a block, keeps its #else body, and keeps the conditionals around it", () => {
    const s = ["a", "#ifdef PK_QUALITY", "q", "#ifdef PK_FAULT_X", "f", "#endif", "#else", "e", "#endif", "#ifdef PK_SHADOW", "b", "#endif", ""].join("\n");
    expect(withoutQuality(s)).toBe(["a", "e", "#ifdef PK_SHADOW", "b", "#endif", ""].join("\n"));
  });
});
