/** The repo root, resolved from this module (src/checks or dist/src/checks), never from cwd. */
export declare const REPO_ROOT: string;
/**
 * The file a project's import map loads the engine from, under the folder that is served at `/`. `paint-kit init`
 * copies the engine into its folder (`dist/src/engine`) and writes its stamp beside it (`dist/paint-kit.json`).
 */
export declare const ENGINE_ENTRY: string;
