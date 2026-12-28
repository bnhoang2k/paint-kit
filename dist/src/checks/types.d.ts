import type { BarConfig, PageView } from "../bar.ts";
import type { SwatchConfig } from "../swatch.ts";
import type { Law } from "../engine/types.ts";
/** `crashed`: the check threw, so it judged nothing. Not `partial`, which is a check that ran and says what it could not measure. */
export type CheckStatus = "pass" | "fail" | "skip" | "partial" | "crashed";
/** `line` is the one line the gate prints (it starts with the check's name); `measured` holds the numbers behind it. */
export type CheckResult = {
    name: string;
    status: CheckStatus;
    line: string;
    measured: Record<string, number>;
    laws?: LawOutcome[];
};
/** One part of one law's verdict: its tag, status, reading in words and the thresholds it is judged by. */
export type PartOutcome = {
    tag: string;
    status: CheckStatus;
    text: string;
    limits?: readonly string[];
};
/**
 * One law's verdict where it was read: the colour scheme, and the seed and view when a page has more than one. A test
 * or a script reads this, never the line, which is for people. `law` is "custom" for the custom materials' own verdict.
 */
export type LawOutcome = {
    law: Law | "custom";
    status: CheckStatus;
    line: string;
    parts: PartOutcome[];
    scheme?: Scheme;
    seed?: number;
    view?: string;
};
/**
 * `bar` is null for a bare html page (checks use defaults). `control` marks a control page: no `__paint` hook.
 * `file` is the page's html on disk (set by `resolveTarget`); unset, a check maps the url's path against the kit repo.
 * `view` is the bar.json view the url is opened with, set by `runEntry` for a non-default view of a per-view check;
 * unset, the default view (the bar's own `query` and `laws`).
 * `allSeeds` is bar.json's own list, where `bar.seeds` holds the ones this run picked (`--seeds`).
 * `swatch` is set when the folder holds a `swatch.json` (then `bar` is the same config): the export checks read its `tile`.
 */
export type Target = {
    url: string;
    bar: BarConfig | null;
    control: boolean;
    file?: string;
    allSeeds?: number[];
    /** The folder or page the target was resolved from: resolve it again to open the same page. A planted fault's own, where `file` is its live page. */
    source?: string;
    view?: PageView;
    swatch?: SwatchConfig;
};
export type CheckOpts = {
    /** Opens the page at this detail instead of the bar's (the detail check runs relight at detail 0). */
    detail?: number;
    /**
     * Opens the page at this seed instead of the bar's first. On a bar the gate sets it for each seed in bar.json and
     * ignores a value the caller passes; on a bare page the caller's value is used.
     */
    seed?: number;
    /**
     * Opens the page in the dark colour scheme. The gate never sets it: palette, still, hygiene and flash look
     * at the light scheme, render too but for what the page declares (drawn.ts, both), and banding-grain, relight, detail and text-contrast open each scheme themselves and ignore
     * it. One-off runs set it.
     */
    dark?: boolean;
    /**
     * Run only these views, by name (`"default"` is the bar's own query and laws). The gate's `views` option: `runEntry`
     * reads it, and a check never does. Unset: every view.
     */
    views?: string[];
    /** Narrows `relight` and `detail` to these colour schemes. Unset: both. */
    schemes?: Scheme[];
    /** Narrows `relight`, and the relight `detail` reads at detail 0, to these laws (`checkScheme`'s `only`). Unset: the page's declared laws. */
    laws?: Law[];
};
export type Check = (target: Target, opts: CheckOpts) => Promise<CheckResult>;
/** Whether a check applies to a (non-control) page: `true`, or `{ skip: reason }`, which the gate prints as the line. */
export type Applies = (target: Target, opts: CheckOpts) => Promise<true | {
    skip: string;
}>;
/**
 * One registered check. `control` says what runs on a control page: a check function for the half that applies, or
 * `{ skip: reason }`. `applies`, when set, says whether the check applies to any other page; unset, it always does.
 * The gate decides both; a check holds no applicability logic of its own. `perView` marks a check the gate runs once
 * per view (the default view and each of bar.json's `views`) at each seed; any other check runs on the default view.
 */
export type CheckEntry = {
    name: string;
    run: Check;
    control: Check | {
        skip: string;
    };
    applies?: Applies;
    perView?: true;
};
/** The page's colour scheme (`prefers-color-scheme`). Checks that read both open the page once in each. */
export type Scheme = "light" | "dark";
export declare const SCHEMES: readonly ["light", "dark"];
/** One scheme's half of a check: its status, its line (no check name, no scheme label) and its own measured keys. */
export type SchemePart = {
    scheme: Scheme;
    status: CheckStatus;
    line: string;
    measured: Record<string, number>;
    laws?: LawOutcome[];
};
