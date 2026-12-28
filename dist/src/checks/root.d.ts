/** The repo root, resolved from this module (src/checks or dist/src/checks), never from cwd. */
export declare const REPO_ROOT: string;
/**
 * The file a project's import map loads the engine from, under the folder that is served at `/`. `paint-kit init`
 * copies the engine into its folder (`dist/src/engine`) and writes its stamp beside it (`dist/paint-kit.json`).
 */
export declare const ENGINE_ENTRY: string;
/** Thrown for a target the gate cannot resolve; the CLI exits 2 on it. */
export declare class UsageError extends Error {
}
/**
 * The folder the gate serves for a page: the kit repo for a page inside it, else the nearest folder above the page
 * that holds `dist/src/engine/index.js` (the folder `paint-kit init` set up). Without one the page cannot load the
 * engine, so it is a usage error that names `init`.
 */
export declare function servedRootOf(html: string): string;
