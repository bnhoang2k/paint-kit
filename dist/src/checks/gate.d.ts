import { type TargetOpts } from "./target.ts";
import { type CheckEntry, type CheckOpts, type CheckResult, type Target } from "./types.ts";
/** Every check, in the order the gate prints them. Later tasks add theirs with one entry. */
export declare const CHECKS: CheckEntry[];
export type GateOpts = CheckOpts & TargetOpts & {
    /** An already-running server for the target's served root (`servedRootFor`). Unset: the gate serves it itself. */
    baseUrl?: string;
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
/** The verdict when every check that ran was skipped. Not a pass: the command exits 1. */
export declare const NOTHING = "nothing measured";
/**
 * Runs one registered check on `t` as the gate does: once on a control (its control half or its skip) and on a bare
 * page, and at every seed in bar.json for a bar (combined by `combineSeeds`), since a law that holds only at the
 * first seed is not a pass. A per-view check (`perView`) runs once per view at each seed (`opts.views` picks some;
 * `combineViews` joins them); any other check runs on the default view, and is skipped when `opts.views` leaves the
 * default view out. Each check keeps its own light/dark halves at every seed. A run that throws is
 * `crashed` for that seed, never a pass and never read as an honest `partial`; a pass with no number behind it is
 * partial (measured.ts `withNumbers`). Off a control, an entry's `applies` is asked once first: a skip reason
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
