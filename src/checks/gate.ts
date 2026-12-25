// The gate: resolves a target (a bar folder or an html page), runs every registered check, and gives one verdict.
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { DEFAULT_VIEW, LAWS, loadBar, type BarConfig, type PageView } from "../bar.ts";
import { loadSwatch } from "../swatch.ts";
import { PREVIEW_LINE, PREVIEW_VERDICT, glMode } from "./harness.ts";
import * as banding from "./banding-grain.ts";
import * as detail from "./detail.ts";
import * as exportCheck from "./export.ts";
import * as flash from "./flash.ts";
import * as hygiene from "./hygiene.ts";
import * as palette from "./palette.ts";
import * as parts from "./parts.ts";
import { pagePartsLine } from "./parts.ts";
import * as relight from "./relight.ts";
import * as render from "./render.ts";
import { ENGINE_ENTRY, REPO_ROOT } from "./root.ts";
import { serveRoot } from "./serve.ts";
import * as still from "./still.ts";
import * as textContrast from "./text-contrast.ts";
import { faultSwitch, livePage } from "./fault-page.ts";
import { lawsOf, SCHEMES, type CheckEntry, type CheckOpts, type CheckResult, type Target } from "./types.ts";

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

/** Thrown for a target the gate cannot resolve; the CLI exits 2 on it. */
export class UsageError extends Error {}

export type GateOpts = CheckOpts & {
  /** Treat the target as a control page. Unset: a page under `controls/` is one. */
  control?: boolean;
  /** An already-running server for the target's served root (`servedRootFor`). Unset: the gate serves it itself. */
  baseUrl?: string;
  /**
   * Run a bar at only these of its bar.json seeds (a test that runs one seed per test, to stay under the page
   * suite's per-test timeout). A seed not in bar.json is a usage error. Unset: every seed in bar.json.
   */
  seeds?: number[];
  /**
   * Run only these checks, by name, in the registry's order (`paint-kit gate --checks`). A name the registry does not
   * hold is a usage error. Unset: every check.
   */
  checks?: string[];
  // `views` (view names), `schemes` and `laws` come from CheckOpts. `views` runs the named views of the per-view checks
  // (`--views day`); `schemes` and `laws` narrow `relight` only (`--schemes light`, `--laws relief,falloff`). Each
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

/** The page's views: the default (the bar's own query and laws), then bar.json's `views`. A page with no bar has the default alone. */
export function allViews(t: Target): PageView[] {
  return [{ name: DEFAULT_VIEW, query: t.bar?.query ?? "", laws: t.bar?.laws ?? [] }, ...(t.bar?.views ?? [])];
}

/** The views named in `names` (all of them when unset), in page order. A name the page does not hold is a usage error. */
export function pickViews(t: Target, names?: string[]): PageView[] {
  const views = allViews(t);
  if (names === undefined) return views;
  const known = views.map((v) => v.name);
  const unknown = names.filter((n) => !known.includes(n));
  if (unknown.length > 0) throw new UsageError(`gate: ${unknown.join(", ")} ${unknown.length > 1 ? "are not views" : "is not a view"}; the views are ${known.join(", ")}`);
  if (names.length === 0) throw new UsageError(`gate: --views names no view; the views are ${known.join(", ")}`);
  return views.filter((v) => names.includes(v.name));
}

/** `t` opened in `view`: the url takes the view's query in place of the bar's, and `view` carries its laws. The default view is `t` itself. */
export function viewTarget(t: Target, view: PageView): Target {
  if (view.name === DEFAULT_VIEW) return t;
  return { ...t, url: `${t.url.split("?")[0]}?${view.query}`, view };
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

export { ENGINE_ENTRY };

/**
 * The folder the gate serves for a page: the kit repo for a page inside it, else the nearest folder above the page
 * that holds `dist/src/engine/index.js` (the folder `paint-kit init` set up). Without one the page cannot load the
 * engine, so it is a usage error that names `init`.
 */
export function servedRootOf(html: string): string {
  const inKit = path.relative(REPO_ROOT, html);
  if (!inKit.startsWith("..") && !path.isAbsolute(inKit)) return REPO_ROOT;
  for (let d = path.dirname(html); ; d = path.dirname(d)) {
    if (existsSync(path.join(d, ENGINE_ENTRY))) return d;
    if (path.dirname(d) === d) break;
  }
  throw new UsageError(
    `gate: ${html} is outside the kit and no folder above it holds ${ENGINE_ENTRY.split(path.sep).join("/")}; run \`paint-kit init <folder>\` on the folder your site serves at /`,
  );
}

/** The page's html for a target argument (a folder means its index.html). */
function htmlOf(arg: string): string {
  const abs = path.resolve(arg);
  const fault = faultSwitch(abs);
  if (fault) return livePage(fault);
  if (!existsSync(abs)) throw new UsageError(`gate: ${arg} does not exist`);
  const html = statSync(abs).isDirectory() ? path.join(abs, "index.html") : abs;
  if (!existsSync(html)) throw new UsageError(`gate: ${path.relative(process.cwd(), html) || html} does not exist`);
  return html;
}

/** The folder to serve for a target argument: see `servedRootOf`. */
export const servedRootFor = (arg: string): string => servedRootOf(htmlOf(arg));

/** `base` serves `servedRootFor(arg)`: the kit repo for a page inside it, the init folder for one outside. */
export function resolveTarget(arg: string, opts: GateOpts, base: string): Target {
  const abs = path.resolve(arg);
  const html = htmlOf(arg);
  const fault = faultSwitch(abs);
  // A switched fault keeps its own url, which `openPage` opens as the live page with the switch on; its files are the live page's.
  const at = fault ? path.join(abs.endsWith(".html") ? path.dirname(abs) : abs, "index.html") : html;
  const relPosix = path.relative(servedRootOf(at), at).split(path.sep).join("/");
  // A folder, or an html file in a folder with a bar.json beside it, is a bar.
  const barDir = fault && existsSync(path.join(path.dirname(at), "bar.json")) ? path.dirname(at) : path.dirname(html);
  // A folder with a swatch.json is a swatch: bar-shaped, so it is the target's bar too.
  const swatch = existsSync(path.join(barDir, "swatch.json")) ? loadSwatch(barDir) : undefined;
  const bar: BarConfig | null = swatch ?? (existsSync(path.join(barDir, "bar.json")) ? loadBar(barDir) : null);
  if (opts.seeds !== undefined) {
    if (!bar) throw new UsageError(`gate: ${arg} has no bar.json, so it has no seeds to pick from`);
    const missing = opts.seeds.filter((s) => !bar.seeds.includes(s));
    if (missing.length > 0) throw new UsageError(`gate: seed ${missing.join(", ")} is not in ${arg}'s bar.json seeds`);
    bar.seeds = bar.seeds.filter((s) => opts.seeds!.includes(s));
  }
  const inKit = path.relative(REPO_ROOT, html);
  const control = opts.control ?? (!inKit.startsWith("..") && inKit.split(path.sep)[0] === "controls");
  return { url: `${base}/${relPosix}${bar?.query ? `?${bar.query}` : ""}`, bar, control, file: html, source: abs, ...(swatch ? { swatch } : {}) };
}

const word = { pass: "pass", fail: "FAIL", skip: "skip", partial: "PARTIAL", crashed: "CRASHED" } as const;

/** Seeds a check runs at: every seed in bar.json for a bar, else one run at the page's default (seed 1; a control gets none). */
export const seedsOf = (t: Target): (number | undefined)[] => (t.control || !t.bar ? [undefined] : [...new Set(t.bar.seeds)]);

const RANK: Record<CheckResult["status"], number> = { fail: 4, crashed: 3, partial: 2, pass: 1, skip: 0 };

/**
 * One check's result over a bar's seeds (in bar.json order). It fails when any seed fails, else it is crashed or partial when
 * any seed is (in that order); the line names those seeds and gives the first one's reason. A pass names every seed and
 * gives the first seed's numbers. `measured` holds the reported seed's numbers, `seed` (which seed that is), and
 * every seed's numbers as `<key>@<seed>`. A single run is returned as it is.
 */
export function combineSeeds(name: string, runs: { seed: number; result: CheckResult }[]): CheckResult {
  if (runs.length === 1) return runs[0]!.result;
  const worst = runs.reduce((w, r) => (RANK[r.result.status] > RANK[w.result.status] ? r : w), runs[0]!).result.status;
  const hit = runs.filter((r) => r.result.status === worst);
  const shown = hit[0]!;
  const body = shown.result.line.startsWith(`${name}: `) ? shown.result.line.slice(name.length + 2) : shown.result.line;
  const all = runs.map((r) => r.seed).join(", ");
  const at = hit.map((r) => r.seed).join(", ");
  const s = hit.length > 1 ? "seeds" : "seed";
  const head =
    worst === "fail" ? `fails at ${s} ${at} of ${all}` : worst === "crashed" ? `crashed at ${s} ${at} of ${all}` : worst === "partial" ? `partial at ${s} ${at} of ${all}` : `${worst === "pass" ? "passes" : "skips"} at seeds ${all}`;
  const measured: Record<string, number> = { ...shown.result.measured, seed: shown.seed };
  for (const r of runs) for (const [k, v] of Object.entries(r.result.measured)) measured[`${k}@${r.seed}`] = v;
  return { name, status: worst, line: `${name}: ${head}; at seed ${shown.seed}: ${body}`, measured, ...lawsOf(runs.map((r) => ({ from: r.result, at: { seed: r.seed } }))) };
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

/**
 * Runs one registered check on `t` as the gate does: once on a control (its control half or its skip) and on a bare
 * page, and at every seed in bar.json for a bar (combined by `combineSeeds`), since a law that holds only at the
 * first seed is not a pass. A per-view check (`perView`) runs once per view at each seed (`opts.views` picks some;
 * `combineViews` joins them); any other check runs on the default view, and is skipped when `opts.views` leaves the
 * default view out. Each check keeps its own light/dark halves at every seed. A run that throws is
 * `crashed` for that seed, never a pass and never read as an honest `partial`. Off a control, an entry's `applies` is asked once first: a skip reason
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
        result = await fn(vt, seed === undefined ? opts : { ...opts, seed });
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
    checkNarrowing(opts);
    const t = resolveTarget(target, opts, opts.baseUrl ?? server!.url);
    pickViews(t, opts.views);
    const fullSeeds = opts.seeds === undefined ? null : resolveTarget(target, {}, "http://unused").bar?.seeds ?? null;
    const subset = subsetOf(t, opts, ran, checks, fullSeeds);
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
    // A GPU preview run (`--gl metal`, PK_GL=metal) is never a pass: the thresholds were measured on SwiftShader.
    const preview = glMode() !== "swiftshader";
    const verdict = preview ? PREVIEW_VERDICT : fails > 0 ? `failed: ${fails}` : crashed > 0 ? `crashed: ${crashed}` : results.some((r) => r.status === "partial") ? "partial" : "passed";
    const lines = [...(preview ? [PREVIEW_LINE] : []), ...(parts === null ? [] : [`${"note".padEnd(8)}${parts}`]), ...results.map((r) => `${word[r.status].padEnd(8)}${r.line}`)];
    if (t.control) lines.push(fails > 0 || crashed > 0 || results.some((r) => r.status === "partial") ? "control: flagged" : "control: quiet");
    return { verdict, lines, results, subset, parts };
  } finally {
    await server?.close();
  }
}
