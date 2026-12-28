// Paper's varnish (Phase 4 Task 33, ruling 1; materials/paper.ts header): a clear coat that mirrors a surround only
// under PK_SURROUND_BLUR. Its text with that define's blocks taken out is the unvarnished paper's, so a page with no
// surround compiles as before; unvarnished paper compiles none of it; the varnish never touches the key's lobe (m.spec,
// m.rough); and the reflect law reads a varnished paper slot as glossy, from its props.
import { describe, expect, it } from "vitest";
import { isGlossy } from "../../src/checks/laws/reflect.ts";
import { materialReport } from "../../src/engine/hook.ts";
import { lights, materials } from "../../src/engine/index.ts";
import { VARNISH_F0, VARNISH_ROUGH } from "../../src/engine/materials/paper.ts";
import { shadeSource } from "../../src/engine/shade.ts";

/** The text with every `#ifdef PK_SURROUND_BLUR ... #endif` block taken out (none nests another #if). */
const noBlur = (src: string) => src.replace(/#ifdef PK_SURROUND_BLUR\n[\s\S]*?#endif\n/g, "");

const key = () => lights.key({ dir: [0.5, 0.1, 0.8], level: 0.5 });
const studio = () => lights.studio({ level: 1, walls: 0.5, distance: 0.3, panels: [{ dir: [0, 0, 1], size: [150, 8], kelvin: 6500, level: 3 }] });
const src = (paper: ReturnType<typeof materials.paper>, ls = [key()]) =>
  shadeSource([paper], ls);

describe("materials.paper varnish", () => {
  it("unvarnished paper (0 or unset) compiles none of it and sets no varnish uniform", () => {
    for (const p of [materials.paper({ tone: 0.25 }), materials.paper({ tone: 0.25, varnish: 0 })]) {
      expect(p.glsl).not.toMatch(/varnish|blurRough/);
      expect(p.uniforms).not.toHaveProperty("varnish");
    }
    expect(materials.paper({ tone: 0.25, varnish: 0 }).glsl).toBe(materials.paper({ tone: 0.25 }).glsl);
  });

  it("a varnished paper's text without its PK_SURROUND_BLUR blocks is the unvarnished paper's (with and without transmit)", () => {
    for (const extra of [{}, { transmit: 0.4 }, { scorch: true }]) {
      const plain = materials.paper({ tone: 0.25, ...extra });
      const v = materials.paper({ tone: 0.25, varnish: 0.4, ...extra });
      expect(v.glsl).not.toBe(plain.glsl);
      expect(noBlur(v.glsl)).toBe(plain.glsl);
      expect(v.uniforms.varnish).toBe(0.4);
    }
  });

  it("a page with no surround: the varnished paper's shade text, blocks out, is the unvarnished paper's, and holds no blur define", () => {
    const v = src(materials.paper({ tone: 0.25, varnish: 0.4 }));
    expect(v).not.toMatch(/#define PK_SURROUND_BLUR/);
    expect(noBlur(v)).toBe(src(materials.paper({ tone: 0.25 })));
  });

  it("under a surround the varnish compiles in: f0, the share, the blur and its own width, never m.spec or m.rough", () => {
    const v = src(materials.paper({ tone: 0.25, varnish: 0.4 }), [key(), studio()]);
    expect(v).toMatch(/#define PK_SURROUND_BLUR/);
    const block = materials.paper({ tone: 0.25, varnish: 0.4 }).glsl.match(/#ifdef PK_SURROUND_BLUR\n  \/\/ The varnish[\s\S]*?#endif\n/)![0];
    expect(block).toContain(`m.f0 = ${VARNISH_F0.toFixed(6)};`);
    expect(block).toContain("m.mirror = u_$_varnish;");
    expect(block).toContain("m.blur = 1.0;");
    expect(block).toContain(`m.blurRough = ${VARNISH_ROUGH.toFixed(6)};`);
    expect(block).not.toMatch(/m\.spec|m\.rough\b/);
    // The varnish is set before the ink is printed, so printInk mixes it toward the ink's own.
    expect(materials.paper({ varnish: 0.4 }).glsl.indexOf("m.blurRough")).toBeLessThan(materials.paper({ varnish: 0.4 }).glsl.indexOf("printInk(m"));
  });

  it("clamps the share to 0..1 and reads a clear coat's f0 (index 1.5)", () => {
    expect(materials.paper({ varnish: 3 }).uniforms.varnish).toBe(1);
    expect(materials.paper({ varnish: -1 }).uniforms).not.toHaveProperty("varnish");
    expect(VARNISH_F0).toBeCloseTo(0.04, 6);
  });
});

describe("the reflect law's glossy slots (isGlossy, on the hook's materialReport)", () => {
  it("sheen, foil and film are glossy; paper only with a varnish above 0, reported from its props; matte never", () => {
    const glossy = (m: Parameters<typeof materialReport>[0]) => isGlossy(JSON.parse(JSON.stringify(materialReport(m))));
    expect(glossy(materials.sheen({ roughness: 0.3, anisotropy: 0 }))).toBe(true);
    expect(glossy(materials.foil({ spacing: 1.5, pull: 0.3, pullTarget: "nearest" }))).toBe(true);
    expect(glossy(materials.paper({ tone: 0.25 }))).toBe(false);
    expect(glossy(materials.paper({ tone: 0.25, varnish: 0 }))).toBe(false);
    expect(glossy(materials.paper({ tone: 0.25, varnish: 0.4 }))).toBe(true);
    expect(glossy(materials.matte())).toBe(false);
    expect(materialReport(materials.paper({ varnish: 0.4 })).varnish).toBe(0.4);
    expect(materialReport(materials.paper({ tone: 0.25 }))).not.toHaveProperty("varnish");
  });
});

describe("a page's own material that blurs its reflection", () => {
  it("gets the blur whatever it calls its MatOut, and a page of materials that set none does not", () => {
    const own = (name: string, blur = `\n#ifdef PK_SURROUND_BLUR\n  ${name}.blur = 1.0;\n#endif\n `) => ({
      ...materials.matte(),
      id: "own",
      glsl: `MatOut material_$(Surf s) { MatOut ${name} = matBase(s); ${name}.f0 = 0.04; ${name}.mirror = 1.0;${blur} return ${name}; }`,
    });
    for (const name of ["m", "o", "look"]) expect(shadeSource([own(name)], [key(), studio()]), name).toMatch(/#define PK_SURROUND_BLUR\n/);
    expect(shadeSource([own("m", "")], [key(), studio()])).not.toMatch(/#define PK_SURROUND_BLUR\n/);
  });
});
