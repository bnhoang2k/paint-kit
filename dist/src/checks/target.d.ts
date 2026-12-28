import { type PageView } from "../bar.ts";
import type { Target } from "./types.ts";
/** What a caller may say about a target. */
export type TargetOpts = {
    /** Treat the target as a control page. Unset: a page under `controls/` is one. */
    control?: boolean;
    /**
     * Run a bar at only these of its bar.json seeds (a test that runs one seed per test, to stay under the page
     * suite's per-test timeout). A seed not in bar.json is a usage error. Unset: every seed in bar.json.
     */
    seeds?: number[];
};
/** The folder to serve for a target argument: see `servedRootOf`. */
export declare const servedRootFor: (arg: string) => string;
/** `base` serves `servedRootFor(arg)`: the kit repo for a page inside it, the init folder for one outside. */
export declare function resolveTarget(arg: string, opts: TargetOpts, base: string): Target;
/** Seeds a check runs at: every seed in bar.json for a bar, else one run at the page's default (seed 1; a control gets none). */
export declare const seedsOf: (t: Target) => (number | undefined)[];
/** The page's views: the default (the bar's own query and laws), then bar.json's `views`. A page with no bar has the default alone. */
export declare function allViews(t: Target): PageView[];
/** The views named in `names` (all of them when unset), in page order. A name the page does not hold is a usage error. */
export declare function pickViews(t: Target, names?: string[]): PageView[];
/** `t` opened in `view`: the url takes the view's query in place of the bar's, and `view` carries its laws. The default view is `t` itself. */
export declare function viewTarget(t: Target, view: PageView): Target;
