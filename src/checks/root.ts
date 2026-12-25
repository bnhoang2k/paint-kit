import path from "node:path";
import { fileURLToPath } from "node:url";

/** The repo root, resolved from this module (src/checks or dist/src/checks), never from cwd. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), import.meta.url.includes("/dist/") ? "../../.." : "../..");

/**
 * The file a project's import map loads the engine from, under the folder that is served at `/`. `paint-kit init`
 * copies the engine into its folder (`dist/src/engine`) and writes its stamp beside it (`dist/paint-kit.json`).
 */
export const ENGINE_ENTRY = path.join("dist", "src", "engine", "index.js");
