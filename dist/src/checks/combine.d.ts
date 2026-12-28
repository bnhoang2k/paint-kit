import type { CheckResult, CheckStatus, LawOutcome, SchemePart } from "./types.ts";
/** The worst of some statuses: fail over crashed over partial over pass over skip; skip for none. */
export declare const worst: <S extends CheckStatus>(statuses: Iterable<S>) => S | "skip";
/**
 * Joins a check's light and dark halves. Status: the worse half (fail over crashed over partial over pass; skip only when both
 * skip). Line: `<name>: <scheme>: <line>; <scheme>: <line>`, the worse half first, light first on a tie, so a line
 * names the failing scheme first. Measured: every key gains its half's `.light` or `.dark` suffix. Laws: both halves', each
 * stamped with its scheme.
 */
export declare function joinSchemes(name: string, parts: SchemePart[]): CheckResult;
/** The law outcomes of several joined results, each stamped with where it was read; nothing when none of them holds any. */
export declare function lawsOf(results: {
    from: {
        laws?: LawOutcome[];
    };
    at: Partial<LawOutcome>;
}[]): {
    laws?: LawOutcome[];
};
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
