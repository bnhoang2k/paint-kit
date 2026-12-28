import type { PageParts } from "../engine/hook.ts";
import type { Applies, CheckOpts, CheckResult, Target } from "./types.ts";
/** The hook call that reads the report; null from an engine copy older than `__paint.parts()`. */
export declare const PARTS_READ = "typeof __paint.parts === 'function' ? __paint.parts() : null";
/** Said when the page's engine has no `__paint.parts()`: an engine copy from before it, which init refreshes. */
export declare const PARTS_OLD = "the page's engine has no __paint.parts(), so it is older than this kit: run paint-kit init again to refresh the copy";
/** The custom parts, each named with where it sits: "material sea (slot 0, declares no laws)". */
export declare function customParts(p: PageParts): string[];
/** The gate's parts line (no status word): the kit's parts, then the custom ones. */
export declare function partsLine(p: PageParts | null): string;
/** What `readParts` returns for a page with no `window.__paint`. */
declare const NO_HOOK_READ: "no hook";
/** Opens the page once (light scheme, the given seed) and returns its parts line, which says so when it cannot read it. */
export declare function pagePartsLine(target: Target, opts: CheckOpts): Promise<string>;
/**
 * The `parts` verdict on a kit-only bar's report: pass when every part came from the kit (the line names them, as
 * `partsLine` does), fail when any is custom (the line names each, with `customParts`' text), partial with `PARTS_OLD`
 * when the engine cannot report its parts or reports none, and partial with the no-hook reason when the page has no `__paint`
 * (`"no hook"`, what `readParts` returns). `measured`: how many parts are from the kit and how many are custom.
 */
export declare function partsVerdict(p: PageParts | null | typeof NO_HOOK_READ): CheckResult;
/** Whether `parts` runs: only on a bar whose bar.json sets `kitOnly: true`. Every other page skips with the reason. */
export declare const applies: Applies;
/** The `parts` check: reads the page's parts once at the run's seed (see the header: not per view, not per scheme). */
export declare function check(target: Target, opts: CheckOpts): Promise<CheckResult>;
export {};
