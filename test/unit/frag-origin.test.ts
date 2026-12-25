// Pixel positions in the output pass count from the drawn rect's corner (Phase 4 Task 17, spec behaviour 5). In host
// mode the shade pass draws into a rect of the host's target that need not start at (0, 0), so a raw gl_FragCoord
// there would make the grain, the dither, the halftone screen, foil's and film's place hue depend on where the box
// sits. Every read of the fragment's position in the shade pass goes through one helper, pkFrag()
// (= gl_FragCoord.xy - uOrigin). Passes that draw into a target of their own at viewport (0, 0) (the sheet's
// commit and probe, the field passes that write a sheet layer, the reaction-diffusion plate) keep raw gl_FragCoord:
// their targets are sized from the rect, so their positions already count from its corner. Those programs are the
// allow-list below, by file and constant; it must stay exact.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ambient, key } from "../../src/engine/lights/basic.ts";
import { film } from "../../src/engine/materials/film.ts";
import { foil } from "../../src/engine/materials/foil.ts";
import { matte } from "../../src/engine/materials/matte.ts";
import { paper } from "../../src/engine/materials/paper.ts";
import { shadeSource, type ShadeOutput } from "../../src/engine/shade.ts";

const PKFRAG = "vec2 pkFrag() { return gl_FragCoord.xy - uOrigin; }";
const ORIGIN = "uniform vec2 uOrigin; // not-colour: the rect's corner in buffer px";
/** Own-target programs that may read raw gl_FragCoord: "file:constant", files relative to src/. */
// Phase 4 Task 28 part D1 adds two, each drawing into a sheet-sized target of its own at viewport (0, 0), under a
// perspective camera only: sheet.ts SHARE (the warp share, into the direction image's alpha through its spare) and
// derive.ts deriveSource (a material's derived image, `Material.derive`), whose fragment centre is its texel's. Part D2
// adds derive.ts MOMENTS (the opt-in slope moments, `Material.moments`, float sheet only): it draws into its own
// RGBA16F image of the sheet's size at viewport (0, 0), so its fragment is the texel whose slope it stores.
const OWN_TARGET = ["engine/sheet.ts:COMMIT", "engine/sheet.ts:PROBE", "engine/sheet.ts:GLSL_SHEET_PASS", "engine/sheet.ts:SHARE", "engine/derive.ts:deriveSource", "engine/derive.ts:MOMENTS", "engine/fields/reaction-diffusion.ts:SIM", "engine/fields/text.ts:FS"];

/** The text with its block and line comments taken out (GLSL and TypeScript share both forms). */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const reads = (s: string) => code(s).match(/gl_FragCoord/g)?.length ?? 0;

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".ts") ? [p] : [];
  });

const KEY = key({ dir: [-0.4, 0.5, 0.75], level: 0.9 });
const CONFIGS = [
  { name: "matte under a key", m: [matte()], l: [KEY, ambient(0.2)] },
  { name: "foil and film (the grating's and the film's place hue)", m: [foil({ spacing: 1.5, pull: 0.3, pullTarget: "nearest" }), film({ range: [100, 400], ior: 1.3, base: "dielectric", pull: 0.3, pullTarget: "nearest" })], l: [KEY] },
  { name: "paper lit from behind (the kept grain)", m: [paper({ transmit: 0.7 })], l: [KEY, key({ dir: [0, 0, -1], level: 0.9 })] },
  { name: "a card casting on the ground", m: [matte({ tone: 0 }), paper({ tone: 0.5 })], l: [key({ dir: [-0.6, 0.55, 0.65], level: 0.85, shadow: { soft: 0.8, ground: true } }), ambient(0.2)] },
];
const SOURCES = CONFIGS.flatMap((c) =>
  (["display", "linear"] as ShadeOutput[]).flatMap((output) => [
    { name: `${c.name}, ${output}, float`, src: shadeSource(c.m, c.l, { output }) },
    { name: `${c.name}, ${output}, no float + rest + screen + tilt`, src: shadeSource(c.m, c.l, { float: false, rest: true, screen: true, tilt: true, output }) },
  ]),
);

describe("pkFrag: no source the engine compiles reads gl_FragCoord outside pkFrag(), except own-target programs", () => {
  it.each(SOURCES)("the shade pass reads the fragment's position only through pkFrag() ($name)", ({ src }) => {
    expect(src.split(PKFRAG).length - 1).toBe(1);
    expect(src).toContain(ORIGIN);
    expect(reads(src.replace(PKFRAG, ""))).toBe(0);
  });

  it("the screen, the grain and the dither take pkFrag() in both outputs that run them", () => {
    const [display, linear] = (["display", "linear"] as ShadeOutput[]).map((o) => code(shadeSource([matte()], [KEY], { float: false, screen: true, output: o })));
    expect(display).toContain("finish(col, pkFrag())");
    expect(display).toContain("screenLuma(col)), pkFrag())");
    expect(linear).toContain("screenLuma(col)), pkFrag())");
  });

  it("every raw gl_FragCoord under src/ is in an own-target program on the allow-list, and the list is exact", () => {
    const src = path.resolve("src");
    const found = new Set<string>();
    const stray: string[] = [];
    for (const f of files(src)) {
      const rel = path.relative(src, f).split(path.sep).join("/");
      let text = code(readFileSync(f, "utf8"));
      if (rel === "engine/shade.ts") {
        expect(text.split(PKFRAG).length - 1).toBe(1);
        text = text.replace(PKFRAG, "");
      }
      for (const hit of text.matchAll(/gl_FragCoord/g)) {
        const before = text.slice(0, hit.index);
        const owner = [...before.matchAll(/\bconst\s+(\w+)\s*=/g)].at(-1)?.[1] ?? "(file top)";
        const at = `${rel}:${owner}`;
        if (OWN_TARGET.includes(at)) found.add(at);
        else stray.push(`${at} (line ${before.split("\n").length} of the comment-stripped text)`);
      }
    }
    expect(stray).toEqual([]);
    expect([...found].sort()).toEqual([...OWN_TARGET].sort());
  });
});
