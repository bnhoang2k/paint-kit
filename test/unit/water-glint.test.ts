// materials.water's sea glint (Phase 4 Task 6): the options' limits, the laws it declares, the shade pass's PK_SEA_GLINT
// switch (only with glint; every other page's text keeps no trace of it), and the no-ocean guard.
import { describe, expect, it } from "vitest";
import { ocean } from "../../src/engine/fields/ocean.ts";
import { water as waterField } from "../../src/engine/fields/water.ts";
import { lights } from "../../src/engine/index.ts";
import { materialReport } from "../../src/engine/hook.ts";
import { assertGlintOcean, water } from "../../src/engine/materials/water.ts";
import { TEST_FAULTS } from "../../src/engine/faults.ts";
import { fieldChunks, shadeSource } from "../../src/engine/shade.ts";

const SEA = { wind: { speed: 10, heading: Math.PI / 2 }, metres: 100 };
const GLINT = { scale: 0.125, glitter: { density: 0.3, rate: 14 } };
const sea = () => fieldChunks([ocean(SEA)]);
const src = (m: ReturnType<typeof water>, ch: string[], camera: "ortho" | "perspective" = "perspective") =>
  shadeSource([m], [lights.sun({ dir: [0.1, 0.9, 0.2], level: 1 })], { chunks: ch, camera });

describe("materials.water glint: options", () => {
  it("takes a scale above 0 and an optional glitter", () => {
    expect(() => water({ body: 0.5, glint: { scale: 0.125 } })).not.toThrow();
    expect(() => water({ body: 0.5, glint: GLINT })).not.toThrow();
    expect(() => water({ body: 0.5, glint: null })).not.toThrow();
  });
  it("names the field it refuses: scale 0, density 0, rate 16", () => {
    expect(() => water({ body: 0.5, glint: { scale: 0 } })).toThrow(/glint\.scale is a level above 0, got 0/);
    expect(() => water({ body: 0.5, glint: { scale: NaN } })).toThrow(/glint\.scale/);
    expect(() => water({ body: 0.5, glint: { scale: 1, glitter: { density: 0, rate: 14 } } })).toThrow(/glint\.glitter\.density/);
    expect(() => water({ body: 0.5, glint: { scale: 1, glitter: { density: 1.5, rate: 14 } } })).toThrow(/glint\.glitter\.density/);
    expect(() => water({ body: 0.5, glint: { scale: 1, glitter: { density: 1, rate: 16 } } })).toThrow(/glint\.glitter\.rate is in \(0, 15\].*half of 30 fps\), got 16/);
    expect(() => water({ body: 0.5, glint: { scale: 1, glitter: { density: 1, rate: 0 } } })).toThrow(/glint\.glitter\.rate/);
    expect(() => water({ body: 0.5, glint: { scale: 1, glitter: { density: 1, rate: 15 } } })).not.toThrow();
  });
  it("reads the sea: refused on a pool floor", () => {
    expect(() => water({ under: document_canvas(), glint: GLINT })).toThrow(/glint reads the sea: give body/);
  });
});

/** A stand-in for a floor picture: the constructor only reads that `under` is set. */
function document_canvas(): HTMLCanvasElement {
  return {} as HTMLCanvasElement;
}

describe("materials.water glint: laws and structure", () => {
  it("declares highlight with glint and nothing without it", () => {
    expect(water({ body: 0.5, glint: GLINT }).laws).toEqual(["highlight"]);
    expect(water({ body: 0.5 }).laws).toEqual([]);
    expect(water({ body: 0.5, glint: null }).laws).toEqual([]);
    expect(water({ body: 0.5, glint: GLINT }).glint).toBe(true);
    expect(water({ body: 0.5 }).glint).toBeUndefined();
  });
  it("carries scale, density and rate as uniforms (no glitter: density 0)", () => {
    expect(water({ body: 0.5, glint: GLINT }).uniforms).toMatchObject({ glint: 0.125, glitD: 0.3, glitRate: 14 });
    expect(water({ body: 0.5, glint: { scale: 0.5 } }).uniforms).toMatchObject({ glint: 0.5, glitD: 0, glitRate: 0 });
  });
  it("carries the glitter's drift (default 0) and refuses one outside [0, 1] m/s", () => {
    expect(water({ body: 0.5, glint: GLINT }).uniforms).toMatchObject({ glitDrift: 0 });
    expect(water({ body: 0.5, glint: { scale: 1, glitter: { density: 0.3, rate: 7, drift: 0.25 } } }).uniforms).toMatchObject({ glitDrift: 0.25 });
    expect(() => water({ body: 0.5, glint: { scale: 1, glitter: { density: 0.3, rate: 7, drift: -0.1 } } })).toThrow(/glint\.glitter\.drift is a speed in \[0, 1\] m\/s, got -0\.1/);
    expect(() => water({ body: 0.5, glint: { scale: 1, glitter: { density: 0.3, rate: 7, drift: 2 } } })).toThrow(/glint\.glitter\.drift/);
  });
  it("is kept through with()", () => {
    const m = water({ body: 0.5, glint: GLINT }).with!({ body: 0.6 });
    expect(m.glint).toBe(true);
    expect(m.uniforms).toMatchObject({ body: 0.6, glint: 0.125 });
  });
});

describe("materials.water glint: the shade pass", () => {
  it("a page without glint holds no trace of it, with or without a camera", () => {
    for (const camera of ["ortho", "perspective"] as const) {
      const s = src(water({ body: 0.5 }), sea(), camera);
      expect(s).not.toMatch(/PK_SEA_GLINT|pkSeaGlint|glitD|glitRate|float glint/);
    }
  });
  it("a page with glint defines PK_SEA_GLINT, the three MatOut fields, the lobe and the branch in specLobe", () => {
    {
      const s = src(water({ body: 0.5, glint: GLINT }), sea());
      expect(s).toContain("#define PK_SEA_GLINT");
      expect(s).toContain("float mirror; float glint; float glitD; float glitRate; float glitDrift; };");
      expect(s).toContain("if (m.glint > 0.0) return pkSeaGlint(m, n, l, view, lightSpec);");
      expect(s).toContain("float pkSeaMask(vec3 d, float c, vec2 v, vec2 g)");
      expect(s).toMatch(/m\.glint = u_water_0_glint;/);
      expect(s.match(/float pkSeaGlint\(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec\) \{/g)).toHaveLength(1);
      // The lobe follows the ocean's chunk, which defines the globals it reads.
      expect(s.indexOf("float pkSeaGlint(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {")).toBeGreaterThan(s.indexOf("float pkSeaFoot = "));
    }
  });
  it("the glint's own lines sit under PK_CAMERA, so the ortho page keeps the kit's lobe", () => {
    const s = src(water({ body: 0.5, glint: GLINT }), sea(), "ortho");
    expect(s).not.toContain("#define PK_CAMERA");
    const i = s.indexOf("m.spec = 1.0;");
    expect(s.lastIndexOf("#ifdef PK_CAMERA", i)).toBeGreaterThan(s.lastIndexOf("m.mirror = 1.0;", i));
  });
  it("the glint's blur variant of the struct keeps its fields in the same place", () => {
    const s = shadeSource([water({ body: 0.5, glint: GLINT })], [lights.sun({ dir: [0.1, 0.9, 0.2], level: 1 }), lights.artistSky({ zenith: { token: "a", strength: 0.1 }, haze: { token: "a", strength: 0.1 }, warm: { token: "a", strength: 0.1 }, sol: { token: "a", strength: 0.1 }, sun: [0.1, 0.9, 0.2], shape: { uB: 0.03505, uW: 0.0782, q: 143, gc: 0.02 }, below: "none" })], { chunks: sea(), camera: "perspective" });
    expect(s).toMatch(/float mirror; float glint; float glitD; float glitRate; float glitDrift; float blur; float blurRough; \};/);
  });
  it("without an ocean chunk the source still compiles its names: pkSeaGlint is a stub that gives 0", () => {
    const s = src(water({ body: 0.5, glint: GLINT }), fieldChunks([waterField({ waves: 6, speed: 1, depth: 1 })]));
    expect(s).toMatch(/float pkSeaGlint\(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec\) \{ return 0\.0; \}/);
    expect(s).not.toContain("pkSeaMask");
  });
  it("paint refuses a glint on a page with no ocean field, naming the option", () => {
    const m = water({ body: 0.5, glint: GLINT });
    expect(() => assertGlintOcean([m], [])).toThrow(/materials\.water glint reads the sea: add fields\.ocean/);
    expect(() => assertGlintOcean([m], [ocean({ ...SEA })])).not.toThrow();
    expect(() => assertGlintOcean([water({ body: 0.5 })], [])).not.toThrow();
  });
  it("the planted fault bakes the declared direction into the sea's lobe only, and only under its define", () => {
    const sun = lights.sun({ dir: [0.1, 0.9, 0.2], level: 1 });
    const text = (m: ReturnType<typeof water>, defines: string, ch = sea()) => shadeSource([m], [sun], { chunks: ch, defines, camera: "perspective" });
    const FAULT = "#define PK_FAULT_SEA_GLINT_FIXED\n";
    const honest = text(water({ body: 0.5, glint: GLINT }), "");
    const faulty = text(water({ body: 0.5, glint: GLINT }), FAULT);
    // A glint page without the define holds no baked line; with it, the lobe's first line sets l to the sun's declared direction.
    expect(honest).not.toMatch(/PK_FAULT_SEA_GLINT_FIXED\n  l = /);
    expect(faulty).toMatch(/#ifdef PK_FAULT_SEA_GLINT_FIXED\n  l = normalize\(vec3\(0\.1\d*, 0\.9\d*, 0\.2\d*\)\);/);
    expect(faulty.replace(FAULT, "").replace(/#ifdef PK_FAULT_SEA_GLINT_FIXED\n  l = normalize[^\n]*\n#endif\n/, "")).toBe(honest);
    // A sun page without glint is the same text with and without the define but for the define line itself.
    expect(text(water({ body: 0.5 }), FAULT).replace(FAULT, "")).toBe(text(water({ body: 0.5 }), ""));
  });
  it("the masks take the sea's whole slope variance, and the planted fault takes the pixel's under its define", () => {
    {
      const s = src(water({ body: 0.5, glint: GLINT }), sea());
      expect(s).toContain("#define PK_SEA_VTOT");
      expect(s).toContain("vec2 vm = pkSeaVTot + vec2(1.5e-4);");
      expect(s).toMatch(/pkSeaMask\(view, cvz, vm, gm\) \* pkSeaMask\(l, max\(l\.z, 0\.01\), vm, gm\)/);
      expect(s).toContain("#ifdef PK_FAULT_SEA_MASK_PIXEL\n  vm = v; gm = g;");
      // The sea's variance is set once per sample.
      expect(s).toMatch(/pkSeaVTot = vt;/);
    }
  });
  it("the glitter's cell key takes the page's seed, as 0 at seed 1", () => {
    expect(src(water({ body: 0.5, glint: GLINT }), sea())).toContain("vec2 c = floor(P / size) + (uSeed - 1.0) * 37.0;");
  });
  it("the glitter's cells slide downwind by drift x time, and the sea declares the wind", () => {
    expect(src(water({ body: 0.5, glint: GLINT }), sea())).toContain("pkSeaSparkle(pkSeaP - uSeaWind * (m.glitDrift * uTime),");
    expect(src(water({ body: 0.5, glint: GLINT }), sea())).toContain("uniform vec2 uSeaWind;");
  });
  it("__paint.materials() reports glint: true for the slot, and nothing without it", () => {
    expect(materialReport(water({ body: 0.5, glint: GLINT }))).toEqual({ id: "water", laws: ["highlight"], glint: true });
    expect(materialReport(water({ body: 0.5 }))).toEqual({ id: "water", laws: [] });
  });
  it("a material that changes only the flag draws with another program: the program's key is its text", () => {
    const m = water({ body: 0.5 });
    expect(src({ ...m, glint: true }, sea())).not.toBe(src(m, sea()));
  });
  it("names the planted fault", () => {
    expect(TEST_FAULTS).toContain("sea-glint-fixed");
  });
});
