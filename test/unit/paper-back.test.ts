// Light through the back of paper (Phase 4 Task 9, engine side): `materials.paper`'s `transmit` option, `behind` on
// `lights.key` and `lights.lamp`, and `__paint.materials()` reporting a slot that passes light. The pixels (the
// transmit law's paper branch) are read on the test pages; here, the sources and the declared laws.
import { describe, expect, it } from "vitest";
import { installHook, materialReport, type EngineHandle } from "../../src/engine/hook.ts";
import { key, type KeyOptions } from "../../src/engine/lights/basic.ts";
import { lamp, type LampOptions } from "../../src/engine/lights/lamp.ts";
import { glass } from "../../src/engine/materials/glass.ts";
import { paper, PAPER_FROST } from "../../src/engine/materials/paper.ts";
import { TEST_FAULTS } from "../../src/engine/faults.ts";
import { shadeSource } from "../../src/engine/shade.ts";
import type { Material } from "../../src/engine/types.ts";

const KEY: KeyOptions = { dir: [0.3, 0.4, 0.8], level: 1 };
const BACK_KEY: KeyOptions = { dir: [0.2, -0.3, -0.9], level: 1.2, behind: true };
const LAMP: LampOptions = { at: [0.3, -0.2, 0.8], aim: [0.5, 0.5, 0], cone: 30, soft: 8, level: 1, kelvin: 3000 };
const BACK_LAMP: LampOptions = { ...LAMP, at: [0.4, 0.5, -0.6], behind: true };

describe("materials.paper transmit", () => {
  it("with transmit 0 or unset, the paper compiles and sets nothing for light through it", () => {
    for (const m of [paper(), paper({ transmit: 0 }), paper({ scorch: true, fibre: 0.4 }), paper({ transmit: -1 })]) {
      expect(m.glsl).not.toMatch(/transmit|_thick/);
      expect(m.transmit).toBeUndefined();
      expect(m.uniforms).not.toHaveProperty("transmit");
    }
    expect(paper({ transmit: 0, fibre: 0.4 }).uniforms).toEqual(paper({ fibre: 0.4 }).uniforms);
  });

  it("above 0, passes the paper's colour before ink x its thickness x (1 - ink), with a small frost", () => {
    const m = paper({ transmit: 0.6 });
    expect(m.transmit).toBe(true);
    expect(m.uniforms["transmit"]).toBe(0.6);
    expect(paper({ transmit: 4 }).uniforms["transmit"]).toBe(1);
    expect(m.laws).toEqual(["relief"]);
    // The share is taken from the albedo before printInk lays the ink colour on, and the ink blocks it.
    expect(m.glsl).toMatch(/vec3 body = m\.albedo;\n\s*MatOut p = printInk\(m, s, f0 \* u_\$_fibre, flow\);/);
    expect(m.glsl).toContain("vec3 pass = u_$_transmit * body * $_thick(s.height) * (1.0 - clamp(s.ink, 0.0, 1.0));");
    expect(m.glsl).toContain(`p.frost = ${PAPER_FROST.toFixed(3)};`);
    expect(m.glsl).toMatch(/float \$_thick\(float h\) \{ return exp\(-3\.0 \* max\(h, 0\.0\) \/ 0\.0625\); \}/);
    // Each fault switch has its own branch.
    expect(m.glsl).toMatch(/#ifdef PK_FAULT_BACKLIGHT_THROUGH_INK\n\s*vec3 pass = u_\$_transmit \* body \* \$_thick\(s\.height\);\n#elif/);
    // backlight-untoned (fix round 1): the share with no body, so the light comes through untoned.
    expect(m.glsl).toMatch(/#elif defined\(PK_FAULT_BACKLIGHT_UNTONED\)\n\s*vec3 pass = vec3\(u_\$_transmit \* \$_thick\(s\.height\) \* \(1\.0 - clamp\(s\.ink, 0\.0, 1\.0\)\)\);.*\n#else/);
    expect(m.glsl).toMatch(/#ifdef PK_FAULT_BACKLIGHT_PAINTED\n\s*p\.albedo \+= pass;\n#else\n\s*p\.transmit = pass;/);
    for (const f of ["backlight-through-ink", "backlight-painted", "backlight-untoned", "backlight-ground-spill"] as const) expect(TEST_FAULTS).toContain(f);
  });

  it("`with` carries transmit, both ways", () => {
    const on = paper().with!({ transmit: 0.5 }) as Material;
    expect(on.transmit).toBe(true);
    expect(on.uniforms["transmit"]).toBe(0.5);
    const off = on.with!({ transmit: 0 }) as Material;
    expect(off.transmit).toBeUndefined();
    expect(off.glsl).toBe(paper().glsl);
  });
});

describe("behind on lights.key and lights.lamp", () => {
  it("a front key and a front lamp compile none of the light behind", () => {
    // shader-text.test.ts holds the text; here, that a light in front carries none of the back's.
    for (const l of [key(KEY), key({ ...KEY, shadow: { soft: 0.2 }, bounce: { level: 0.3 } }), lamp(LAMP), lamp({ ...LAMP, shadow: { soft: 0.2 } })]) expect(l.glsl).not.toContain("dot(-s.n, l)");
    expect(key(KEY).behind).toBeUndefined();
    expect(lamp(LAMP).behind).toBeUndefined();
  });

  it("behind sets Light.behind and declares transmit in place of the light's own laws", () => {
    const k = key(BACK_KEY);
    expect(k.behind).toBe(true);
    expect(k.laws).toEqual(["transmit"]);
    expect(k.props["behind"]).toBe(true);
    const l = lamp(BACK_LAMP);
    expect(l.behind).toBe(true);
    expect(l.laws).toEqual(["transmit"]);
    // `with` (the hook's setLight, moveLight) keeps it.
    expect(k.with!({ level: 0 }).behind).toBe(true);
    expect(k.with!({ level: 0 }).laws).toEqual(["transmit"]);
    expect(l.with!(l.testPositions!(1)).behind).toBe(true);
    expect(key(KEY).laws).toEqual(["relief"]);
    expect(lamp(LAMP).laws).toEqual(["falloff"]);
  });

  it("a light behind falls on the sheet's back (-n, -z) and gives no highlight", () => {
    for (const l of [key(BACK_KEY), lamp(BACK_LAMP)]) {
      expect(l.glsl).toContain("float lit = max((dot(-s.n, l) + m.wrap) / (1.0 + m.wrap), 0.0);");
      expect(l.glsl).toMatch(/float ref(Lit)? = max\(\(-(l\.z|normalize\(da\)\.z) \+ m\.wrap\)/);
      expect(l.glsl).toContain("r.spec = vec3(0.0);");
      expect(l.glsl).not.toContain("specColour");
    }
  });

  it("the shade pass routes a light behind to the back path only, and paper passes it there", () => {
    const src = shadeSource([paper({ transmit: 0.7 })], [key(KEY), key(BACK_KEY)]);
    expect(src).toContain("#define PK_BACK\n");
    expect(src).toContain("back += light_key_1(t, m).diffuse");
    expect(src).not.toMatch(/L\.diffuse \+= [^;]*light_key_1/);
    expect(src).not.toContain("bounce_key_1");
    // With no light behind there is no back path, whatever the paper passes.
    expect(shadeSource([paper({ transmit: 0.7 })], [key(KEY)])).not.toContain("#define PK_BACK");
  });

  it("refuses a light behind whose direction or bulb is in front, or that carries a front-only term", () => {
    expect(() => key({ ...BACK_KEY, dir: [0, 0, 1] })).toThrow(/key behind the sheet needs dir z below 0/);
    expect(() => key({ ...BACK_KEY, dir: [1, 0, 0] })).toThrow(RangeError);
    expect(() => key({ ...BACK_KEY, shadow: { soft: 0.1 } })).toThrow(/takes no shadow/);
    expect(() => key({ ...BACK_KEY, bounce: { level: 0.2 } })).toThrow(/takes no bounce/);
    expect(() => key({ ...BACK_KEY, gobo: { pattern: "leaves", height: 0.2, scale: 0.1, soft: 0.2 } })).toThrow(/takes no gobo/);
    // Switched off (null), as the laws do through setLight, is fine.
    expect(key({ ...BACK_KEY, shadow: null, bounce: null, gobo: null }).behind).toBe(true);
    expect(() => lamp({ ...BACK_LAMP, at: [0.4, 0.5, 0.6] })).toThrow(/lamp behind the sheet needs at z below 0/);
    expect(() => lamp({ ...BACK_LAMP, shadow: { soft: 0.1 } })).toThrow(/takes no shadow/);
    expect(lamp({ ...BACK_LAMP, behind: false, at: [0.4, 0.5, 0.6] }).behind).toBeUndefined();
  });
});

describe("__paint.materials() reports a slot that passes light", () => {
  it("paper with transmit and glass report transmit; opaque paper does not", () => {
    expect(materialReport(paper())).toEqual({ id: "paper", laws: ["relief"] });
    expect(materialReport(paper({ transmit: 0.5 }))).toEqual({ id: "paper", laws: ["relief"], transmit: true });
    expect(materialReport(glass({ frost: 0.2 }))).toEqual({ id: "glass", laws: ["transmit"], transmit: true });
    expect(materialReport(glass({ frost: 0.2, transmit: 0 }))).toEqual({ id: "glass", laws: ["transmit"] });
  });

  it("the hook's materials() is that report, slot by slot", () => {
    const g = globalThis as { window?: unknown };
    const had = "window" in g;
    const before = g.window;
    g.window = {};
    try {
      const mats = [paper(), paper({ transmit: 0.3 })];
      const hook = installHook({ materials: () => mats } as unknown as EngineHandle);
      expect(hook.materials()).toEqual([{ id: "paper", laws: ["relief"] }, { id: "paper", laws: ["relief"], transmit: true }]);
    } finally {
      if (had) g.window = before;
      else delete g.window;
    }
  });
});
