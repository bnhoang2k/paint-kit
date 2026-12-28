import { type PaletteTokens, type Vec3 } from "../engine/palette.ts";
import type { Check } from "./types.ts";
type Kind = "css" | "js";
/**
 * Findings for one text: `where:line what`. Custom property declarations are stripped first (they are the palette).
 * A hex colour counts only in a value position: in CSS, between `:` and the `;` or `}` that ends the declaration
 * (so a selector such as `#add` is never a hex colour); in script, anywhere except inside the string of a selector
 * call such as `querySelector('#add')`.
 */
export declare function scanText(raw: string, where: string, firstLine?: number, kind?: Kind): string[];
/** The static half over an html text: inline style blocks, style attributes and scripts. */
export declare function scanHtml(html: string, where: string): string[];
/**
 * The page folder's own script, shader and stylesheet files (`PAGE_CODE`), walked from `dir`. It skips `node_modules` and the engine copy
 * that `paint-kit init` writes (`dist/src/engine` under any folder it walks), so a page that sits in its init
 * folder is scanned for its own code only. The rest of a `dist/` folder is the page's and is scanned.
 */
export declare function barFiles(dir: string): string[];
/**
 * The page's own code: the scripts, shaders and stylesheets its html loads from its own folder, and with a bar every such
 * file in that folder (`barFiles`), loaded by a link this cannot read or not. Outside the folder, only the modules it
 * imports by path, from file to file: those are parts of its scene moved to a shared file. A classic script or a
 * stylesheet out there is the site's (a library, a design system), as a module imported by name is, and may hold colours;
 * so is anything in a `node_modules` folder, wherever it is.
 * A path resolves as the browser resolves it, so `..` stops at the folder the gate serves. The engine is the kit's code.
 */
export declare function pageFiles(htmlFile: string, hasBar: boolean): string[];
/** Static half over the target's html (a path under the repo root) and its own files (`pageFiles`). */
export declare function staticFindings(htmlFile: string, hasBar: boolean): string[];
/**
 * Far colours for every token, from each token's own OKLCH (S3): ground to the pole farther from its own lightness,
 * ink to the other pole (so ground and ink never share one), each accent by `farAccent`.
 */
export declare function farColours(lch: Vec3[]): string[];
/**
 * An accent's far colour, from its own OKLCH: the farther of the two pole lightnesses (the light pole under the
 * poles' midpoint, 0.625, else the dark pole), its own chroma, its hue turned 180 degrees. Chroma and hue are rounded to 4 and 2 decimals.
 */
export declare function farAccent([L, C, h]: Vec3): string;
/** A line naming both lists when a bar's token names differ from the names the painter reads; null when they agree or the painter lists none. */
export declare function tokenMismatch(barTokens: PaletteTokens | null, listed: PaletteTokens | null): string | null;
/** Engine functions page code may not call (S1): every function palette.ts exports except `fromPage`. */
export declare const COLOUR_API: string[];
/**
 * S1 and S2 over one script or shader text: `{ reads, lights }`, each finding `where:line what`. Comments are
 * removed first; a `uniform vec3` or `uniform vec4` (with or without a precision qualifier) is a colour uniform
 * unless its own line carries `// not-colour: <reason>`.
 */
export declare function structureFindings(raw: string, where: string, firstLine?: number): {
    reads: string[];
    lights: string[];
};
/** S1 and S2 over the target's html scripts and the scripts and shaders among its own files (`pageFiles`). */
export declare function structureOf(htmlFile: string, hasBar: boolean): {
    reads: string[];
    lights: string[];
};
export declare const check: Check;
export {};
