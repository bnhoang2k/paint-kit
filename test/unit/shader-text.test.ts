// What the GPU compiles, kept as readable text: shader-text.glsl holds each declaration of the pages below once, headed
// by the pages that compile it. A change to a shader shows there as a change to the GLSL, beside the list of pages it
// reaches; a comment, an unused block or the order of the parts changes nothing. It replaced raw hashes of the source,
// which said only that something had changed and were re-pinned for every comment.
//
// When this fails, read the difference. If it is the change you meant, on the pages you meant, write it with
// `npx vitest run test/unit/shader-text.test.ts -u` and commit the file with the change. It guards the text; the frame
// baseline (test/pages/frame-baseline.test.ts) guards the pixels.
import path from "node:path";
import { describe, expect, it } from "vitest";
import { twill } from "../../src/engine/fields/twill.ts";
import { fields, lights, materials } from "../../src/engine/index.ts";
import { fieldChunks, shadeSource, type ShadeSourceOptions } from "../../src/engine/shade.ts";
import type { Light, Material } from "../../src/engine/types.ts";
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
};

describe("the shader's compiled text", () => {
  it("is what shader-text.glsl holds", async () => {
    const pages = new Map<string, string[]>();
    for (const [name, [m, l, opts]] of Object.entries(PAGES))
      for (const d of new Set(declarations(shadeSource(m, l, opts)))) pages.set(d, [...(pages.get(d) ?? []), name]);
    const all = Object.keys(PAGES).length;
    const text = [...pages].map(([d, on]) => `// ${on.length === all ? "every page" : on.join("; ")}\n${d}\n`);
    await expect(text.sort((a, b) => (a.slice(a.indexOf("\n")) < b.slice(b.indexOf("\n")) ? -1 : 1)).join("\n")).toMatchFileSnapshot(path.join(import.meta.dirname, "shader-text.glsl"));
  });
});
