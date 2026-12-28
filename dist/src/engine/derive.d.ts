import { type SheetStore } from "./sheet.ts";
import type { Material } from "./types.ts";
/** What `prepare` has run since the painter was made: derive passes (one per prepared sheet) and mip chains built. */
export type DeriveCounts = {
    derives: number;
    mipGens: number;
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
export declare const deriveSource: (glsl: string, float: boolean) => string;
export declare function createDerive(gl: WebGL2RenderingContext, float: boolean): Derive;
