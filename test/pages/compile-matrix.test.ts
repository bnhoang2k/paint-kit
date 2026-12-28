// The compile matrix (Phase 4 Task 32 fix round 1, Critical 1). The bug's class: a GLSL chunk composed in an order
// that no page compiled. Task 32's `pkSurroundBright` called `pkSurroundFill` before it was defined, so foil (a grating)
// under `lights.sky` failed to link, and no test built that pair; the TypeScript twin was tested, the GLSL was not.
// This file builds `programSource` for every kit material under each surround (none, lights.sky, lights.studio,
// lights.artistSky) and each camera (ortho, perspective), then every option and every planted fault's define on one full
// page per surround and camera, and compiles and links each in the harness's real WebGL2 context. A pair that fails
// prints its info log. A pair the kit refuses by design sits in REFUSED with its reason; none is skipped silently.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeBrowsers, openPage, type PageHandle } from "../../src/checks/harness.ts";
import { VS_FULLSCREEN } from "../../src/engine/gl.ts";
import { fields, lights, materials } from "../../src/engine/index.ts";
import { FAULT_DEFINES } from "../../src/engine/faults.ts";
import { fieldChunks, programSource, type ShadeSourceOptions } from "../../src/engine/shade.ts";
import type { Light, Material } from "../../src/engine/types.ts";
import { declarations } from "../unit/glsl-preprocess.ts";

let h: PageHandle;
beforeAll(async () => {
  h = await openPage("about:blank", { webgl: true, dpr: 1 });
});
afterAll(async () => {
  await h?.close();
  await closeBrowsers();
});

type Surround = "none" | "sky" | "studio" | "artistSky";
type Cam = "ortho" | "perspective";
const SURROUNDS: Surround[] = ["none", "sky", "studio", "artistSky"];
const CAMS: Cam[] = ["ortho", "perspective"];

const key = () => lights.key({ dir: [0.5, 0.1, 0.8], level: 0.5 });
const surroundOf = (s: Surround): Light[] => {
  if (s === "none") return [key()];
  if (s === "sky") return [key(), lights.sky({ level: 0.95, zenith: 1, horizon: 0.5 })];
  if (s === "artistSky") {
    const tone = (token: string) => ({ token, strength: 0.2 });
    return [key(), lights.artistSky({ zenith: tone("a"), haze: tone("b"), warm: tone("c"), sol: tone("d"), sun: [0.1, 0.9, 0.2], shape: { uB: 0.035, uW: 0.078, q: 143, gc: 0.02 }, below: "bounce" })];
  }
  return [key(), lights.studio({ level: 1, walls: 0.5, distance: 0.3, panels: [{ dir: [0, 0, 1], size: [150, 8], kelvin: 6500, level: 3 }] })];
};

// Every kit material (`materials.*`), built with the options its own page uses.
const waterField = () => fields.water({ waves: 6, speed: 1, depth: 0.6, metres: 2 });
const MATERIALS: Record<string, () => { mats: Material[]; chunks: string[] }> = {
  matte: () => ({ mats: [materials.matte()], chunks: [] }),
  paper: () => ({ mats: [materials.paper({ tone: 0.5 })], chunks: [] }),
  // Task 33: paper's varnish, whose blur members exist only under PK_SURROUND_BLUR (a varnish written outside its
  // #ifdef fails the no-surround row; test/unit/paper-varnish.test.ts pins the text).
  "paper (varnished)": () => ({ mats: [materials.paper({ tone: 0.5, varnish: 0.4 })], chunks: [] }),
  denim: () => ({ mats: [materials.denim()], chunks: [] }),
  sheen: () => ({ mats: [materials.sheen({ roughness: 0.28, anisotropy: 0.5 })], chunks: [] }),
  glass: () => ({ mats: [materials.glass({ frost: 0.5 })], chunks: [] }),
  water: () => ({ mats: [materials.water({ under: {} as HTMLCanvasElement })], chunks: fieldChunks([waterField()]) }),
  "water (rain, soft)": () => ({ mats: [materials.water({ body: 0.9, soft: 0.1 })], chunks: fieldChunks([fields.water({ waves: 6, speed: 1, depth: 0.6, rain: { amount: 0.6 } })]) }),
  "water (rain, touch)": () => ({ mats: [materials.water({ body: 0.9, soft: 0.1 })], chunks: fieldChunks([fields.water({ waves: 6, speed: 1, depth: 0.6, rain: { amount: 0.6 }, touch: [] })]) }),
  foil: () => ({ mats: [materials.foil({ spacing: 1.5, orders: 2, roughness: 0.3, tone: 0, pull: 0.3, pullTarget: "nearest" })], chunks: [] }),
  film: () => ({ mats: [materials.film({ range: [200, 600], ior: 1.4, base: "metal", pull: 0.3, pullTarget: "nearest" })], chunks: [] }),
};

/** Pairs the kit refuses by design, each with its reason. A pair listed here is asserted to be refused, not skipped. */
const REFUSED: Record<string, string> = {};

/** Compiles and links a fragment source with the engine's own vertex shader, in one context for the whole file. Returns the first error's log or null. */
async function link(frag: string): Promise<string | null> {
  return h.page.evaluate(
    ({ vs, fs }) => {
      const w = window as unknown as { matrixGl?: WebGL2RenderingContext };
      const gl = (w.matrixGl ??= document.createElement("canvas").getContext("webgl2")!);
      const mk = (type: number, src: string) => {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };
      const both = [mk(gl.VERTEX_SHADER, vs), mk(gl.FRAGMENT_SHADER, fs)];
      const p = gl.createProgram()!;
      for (const s of both) gl.attachShader(p, s);
      const bad = both.find((s) => !gl.getShaderParameter(s, gl.COMPILE_STATUS));
      if (!bad) gl.linkProgram(p);
      const log = bad ? (gl.getShaderInfoLog(bad) ?? "no log") : gl.getProgramParameter(p, gl.LINK_STATUS) ? null : (gl.getProgramInfoLog(p) ?? "no log");
      gl.deleteProgram(p);
      for (const s of both) gl.deleteShader(s);
      return log;
    },
    { vs: VS_FULLSCREEN, fs: frag },
  );
}

const camera = (c: Cam) => c;
describe("the compile matrix: every kit material, every surround, both cameras, compiled and linked in WebGL2", () => {
  for (const s of SURROUNDS) {
    it(`surround ${s}`, async () => {
      const failures: string[] = [];
      for (const [name, build] of Object.entries(MATERIALS)) {
        for (const c of CAMS) {
          const id = `${name} x ${s} x ${c}`;
          let frag: string;
          try {
            const { mats, chunks } = build();
            frag = programSource(mats, surroundOf(s), { chunks, camera: camera(c) });
          } catch (e) {
            if (id in REFUSED) continue;
            failures.push(`${id}: refused by the kit: ${(e as Error).message}`);
            continue;
          }
          if (id in REFUSED) {
            failures.push(`${id}: listed as refused (${REFUSED[id]}) but it built`);
            continue;
          }
          const log = await link(frag);
          if (log) failures.push(`${id}: ${log.trim().slice(0, 400)}`);
        }
      }
      expect(failures, failures.join("\n")).toEqual([]);
    });
  }
});

// One page with every part that can meet: foil, film, a printed varnished paper and the pool, under a key that casts with a
// bounce and a gobo, a lamp with light in the air, a light behind and the surround.
const FULL = (s: Surround): { mats: Material[]; ls: Light[]; chunks: string[] } => ({
  mats: [...MATERIALS["foil"]!().mats, ...MATERIALS["film"]!().mats, materials.paper({ tone: 0.5, varnish: 0.4, transmit: 0.5 }), materials.water({ under: {} as HTMLCanvasElement })],
  ls: [
    lights.key({ dir: [-0.6, 0.55, 0.65], level: 0.8, shadow: { soft: 0.5, ground: true }, bounce: { level: 0.5 }, gobo: { pattern: "window", height: 0.3, scale: 0.2, soft: 0.3 } }),
    lights.lamp({ at: [0.4, 0.1, 0.9], aim: [0.4, 0.45, 0], cone: 20, soft: 6, level: 1, kelvin: 3000, scatter: 0.5 }),
    lights.key({ dir: [0, 0, -1], level: 0.5, behind: true }),
    lights.ambient(0.2),
    ...surroundOf(s).slice(1),
  ],
  chunks: fieldChunks([waterField()]),
});
const OPTIONS: Record<string, ShadeSourceOptions> = {
  "display": {},
  "linear": { output: "linear" },
  "8-bit sheet, rest, screen, tilt, quality": { float: false, rest: true, screen: true, tilt: true, quality: true },
  "export": { variant: "export" },
  "tiled export": { variant: "export-tiled" },
  "reduced": { variant: "reduced" },
  "tiled reduced": { variant: "reduced-tiled" },
  "albedo": { variant: "albedo" },
  "metric": { metric: true },
};

// The open sea, whose parts the pool leaves out: the ocean field and the sun's glint on it.
const SEA = (s: Surround): ReturnType<typeof FULL> => ({
  mats: [materials.water({ body: 0.5, glint: { scale: 0.125, glitter: { density: 0.3, rate: 14 } } })],
  ls: [lights.sun({ dir: [0.1, 0.9, 0.2], level: 1 }), lights.ambient(0.2), ...surroundOf(s).slice(1)],
  chunks: fieldChunks([fields.ocean({ wind: { speed: 10, heading: Math.PI / 2 }, metres: 100 })]),
});
// The pool lit through its water, which it absorbs with depth, and a shadow that stays off the ground.
const POOL = (s: Surround): ReturnType<typeof FULL> => ({
  mats: [materials.water({ under: {} as HTMLCanvasElement, absorb: { pull: 0.3, pullTarget: "nearest" } }), materials.matte()],
  ls: [lights.throughWater(key()), lights.key({ dir: [-0.6, 0.55, 0.65], level: 0.5, shadow: { soft: 0.5 } }), ...surroundOf(s).slice(1)],
  chunks: fieldChunks([waterField()]),
});
const PAGES: { page: string; build: typeof FULL; surrounds: Surround[]; cams: Cam[] }[] = [
  { page: "full page", build: FULL, surrounds: SURROUNDS, cams: CAMS },
  { page: "pool", build: POOL, surrounds: ["none"], cams: ["ortho"] },
  { page: "sea", build: SEA, surrounds: ["sky", "artistSky"], cams: ["perspective"] },
];
const FAULTS = Object.entries(FAULT_DEFINES).filter(([, d]) => d) as [string, string][];

describe("the compile matrix: a full page under every option and every planted fault", () => {
  const rows = PAGES.flatMap(({ page, build, surrounds, cams }) =>
    surrounds.flatMap((s) =>
      cams.map((c) => {
        const { mats, ls, chunks } = build(s);
        const text = (o: ShadeSourceOptions) => programSource(mats, ls, { chunks, camera: c, air: true, ...o });
        // Each fault in the first mode where it changes what this page compiles; one that changes none of them needs no compile.
        const modes: ShadeSourceOptions[] = [{ tilt: true }, { output: "linear" }, { variant: "export" }, { screen: true, quality: true }];
        const honest = modes.map((o) => declarations(text(o)).join("\n"));
        const faults = FAULTS.flatMap(([name, defines]) => {
          const o = modes.find((m, i) => declarations(text({ ...m, defines })).join("\n") !== honest[i]);
          return o ? [[name, text({ ...o, defines })] as [string, string]] : [];
        });
        return { name: `${page}, ${s}, ${c}`, text, faults };
      }),
    ),
  );
  const run = async (list: [string, string][]) => {
    const failures: string[] = [];
    for (const [name, frag] of list) {
      const log = await link(frag);
      if (log) failures.push(`${name}: ${log.trim().slice(0, 300)}`);
    }
    expect(failures, failures.join("\n")).toEqual([]);
  };
  for (const r of rows) {
    it(`options: ${r.name}`, () => run(Object.entries(OPTIONS).map(([name, o]) => [name, r.text(o)])));
    it(`faults: ${r.name}`, () => run(r.faults));
  }
  it("every planted fault's define changes what one of these pages compiles", () => {
    const seen = new Set(rows.flatMap((r) => r.faults.map(([name]) => name)));
    expect(FAULTS.map(([name]) => name).filter((n) => !seen.has(n))).toEqual([]);
  });
});
