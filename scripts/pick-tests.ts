#!/usr/bin/env node
// Picks the page tests for a small change, about two minutes of them, and runs them.
//   pnpm test:changed [--list] [--since <commit>] [--seconds <s>]
//   pnpm test:changed --record
// It reads what changed since the branch left main (or since <commit>), the working tree included, and ranks each page
// test by how near it is to the change (`near`). It takes the nearest, the quickest of them first, until the time is
// spent: --seconds is for one file, because a file runs on one worker (120), and each worker gets as much. Times come
// from test/pages/times.json, the last recorded whole run on a small cloud machine; --record writes that file from this
// machine's last run (test/pages/time-report.ts saves it), and refuses one that was not whole. They only plan: the
// test names are read from the files themselves, and the command fails when a test it picked did not run.
// This is a first look, not the check before a merge: that stays the whole page suite (pnpm test:pages).
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LIMITS } from "../test/pages/limits.ts";
import type { Time } from "../test/pages/time-report.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const TIMES = path.join(ROOT, "test/pages/times.json");
const LAST_RUN = path.join(ROOT, "node_modules/.cache/paint-kit/page-times.json");

/** Page tests that open the kit in the ways every page does: near every change to the source, after the ones named for it. */
export const CORE = ["test/pages/core.test.ts", "bars/01-lamp-on-paper/gate.test.ts"];

const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Whether the words of `name` stand in `text`, side by side: "sky-law" is in "the sky law", "sea" is not in "seam". */
const says = (text: string, name: string) => ` ${words(text).join(" ")} `.includes(` ${words(name).join(" ")} `);
const camel = (s: string) => s.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

/** One page test: `file` and `row` name it, `text` is its file's text, `pages` the text of the pages that file opens. */
export type PageTest = { file: string; row: string; text: string; pages: string };

/**
 * How near a test is to one changed file, 0 for not at all:
 *   4  the test's own file changed, or the row names the page, fixture, bar or swatch that did, or it is the bar's gate
 *   3  its file opens that page, or is named after the changed source file (materials/glass.ts and glass-grain.test.ts)
 *   2  the row's own name says that name ("... fails the footprint law")
 *   1  a page it opens uses that part of the kit (`materials.glass`)
 */
export function near(changed: string, { file, row, text, pages }: PageTest): number {
  if (changed === file) return 4;
  const dir = path.posix.dirname(changed);
  if (/^(test\/(pages|faults)|bars|swatches)\//.test(changed)) {
    const page = dir === "test/pages" ? changed : dir; // a page beside the tests is a file, any other is a folder
    if ((page === dir && path.posix.dirname(file) === dir) || says(row, path.posix.basename(page))) return 4;
    return text.includes(path.posix.basename(page)) ? 3 : 0;
  }
  if (!/^src\/.*\.ts$/.test(changed)) return 0;
  const name = path.posix.basename(changed, ".ts");
  if (says(path.posix.basename(file, ".test.ts"), name)) return 3;
  if (says(row, name)) return 2;
  return new RegExp(`\\b(materials|fields|lights)\\.${camel(name)}\\b`).test(pages) ? 1 : 0;
}

/** The rows to run: the nearest first, the quickest of the same distance first, while they fit in `seconds` for each file and in as much for each worker. */
export function pick<R extends { file: string; near: number; seconds: number }>(rows: readonly R[], seconds: number, workers: number): { taken: R[]; sum: number; of: number; ofSum: number } {
  const near = rows.filter((r) => r.near > 0).sort((a, b) => b.near - a.near || a.seconds - b.seconds);
  const taken: R[] = [];
  const byFile = new Map<string, number>();
  let sum = 0;
  for (const r of near) {
    const ofFile = (byFile.get(r.file) ?? 0) + r.seconds;
    if (taken.length && (ofFile > seconds || sum + r.seconds > seconds * workers)) continue;
    taken.push(r);
    byFile.set(r.file, ofFile);
    sum += r.seconds;
  }
  return { taken, sum, of: near.length, ofSum: near.reduce((a, r) => a + r.seconds, 0) };
}

/** The picked tests that the run has no time for: they did not run. */
export const notRun = <R extends { file: string; row: string }>(taken: readonly R[], ran: readonly Time[]): R[] => {
  const did = new Set(ran.map((t) => `${t.file} > ${t.name}`));
  return taken.filter((r) => !did.has(`${r.file} > ${r.row}`));
};

const git = (...a: string[]) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).split("\n").filter(Boolean);
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");

/** The text of the pages a test file opens: each folder or .html it names under test/pages, test/faults, bars or swatches. */
function pagesOf(text: string): string {
  const named = new Set(text.match(/(?:test\/(?:pages|faults)|bars|swatches)\/[\w./-]+/g) ?? []);
  return [...named].flatMap((p) => {
    const f = p.endsWith(".html") ? p : `${p.replace(/\/$/, "")}/index.html`;
    return existsSync(path.join(ROOT, f)) ? [read(f)] : [];
  }).join("\n");
}

function main(args: string[]): number {
  const opt = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  if (args.includes("--record")) {
    const last = JSON.parse(readFileSync(LAST_RUN, "utf8")) as Time[];
    const held = Object.values(JSON.parse(readFileSync(TIMES, "utf8")) as Record<string, object>).reduce((a, t) => a + Object.keys(t).length, 0);
    if (last.length < 0.9 * held) {
      console.error(`--record needs a whole run: the last one ran ${last.length} tests and the file holds ${held}`);
      return 2;
    }
    const times: Record<string, Record<string, number>> = {};
    for (const { file, name, seconds } of last) (times[file] ??= {})[name] = Math.max(0.1, +seconds.toFixed(1));
    writeFileSync(TIMES, `${JSON.stringify(Object.fromEntries(Object.entries(times).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1)}\n`);
    console.log(`recorded ${Object.values(times).reduce((a, t) => a + Object.keys(t).length, 0)} tests in ${path.relative(ROOT, TIMES)}`);
    return 0;
  }
  const since = opt("--since") ?? git("merge-base", "HEAD", "origin/main")[0]!;
  const seconds = Number(opt("--seconds") ?? 120);
  const changed = [...new Set([...git("diff", "--name-only", since), ...git("ls-files", "--others", "--exclude-standard")])];
  const times = JSON.parse(readFileSync(TIMES, "utf8")) as Record<string, Record<string, number>>;
  const files = [
    ...(readdirSync(path.join(ROOT, "test/pages"), { recursive: true }) as string[]).filter((f) => f.endsWith(".test.ts")).map((f) => `test/pages/${f}`),
    ...readdirSync(path.join(ROOT, "bars")).map((d) => `bars/${d}/gate.test.ts`).filter((f) => existsSync(path.join(ROOT, f))),
  ];
  const source = changed.some((f) => f.startsWith("src/"));
  const rowsOf = (file: string, names: Record<string, number>) => {
    const text = read(file);
    const pages = pagesOf(text);
    return Object.entries(names).map(([row, s]) => ({
      file, row, seconds: s,
      near: Math.max(source && CORE.includes(file) ? 1 : 0, ...changed.map((c) => near(c, { file, row, text, pages }))),
    }));
  };
  // The recorded names say which files are near. Those files are asked for the tests they hold now, since a test may be
  // new, renamed or gone; one with no recorded time is planned at 30 s.
  const close = files.filter((f) => rowsOf(f, { "": 0, ...times[f] }).some((r) => r.near > 0));
  const listed = close.length ? (JSON.parse(execFileSync("pnpm", ["exec", "vitest", "list", "-c", "vitest.pages.config.ts", ...close, "--no-static-parse", "--json"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 })) as { name: string; file: string }[]) : [];
  const rows = close.flatMap((file) => rowsOf(file, Object.fromEntries(listed.filter((t) => path.relative(ROOT, t.file) === file).map((t) => [t.name, times[file]?.[t.name] ?? 30]))));
  const { taken, sum, of, ofSum } = pick(rows, seconds, LIMITS.workers);
  if (!taken.length) { console.log(`no page test is near the ${changed.length} changed files (since ${since.slice(0, 7)})`); return 0; }
  for (const r of taken) console.log(`${String(Math.round(r.seconds)).padStart(4)} s  ${r.file} > ${r.row}`);
  console.log(`\n${taken.length} of the ${of} page tests near the change, ${Math.round(sum)} s of ${Math.round(ofSum)} s of work on ${LIMITS.workers} workers. Before a merge: pnpm test:pages`);
  if (args.includes("--list")) return 0;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
  const pnpm = (...a: string[]) => spawnSync("pnpm", a, { cwd: ROOT, stdio: "inherit" }).status ?? 1;
  const code = pnpm("build") || pnpm("exec", "vitest", "run", "-c", "vitest.pages.config.ts", ...new Set(taken.map((r) => r.file)), "-t", `^(?:${taken.map((r) => esc(r.row)).join("|")})$`);
  if (code !== 0) return code;
  // Vitest passes when a name matches no test, so the run's own record says what ran.
  const absent = notRun(taken, JSON.parse(readFileSync(LAST_RUN, "utf8")) as Time[]);
  for (const r of absent) console.error(`did not run: ${r.file} > ${r.row}`);
  return absent.length ? 1 : 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
