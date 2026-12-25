import { type Target } from "./gl.ts";
import { type SheetStore } from "./sheet.ts";
import type { Material } from "./types.ts";
/**
 * What `prepare` has run since the painter was made: derive passes (one per prepared sheet), mip chains built, and
 * slope-moment passes (one per prepared sheet on a page whose materials opt in, on a float sheet; the moments image is
 * allocated by the first of them, so 0 passes means none was allocated).
 */
export type DeriveCounts = {
    derives: number;
    mipGens: number;
    moments: number;
};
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
export declare const momentsOn: (materials: Material[], float: boolean) => boolean;
/** The moments pass's whole source (float sheet only: momentsOn). */
export declare const momentsSource: () => string;
/**
 * The derive pass's source for one material's `derive` GLSL (`$` named "m": the pass is the material's own program).
 * In scope: `uSheet` and `uDirTex` (the direction image after the share pass, so its alpha is the warp share; read only
 * where `uHasDir` is 1; its blue is param where `uHasParam` is 1), both read at level 0, and `uSheetSize`. The material's rgb is stored times its own-slot mask
 * `own`, and `own` in alpha (part F3, the slot boundary): `uSlot` is the material's index, which the shade dispatch
 * gives slot n (n >= 1), and material 0 every slot no other material is listed for (`uSlots` materials in all), so the
 * mask is the dispatch's own rule at the texel.
 */
export declare const deriveSource: (glsl: string, float: boolean) => string;
export declare function createDerive(gl: WebGL2RenderingContext, float: boolean): Derive;
