// What the kit's rules give for a limit from the readings kept with it (`honest` and `fault` in thresholds.json). A tool prints
// the difference; nothing writes a limit from it: a limit changes when a person changes it, with its reason.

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
export const ROUNDING = 0.15;

/** What a rule gives for two readings, or null when it cannot be applied to them. */
export function ruleGives(l: Pick<Limit, "rule" | "honest" | "fault">): number | null {
  const { honest: h, fault: f } = l;
  if (l.rule === "gap" && h !== undefined && f !== undefined && h > 0 && f > 0) return Math.sqrt(h * f);
  if (l.rule === "half-honest" && h !== undefined) return h / 2;
  if (l.rule === "half-fault" && f !== undefined) return f / 2;
  return null;
}

/** What is wrong with a limit against readings (its own, or new ones): a reading on the wrong side, or a rule that gives another value. */
export function disagreements(l: Limit): string[] {
  const out: string[] = [];
  const inside = (x: number) => (l.passes === "over" ? x >= l.value : x <= l.value);
  if (l.passes && l.honest !== undefined && !inside(l.honest)) out.push(`the honest reading ${l.honest} is on the failing side`);
  if (l.passes && l.fault !== undefined && l.fault !== l.value && inside(l.fault)) out.push(`the fault reading ${l.fault} is on the passing side`);
  const gives = ruleGives(l);
  if (gives !== null && Math.abs(gives / l.value - 1) > ROUNDING) out.push(`the rule (${l.rule}) gives ${Number(gives.toPrecision(3))}`);
  return out;
}
