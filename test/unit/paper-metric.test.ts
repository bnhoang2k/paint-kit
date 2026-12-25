// Paper's metric fibre text (materials/paper.ts `PAPER_PX_PER_MM`, `glslMetric`, `glslMetricTiled`) and how the shade source picks it
// (shade.ts `shadeSource`'s `metric`). A paint with no `metres` must compile exactly what it did: paper-back.test.ts pins paper's own
// `glsl` by hash, and this file pins that the shade source with `metric` off is the source with no `metric` at all.
// The behaviour (the fibre keeps its size in mm at any export size) is a page test: test/pages/paper-metric.test.ts.
import { describe, expect, it } from "vitest";
import { lights, materials } from "../../src/engine/index.ts";
import { PAPER_PX_PER_MM } from "../../src/engine/materials/paper.ts";
import { shadeSource } from "../../src/engine/shade.ts";

const SIDE_LIVE = "float side = min(uSheetSize.x, uSheetSize.y);";
const count = (s: string, sub: string) => s.split(sub).length - 1;
const KEY = lights.key({ dir: [0.55, 0.3, 0.78], level: 0.9 });
const src = (m: ReturnType<typeof materials.paper>[], variant?: "export" | "export-tiled" | "reduced-tiled", metric?: boolean) =>
  metric === undefined
    ? shadeSource(m, [KEY], { variant })
    : shadeSource(m, [KEY], { variant, metric });

describe("paper's metric fibre", () => {
  it("is sized at the CSS reference pixel: 96 px per inch", () => {
    expect(PAPER_PX_PER_MM).toBeCloseTo(96 / 25.4, 12);
  });

  it("the metric text counts every side in reference px from uSheetMm, splits the tone by the dial contract, and nothing else changes", () => {
    for (const p of [materials.paper(), materials.paper({ transmit: 0.7, scorch: true }), materials.paper({ varnish: 0.4 })]) {
      const live = p.glsl;
      const metric = p.glslMetric!;
      expect(count(live, SIDE_LIVE)).toBeGreaterThan(0);
      expect(metric).not.toContain(SIDE_LIVE);
      // Every live side, plus the pulp's own function.
      expect(count(metric, "uSheetMm *")).toBe(count(live, SIDE_LIVE) + 1);
      // The strands' tone stays at every detail; the dial scales only the pulp's.
      expect(metric).toContain("m.albedo = mixOklab(u_$_tone, u_$_away, 0.04 * ((f0 - fine) + uDetail * fine));");
      expect(metric).not.toContain("m.albedo = mixOklab(u_$_tone, u_$_away, uDetail * 0.04 * f0);");
      // Undo the three metric changes and the live text returns: nothing else differs.
      const back = metric
        .replace(/\/\/ The pulp's share[^\n]*\nfloat \$_pulp\(vec2 q\) \{[\s\S]*?\n\}\n/, "")
        .replace("return h / 3.0 * 0.85 + $_pulp(q);", "return h / 3.0 * 0.85 + snoise(q * side * 0.45 + 41.0) * 0.15;")
        .replace(/  \/\/ The strands' tone stays[\s\S]*?uDetail \* fine\)\);\n/, "  m.albedo = mixOklab(u_$_tone, u_$_away, uDetail * 0.04 * f0);\n")
        .replace(/float side = uSheetMm \* [0-9.]+; \/\/ [^\n]*/g, SIDE_LIVE);
      expect(back).toBe(live);
    }
  });

  it("the metric tiled text takes its whole counts per tile from the same side", () => {
    const t = materials.paper().glslMetricTiled!;
    expect(t).not.toContain(SIDE_LIVE);
    expect(t).toContain("floor(vec2(0.035, 0.21) * side + 0.5)");
    expect(t).toContain("floor(0.45 * side + 0.5)");
    expect(t).toContain("pkTileNoise(p, cells,");
    expect(materials.paper().glslTiled).toContain("pkTileNoise(p, vec2(22.0, 134.0)");
  });

  it("a shade source with metric off is the source with no metric argument (art pages compile what they did)", () => {
    for (const v of [undefined, "export", "export-tiled", "reduced-tiled"] as const) {
      const p = [materials.paper()];
      expect(src(p, v, false)).toBe(src(p, v));
      expect(src(p, v)).not.toContain("uSheetMm");
    }
  });

  it("metric on: the source declares uSheetMm and reads paper's metric text; a tiled variant reads the metric tiled text", () => {
    const p = materials.paper();
    const live = src([p], undefined, true);
    expect(live).toContain("uniform float uSheetMm;");
    // Paper's sides (strands, drawn strands, mat_$) and its pulp's are metric; the shade pass's own side lines are not paper's.
    expect(count(live, "uSheetMm * ")).toBe(count(p.glsl, SIDE_LIVE) + 1);
    expect(count(live, SIDE_LIVE)).toBe(count(src([p]), SIDE_LIVE) - count(p.glsl, SIDE_LIVE));
    expect(src([p], "export-tiled", true)).toContain("pkTileNoise(p, cells,");
    expect(src([p], "reduced-tiled", true)).toContain("pkTileNoise(p, cells,");
    expect(src([p], "export", true)).not.toContain("pkTileNoise(p, cells,");
  });

  it("metric on: a material with no metric text keeps its own (matte)", () => {
    const m = [materials.matte()] as unknown as ReturnType<typeof materials.paper>[];
    const off = src(m, undefined, false);
    const on = src(m, undefined, true);
    expect(on.replace("uniform float uSheetMm; // the sheet's short side in mm (PaintOptions.metres)\n", "")).toBe(off);
  });
});
