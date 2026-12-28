// The gate: runs every registered check on a target (target.ts) and gives one verdict.
import { DEFAULT_VIEW, LAWS } from "../bar.ts";
import { combineSeeds, combineViews } from "./combine.ts";
import { PREVIEW_LINE, PREVIEW_VERDICT, glMode } from "./harness.ts";
import * as banding from "./banding-grain.ts";
import * as detail from "./detail.ts";
import * as exportCheck from "./export.ts";
import * as flash from "./flash.ts";
import * as hygiene from "./hygiene.ts";
import * as palette from "./palette.ts";
import { withNumbers } from "./measured.ts";
import * as parts from "./parts.ts";
import { pagePartsLine } from "./parts.ts";
import * as relight from "./relight.ts";
import * as render from "./render.ts";
import { UsageError } from "./root.ts";
import { serveRoot } from "./serve.ts";
import * as still from "./still.ts";
import * as textContrast from "./text-contrast.ts";
import { allViews, pickViews, resolveTarget, seedsOf, servedRootFor, viewTarget, type TargetOpts } from "./target.ts";
import { SCHEMES, type CheckEntry, type CheckOpts, type CheckResult, type Target } from "./types.ts";

/** Every check, in the order the gate prints them. Later tasks add theirs with one entry. */
export const CHECKS: CheckEntry[] = [
  { name: "render", run: render.check, control: render.controlCheck },
  { name: "palette", run: palette.check, control: { skip: "a control has no paint tokens to swap" } },
  { name: "banding-grain", run: banding.check, control: banding.controlCheck, perView: true },
  { name: "still", run: still.check, control: still.controlCheck },
  { name: "hygiene", run: hygiene.check, control: { skip: "a control has no paint hook, fallback or ink to inspect" } },
  { name: "relight", run: relight.check, control: { skip: "a control has no paint hook or declared lights to move" }, perView: true },
  { name: "detail", run: detail.check, control: { skip: "a control has no detail dial" } },
  // On a control only the range floor applies (ruling 3): it has no ink text to score. On any other page the check
  // applies only when the page has text (spec, grown-field proof: "`text-contrast` does not apply: the page has no text").
  { name: "text-contrast", run: textContrast.check, control: textContrast.controlCheck, applies: textContrast.applies, perView: true },
  // Check 9 (WCAG 2.3.1) runs on every page: any bar can flash (a resolve, a glitch), and a still page passes cheaply.
  { name: "flash", run: flash.check, control: { skip: "a control has no setTime to step it frame by frame" } },
  // Check 10 (spec 39) runs only on a bar that sets kitOnly: it fails when any part is custom. It goes last so the nine
  // checks before it keep their order; the parts `note` line still prints first, on every page.
  { name: "parts", run: parts.check, control: { skip: "a control has no paint hook to report its parts" }, applies: parts.applies },
  // Check 11 (Phase 5 Task 6) runs only on a swatch (a folder with swatch.json): it relights the exported pictures and compares them with the live swatch.
  { name: "export", run: exportCheck.check, control: { skip: "a control is not a swatch" }, applies: exportCheck.applies },
];

export type GateOpts = CheckOpts & TargetOpts & {
  /** An already-running server for the target's served root (`servedRootFor`). Unset: the gate serves it itself. */
  baseUrl?: string;
  /**
   * Run only these checks, by name, in the registry's order (`paint-kit gate --checks`). A name the registry does not
   * hold is a usage error. Unset: every check.
   */
  checks?: string[];
  // `views` (view names), `schemes` and `laws` come from CheckOpts. `views` runs the named views of the per-view checks
  // (`--views day`); `schemes` and `laws` narrow `relight` and `detail` only (`--schemes light`, `--laws relief,falloff`). Each
  // narrowing is named in `subset`, so a slice never reads as the whole gate.
};

/**
 * `subset` says what a run left out when `checks` or `seeds` picked a part of the gate (the CLI prints it with the
 * verdict, so a part that passed never reads as the whole gate); null for a whole run.
 */
export type GateResult = { verdict: string; lines: string[]; results: CheckResult[]; subset: string | null; parts: string | null };

/**
 * Reads a page's parts line (`parts.ts`) at one seed. The gate's default opens the page; a unit test with fake checks
 * passes its own.
 */
export type PartsReader = (t: Target, opts: CheckOpts) => Promise<string>;

/** The entries of `checks` named in `names`, in registry order. A name that is not a check is a usage error. */
export function pickChecks(names: string[], checks: CheckEntry[] = CHECKS): CheckEntry[] {
  const known = new Set(checks.map((c) => c.name));
  const unknown = names.filter((n) => !known.has(n));
  if (unknown.length > 0) throw new UsageError(`gate: ${unknown.join(", ")} ${unknown.length > 1 ? "are not checks" : "is not a check"}; the checks are ${[...known].join(", ")}`);
  if (names.length === 0) throw new UsageError(`gate: --checks names no check; the checks are ${[...known].join(", ")}`);
  return checks.filter((c) => names.includes(c.name));
}

/** What a part run covers, for `GateResult.subset`: the checks, seeds, views, schemes and laws it ran, against the whole gate's. */
function subsetOf(t: Target, opts: GateOpts, ran: CheckEntry[], all: CheckEntry[], fullSeeds: number[] | null): string | null {
  if (opts.checks === undefined && opts.seeds === undefined && opts.views === undefined && opts.schemes === undefined && opts.laws === undefined) return null;
  const parts: string[] = [];
  if (ran.length < all.length) parts.push(`${ran.map((c) => c.name).join(", ")} (${ran.length} of ${all.length} checks)`);
  const seeds = t.bar?.seeds ?? [];
  if (fullSeeds && seeds.length < fullSeeds.length) parts.push(`at seed${seeds.length > 1 ? "s" : ""} ${seeds.join(", ")} of seeds ${fullSeeds.join(", ")}`);
  if (opts.views !== undefined) {
    const every = allViews(t).map((v) => v.name);
    const picked = pickViews(t, opts.views).map((v) => v.name);
    if (picked.length < every.length) parts.push(`view${picked.length > 1 ? "s" : ""} ${picked.join(", ")} of ${every.join(", ")}`);
  }
  if (opts.schemes !== undefined && opts.schemes.length < SCHEMES.length) parts.push(`scheme${opts.schemes.length > 1 ? "s" : ""} ${opts.schemes.join(", ")} of ${SCHEMES.join(", ")}`);
  if (opts.laws !== undefined) parts.push(`laws ${opts.laws.join(", ")} of the page's declared laws`);
  return parts.length ? parts.join(" ") : null;
}

/** Refuses a scheme or law the gate does not know (`--schemes`, `--laws`), as a usage error. */
function checkNarrowing(opts: GateOpts): void {
  const bad = (what: string, got: string[], known: readonly string[]) => {
    const unknown = got.filter((g) => !known.includes(g));
    if (unknown.length > 0) throw new UsageError(`gate: ${unknown.join(", ")} ${unknown.length > 1 ? "are not" : "is not a"} ${what}${unknown.length > 1 ? "s" : ""}; the ${what}s are ${known.join(", ")}`);
    if (got.length === 0) throw new UsageError(`gate: --${what}s names no ${what}; the ${what}s are ${known.join(", ")}`);
  };
  if (opts.schemes !== undefined) bad("scheme", opts.schemes, SCHEMES);
  if (opts.laws !== undefined) bad("law", opts.laws, LAWS);
}

/** The verdict when every check that ran was skipped. Not a pass: the command exits 1. */
export const NOTHING = "nothing measured";

const word = { pass: "pass", fail: "FAIL", skip: "skip", partial: "PARTIAL", crashed: "CRASHED" } as const;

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
export async function runEntry(c: CheckEntry, t: Target, opts: CheckOpts): Promise<CheckResult> {
  const skip = (why: string): CheckResult => ({ name: c.name, status: "skip", line: `${c.name}: ${why}`, measured: {} });
  if (t.control && "skip" in c.control) return skip(c.control.skip);
  const picked = t.control ? [] : pickViews(t, opts.views);
  const views = c.perView ? picked : picked.filter((v) => v.name === DEFAULT_VIEW);
  if (!t.control && views.length === 0) return skip(`not run: --views left out the default view, and ${c.name} reads the default view only`);
  // Applicability does not depend on the seed (it reads the page's HTML), so it is asked once, at the first seed.
  if (!t.control && c.applies) {
    const first = seedsOf(t)[0];
    let ok: true | { skip: string };
    try {
      ok = await c.applies(t, first === undefined ? opts : { ...opts, seed: first });
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).split("\n")[0];
      return { name: c.name, status: "crashed", line: `${c.name}: could not tell whether it applies: ${msg}`, measured: {} };
    }
    if (ok !== true) return skip(ok.skip);
  }
  const fn = t.control ? (c.control as Exclude<CheckEntry["control"], { skip: string }>) : c.run;
  const byView = new Map<string, { seed: number; result: CheckResult }[]>();
  for (const seed of seedsOf(t)) {
    for (const view of t.control ? [null] : views) {
      const vt = view === null ? t : viewTarget(t, view);
      let result: CheckResult;
      try {
        result = withNumbers(await fn(vt, seed === undefined ? opts : { ...opts, seed }));
      } catch (e) {
        const msg = (e instanceof Error ? e.message : String(e)).split("\n")[0];
        result = { name: c.name, status: "crashed", line: `${c.name}: could not run: ${msg}`, measured: {} };
      }
      const key = view?.name ?? DEFAULT_VIEW;
      byView.set(key, [...(byView.get(key) ?? []), { seed: seed ?? 1, result }]);
    }
  }
  return combineViews(c.name, [...byView].map(([view, runs]) => ({ view, result: combineSeeds(c.name, runs) })));
}

/** Runs each check through `runEntry`, in order: a bar at each of its seeds. `checks` is the registry unless a test passes fakes. */
export async function runAll(t: Target, opts: CheckOpts, checks: CheckEntry[] = CHECKS): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const c of checks) results.push(await runEntry(c, t, opts));
  return results;
}

/**
 * Runs every check on `target` (a bar folder or an html file), a bar at each of its seeds. A check that throws is
 * `crashed`, never a pass. `checks` is the registry unless a test passes fakes. Off a control, the first line is a
 * `note` that names the page's parts from the kit and its custom ones (`readParts`, at the first seed).
 */
export async function gate(target: string, opts: GateOpts = {}, checks: CheckEntry[] = CHECKS, readParts: PartsReader = pagePartsLine): Promise<GateResult> {
  const server = opts.baseUrl === undefined ? await serveRoot(servedRootFor(target)) : undefined;
  try {
    const ran = opts.checks === undefined ? checks : pickChecks(opts.checks, checks);
    // A test that picks its check by name would otherwise pass on nothing once the check is renamed.
    if (ran.length === 0) throw new UsageError("gate: no check to run");
    checkNarrowing(opts);
    const t = resolveTarget(target, opts, opts.baseUrl ?? server!.url);
    pickViews(t, opts.views);
    const subset = subsetOf(t, opts, ran, checks, opts.seeds === undefined ? null : t.allSeeds ?? null);
    // Which parts came from the kit, read once before the checks (a control has no hook to ask).
    const first = seedsOf(t)[0];
    let parts: string | null = null;
    if (!t.control) {
      try {
        parts = await readParts(t, first === undefined ? opts : { ...opts, seed: first });
      } catch (e) {
        parts = `parts: could not read: ${(e instanceof Error ? e.message : String(e)).split("\n")[0]}`;
      }
    }
    const results = await runAll(t, opts, ran);
    const fails = results.filter((r) => r.status === "fail").length;
    const crashed = results.filter((r) => r.status === "crashed").length;
    // Every check skipped: each may be right to, but then nothing says that the page is good.
    const measuredAny = results.some((r) => r.status !== "skip");
    // A GPU preview run (`--gl metal`, PK_GL=metal) is never a pass: the thresholds were measured on SwiftShader.
    const preview = glMode() !== "swiftshader";
    const verdict = preview ? PREVIEW_VERDICT : fails > 0 ? `failed: ${fails}` : crashed > 0 ? `crashed: ${crashed}` : results.some((r) => r.status === "partial") ? "partial" : measuredAny ? "passed" : NOTHING;
    const lines = [...(preview ? [PREVIEW_LINE] : []), ...(parts === null ? [] : [`${"note".padEnd(8)}${parts}`]), ...results.map((r) => `${word[r.status].padEnd(8)}${r.line}`)];
    if (t.control) lines.push(!measuredAny ? `control: ${NOTHING}` : fails > 0 || crashed > 0 || results.some((r) => r.status === "partial") ? "control: flagged" : "control: quiet");
    return { verdict, lines, results, subset, parts };
  } finally {
    await server?.close();
  }
}
