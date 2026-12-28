// What the GPU compiles, kept as readable text: shader-text.glsl holds each declaration of the pages below once, headed
// by the pages that compile it. A change to a shader shows there as a change to the GLSL, beside the list of pages it
// reaches; a comment, an unused block or the order of the parts changes nothing. It replaced raw hashes of the source,
// which said only that something had changed and were re-pinned for every comment.
//
// When this fails, read the difference. If it is the change you meant, on the pages you meant, write it with
// `npx vitest run test/unit/shader-text.test.ts -u` and commit the file with the change. It guards the text; the frame
// baseline (test/pages/frame-baseline.test.ts) guards the pixels.
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { twill } from "../../src/engine/fields/twill.ts";
import { fields, lights, materials } from "../../src/engine/index.ts";
import { fieldChunks, shadeSource, type ShadeSourceOptions } from "../../src/engine/shade.ts";
import { createDerive } from "../../src/engine/derive.ts";
import { createSheet, type Sheet } from "../../src/engine/sheet.ts";
import type { Field, FieldContext, Light, Material } from "../../src/engine/types.ts";
import { declarations } from "./glsl-preprocess.ts";

const under = {} as HTMLCanvasElement;
const KEY = lights.key({ dir: [-0.4, 0.5, 0.75], level: 0.9 });
const AMBIENT = lights.ambient(0.2);
const LAMP = { at: [0.3, -0.2, 0.8] as [number, number, number], aim: [0.5, 0.5, 0] as [number, number, number], cone: 30, soft: 8, level: 1, kelvin: 3000 };
const SKY = lights.sky({ level: 1, zenith: 1, horizon: 0.5 });
const STUDIO = lights.studio({ level: 1, walls: 0.5, distance: 0.3, panels: [{ dir: [0, 0, 1], size: [150, 8], kelvin: 6500, level: 3 }] });
const tone = (token: string, strength: number) => ({ token, strength });
const ARTIST = lights.artistSky({ zenith: tone("a", 0.1), haze: tone("b", 0.2), warm: tone("c", 0.3), sol: tone("d", 0.4), sun: [0.1, 0.9, 0.2], shape: { uB: 0.035, uW: 0.078, q: 143, gc: 0.02 }, below: "bounce" });
const casting = (ground: boolean) => lights.key({ dir: [-0.6, 0.55, 0.65], level: 0.85, shadow: { soft: 0.8, ...(ground ? { ground: true } : {}) } });
const CLOTH = fieldChunks([twill({ wales: 48, angle: 63, scale: 0.5 })]);
const POOL = fieldChunks([fields.water({ waves: 6, speed: 1, depth: 0.6 })]);
const BURN = fields.burn({ from: "bottom", speed: 0.2, rag: 0.5, scorch: 0.5, tear: 0.5, startAt: 0 });
const SEA = fields.ocean({ metres: 60, wind: { speed: 9, heading: 0.4 }, settle: 0 });
const ALL: ShadeSourceOptions = { float: false, rest: true, screen: true, tilt: true };

const PAGES: Record<string, [Material[], Light[], ShadeSourceOptions?]> = {
  "matte": [[materials.matte()], [KEY, AMBIENT]],
  "matte, all options": [[materials.matte()], [KEY, AMBIENT], ALL],
  "card casting": [[materials.matte({ tone: 0 }), materials.paper({ tone: 0.5 })], [casting(true), AMBIENT]],
  "card casting, all options": [[materials.matte({ tone: 0 }), materials.paper({ tone: 0.5 })], [casting(true), AMBIENT], ALL],
  "paper lit from behind": [[materials.paper({ transmit: 0.7 })], [KEY, lights.key({ dir: [0, 0, -1], level: 0.9 })]],
  "paper with a lamp behind": [[materials.paper({ transmit: 0.7, scorch: true })], [KEY, lights.lamp({ ...LAMP, at: [0.4, 0.5, -0.6], behind: true })]],
  "key casting": [[materials.matte()], [casting(false), AMBIENT]],
  "key casting, bounce, gobo": [[materials.matte()], [lights.key({ dir: [0, 1, 1], level: 1, shadow: { soft: 0.5 }, bounce: { level: 1 }, gobo: { pattern: "window", height: 0.3, scale: 0.2, soft: 0.3 } }), AMBIENT]],
  "lamp casting": [[materials.matte()], [lights.lamp({ ...LAMP, shadow: { soft: 0.2 } })]],
  "pool": [[materials.water({ under })], [lights.throughWater(KEY), AMBIENT], { chunks: POOL }],
  "pool, all options": [[materials.water({ under })], [lights.throughWater(KEY), AMBIENT], { ...ALL, chunks: POOL }],
  "cloth": [[materials.paper({ tone: 0.5 }), materials.denim(), materials.sheen({ roughness: 0.2, anisotropy: 0.5 }), materials.glass({ frost: 0.02 })], [casting(true), AMBIENT], { chunks: CLOTH, rest: true }],
  "cloth, host quality": [[materials.paper({ tone: 0.5 }), materials.denim(), materials.sheen({ roughness: 0.2, anisotropy: 0.5 }), materials.glass({ frost: 0.02 })], [casting(true), AMBIENT], { chunks: CLOTH, rest: true, quality: true }],
  "foil": [[materials.foil({ spacing: 1.5, pull: 0.3, pullTarget: "nearest" })], [casting(true), AMBIENT], { chunks: CLOTH }],
  "film": [[materials.film({ range: [100, 400], ior: 1.3, base: "dielectric", pull: 0.3, pullTarget: "nearest" })], [KEY]],
  "pool under a sky": [[materials.water({ under }), materials.matte({ tone: 0 })], [SKY, AMBIENT], { chunks: POOL }],
  "pool in rain, soft, in a studio, camera": [[materials.water({ body: 0.9, soft: 0.1 })], [STUDIO], { camera: "perspective", chunks: fieldChunks([fields.water({ waves: 6, speed: 1, depth: 0.6, rain: { amount: 0.6 } })]) }],
  "pool, touched, camera": [[materials.water({ body: 0.9, soft: 0 })], [STUDIO], { camera: "perspective", chunks: fieldChunks([fields.water({ waves: 6, speed: 1, depth: 0.6, touch: [] })]) }],
  "sheen in a studio": [[materials.sheen({ roughness: 0.28, anisotropy: 0.5 })], [KEY, STUDIO]],
  "foil in a studio": [[materials.foil({ spacing: 1.5, pull: 0.3, pullTarget: "nearest" })], [STUDIO]],
  "matte under an artist's sky": [[materials.matte()], [ARTIST]],
  "matte, linear": [[materials.matte()], [KEY], { output: "linear" }],
  "matte, export": [[materials.matte()], [KEY], { variant: "export" }],
  "matte, tiled export": [[materials.matte()], [KEY], { variant: "export-tiled" }],
  "matte under a sky, camera": [[materials.matte()], [KEY, SKY], { camera: "perspective" }],
  "cloth in haze, camera": [[materials.paper({ tone: 0.5 }), materials.denim()], [casting(true), SKY], { camera: "perspective", chunks: CLOTH, air: true, rest: true }],
  "matte under a glow and a hazy lamp": [[materials.matte()], [lights.glow({ at: [0.5, 0.5], radius: 0.4, level: 0.5, tint: 0.2, hues: [0.5] }), lights.lamp({ ...LAMP, scatter: 0.6 })], { air: true }],
  "burning paper and its ember": [[materials.paper({ transmit: 0.5, scorch: true })], [KEY, lights.ember({ field: BURN, kelvin: [1300, 2000], level: 1, reach: 0.03 })], { chunks: fieldChunks([BURN]) }],
  "sea under a sun and an artist's sky, camera": [[materials.water({ body: 0.5, glint: { scale: 0.125, glitter: { density: 0.3, rate: 14 } } })], [lights.sun({ dir: [0.1, 0.9, 0.2], level: 1, disc: 1 }), ARTIST], { camera: "perspective", chunks: fieldChunks([SEA]) }],
  "matte, camera": [[materials.matte()], [KEY], { camera: "perspective", float: true }],
};

// Every field that draws the sheet, with the programs it makes for a float sheet that another field moves (it is drawn at its
// rest place, so the carried read is in the text). fields.text is not here: it needs a page (test/pages/lifecycle.test.ts).
const FIELDS: Record<string, Field> = {
  "sheet": fields.sheet({ warp: 0.6 }),
  "twill": twill({ wales: 48, angle: 63, scale: 0.5 }),
  "weave, fine": fields.weave({ threads: 64 }),
  "weave, wool": fields.weave({ threads: 64, yarn: "wool", warp: [[0, 40], [1, 24]] }),
  "wood": fields.wood({ rings: 240, figure: 1, pores: 1 }),
  "brushed": fields.brushed({ strokes: 250, angle: 0 }),
  "plaster": fields.plaster({ lumps: 4, trowel: 36 }),
  "page edges": fields.pageEdges({ leaves: 160 }),
  "halftone": fields.halftone({ source: under, cell: 9, angle: 45, grow: 1 }),
  "reaction diffusion": fields.reactionDiffusion(),
  "water": fields.water({ waves: 6, speed: 1, depth: 0.6 }),
  "burn": BURN,
  "a page's own shape": fields.shape({
    writes: ["height", "coverage", "ink", "slot", "direction", "param", "rest"],
    glsl: "vec4 field(vec2 uv, vec2 q) { return vec4(uv, q); } vec2 fieldDir(vec2 uv, vec2 q) { return q; } float fieldParam(vec2 uv, vec2 q) { return uv.x; } vec2 fieldRest(vec2 uv, vec2 q) { return uv; }",
  }),
};
// What the engine draws between the fields and the light: a layer committed to the sheet, the sheet read back, and under a
// camera the images averaged for the distance (the warp share, a material's derived values).
const STEPS: Record<string, (gl: WebGL2RenderingContext) => void> = {
  "the sheet": (gl) => [true, false].forEach((float) => createSheet(gl, 8, 8, float, true, true, true, true)),
  "the sheet under a camera": (gl) => [true, false].forEach((float) => createDerive(gl, float).build(createSheet(gl, 8, 8, float, true), [materials.denim(), materials.matte()])),
};

/** The shaders `run` compiles, read off a WebGL2 context that only takes them down. */
function compiled(run: (gl: WebGL2RenderingContext) => void): string[] {
  const taken: string[] = [];
  const answers: Record<string, unknown> = {
    shaderSource: (_: unknown, src: string) => void taken.push(src),
    isContextLost: () => false,
    checkFramebufferStatus: () => 1,
  };
  // every constant is a number and every other call gives an object, so each check for a handle or a status holds
  run(new Proxy({}, { get: (_, k: string) => answers[k] ?? (/^[A-Z0-9_]+$/.test(k) ? 1 : () => ({})) }) as WebGL2RenderingContext);
  return taken;
}
const fieldPrograms = (field: Field): string[] =>
  compiled((gl) => {
    const surface = { rect: () => ({ left: 0, top: 0, width: 900, height: 600 }), cssWidth: () => 900, events: null };
    const ctx = { seed: 1, rand: () => 0.5, detail: 0.5, size: { w: 900, h: 600, dpr: 1, cssW: 900 }, surface, float: true, invalidate() {}, resettle() {}, colours: () => ({ ground: "", ink: "", stops: [] }) };
    const rt = field.init(gl, ctx as unknown as FieldContext);
    rt.build?.({ float: true, w: 900, h: 600, rest: { tex: {} }, readsRest: true } as unknown as Sheet);
    rt.dispose();
  });

// A number a page passes is a uniform: the program is kept by its text (shade.ts `ensure`), so a number printed in the
// text compiles a new program each time it changes. Each part here is made twice with every number changed. The planted
// faults' blocks are part of the text too, so they are held to the same rule.
const MOVED: Record<string, [Material[], Light[]][]> = {
  "key": [0.9, 0.4].map((v) => [[materials.matte()], [lights.key({ dir: [v, 0.5, 1], level: v, kelvin: 5000 * v, tint: v, specular: v, follow: v, shadow: { soft: v }, bounce: { level: v }, gobo: { pattern: "window", height: v, scale: v, soft: v } })]]),
  "sun": [0.9, 0.4].map((v) => [[materials.matte()], [lights.sun({ dir: [v, 0.5, 1], level: v, kelvin: 5000 * v, tint: v, disc: v })]]),
  "lamp": [0.9, 0.4].map((v) => [[materials.matte()], [lights.lamp({ at: [v, v, v], aim: [0.5, v, 0], cone: 30 * v, soft: 8 * v, level: v, kelvin: 5000 * v, tint: v, scatter: v })]]),
  "glow and ambient": [0.9, 0.4].map((v) => [[materials.matte()], [lights.glow({ at: [v, v], radius: v, level: v, tint: v, hues: [v] }), lights.ambient(v)]]),
  "sky": [0.9, 0.4].map((v) => [[materials.water({ body: v })], [lights.sky({ level: v, zenith: v, horizon: v / 2, fill: v, mirror: v })]]),
  "studio": [0.9, 0.4].map((v) => [[materials.water({ body: v })], [lights.studio({ level: v, walls: v, distance: v, panels: [{ dir: [0, v, 1], size: [100 * v, 8 * v], kelvin: 6500 * v, level: v }] })]]),
  "artist's sky": [0.9, 0.4].map((v) => [[materials.water({ body: v })], [lights.artistSky({ zenith: tone("a", v), haze: tone("b", v), warm: tone("c", v), sol: tone("d", v), sun: [v, 0.9, 0.2], shape: { uB: v, uW: v, q: 100 * v, gc: v }, below: "bounce", level: v, fill: v, mirror: v })]]),
  "paper, denim, sheen, glass": [0.9, 0.4].map((v) => [[materials.paper({ tone: v, fibre: v, translucency: v, transmit: v, varnish: v }), materials.denim({ tone: v, wear: v }), materials.sheen({ tone: v, roughness: v, anisotropy: v }), materials.glass({ tone: v, frost: v, transmit: v, rim: v, rimWidth: v, gloss: v, etch: v })], [KEY]]),
  "foil and film": [0.9, 0.4].map((v) => [[materials.foil({ tone: v, spacing: 1 + v, pull: v, pullTarget: "nearest" }), materials.film({ tone: v, range: [100 * v, 400 * v], ior: 1 + v, base: "dielectric", pull: v, pullTarget: "nearest" })], [KEY]]),
};

describe("a page's numbers are uniforms, not text", () => {
  for (const [name, pair] of Object.entries(MOVED))
    for (const camera of ["ortho", "perspective"] as const)
      it(`${name}, ${camera}`, () => {
        const chunks = pair[0]![0][0]!.id === "water" ? POOL : [];
        const [a, b] = pair.map(([m, l]) => shadeSource(m, l, { camera, chunks, air: true }).split("\n"));
        expect(b!.filter((line, i) => line !== a![i])).toEqual([]);
        expect(b).toHaveLength(a!.length);
      });
});

describe("the shader's compiled text", () => {
  it("is what shader-text.glsl holds", async () => {
    vi.stubGlobal("createImageBitmap", async () => ({}));
    const picture = await materials.picture({ color: "data:,", normal: "data:,", rough: "data:," });
    vi.unstubAllGlobals();
    const pages = new Map<string, string[]>();
    const add = (name: string, src: string) => {
      for (const d of new Set(declarations(src))) if (!pages.get(d)?.includes(name)) pages.set(d, [...(pages.get(d) ?? []), name]);
    };
    const shaded: typeof PAGES = { ...PAGES, "exported pictures": [[picture], [KEY]] };
    for (const [name, [m, l, opts]] of Object.entries(shaded)) add(name, shadeSource(m, l, opts));
    for (const [name, field] of Object.entries(FIELDS)) for (const src of fieldPrograms(field)) add(`the field ${name}`, src);
    for (const [name, step] of Object.entries(STEPS)) for (const src of compiled(step)) add(name, src);
    const whole = (on: string[], of: number, every: string) => (on.length === of ? [every] : on);
    const users = (on: string[]) => {
      const among = (names: string[], every: string) => whole(on.filter((n) => names.includes(n)), names.length, every);
      return [...among(Object.keys(shaded), "every page"), ...among(Object.keys(FIELDS).map((n) => `the field ${n}`), "every field"), ...among(Object.keys(STEPS), "every sheet")].join("; ");
    };
    const text = [...pages].map(([d, on]) => `// ${users(on)}\n${d}\n`);
    await expect(text.sort((a, b) => (a.slice(a.indexOf("\n")) < b.slice(b.indexOf("\n")) ? -1 : 1)).join("\n")).toMatchFileSnapshot(path.join(import.meta.dirname, "shader-text.glsl"));
  });
});
