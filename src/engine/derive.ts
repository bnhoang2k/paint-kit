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
//    - the slope moments, opt-in (`Material.moments`) and on a float sheet only: E[sx], E[sy] and E[sx^2 + sy^2] of the
//      height's slope at each texel (`MOMENTS`), so a mip of them holds the footprint's mean slope and mean squared
//      slope, and the shade pass recovers the slope variance the mip averaged away (glsl/moments.ts);
// 2. builds the mip chain of the sheet, the direction image, every derived image and the moments (gl.ts `Target.mips`).
// The shade pass then reads them through one helper, `pkSheetRead` (glsl/sample.ts), by the pixel's footprint.
//
// It runs only when its source changed: `version` is the paint's count of field draws (paint.ts `drawFields`), so a
// camera move over an unchanged sheet derives nothing and mips nothing, and a page that stays ortho never calls it.
// `sampling(true)` turns the trilinear min filter on for one shade draw; `sampling(false)` puts every texture back to
// NEAREST straight after, so field passes, the commit, the probes and an ortho draw see the textures as they always did.
import { HEADER, VS_FULLSCREEN, bindTexture, locations, program, quad, target, type Target } from "./gl.ts";
import { GLSL_SHEET_CODEC, sheetDefines, type SheetStore } from "./sheet.ts";
import type { Material } from "./types.ts";

/**
 * What `prepare` has run since the painter was made: derive passes (one per prepared sheet), mip chains built, and
 * slope-moment passes (one per prepared sheet on a page whose materials opt in, on a float sheet; the moments image is
 * allocated by the first of them, so 0 passes means none was allocated).
 */
export type DeriveCounts = { derives: number; mipGens: number; moments: number };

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
  /** The slope moments' image, or null when no material opts in, the sheet is 8-bit, or nothing is prepared yet. */
  moments(): Target | null;
  dispose(): void;
};

/**
 * Whether a page's slope moments run: some material opts in (`Material.moments`) and the sheet is float. On the 8-bit
 * sheet they are off whatever a material asks: E[s.s]'s 8-bit step is about the size of the whole signal, so the
 * subtraction recovers noise (EXP-001 report, section 5). shadeSource compiles their read by the same rule.
 */
export const momentsOn = (materials: Material[], float: boolean): boolean => float && materials.some((m) => m.moments);

/**
 * The slope moments pass (opt-in, float sheet only). At each texel of the committed sheet, at level 0: the height's
 * slope s = (sx, sy) in short-side units per short-side unit (dh/dq), by the central differences the shade pass's ortho
 * normal takes on a float sheet (one texel each way, K = 1; clamped at the edge as the sheet's CLAMP_TO_EDGE read is),
 * stored as (E[sx], E[sy], E[sx^2 + sy^2], 1) in an RGBA16F image of the sheet's size. Slopes, never heights: the lobe
 * widens by the slope's variance (the LEAN mapping, Olano and Baker 2010), and a height's variance is another quantity
 * with other units. A linear mip of the image is the footprint's mean of each moment, so E[s.s] - |E[s]|^2 >= 0 is the
 * slope variance inside the footprint (a mean of squares is never below the square of the mean).
 */
const MOMENTS = /* glsl */ `
uniform sampler2D uSheet;
out vec4 o;
float h(ivec2 p) { return sheetDecode(texelFetch(uSheet, clamp(p, ivec2(0), textureSize(uSheet, 0) - 1), 0)).x; }
void main() {
  // The pass draws into its own sheet-sized target at viewport (0, 0): the fragment is its texel.
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 size = vec2(textureSize(uSheet, 0));
  float side = min(size.x, size.y);
  float sx = (h(p + ivec2(1, 0)) - h(p - ivec2(1, 0))) * side * 0.5;
  float sy = (h(p + ivec2(0, 1)) - h(p - ivec2(0, 1))) * side * 0.5;
  o = vec4(sx, sy, sx * sx + sy * sy, 1.0);
}
`;

/** The moments pass's whole source (float sheet only: momentsOn). */
export const momentsSource = (): string => HEADER + sheetDefines(true) + GLSL_SHEET_CODEC + MOMENTS;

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
  const counts: DeriveCounts = { derives: 0, mipGens: 0, moments: 0 };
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
  // The slope moments' image: allocated by the first moments pass (a page whose materials opt in, on a float sheet),
  // dropped when no material opts in any more.
  let moments: Target | null = null;
  let momentsProg: { prog: WebGLProgram; loc: (name: string) => WebGLUniformLocation | null } | null = null;
  const momentsProgOf = () => {
    if (!momentsProg) {
      const prog = program(gl, VS_FULLSCREEN, momentsSource());
      momentsProg = { prog, loc: locations(gl, prog) };
    }
    return momentsProg;
  };
  let last: { sheet: SheetStore; version: number; key: string } | null = null;
  const keyOf = (materials: Material[]) => JSON.stringify(materials.map((m) => [m.derive ?? null, m.moments ?? null]));
  const mipTargets = (sheet: SheetStore): Target[] => [sheet.a, ...(sheet.dir ? [sheet.dir] : []), ...[...derived.values()].map((d) => d.t), ...(moments ? [moments] : [])];

  return {
    counts,
    build(sheet, materials) {
      if (sheet.writesDir) sheet.buildShare();
      for (const m of materials) if (m.derive) progOf(m.derive);
      if (momentsOn(materials, float)) momentsProgOf();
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
      // The slope moments, opt-in and float only (momentsOn). Nothing is allocated, compiled or run otherwise.
      if (momentsOn(materials, float)) {
        if (moments && (moments.w !== sheet.w || moments.h !== sheet.h)) {
          moments.dispose();
          moments = null;
        }
        moments ??= target(gl, sheet.w, sheet.h, true);
        const p = momentsProgOf();
        moments.bind();
        gl.useProgram(p.prog);
        bindTexture(gl, p.loc("uSheet"), 0, sheet.a.tex);
        quad(gl);
        counts.moments++;
      } else if (moments) {
        moments.dispose();
        moments = null;
      }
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
    moments: () => moments,
    dispose() {
      for (const d of derived.values()) d.t.dispose();
      derived = new Map();
      moments?.dispose();
      moments = null;
      if (momentsProg) gl.deleteProgram(momentsProg.prog);
      momentsProg = null;
      for (const p of progs.values()) gl.deleteProgram(p.prog);
      progs.clear();
      last = null;
    },
  };
}
