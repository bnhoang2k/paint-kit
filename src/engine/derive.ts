// Baked sheet detail under a perspective camera (Phase 4 Task 28 part D1; the owner's threeway handoff HO-1, from the
// experiment EXP-001): field programs have no camera and keep it that way, so the detail they bake into the sheet (the
// twill's thread relief, fields.paper's fibre relief, denim's warp and weft) is filtered on the shade side, by mips.
//
// After the sheet changes, and only when a perspective camera is about to shade it, `prepare`:
// 1. derives what does not average as stored, at level 0 ("average what the data means"):
//    - the warp share, into the direction image's alpha (sheet.ts `deriveShare`): denim's smoothstep of the direction's
//      length is not linear, so the mean length of a mixed footprint reads as all warp; the share averages as a coverage;
//    - each material's own derived values (`Material.derive`: denim's cavity, crest and warp share), into an RGBA8
//      image of the sheet's size per material that asks, premultiplied by the material's own-slot mask (alpha: 1 where
//      the shade dispatch gives the texel's slot to this material, else 0). A mip then holds the own texels' sum and
//      their share, so the shade read (glsl/sample.ts `pkDerivedRead`) divides one by the other: a pixel beside a slot
//      boundary averages only its own material's texels (part F3), never the neighbour's;
// 2. builds the mip chain of the sheet, the direction image and every derived image (gl.ts `Target.mips`).
// The shade pass then reads them through one helper, `pkSheetRead` (glsl/sample.ts), by the pixel's footprint.
//
// It runs only when its source changed: `version` is the paint's count of field draws (paint.ts `drawFields`), so a
// camera move over an unchanged sheet derives nothing and mips nothing, and a page that stays ortho never calls it.
// `sampling(true)` turns the trilinear min filter on for one shade draw; `sampling(false)` puts every texture back to
// NEAREST straight after, so field passes, the commit, the probes and an ortho draw see the textures as they always did.
import { HEADER, VS_FULLSCREEN, bindTexture, locations, program, quad, target, type Target } from "./gl.ts";
import { GLSL_SHEET_CODEC, sheetDefines, type SheetStore } from "./sheet.ts";
import type { Material } from "./types.ts";

/** What `prepare` has run since the painter was made: derive passes (one per prepared sheet) and mip chains built. */
export type DeriveCounts = { derives: number; mipGens: number };

export type Derive = {
  counts: DeriveCounts;
  /** Builds the programs `prepare` uses for this sheet and these materials, and runs nothing. */
  build(sheet: SheetStore, materials: Material[]): void;
  /** Derives and mips the sheet when it, or the materials' derive list, changed since the last prepare. */
  prepare(sheet: SheetStore, version: number, materials: Material[]): void;
  /** The trilinear min filter on (one shade draw) or back to NEAREST, on every texture `prepare` mipped. */
  sampling(sheet: SheetStore, on: boolean): void;
  /** Material n's derived image, or null when it derives nothing (or nothing is prepared yet). */
  derived(n: number): WebGLTexture | null;
  dispose(): void;
};

/**
 * The derive pass's source for one material's `derive` GLSL (`$` named "m": the pass is the material's own program).
 * In scope: `uSheet` and `uDirTex` (the direction image after the share pass, so its alpha is the warp share; read only
 * where `uHasDir` is 1; its blue is param where `uHasParam` is 1), both read at level 0, and `uSheetSize`. The material's rgb is stored times its own-slot mask
 * `own`, and `own` in alpha (part F3, the slot boundary): `uSlot` is the material's index, which the shade dispatch
 * gives slot n (n >= 1), and material 0 every slot no other material is listed for (`uSlots` materials in all), so the
 * mask is the dispatch's own rule at the texel.
 */
export const deriveSource = (glsl: string, float: boolean): string =>
  HEADER +
  sheetDefines(float) +
  GLSL_SHEET_CODEC +
  "uniform sampler2D uSheet, uDirTex;\nuniform vec2 uSheetSize;\nuniform float uHasDir, uHasParam;\nuniform int uSlot, uSlots;\nout vec4 o;\n" +
  glsl.replaceAll("$", "m") +
  "\nfloat pkOwn(vec2 uv) {\n" +
  "  int s = int(sheetDecode(textureLod(uSheet, uv, 0.0)).w + 0.5);\n" +
  "  bool listed = s >= 1 && s < uSlots;\n" +
  "  return (uSlot == 0 ? !listed : s == uSlot) ? 1.0 : 0.0;\n" +
  "}\n" +
  // The pass draws into its own sheet-sized target at viewport (0, 0): the fragment's centre is its texel's.
  "void main() {\n  vec2 uv = gl_FragCoord.xy / uSheetSize;\n  float own = pkOwn(uv);\n  o = vec4(clamp(derive_m(uv).rgb, 0.0, 1.0) * own, own);\n}\n";

type Derived = { glsl: string; t: Target };

export function createDerive(gl: WebGL2RenderingContext, float: boolean): Derive {
  const counts: DeriveCounts = { derives: 0, mipGens: 0 };
  const progs = new Map<string, { prog: WebGLProgram; loc: (name: string) => WebGLUniformLocation | null }>();
  const progOf = (glsl: string) => {
    let p = progs.get(glsl);
    if (!p) {
      const prog = program(gl, VS_FULLSCREEN, deriveSource(glsl, float));
      p = { prog, loc: locations(gl, prog) };
      progs.set(glsl, p);
    }
    return p;
  };
  let derived = new Map<number, Derived>();
  let last: { sheet: SheetStore; version: number; key: string } | null = null;
  const keyOf = (materials: Material[]) => JSON.stringify(materials.map((m) => m.derive ?? null));
  const mipTargets = (sheet: SheetStore): Target[] => [sheet.a, ...(sheet.dir ? [sheet.dir] : []), ...[...derived.values()].map((d) => d.t)];

  return {
    counts,
    build(sheet, materials) {
      if (sheet.writesDir) sheet.buildShare();
      for (const m of materials) if (m.derive) progOf(m.derive);
    },
    prepare(sheet, version, materials) {
      const key = keyOf(materials);
      if (last && last.sheet === sheet && last.version === version && last.key === key) return;
      // The derived images: one per material that derives, the sheet's size; dropped when the material goes.
      const next = new Map<number, Derived>();
      materials.forEach((m, n) => {
        if (!m.derive) return;
        const had = derived.get(n);
        if (had && had.t.w === sheet.w && had.t.h === sheet.h) next.set(n, { glsl: m.derive, t: had.t });
        else {
          had?.t.dispose();
          next.set(n, { glsl: m.derive, t: target(gl, sheet.w, sheet.h, false) });
        }
      });
      for (const [n, d] of derived) if (!next.has(n)) d.t.dispose();
      derived = next;
      // 1. What averages only once derived at level 0. The sheet's own textures are NEAREST here (sampling(false)).
      if (sheet.writesDir) sheet.deriveShare();
      for (const [n, d] of derived) {
        const p = progOf(d.glsl);
        d.t.bind();
        gl.useProgram(p.prog);
        bindTexture(gl, p.loc("uSheet"), 0, sheet.a.tex);
        if (sheet.dir) bindTexture(gl, p.loc("uDirTex"), 1, sheet.dir.tex);
        gl.uniform1f(p.loc("uHasDir"), sheet.writesDir && sheet.dir ? 1 : 0);
        gl.uniform1f(p.loc("uHasParam"), sheet.dir ? 1 : 0);
        gl.uniform2f(p.loc("uSheetSize"), sheet.w, sheet.h);
        gl.uniform1i(p.loc("uSlot"), n);
        gl.uniform1i(p.loc("uSlots"), materials.length);
        quad(gl);
      }
      counts.derives++;
      // 2. The mip chains.
      gl.activeTexture(gl.TEXTURE0);
      for (const t of mipTargets(sheet)) {
        t.mips();
        counts.mipGens++;
      }
      last = { sheet, version, key };
    },
    sampling(sheet, on) {
      gl.activeTexture(gl.TEXTURE0);
      for (const t of mipTargets(sheet)) t.mipped(on);
    },
    derived: (n) => derived.get(n)?.t.tex ?? null,
    dispose() {
      for (const d of derived.values()) d.t.dispose();
      derived = new Map();
      for (const p of progs.values()) gl.deleteProgram(p.prog);
      progs.clear();
      last = null;
    },
  };
}
