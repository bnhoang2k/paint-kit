// The last lines of a page run: which seeds it ran, what was slow, and on a small cloud machine a failure for each test
// or file over its limit (test/pages/limits.ts). vitest.pages.config.ts runs it, and scripts/test-pages.mjs ends with the
// same lines. It also saves each test's time in node_modules/.cache/paint-kit/page-times.json.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Reporter, TestModule } from "vitest/node";
import { LIMITS, SLOW, TEST_AIM_S, TEST_MAX_S, fileMax } from "./limits.ts";
import { EVERY_SEED } from "./seeds.ts";

/** One test's time: `file` from the repo's root, `name` with its describe blocks. */
export type Time = { file: string; name: string; seconds: number };

/** What the times say: the tests over the aim, slowest first, and each test or file over its limit (`keys` names those: "<file>" or "<file> > <test>"). */
export function readTimes(times: readonly Time[], slow: typeof SLOW = SLOW): { aim: string[]; over: string[]; keys: string[] } {
  const line = (s: number, what: string) => `${s.toFixed(0).padStart(5)} s  ${what}`;
  const over: { s: number; key: string; text: string }[] = [];
  const judge = (key: string, s: number, max: number) => {
    const limit = Object.hasOwn(slow, key) ? slow[key]!.seconds : max;
    if (s > limit) over.push({ s, key, text: `${line(s, key)}: over its ${limit} s` });
  };
  const files = new Map<string, number>();
  for (const t of times) {
    files.set(t.file, (files.get(t.file) ?? 0) + t.seconds);
    judge(`${t.file} > ${t.name}`, t.seconds, TEST_MAX_S);
  }
  for (const [file, s] of files) judge(file, s, fileMax(file));
  const bySize = <T extends { s: number }>(l: T[]) => l.sort((a, b) => b.s - a.s);
  return {
    aim: bySize(times.filter((t) => t.seconds > TEST_AIM_S).map((t) => ({ s: t.seconds, text: line(t.seconds, `${t.file} > ${t.name}`) }))).map((t) => t.text),
    over: bySize(over).map((o) => o.text),
    keys: over.map((o) => o.key),
  };
}

/**
 * The last lines of a run and whether its times fail it. The limits are for the run before a merge on a small cloud
 * machine: at every seed, or on another machine, the same lines are printed and nothing fails.
 */
export function report(times: readonly Time[], run = { judged: LIMITS.judged, everySeed: EVERY_SEED }): { lines: string[]; failed: boolean; keys: string[] } {
  const { aim, over, keys } = readTimes(times);
  const why = run.everySeed ? "they are for a run at the first seed" : run.judged ? null : "they are for a small cloud machine";
  const failed = over.length > 0 && why === null;
  return {
    failed,
    keys,
    lines: [
      run.everySeed ? "seeds: every one (the run before a release)" : "seeds: the first of each page (before a release: pnpm test:pages:release runs every one)",
      `work: ${(times.reduce((a, t) => a + t.seconds, 0) / 60).toFixed(0)} min summed over ${times.length} tests`,
      ...(aim.length ? [`tests over the ${TEST_AIM_S} s aim: ${aim.length}`, ...aim] : []),
      ...(over.length ? [`time limits broken${why ? ` (not a failure: ${why})` : ""}: ${over.length}`, ...over] : ["time limits: none broken"]),
      ...(failed ? ["Make it faster, or give it its own limit and the reason in test/pages/limits.ts."] : []),
    ],
  };
}

/** Keeps the times of a run where `pnpm test:changed` reads what ran, and `--record` takes them from. */
export function saveTimes(times: readonly Time[], root: string): void {
  const cache = path.join(root, "node_modules/.cache/paint-kit");
  mkdirSync(cache, { recursive: true });
  writeFileSync(path.join(cache, "page-times.json"), JSON.stringify(times, null, 1));
}

export default class TimeReport implements Reporter {
  onTestRunEnd(modules: readonly TestModule[]): void {
    const root = path.resolve(import.meta.dirname, "../..");
    const times: Time[] = modules.flatMap((m) => [...m.children.allTests()].flatMap((t) => {
      const ms = t.diagnostic()?.duration;
      return ms === undefined || t.result().state === "skipped" ? [] : [{ file: path.relative(root, m.moduleId), name: t.fullName, seconds: ms / 1000 }];
    }));
    saveTimes(times, root);
    if (!times.length) return;
    const { lines, failed } = report(times);
    process.stdout.write(`\n${lines.join("\n")}\n`);
    if (failed) process.exitCode = 1;
  }
}
