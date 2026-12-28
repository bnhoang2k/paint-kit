/** One entry of thresholds.json. */
export type Limit = {
    value: number;
    /** measured: set from readings by a rule. constant: a standard, a definition or a step of measuring. held: kept by a decision where the rule gives another value. */
    kind: "measured" | "constant" | "held";
    /** The side an honest page reads on. Absent when the number is not a pass limit. */
    passes?: "over" | "under";
    /** The honest reading nearest the limit, and the planted fault's nearest it. */
    honest?: number;
    fault?: number;
    /** gap: the geometric mean of the two. half-honest, half-fault: half of one, when the other reads as zero. stated: the rule is in `why`. */
    rule?: "gap" | "half-honest" | "half-fault" | "stated";
    /** What is in doubt about the readings. */
    note?: string;
    why: string;
};
/** Rounding a limit to a readable number moves it by less than this share. */
export declare const ROUNDING = 0.15;
/** What a rule gives for two readings, or null when it cannot be applied to them. */
export declare function ruleGives(l: Pick<Limit, "rule" | "honest" | "fault">): number | null;
/** What is wrong with a limit against readings (its own, or new ones): a reading on the wrong side, or a rule that gives another value. */
export declare function disagreements(l: Limit): string[];
/**
 * A limit with its two readings replaced by the nearest ones measured, when there are any: the honest reading closest to
 * failing, and the closest fault among those that do fail it. A fault that reads honest on one limit may be another
 * limit's fault, so it does not count here; one that reads honest on all of them is `quietFaults`' to report.
 */
export declare function withReadings(l: Limit, honest: readonly number[], fault: readonly number[]): Limit;
/** The faults that read honest on every limit they were read against: planted, and no longer caught by any number. `reads`: one entry per fault and limit. */
export declare function quietFaults(reads: readonly {
    fault: string;
    limit: Limit;
    values: readonly number[];
}[]): string[];
