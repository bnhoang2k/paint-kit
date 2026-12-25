// What a test reads of a law's verdict: which law, which part, which status. The line is for people; a test matches
// words only in the text of the one part it names, so a reworded line cannot pass or fail another part's test.
import { CHECKS } from "../src/checks/gate.ts";
import type { CheckStatus, LawOutcome, PartOutcome } from "../src/checks/types.ts";

/** A verdict: one law's own result, or a check's result that holds the outcome of every law it ran (`laws`). */
export type Verdict = { status: CheckStatus; line: string; parts?: readonly PartOutcome[]; laws?: readonly LawOutcome[] };

/** Where a law was read, to pick one of its outcomes. */
export type At = Pick<LawOutcome, "scheme" | "seed" | "view">;

/** The outcomes of `law` in `v`, one per scheme, seed and view it was read in, or those read `at`; throws when there is none. */
export function outcomesOf(v: Verdict, law: string, at: At = {}): LawOutcome[] {
  const found = (v.laws ?? []).filter((l) => l.law === law && (Object.keys(at) as (keyof At)[]).every((k) => l[k] === at[k]));
  if (!found.length) throw new Error(`no ${law} law in this result: ${v.line}`);
  return found;
}

/** The status of `law` where every reading of it agrees; throws when they differ, so a test names the scheme or seed. */
export function lawStatus(v: Verdict, law: string, at?: At): CheckStatus {
  const all = new Set(outcomesOf(v, law, at).map((l) => l.status));
  if (all.size > 1) throw new Error(`${law} reads ${[...all].join(" and ")} across this result: ${v.line}`);
  return [...all][0]!;
}

/** The text of `law`'s verdict, for a test that also checks the reason it gives. */
export const lawLine = (v: Verdict, law: string, at?: At): string => outcomesOf(v, law, at).map((l) => l.line).join("; ");

/** The parts of a verdict: its own, or those of `law`. A result of several laws needs the law named. */
function partsOf(v: Verdict, law?: string): readonly PartOutcome[] {
  if (law) return outcomesOf(v, law).flatMap((l) => l.parts);
  if (v.laws && v.laws.length > 1 && new Set(v.laws.map((l) => l.law)).size > 1) throw new Error(`name the law: this result holds ${v.laws.map((l) => l.law).join(", ")}`);
  const parts = v.laws ? v.laws.flatMap((l) => l.parts) : v.parts;
  if (!parts?.length) throw new Error(`this verdict has no parts: ${v.line}`);
  return parts;
}

/** The text of part `tag` where it has `status`; throws when it does not. */
export function partText(v: Verdict, tag: string, status: CheckStatus, law?: string): string {
  const parts = partsOf(v, law).filter((p) => p.tag === tag && p.status === status);
  if (!parts.length) throw new Error(`(${tag}) is not ${status}: ${v.line}`);
  return parts.map((p) => p.text).join("; ");
}

/** Which of `tags` have `status`, once each; every tag asked for must be a part of the verdict. */
export function partsAt(v: Verdict, status: CheckStatus, tags: string, law?: string): string[] {
  const parts = partsOf(v, law);
  return [...tags].filter((tag) => {
    const own = parts.filter((p) => p.tag === tag);
    if (!own.length) throw new Error(`no part (${tag}): ${v.line}`);
    return own.some((p) => p.status === status);
  });
}

/**
 * The status every check of the gate should have: "pass" but for the ones named. Built from the gate's own list, so a
 * new check joins every whole-gate test the day it is added; a name the gate does not have throws.
 */
export function expectStatuses(but: Record<string, CheckStatus>): Record<string, CheckStatus> {
  const unknown = Object.keys(but).filter((n) => !CHECKS.some((c) => c.name === n));
  if (unknown.length) throw new Error(`the gate has no check called ${unknown.join(", ")}`);
  return Object.fromEntries(CHECKS.map((c) => [c.name, but[c.name] ?? "pass"]));
}
