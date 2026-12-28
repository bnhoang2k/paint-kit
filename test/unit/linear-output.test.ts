// The linear output's source (Phase 4 Task 16 part A): shadeSource with output "linear" adds PK_LINEAR, pkLinearOut and
// main()'s linear ground, its premultiply after the halftone screen and its last line; the display output (the default)
// holds none of it, so the standalone path's source is unchanged. What the
// display output compiles is pinned in shader-text.test.ts; the frame baseline guards the pixels.
import { describe, expect, it } from "vitest";
import { GLSL_LINEAR_OUT } from "../../src/engine/finish.ts";
import { ambient, key } from "../../src/engine/lights/basic.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { paper } from "../../src/engine/materials/paper.ts";
import { shadeSource } from "../../src/engine/shade.ts";

const CONFIGS = [
  { name: "matte under a key", m: [matte()], l: [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 }), ambient(0.2)] },
  { name: "a card casting on the ground", m: [matte({ tone: 0 }), paper({ tone: 0.5 })], l: [key({ dir: [-0.6, 0.55, 0.65], level: 0.85, shadow: { soft: 0.8, ground: true } }), ambient(0.2)] },
  { name: "paper lit from behind", m: [paper({ transmit: 0.7 })], l: [key({ dir: [-0.4, 0.5, 0.75], level: 0.9 }), key({ dir: [0, 0, -1], level: 0.9 })] },
];
const GROUND_MIX = "  // Where there is no surface (coverage 0) the page's ground shows, unlit.";

describe("shadeSource: the linear output", () => {
  it.each(CONFIGS)("the display output holds none of the linear output ($name)", ({ m, l }) => {
    const display = shadeSource(m, l);
    expect(shadeSource(m, l, { output: "display" })).toBe(display);
    expect(display).not.toContain("PK_LINEAR");
    expect(display).not.toContain("pkLinearOut");
    expect(display).toContain("o = vec4(finish(col, pkFrag()");
  });

  it.each(CONFIGS)("the linear output changes only main()'s ground mix, its premultiply and last line ($name)", ({ m, l }) => {
    const display = shadeSource(m, l);
    const linear = shadeSource(m, l, { output: "linear" });
    expect(linear).toContain("#define PK_LINEAR\n");
    expect(linear).toContain(GLSL_LINEAR_OUT);
    expect(linear).toContain("o = pkLinearOut(col, pkAlpha);");
    expect(linear).toContain("col *= s.coverage;");
    expect(linear).not.toContain("finish(col, pkFrag()");
    expect(linear).not.toContain("col = mix(uGround");
    // Everything before the ground mix is the display source's, once the define and pkLinearOut are taken out.
    const stripped = linear.replace("#define PK_LINEAR\n", "").replace("#define PK_KEEP_NAN\n", "").replace(GLSL_LINEAR_OUT, "");
    const cut = display.indexOf(GROUND_MIX);
    expect(cut).toBeGreaterThan(0);
    expect(stripped.slice(0, cut)).toBe(display.slice(0, cut));
    // The halftone screen's text is the display's, and in linear output it runs before the coverage multiply, so the
    // screen's paper is premultiplied with the dot (spec behaviour 7).
    // The screen's block ends where the display's haze (DISPLAY_HAZE, a perspective camera with air only) begins.
    const screenAt = display.indexOf("#ifdef PK_SCREEN\n  // The halftone screen after light");
    const screen = display.slice(screenAt, display.indexOf("#ifdef PK_CAMERA\n#ifdef PK_AIR\n  if (s.sky < 0.5) col = pkHaze(", screenAt));
    expect(screen.length).toBeGreaterThan(100);
    expect(stripped).toContain(screen);
    expect(stripped.indexOf(screen)).toBeLessThan(stripped.indexOf("col *= s.coverage;"));
    expect(stripped).toContain("col += (1.0 - s.coverage) * pkEmit;");
  });

  it("only a frame that is read keeps a value that is not a number: the display and a host's picture cut it", () => {
    const { m, l } = CONFIGS[0]!;
    const keeps = "#define PK_KEEP_NAN\n";
    expect(shadeSource(m, l, { output: "linear" })).toContain(keeps);
    expect(shadeSource(m, l, { output: "linear", quality: true })).not.toContain(keeps);
    expect(shadeSource(m, l)).not.toContain(keeps);
  });
});
