// How several results become one: the worse status decides, and every reading keeps where it was read. The gate joins a
// check's seeds and views with it, a check its colour schemes, and a law its branches.
import { DEFAULT_VIEW } from "../bar.ts";
import type { CheckResult, CheckStatus, LawOutcome, SchemePart } from "./types.ts";

const RANK: Record<CheckStatus, number> = { skip: 0, pass: 1, partial: 2, crashed: 3, fail: 4 };

/** The worst of some statuses: fail over crashed over partial over pass over skip; skip for none. */
export const worst = <S extends CheckStatus>(statuses: Iterable<S>): S | "skip" => {
  let w: S | "skip" = "skip";
  for (const s of statuses) if (RANK[s] > RANK[w]) w = s;
  return w;
};

/**
 * Joins a check's light and dark halves. Status: the worse half (fail over crashed over partial over pass; skip only when both
 * skip). Line: `<name>: <scheme>: <line>; <scheme>: <line>`, the worse half first, light first on a tie, so a line
 * names the failing scheme first. Measured: every key gains its half's `.light` or `.dark` suffix. Laws: both halves', each
 * stamped with its scheme.
 */
export function joinSchemes(name: string, parts: SchemePart[]): CheckResult {
  const order = [...parts].sort((a, b) => RANK[b.status] - RANK[a.status]);
  const status = order[0]?.status ?? "skip";
  const measured: Record<string, number> = {};
  for (const p of parts) for (const [k, v] of Object.entries(p.measured)) measured[`${k}.${p.scheme}`] = v;
  return { name, status, line: `${name}: ${order.map((p) => `${p.scheme}: ${p.line}`).join("; ")}`, measured, ...lawsOf(parts.map((p) => ({ from: p, at: { scheme: p.scheme } }))) };
}

/** The law outcomes of several joined results, each stamped with where it was read; nothing when none of them holds any. */
export function lawsOf(results: { from: { laws?: LawOutcome[] }; at: Partial<LawOutcome> }[]): { laws?: LawOutcome[] } {
  const laws = results.flatMap(({ from, at }) => (from.laws ?? []).map((l) => ({ ...l, ...at })));
  return laws.length ? { laws } : {};
}

/**
 * One check's result over a bar's seeds (in bar.json order). It fails when any seed fails, else it is crashed or partial when
 * any seed is (in that order); the line names those seeds and gives the first one's reason. A pass names every seed and
 * gives the first seed's numbers. `measured` holds the reported seed's numbers, `seed` (which seed that is), and
 * every seed's numbers as `<key>@<seed>`. A single run is returned as it is.
 */
export function combineSeeds(name: string, runs: { seed: number; result: CheckResult }[]): CheckResult {
  if (runs.length === 1) return runs[0]!.result;
  const status = worst(runs.map((r) => r.result.status));
  const hit = runs.filter((r) => r.result.status === status);
  const shown = hit[0]!;
  const body = shown.result.line.startsWith(`${name}: `) ? shown.result.line.slice(name.length + 2) : shown.result.line;
  const all = runs.map((r) => r.seed).join(", ");
  const at = hit.map((r) => r.seed).join(", ");
  const s = hit.length > 1 ? "seeds" : "seed";
  const head =
    status === "fail" ? `fails at ${s} ${at} of ${all}` : status === "crashed" ? `crashed at ${s} ${at} of ${all}` : status === "partial" ? `partial at ${s} ${at} of ${all}` : `${status === "pass" ? "passes" : "skips"} at seeds ${all}`;
  const measured: Record<string, number> = { ...shown.result.measured, seed: shown.seed };
  for (const r of runs) for (const [k, v] of Object.entries(r.result.measured)) measured[`${k}@${r.seed}`] = v;
  return { name, status, line: `${name}: ${head}; at seed ${shown.seed}: ${body}`, measured, ...lawsOf(runs.map((r) => ({ from: r.result, at: { seed: r.seed } }))) };
}

/**
 * One check's result over a page's views (default first). A single default view is returned as it is. A view that is
 * not the default is named in its line (`relight[day]: ...`) and its measured keys gain `@<view>`. With several views
 * the status is the worst one (fail over partial over pass), the lines are joined worst first (page order on a tie),
 * and measured holds every view's keys.
 */
export function combineViews(name: string, parts: { view: string; result: CheckResult }[]): CheckResult {
  const named = parts.map(({ view, result }) => {
    if (view === DEFAULT_VIEW) return result;
    const body = result.line.startsWith(`${name}: `) ? result.line.slice(name.length + 2) : result.line;
    const measured: Record<string, number> = {};
    for (const [k, v] of Object.entries(result.measured)) measured[`${k}@${view}`] = v;
    return { ...result, line: `${name}[${view}]: ${body}`, measured, ...lawsOf([{ from: result, at: { view } }]) };
  });
  if (named.length === 1) return named[0]!;
  const order = [...named].sort((a, b) => RANK[b.status] - RANK[a.status]);
  return { name, status: order[0]!.status, line: order.map((r) => r.line).join(" | "), measured: Object.assign({}, ...named.map((r) => r.measured)), ...lawsOf(named.map((from) => ({ from, at: {} }))) };
}
