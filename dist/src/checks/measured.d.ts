import type { CheckResult, CheckStatus } from "./types.ts";
/**
 * What a reading did not measure, in words: every number that is not finite, every count (`COUNT`) at 0 and every empty list, by its path.
 * `answers` matches the paths where such a value is an answer and not a gap ("0 px moved"); Infinity is never one.
 */
export declare function unmeasured(reading: unknown, answers?: RegExp, at?: string): string[];
/** `r` as it is, unless it is a pass its reading does not carry (`unmeasured`): then partial, naming what was not measured. `name` starts its line. */
export declare function onlyMeasured<R extends {
    status: CheckStatus;
    line: string;
}>(name: string, r: R, reading: unknown, answers?: RegExp): R;
/** A check's result as the gate takes it: a pass that gives no number, or one that is not finite, is partial. Every check goes through it, a new one too. */
export declare function withNumbers(r: CheckResult): CheckResult;
