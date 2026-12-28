import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
/** The repo root, resolved from this module (src/checks or dist/src/checks), never from cwd. */
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), import.meta.url.includes("/dist/") ? "../../.." : "../..");
/**
 * The file a project's import map loads the engine from, under the folder that is served at `/`. `paint-kit init`
 * copies the engine into its folder (`dist/src/engine`) and writes its stamp beside it (`dist/paint-kit.json`).
 */
export const ENGINE_ENTRY = path.join("dist", "src", "engine", "index.js");
/** Thrown for a target the gate cannot resolve; the CLI exits 2 on it. */
export class UsageError extends Error {
}
/**
 * The folder the gate serves for a page: the kit repo for a page inside it, else the nearest folder above the page
 * that holds `dist/src/engine/index.js` (the folder `paint-kit init` set up). Without one the page cannot load the
 * engine, so it is a usage error that names `init`.
 */
export function servedRootOf(html) {
    const inKit = path.relative(REPO_ROOT, html);
    if (!inKit.startsWith("..") && !path.isAbsolute(inKit))
        return REPO_ROOT;
    for (let d = path.dirname(html);; d = path.dirname(d)) {
        if (existsSync(path.join(d, ENGINE_ENTRY)))
            return d;
        if (path.dirname(d) === d)
            break;
    }
    throw new UsageError(`gate: ${html} is outside the kit and no folder above it holds ${ENGINE_ENTRY.split(path.sep).join("/")}; run \`paint-kit init <folder>\` on the folder your site serves at /`);
}
