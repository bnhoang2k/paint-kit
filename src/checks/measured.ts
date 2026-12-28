// A pass has to be measured. A comparison with NaN is false both ways, Infinity is over every minimum, a mean over nothing is 0, and an empty list has no
// failing item: each reads as "nothing wrong". So no result says "pass" before what it read has been through here: a value
// that is not a number, a count of nothing or an empty list makes it partial, and the line names what was not read.
import type { CheckResult, CheckStatus } from "./types.ts";

/** The names a reading gives a count of what it read (pixels, columns, samples): one of these at 0 is nothing measured. */
const COUNT = /^(px|n|foil|film|near|beyond|cols|pairs|read|lit)$|(Px|N)$/;

/**
 * What a reading did not measure, in words: every number that is not finite, every count (`COUNT`) at 0 and every empty list, by its path.
 * `answers` matches the paths where such a value is an answer and not a gap ("0 px moved"); Infinity is never one.
 */
export function unmeasured(reading: unknown, answers?: RegExp, at = ""): string[] {
  const answer = at !== "" && answers?.test(at) === true;
  if (typeof reading === "number") {
    if (answer && Math.abs(reading) !== Infinity) return [];
    if (!Number.isFinite(reading)) return [`${at} is not a finite number`];
    return reading === 0 && COUNT.test(at.slice(at.lastIndexOf(".") + 1)) ? [`${at} is 0`] : [];
  }
  if (typeof reading !== "object" || reading === null) return [];
  if (Array.isArray(reading) && !reading.length) return answer ? [] : [`${at} is empty`];
  return Object.entries(reading).flatMap(([k, v]) => unmeasured(v, answers, at ? `${at}.${k}` : k));
}

/** `r` as it is, unless it is a pass its reading does not carry (`unmeasured`): then partial, naming what was not measured. `name` starts its line. */
export function onlyMeasured<R extends { status: CheckStatus; line: string }>(name: string, r: R, reading: unknown, answers?: RegExp): R {
  const gaps = r.status === "pass" ? unmeasured(reading, answers) : [];
  return gaps.length ? { ...r, status: "partial", line: `${name} PARTIAL (${gapsText(gaps)}; ${r.line})` } : r;
}

const gapsText = (gaps: string[]) => `not measured: ${gaps.slice(0, 3).join(", ")}${gaps.length > 3 ? ` and ${gaps.length - 3} more` : ""}`;

/** A check's result as the gate takes it: a pass that gives no number, or one that is not finite, is partial. Every check goes through it, a new one too. */
export function withNumbers(r: CheckResult): CheckResult {
  if (r.status !== "pass") return r;
  const all = Object.entries(r.measured);
  const gaps = all.length ? all.filter(([, v]) => !Number.isFinite(v)).map(([k]) => `${k} is not a finite number`) : ["the check gives no number"];
  return gaps.length ? { ...r, status: "partial", line: `${r.name}: ${gapsText(gaps)}; ${r.line.replace(`${r.name}: `, "")}` } : r;
}
