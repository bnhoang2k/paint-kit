// What a target argument (a bar folder, a swatch folder or an html page) stands for: its page, the folder to serve it from,
// its views and its seeds.
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { DEFAULT_VIEW, loadBar, type BarConfig, type PageView } from "../bar.ts";
import { loadSwatch } from "../swatch.ts";
import { faultSwitch, livePage } from "./fault-page.ts";
import { REPO_ROOT, UsageError, servedRootOf } from "./root.ts";
import type { Target } from "./types.ts";

/** What a caller may say about a target. */
export type TargetOpts = {
  /** Treat the target as a control page. Unset: a page under `controls/` is one. */
  control?: boolean;
  /**
   * Run a bar at only these of its bar.json seeds (a test that runs one seed per test, to stay under the page
   * suite's per-test timeout). A seed not in bar.json is a usage error. Unset: every seed in bar.json.
   */
  seeds?: number[];
};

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
export function resolveTarget(arg: string, opts: TargetOpts, base: string): Target {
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
  const allSeeds = bar?.seeds;
  if (opts.seeds !== undefined) {
    if (!bar) throw new UsageError(`gate: ${arg} has no bar.json, so it has no seeds to pick from`);
    const missing = opts.seeds.filter((s) => !bar.seeds.includes(s));
    if (missing.length > 0) throw new UsageError(`gate: seed ${missing.join(", ")} is not in ${arg}'s bar.json seeds`);
    bar.seeds = bar.seeds.filter((s) => opts.seeds!.includes(s));
  }
  const inKit = path.relative(REPO_ROOT, html);
  const control = opts.control ?? (!inKit.startsWith("..") && inKit.split(path.sep)[0] === "controls");
  return { url: `${base}/${relPosix}${bar?.query ? `?${bar.query}` : ""}`, bar, control, file: html, source: abs, ...(allSeeds ? { allSeeds } : {}), ...(swatch ? { swatch } : {}) };
}

/** Seeds a check runs at: every seed in bar.json for a bar, else one run at the page's default (seed 1; a control gets none). */
export const seedsOf = (t: Target): (number | undefined)[] => (t.control || !t.bar ? [undefined] : [...new Set(t.bar.seeds)]);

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
