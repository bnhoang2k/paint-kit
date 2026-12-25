import { type PageView } from "../bar.ts";
import { ENGINE_ENTRY } from "./root.ts";
import { type CheckEntry, type CheckOpts, type CheckResult, type Target } from "./types.ts";
/** Every check, in the order the gate prints them. Later tasks add theirs with one entry. */
export declare const CHECKS: CheckEntry[];
/** Thrown for a target the gate cannot resolve; the CLI exits 2 on it. */
export declare class UsageError extends Error {
}
export type GateOpts = CheckOpts & {
    /** Treat the target as a control page. Unset: a page under `controls/` is one. */
    control?: boolean;
    /** An already-running server for the target's served root (`servedRootFor`). Unset: the gate serves it itself. */
    baseUrl?: string;
    /**
     * Run a bar at only these of its bar.json seeds (a test that runs one seed per test, to stay under the page
     * suite's per-test timeout). A seed not in bar.json is a usage error. Unset: every seed in bar.json.
     */
    seeds?: number[];
    /**
     * Run only these checks, by name, in the registry's order (`paint-kit gate --checks`). A name the registry does not
     * hold is a usage error. Unset: every check.
     */
    checks?: string[];
};
/**
 * `subset` says what a run left out when `checks` or `seeds` picked a part of the gate (the CLI prints it with the
 * verdict, so a part that passed never reads as the whole gate); null for a whole run.
 */
export type GateResult = {
    verdict: string;
    lines: string[];
    results: CheckResult[];
    subset: string | null;
    parts: string | null;
};
/**
 * Reads a page's parts line (`parts.ts`) at one seed. The gate's default opens the page; a unit test with fake checks
 * passes its own.
 */
export type PartsReader = (t: Target, opts: CheckOpts) => Promise<string>;
/** The entries of `checks` named in `names`, in registry order. A name that is not a check is a usage error. */
export declare function pickChecks(names: string[], checks?: CheckEntry[]): CheckEntry[];
/** The page's views: the default (the bar's own query and laws), then bar.json's `views`. A page with no bar has the default alone. */
export declare function allViews(t: Target): PageView[];
/** The views named in `names` (all of them when unset), in page order. A name the page does not hold is a usage error. */
export declare function pickViews(t: Target, names?: string[]): PageView[];
/** `t` opened in `view`: the url takes the view's query in place of the bar's, and `view` carries its laws. The default view is `t` itself. */
export declare function viewTarget(t: Target, view: PageView): Target;
export { ENGINE_ENTRY };
/**
 * The folder the gate serves for a page: the kit repo for a page inside it, else the nearest folder above the page
 * that holds `dist/src/engine/index.js` (the folder `paint-kit init` set up). Without one the page cannot load the
 * engine, so it is a usage error that names `init`.
 */
export declare function servedRootOf(html: string): string;
/** The folder to serve for a target argument: see `servedRootOf`. */
export declare const servedRootFor: (arg: string) => string;
/** `base` serves `servedRootFor(arg)`: the kit repo for a page inside it, the init folder for one outside. */
export declare function resolveTarget(arg: string, opts: GateOpts, base: string): Target;
/** Seeds a check runs at: every seed in bar.json for a bar, else one run at the page's default (seed 1; a control gets none). */
export declare const seedsOf: (t: Target) => (number | undefined)[];
/**
 * One check's result over a bar's seeds (in bar.json order). It fails when any seed fails, else it is crashed or partial when
 * any seed is (in that order); the line names those seeds and gives the first one's reason. A pass names every seed and
 * gives the first seed's numbers. `measured` holds the reported seed's numbers, `seed` (which seed that is), and
 * every seed's numbers as `<key>@<seed>`. A single run is returned as it is.
 */
export declare function combineSeeds(name: string, runs: {
    seed: number;
    result: CheckResult;
}[]): CheckResult;
/**
 * One check's result over a page's views (default first). A single default view is returned as it is. A view that is
 * not the default is named in its line (`relight[day]: ...`) and its measured keys gain `@<view>`. With several views
 * the status is the worst one (fail over partial over pass), the lines are joined worst first (page order on a tie),
 * and measured holds every view's keys.
 */
export declare function combineViews(name: string, parts: {
    view: string;
    result: CheckResult;
}[]): CheckResult;
/**
 * Runs one registered check on `t` as the gate does: once on a control (its control half or its skip) and on a bare
 * page, and at every seed in bar.json for a bar (combined by `combineSeeds`), since a law that holds only at the
 * first seed is not a pass. A per-view check (`perView`) runs once per view at each seed (`opts.views` picks some;
 * `combineViews` joins them); any other check runs on the default view, and is skipped when `opts.views` leaves the
 * default view out. Each check keeps its own light/dark halves at every seed. A run that throws is
 * `crashed` for that seed, never a pass and never read as an honest `partial`. Off a control, an entry's `applies` is asked once first: a skip reason
 * skips the check with that reason; an `applies` that throws makes it `crashed`, never a silent skip.
 */
export declare function runEntry(c: CheckEntry, t: Target, opts: CheckOpts): Promise<CheckResult>;
/** Runs each check through `runEntry`, in order: a bar at each of its seeds. `checks` is the registry unless a test passes fakes. */
export declare function runAll(t: Target, opts: CheckOpts, checks?: CheckEntry[]): Promise<CheckResult[]>;
/**
 * Runs every check on `target` (a bar folder or an html file), a bar at each of its seeds. A check that throws is
 * `crashed`, never a pass. `checks` is the registry unless a test passes fakes. Off a control, the first line is a
 * `note` that names the page's parts from the kit and its custom ones (`readParts`, at the first seed).
 */
export declare function gate(target: string, opts?: GateOpts, checks?: CheckEntry[], readParts?: PartsReader): Promise<GateResult>;
