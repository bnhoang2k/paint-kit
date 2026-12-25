// Baked sheet detail under a perspective camera (Phase 4 Task 28 part D1; the owner's threeway handoff HO-1, driver's
// rulings 1, 3 and 4 of task-28-dec-brief). Rows on shadeSource's output and the derive passes' text:
//   - ruling 1: under the ortho camera none of it compiles. shader-text.test.ts holds the text;
//   - ruling 3: under the perspective camera every read of the sheet, the direction image and a derived image goes
//     through glsl/sample.ts (pkSheetRead by the footprint, or pkSheetLevel0 for the slot and the shadow march): no
//     implicit-derivative texture() read of a mipped texture is left in any engine material's perspective source;
//   - ruling 4: the warp share is derived at level 0 by denim's own mapping and stored in the direction image's alpha
//     (which nothing else reads), and denim mixes warp and weft by the filtered share in linear light; denim's cavity and
//     crest are derived at level 0 by the very curves of its ortho path.
// The derived counts (a camera move derives nothing) are test/pages/mips/mips.test.ts's.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { deriveSource } from "../../src/engine/derive.ts";
import { twill } from "../../src/engine/fields/twill.ts";
import { water as waterField } from "../../src/engine/fields/water.ts";
import { FOOT_SCALE, GLSL_SHEET_SAMPLE, OWN_MIN, SLOT_MIXED } from "../../src/engine/glsl/sample.ts";
import { ambient, key } from "../../src/engine/lights/basic.ts";
import { sky } from "../../src/engine/lights/sky.ts";
import { DENIM_DERIVE, denim } from "../../src/engine/materials/denim.ts";
import { film } from "../../src/engine/materials/film.ts";
import { FOIL_DERIVE, foil } from "../../src/engine/materials/foil.ts";
import { glass } from "../../src/engine/materials/glass.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { paper } from "../../src/engine/materials/paper.ts";
import { sheen } from "../../src/engine/materials/sheen.ts";
import { water } from "../../src/engine/materials/water.ts";
import { fieldChunks, shadeSource, unitsOf } from "../../src/engine/shade.ts";
import type { Camera, Material } from "../../src/engine/types.ts";
import { preprocess } from "./glsl-preprocess.ts";

const ROOT = path.resolve(import.meta.dirname, "../..");
const TWILL = fieldChunks([twill({ wales: 48, angle: 63, scale: 0.5 })]);
const CAST = [key({ dir: [-0.6, 0.55, 0.65], level: 0.85, shadow: { soft: 0.8, ground: true } }), ambient(0.2)];
const D1_MATS = () => [paper({ tone: 0.5 }), denim({}), sheen({ roughness: 0.2, anisotropy: 0.5 }), glass({ frost: 0.02 })];
const src = (m: Material[], camera: Camera["kind"], float = true, quality = false, chunks = TWILL, lights = CAST) =>
  shadeSource(m, lights, { float, chunks, rest: true, quality, camera });
/** Denim's perspective source, preprocessed (PK_CAMERA defined): what the GPU compiles. */
const denimPersp = () => preprocess(src([denim({})], "perspective"));

describe("mips (Phase 4 Task 28 part D1): baked detail read by the footprint, under the perspective camera only", () => {
  it("driver's ruling 1: under the ortho camera none of it compiles", () => {
    for (const float of [true, false])
      for (const quality of [false, true]) {
        const kept = preprocess(src(D1_MATS(), "ortho", float, quality));
        for (const t of ["pkSheetRead", "pkSheetLevel0", "pkSheetFoot", "textureGrad", "textureLod", "u_denim_1_derived", "s.warp"]) expect(kept).not.toContain(t);
      }
    // Foil: part F3.2 gave materials/foil.ts #ifdef PK_CAMERA blocks.
    for (const float of [true, false])
      for (const quality of [false, true]) {
        const kept = preprocess(src([foil({ spacing: 1.5, pull: 0.3, pullTarget: "nearest" })], "ortho", float, quality));
        for (const t of ["pkSheetRead", "pkDerivedRead", "u_foil_0_derived", "fv.z"]) expect(kept).not.toContain(t);
      }
  });

  it("ruling 3: the helper scales the footprint's gradients by the measured 1.6, and compiles only under the perspective camera", () => {
    // Re-pinned in Task 28 part F (was DRAWN.lo, 2.5): the driver's ruling from part E's stripe sweep, where 2.5 faded
    // about twice as early as pkDrawn and 1.6 tracks it through the fade's middle (task-28e-report.md section 4).
    expect(FOOT_SCALE).toBe(1.6);
    expect(GLSL_SHEET_SAMPLE).toContain("const float PK_FOOT_SCALE = 1.6;");
    expect(GLSL_SHEET_SAMPLE).toContain("textureGrad(t, uv, pkSheetGx, pkSheetGy)");
    expect(GLSL_SHEET_SAMPLE).toContain("textureLod(t, uv, 0.0)");
    expect(src(D1_MATS(), "ortho")).not.toContain(GLSL_SHEET_SAMPLE);
    const p = preprocess(src(D1_MATS(), "perspective"));
    expect(p.split("pkSheetFoot(hit.sky > 0.5 ? mat2(0.0) : pkFootAxes(hit), side / uSheetSize);").length - 1).toBe(1);
    // The slot is an id: level 0. The normal steps by the footprint's extent, at least K texels.
    // (Part F3, the seam normal: the level-0 texel is read once, as e0, for the slot and the straddle test.)
    expect(p).toContain("vec4 e = pkSheetRead(uSheet, sheetUv), e0 = pkSheetLevel0(uSheet, sheetUv);");
    expect(p).toContain("c.w = sheetDecode(e0).w;");
    expect(p).toContain("vec2 st = max(px, max(abs(pkSheetGx), abs(pkSheetGy)));");
  });

  const CASES: { name: string; m: Material[]; chunks?: string[]; lights?: typeof CAST }[] = [
    { name: "paper, denim on a twill, sheen and glass under a casting key", m: D1_MATS() },
    { name: "matte, foil and film", m: [matte({ tone: 0 }), foil({ spacing: 1.5, pull: 0.3, pullTarget: "nearest" }), film({ range: [100, 400], ior: 1.3, base: "dielectric", pull: 0.3, pullTarget: "nearest" })] },
    { name: "water to the horizon under the sky", m: [water({ under: {} as HTMLCanvasElement }), matte({ tone: 0 })], chunks: fieldChunks([waterField({ waves: 6, speed: 1, depth: 0.6, metres: 2, horizon: true })]), lights: [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 }), sky({ level: 0.6, zenith: 1, horizon: 0.3 })] as typeof CAST },
  ];
  it.each(CASES)("ruling 3: no implicit-derivative read of a mipped texture is left under the perspective camera ($name)", ({ m, chunks, lights }) => {
    for (const float of [true, false]) {
      const p = preprocess(src(m, "perspective", float, false, chunks ?? TWILL, lights ?? CAST));
      // The sheet, the direction image and the derived images are the mipped textures (derive.ts).
      expect(p.match(/texture\(\s*(uSheet|uDirTex|u_\w+_derived)\b/g)).toBeNull();
      // main()'s reads: heightAt, the sheet's texel, inkAt, the direction image.
      expect(p.match(/pkSheetRead\(/g)?.length ?? 0).toBeGreaterThanOrEqual(4);
      // The shadow march tests the surface at level 0.
      if (m.length === 4) expect(p).toContain("return sheetDecode(pkSheetLevel0(uSheet, uv)).x;");
    }
  });

  it("ruling 3 (the audit's row, every kit material and option that adds text): no implicit-derivative texture() read of the sheet, the direction image or a derived image compiles under PK_CAMERA", () => {
    // The row above covers three material sets. This one walks every kit material, each option that adds GLSL (paper's
    // scorch and transmit), two denims (two derived images), float and 8-bit, quality off and on. Its planted fault (a
    // texture(u_$_derived, ...) read added inside paper's scorch block, under #ifdef PK_CAMERA) is in the Task 28 fix
    // round 1 report: this row went red, the row above stayed green.
    const IMPLICIT = /texture\(\s*(uSheet|uDirTex|u_\w+_derived)\b/g;
    const cloth: Material[][] = [[paper({}), paper({ scorch: true }), paper({ transmit: 0.7 }), paper({ transmit: 0.7, scorch: true })], [denim({}), denim({ wear: 0.1 })], [sheen({ roughness: 0.2, anisotropy: 0.5 }), glass({ frost: 0.02 }), matte({ tone: 0 })], [foil({ spacing: 1.5, pull: 0.3, pullTarget: "nearest" }), film({ range: [100, 400], ior: 1.3, base: "dielectric", pull: 0.3, pullTarget: "nearest" })]];
    const sea = CASES[2]!;
    for (const float of [true, false])
      for (const quality of [false, true]) {
        for (const m of cloth) expect(preprocess(src(m, "perspective", float, quality)).match(IMPLICIT)).toBeNull();
        expect(preprocess(src(sea.m, "perspective", float, quality, sea.chunks, sea.lights)).match(IMPLICIT)).toBeNull();
      }
  });

  it("ruling 4: the warp share is derived at level 0 by denim's mapping into the direction image's alpha, which nothing else reads", () => {
    const sheet = readFileSync(path.join(ROOT, "src/engine/sheet.ts"), "utf8");
    const share = sheet.slice(sheet.indexOf("const SHARE = "), sheet.indexOf("const PROBE = "));
    expect(share).toContain("vec4 e = texelFetch(uDir, ivec2(gl_FragCoord.xy), 0);");
    expect(share).toContain("e.a = smoothstep(0.7, 0.9, min(length(d), 1.0));");
    // The ortho path's own mapping, which the share must equal at level 0.
    expect(preprocess(src([denim({})], "ortho"))).toContain("float warp = smoothstep(0.7, 0.9, s.dirLen);");
    // The direction image's alpha before D1: written as 1 (dirEncode, begin's clear) and read by nobody. Its readers read
    // red, green and blue only: dirDecode (.xy), paramDecode (.z), readDirImage (raw[i*4], +1, +2). The commit's alpha
    // read is its field layer's (fieldTexel.a, "param written"), not the committed image's.
    const engine = ["src/engine/sheet.ts", "src/engine/shade.ts"].map((f) => readFileSync(path.join(ROOT, f), "utf8")).join("\n");
    expect(engine).toContain("vec2 dirDecode(vec4 e) { return e.xy; }");
    expect(engine).toContain("float paramDecode(vec4 e) { return e.z; }");
    expect(engine.match(/prevTexel\.(\w+)/g) ?? []).toEqual([]);
    expect(engine).toContain("fieldTexel.a > 0.5");
    // Under the perspective camera denim's derive pass reads the share from that alpha at level 0 (1 without a written
    // direction) into its own-slot-masked derived image (part F3). Re-pinned from D1's shade-pass read
    // "s.warp = uHasDir > 0.5 ? clamp(de.a, 0.0, 1.0) : 1.0;": that read averaged the neighbour slot's share at a seam.
    expect(DENIM_DERIVE).toContain("float warp = uHasDir > 0.5 ? textureLod(uDirTex, uv, 0.0).a : 1.0;");
    expect(preprocess(src([denim({})], "perspective"))).not.toContain("s.warp");
  });

  it("ruling 4: denim takes the filtered share, not its direction's raw length, and mixes warp and weft in linear light", () => {
    const p = denimPersp();
    // Part F3 re-pin (was "float warp = s.warp;"): the share comes from denim's derived image, over its own texels.
    expect(p).toContain("float warp = dv.z;");
    expect(p).not.toContain("smoothstep(0.7, 0.9, s.dirLen)");
    expect(p).toContain("m.albedo = mix(weftCol, warpCol, warp) * cavity;");
    expect(p).not.toContain("mixOklab(weftCol, warpCol");
    // Why both matter (EXP-001's direction-data finding): a footprint 3/4 warp (length 1) and 1/4 weft (0.6) on one
    // heading has a mean vector of length 0.9, which the raw mapping reads as all warp; its share is 0.75.
    const smooth = (a: number, b: number, x: number) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const lens = [1, 1, 1, 0.6];
    const meanLen = lens.reduce((a, b) => a + b, 0) / lens.length;
    const share = lens.map((l) => smooth(0.7, 0.9, l)).reduce((a, b) => a + b, 0) / lens.length;
    expect(smooth(0.7, 0.9, meanLen)).toBeCloseTo(1, 9);
    expect(share).toBe(0.75);
  });

  it("part F (F2): under the perspective camera printInk mixes ink in OKLab where the read is at level 0 and fades to the linear mix by the read's level up to 1; OKLab under the ortho camera as before", () => {
    // HO-1 asks for "coverage-based colour mixing in linear light": a minified footprint half inked holds half paper's
    // light and half ink's. The owner's decision (part F): where the footprint resolves the ink, it mixes as the flat
    // page does. Re-pinned from part E's linear-only line.
    for (const m of [paper({ tone: 0.5 }), denim({}), matte({ tone: 0 })]) {
      const p = preprocess(src([m], "perspective"));
      expect(p).toContain("float inkLin = clamp(pkSheetLod(uSheetSize), 0.0, 1.0);");
      expect(p).toContain("m.albedo = mix(mixOklab(m.albedo, uInk, k), mix(m.albedo, uInk, k), inkLin);");
      expect(p).not.toContain("m.albedo = mixOklab(m.albedo, uInk, k);");
      const o = preprocess(src([m], "ortho"));
      expect(o).toContain("m.albedo = mixOklab(m.albedo, uInk, k);");
      expect(o).not.toContain("m.albedo = mix(m.albedo, uInk, k);");
    }
  });

  it("ruling 4: denim's cavity and crest are derived at level 0 by its ortho path's curves, and read filtered under the perspective camera", () => {
    const ortho = preprocess(src([denim({})], "ortho"));
    for (const line of ["vec2 r = vec2(0.02 * side) / uSheetSize;", "float a = float(i) * 0.785398;", "float crest = smoothstep(0.0, 0.0012, local);", "float cavity = mix(0.72, 1.0, smoothstep(-0.0006, 0.0002, local));"]) {
      expect(ortho).toContain(line);
      expect(DENIM_DERIVE).toContain(line);
    }
    expect(DENIM_DERIVE).toContain("return sheetDecode(textureLod(uSheet, uv, 0.0)).x;");
    // Part F3 re-pins (were "return vec4(cavity, crest, 0.0, 1.0);", "void main() { o = derive_m(gl_FragCoord.xy /
    // uSheetSize); }" and "vec4 dv = pkSheetRead(u_denim_0_derived, s.uv);"): the warp share joins the image, the pass
    // stores it times the own-slot mask, and the read divides by the mask's mean (the next row).
    expect(DENIM_DERIVE).toContain("return vec4(cavity, crest, warp, 1.0);");
    const d = deriveSource(DENIM_DERIVE, true);
    expect(d).toContain("vec4 derive_m(vec2 uv)");
    expect(d).toContain("o = vec4(clamp(derive_m(uv).rgb, 0.0, 1.0) * own, own);");
    const p = denimPersp();
    expect(p).toContain("uniform sampler2D u_denim_0_derived;");
    expect(p).toContain("vec3 dv = pkDerivedRead(u_denim_0_derived, s.uv);");
    expect(p).toContain("float crest = dv.y;");
    expect(p).toContain("float cavity = dv.x;");
  });

  it("part F3 (the seam normal, the driver's ruling): where the normal's footprints straddle slots, its differences read level-0 heights over +-K texels; elsewhere the filtered ones", () => {
    for (const float of [true, false]) {
      const p = preprocess(src([paper({}), denim({})], "perspective", float));
      // The filtered differences, from the four taps' filtered reads.
      expect(p).toContain("float dx = (sheetDecode(ex1).x - sheetDecode(ex0).x) * side / (2.0 * st.x * uSheetSize.x);");
      // The straddle test: any of the five filtered reads' stored slot differs from the level-0 texel's.
      expect(p).toContain("vec4 sd = abs(vec4(ex1.w, ex0.w, ey1.w, ey0.w) - e0.w);");
      expect(p).toContain("if (max(max(abs(e.w - e0.w), max(sd.x, sd.y)), max(sd.z, sd.w)) > PK_SLOT_MIXED) {");
      // There, the ortho path's differences on level-0 heights.
      expect(p).toContain("dx = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(px.x, 0.0))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(px.x, 0.0))).x) * side * 0.5 / K;");
      expect(p).toContain("dy = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(0.0, px.y))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(0.0, px.y))).x) * side * 0.5 / K;");
      expect(preprocess(src([paper({}), denim({})], "ortho", float))).not.toContain("PK_SLOT_MIXED");
    }
    // Builder: half the 8-bit sheet's step of its stored slot, (slot + 1) / 4. A footprint wholly on one slot reads its
    // stored slot exactly (a mean of equal values); a foreign share s of a slot d apart moves it by s d (float) or s d / 4
    // (8-bit, kept once it reaches a step).
    expect(SLOT_MIXED).toBe(0.5 / 255);
    // Re-pinned by Task 28 fix round 1 (was toFixed(5), which wrote 0.00196, 0.04% under 0.5 / 255): written with the
    // digits that read back exactly (the written-constants row below).
    expect(GLSL_SHEET_SAMPLE).toContain(`const float PK_SLOT_MIXED = ${(0.5 / 255).toFixed(17)};`);
    // On the stores' real values (fix round 1, replacing two constant expressions that could not fail): the 8-bit sheet
    // stores (slot + 1) / 4 as a byte (sheet.ts sheetEncode), the float sheet the slot as is in half float (gl.ts
    // target: RGBA16F). A mip texel is held in the same store, so it changes by whole steps of it.
    const gl = readFileSync(path.join(ROOT, "src/engine/gl.ts"), "utf8");
    expect(gl).toContain("gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);");
    expect(readFileSync(path.join(ROOT, "src/engine/sheet.ts"), "utf8")).toContain("(v.w + 1.0) / 4.0); }");
    const byte = (x: number) => Math.round(x * 255) / 255;
    /** One binary16 step at x (normal range): 10 stored fraction bits. */
    const halfStep = (x: number) => 2 ** (Math.floor(Math.log2(x)) - 10);
    for (let slot = -1; slot <= 3; slot++) {
      const s8 = byte((slot + 1) / 4);
      // A footprint wholly on one slot: its mip is the mean of equal values, exact in both stores, so it never counts.
      expect(Math.abs(byte((s8 + s8 + s8 + s8) / 4) - s8)).toBeLessThanOrEqual(SLOT_MIXED);
      // 8-bit: a level-1 texel (a 2 x 2 box) holding one texel of a neighbour slot moves by about 0.0625, far over it.
      if (slot < 3) expect(Math.abs(byte((3 * s8 + byte((slot + 2) / 4)) / 4) - s8)).toBeGreaterThan(SLOT_MIXED);
      // Float: the same texel moves by 0.25, exact in half float.
      if (slot < 3) expect(Math.abs((3 * slot + (slot + 1)) / 4 - slot)).toBeGreaterThan(SLOT_MIXED);
    }
    // 8-bit: the smallest change a mip texel can hold, one byte, counts.
    expect(1 / 255).toBeGreaterThan(SLOT_MIXED);
    // Float: at the stored slots 2 and 3 one half-float step is 2^-9, just under it, so there a foreign share counts
    // from two steps (a share over SLOT_MIXED / d for slots d apart); at slot 1 one step (2^-10) is well under it too.
    expect(halfStep(3)).toBe(2 ** -9);
    expect(halfStep(3)).toBeLessThan(SLOT_MIXED);
    expect(2 * halfStep(3)).toBeGreaterThan(SLOT_MIXED);
  });

  it("the written constants (glsl/sample.ts): each GLSL literal reads back as its TypeScript value exactly, so toFixed never rounds one silently", () => {
    // Part E's 1.25 build compiled as 1.3 (one digit); SLOT_MIXED at five digits compiled as 0.00196.
    const written = (name: string) => {
      const m = new RegExp(`const float ${name} = ([0-9.]+);`).exec(GLSL_SHEET_SAMPLE);
      expect(m, name).not.toBeNull();
      return m![1]!;
    };
    for (const [name, x, n] of [["PK_FOOT_SCALE", FOOT_SCALE, 1], ["PK_OWN_MIN", OWN_MIN, 3], ["PK_SLOT_MIXED", SLOT_MIXED, 17]] as const) {
      expect(written(name)).toBe(x.toFixed(n));
      expect(Number(x.toFixed(n))).toBe(x);
      expect(Number(written(name))).toBe(x);
    }
  });

  it("part F3 (slot boundary): a derived image holds its material's values times the dispatch's own-slot mask, and the read averages only the own texels", () => {
    const d = deriveSource(DENIM_DERIVE, true);
    // The dispatch's rule (shadeSource: slot n to material n for n >= 1, material 0 every other slot), at level 0.
    expect(d).toContain("int s = int(sheetDecode(textureLod(uSheet, uv, 0.0)).w + 0.5);");
    expect(d).toContain("bool listed = s >= 1 && s < uSlots;");
    expect(d).toContain("return (uSlot == 0 ? !listed : s == uSlot) ? 1.0 : 0.0;");
    expect(d).toContain("float own = pkOwn(uv);");
    expect(d).toContain("o = vec4(clamp(derive_m(uv).rgb, 0.0, 1.0) * own, own);");
    const dispatch = src([paper({}), denim({})], "perspective");
    expect(dispatch).toContain("if (slot == 1) m = mat_denim_1(s); else m = mat_paper_0(s);");
    // The read: filtered rgb over filtered alpha, fading to the level-0 texel (the pixel's own) under the builder share.
    expect(GLSL_SHEET_SAMPLE).toContain("vec3 own = f.rgb / max(f.a, 1e-6);");
    expect(GLSL_SHEET_SAMPLE).toContain("return mix(pkSheetLevel0(t, uv).rgb, own, clamp(f.a / PK_OWN_MIN, 0.0, 1.0));");
    expect(OWN_MIN).toBe(0.125);
    // Why it is right: a mip of premultiplied texels is the own texels' sum over the footprint's count, and the mask's
    // mip their share, so the ratio is the own texels' mean. A footprint of 3 denim texels (warp 1) and 5 paper (0):
    const own = [1, 1, 1, 0, 0, 0, 0, 0], warp = [1, 1, 1, 0, 0, 0, 0, 0];
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    expect(mean(warp.map((w, i) => w * own[i]!)) / mean(own)).toBe(1);
    expect(mean(warp)).toBe(0.375); // the unmasked mean: denim at the seam read paper's weft
  });

  it("part F3 (varying headings): foil derives its grade as a share and its axial heading in doubled-angle form, and reads the filtered grade, not the mean vector's length", () => {
    const f = foil({ spacing: 1.5, pull: 0.3, pullTarget: "nearest" });
    expect(f.derive).toBe(FOIL_DERIVE);
    expect(FOIL_DERIVE).toContain("vec2 dbl = grade * vec2(h.x * h.x - h.y * h.y, 2.0 * h.x * h.y);");
    expect(FOIL_DERIVE).toContain("return vec4(0.5 + 0.5 * dbl, grade, 1.0);");
    const p = preprocess(src([f], "perspective"));
    expect(p).toContain("vec3 fv = pkDerivedRead(u_foil_0_derived, s.uv);");
    expect(p).toContain("m.diffract = fv.z;");
    expect(p).not.toContain("m.diffract = s.dirLen;");
    const o = preprocess(src([f], "ortho"));
    expect(o).toContain("m.diffract = s.dirLen;");
    expect(o).not.toContain("u_foil_0_derived");
    // Why: headings 0 and 90 degrees, grade 1 each. The mean vector's length is 0.707 (the grating dimmed by 29%); the
    // mean grade is 1. The doubled-angle vectors (1, 0) and (-1, 0) cancel: no heading holds, as for an axial mean.
    const v = [[1, 0], [0, 1]].map(([x, y]) => [x! * x! - y! * y!, 2 * x! * y!]);
    expect(Math.hypot(0.5, 0.5)).toBeCloseTo(0.7071, 4);
    expect([(v[0]![0]! + v[1]![0]!) / 2, (v[0]![1]! + v[1]![1]!) / 2]).toEqual([0, 0]);
  });

  it("part F3 (param through a curve): scorched paper derives the share its curve keeps at level 0 and reads that filtered value, never the curve of the mean param", () => {
    const p = preprocess(src([paper({ scorch: true })], "perspective"));
    expect(p).toContain("lab.x *= pow(max(pkDerivedRead(u_paper_0_derived, s.uv).x, 0.0), 1.0 / 3.0);");
    expect(p).not.toContain("lab.x *= 1.0 - paper_0_scorch(s.param);");
    expect(paper({ scorch: true }).derive).toContain("return vec4(keep * keep * keep, 0.0, 0.0, 1.0);");
    expect(preprocess(src([paper({ scorch: true })], "ortho"))).toContain("lab.x *= 1.0 - paper_0_scorch(s.param);");
    // Paper without scorch derives nothing; the film's param (thickness, linear in param) is open: its colour depends
    // on each light and the view, so it cannot be derived at level 0.
    expect(paper({}).derive).toBeUndefined();
    expect(readFileSync(path.join(ROOT, "src/engine/materials/film.ts"), "utf8")).not.toContain("derive");
  });

  it("a derived image takes a texture unit after the pictures, so a host saves it; a page without one adds none", () => {
    expect(unitsOf([paper({}), matte({})], [])).toBe(3);
    expect(unitsOf([paper({}), denim({}), denim({ wear: 0.1 })], [])).toBe(5);
  });
});
